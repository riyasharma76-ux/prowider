import { check, db, transaction } from "./db";
function field(value, label, max) {
  check(
    typeof value === "string" && value.trim() && value.trim().length <= max,
    `Enter a valid ${label} (up to ${max} characters).`,
  );
  return value.trim();
}
export async function submit(data, simulate = false) {
  const customer = field(data.customer, "name", 80),
    city = field(data.city, "city", 80),
    description = field(data.description, "description", 1000);
  const mobile = field(data.mobile, "mobile number", 25)
    .replace(/[ ()-]/g, "")
    .replace(/^(?:\+91|91)(?=\d{10}$)/, "");
  check(/^\d{10}$/.test(mobile), "Enter a 10-digit mobile number.");
  const raw =
    data.service === undefined || data.service === "" ? 1 : data.service;
  check([1, 2, 3, "1", "2", "3"].includes(raw), "Choose Service 1, 2 or 3.");
  const service = Number(raw);
  const result = await transaction(async (c) => {
    const {
      rows: [lead],
    } = await c.query(
      "INSERT INTO leads(customer,mobile,city,service,description) VALUES($1,$2,$3,$4,$5) ON CONFLICT(mobile,service) DO NOTHING RETURNING id,service",
      [customer, mobile, city, service, description],
    );
    check(
      lead,
      "This mobile number already has a request for this service.",
      409,
    );
    return allocate(c, lead);
  });
  return deliver(result, simulate);
}
async function allocate(c, { id, service }) {
  const { rows } = await c.query(
    `SELECT p.*,mandatory FROM offers o JOIN providers p ON p.id=o.provider JOIN services s ON s.id=o.service WHERE o.service=$1 ORDER BY (p.id<=coalesce(s.last_pick,0)),p.id`,
    [service],
  );
  const eligible = (p) => p.active && p.used < p.quota && p.credits > 0;
  const required = rows.filter((p) => p.mandatory);
  const blocked = required.find((p) => !eligible(p));
  const picks = rows
    .filter((p) => !p.mandatory && eligible(p))
    .slice(0, 3 - required.length);
  let reason = blocked
    ? blocked.name +
      (blocked.active
        ? " has reached quota for this UTC month"
        : " is inactive")
    : null;
  if (!reason && required.length + picks.length !== 3)
    reason = "Insufficient eligible rotating providers";
  await c.query("UPDATE leads SET reason=$1 WHERE id=$2", [reason, id]);
  if (reason) return { id, service, status: "pending", reason };
  const providers = [...required, ...picks].map((p) => p.id);
  const updated = await c.query(
    "UPDATE providers SET used=used+1,credits=credits-1 WHERE id=ANY($1) AND active AND used<quota AND credits>0",
    [providers],
  );
  check(updated.rowCount === 3, "Quota changed. Try again.", 409);
  await c.query(
    "INSERT INTO assignments SELECT $1,unnest($2::int[]),current_setting('prowider.allocated_at')::timestamptz",
    [id, providers],
  );
  await c.query(
    "INSERT INTO notifications(lead,provider) SELECT $1,unnest($2::int[])",
    [id, providers],
  );
  await c.query("UPDATE services SET last_pick=$1 WHERE id=$2", [
    picks.at(-1).id,
    service,
  ]);
  return { id, service, status: "assigned", providers };
}
// Simulated transport. A committed outbox survives a crash before this step.
export async function notify(id, fail = false) {
  return (
    await db().query(
      `UPDATE notifications SET attempts=attempts+1,error=$2,
 sent=CASE WHEN $2::text IS NULL THEN now() END WHERE lead=$1 AND sent IS NULL RETURNING provider`,
      [id, fail ? "Simulated email delivery failure" : null],
    )
  ).rowCount;
}
async function deliver(result, fail) {
  if (result.status === "assigned") {
    try {
      await notify(result.id, fail);
      result.notifications = fail ? "failed" : "sent";
    } catch {
      result.notifications = "queued";
    }
  }
  return result;
}
export async function retry(id) {
  return deliver(
    await transaction(async (c) => {
      const {
        rows: [lead],
      } = await c.query(
        "SELECT id,service FROM leads WHERE id=$1 AND reason IS NOT NULL",
        [id],
      );
      check(lead, "No pending allocation found.", 409);
      return allocate(c, lead);
    }),
  );
}
