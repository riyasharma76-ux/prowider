import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { check, transaction } from "./db";
export function matches(a, b) {
  if (!a || !b || typeof a !== "string") return false;
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
function sign(raw) {
  check(
    process.env.WEBHOOK_SECRET?.length >= 24,
    "Configure the webhook secret.",
    503,
  );
  return createHmac("sha256", process.env.WEBHOOK_SECRET)
    .update(raw)
    .digest("hex");
}
export async function subscribe(provider) {
  return transaction(async (c) => {
    const {
      rows: [payment],
    } = await c.query(
      "INSERT INTO payments(id,provider) SELECT $1,id FROM providers WHERE id=$2 RETURNING *",
      [randomUUID(), provider],
    );
    check(payment, "Unknown provider.");
    return payment;
  });
}
export async function webhook(raw, signature) {
  check(matches(signature, sign(raw)), "Invalid webhook signature.", 401);
  const { eventId, paymentId, status } = JSON.parse(raw) || {};
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  check(
    uuid.test(eventId) &&
      uuid.test(paymentId) &&
      ["failed", "success"].includes(status),
    "Invalid event.",
  );
  return transaction(async (c) => {
    const {
      rows: [p],
    } = await c.query("SELECT * FROM payments WHERE id=$1 FOR UPDATE", [
      paymentId,
    ]);
    check(p, "Unknown payment.", 404);
    const applied = p.status === "pending";
    const event = await c.query(
      "INSERT INTO payment_events(id,payment,outcome,applied) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [eventId, paymentId, status, applied],
    );
    if (!event.rowCount || !applied)
      return { duplicate: true, status: p.status };
    await c.query("UPDATE payments SET status=$1 WHERE id=$2", [
      status,
      paymentId,
    ]);
    if (status === "success")
      await c.query(
        "UPDATE providers SET active=true,credits=quota WHERE id=$1",
        [p.provider],
      );
    return { status, duplicate: false };
  });
}
export async function simulate(paymentId, mode) {
  check(
    ["success", "failed", "duplicate", "invalid"].includes(mode),
    "Unknown simulation.",
  );
  const raw = JSON.stringify({
    paymentId,
    eventId: randomUUID(),
    status: mode === "failed" ? "failed" : "success",
  });
  const signature = mode === "invalid" ? "invalid" : sign(raw);
  const first = await webhook(raw, signature);
  if (mode === "duplicate")
    return { first, replay: await webhook(raw, signature) };
  return first;
}
