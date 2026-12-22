import { db, month, check } from "./db";
export async function dashboard({
  q = "",
  service = "",
  page = "1",
  size = "2",
}) {
  check(
    ["", "1", "2", "3"].includes(service) &&
      ["1", "2"].includes(size) &&
      typeof q === "string" &&
      q.length <= 100 &&
      /^[1-9]\d{0,5}$/.test(page),
    "Invalid filter.",
  );
  // Keep structured fields out of free-text matching.
  const input = q.trim().replace(/\s+/g, " ");
  const label = input.match(/\bservice\s*([0-9]+)\b/i);
  const namedService = label ? "service " + label[1] : null;
  const rest = label ? input.replace(label[0], " ").trim() : input;
  const formatted = rest.match(
    /(?:^|\s)((?:(?:\+?91|\(\+?91\))[ -]*)?(?:\(?\d[() -]*){9}\d\)?)(?=\s|$)/,
  );
  const phone = formatted ? formatted[1].replace(/\D/g, "").slice(-10) : null;
  const words = phone ? rest.replace(formatted[1], " ").trim() : rest;
  const sql = `WITH ranked AS (
 SELECT a.provider,a.received,l.*,s.name AS type,
 row_number() OVER(PARTITION BY a.provider ORDER BY received DESC,l.id DESC) AS rn
 FROM assignments a JOIN leads l ON a.lead=l.id JOIN services s ON l.service=s.id
 WHERE ($1::int IS NULL OR l.service=$1)
 AND ($5::text IS NULL OR lower(s.name)=$5)
 AND ($6::text IS NULL OR mobile=$6)
 AND NOT EXISTS (
   SELECT 1 FROM unnest(string_to_array(lower($2::text), ' ')) AS words(term)
   WHERE strpos(lower(concat_ws(' ',customer,mobile,city,description,s.name)),term)=0
 )
 )
 SELECT p.id,p.name,p.active,p.quota,CASE WHEN period=${month} THEN used ELSE 0 END AS used, CASE WHEN period=${month} THEN credits ELSE quota END AS credits,
 (SELECT array_agg(s.name ORDER BY s.id) FROM offers o JOIN services s ON s.id=o.service WHERE o.provider=p.id) AS services,
 (SELECT count(*)::int FROM assignments WHERE provider=p.id) AS total,
 (SELECT count(DISTINCT id)::int FROM ranked) AS requests,
 (SELECT count(*)::int FROM ranked WHERE provider=p.id) AS matches,
 coalesce((SELECT json_agg(r ORDER BY rn) FROM ranked r WHERE provider=p.id AND rn BETWEEN $3::int AND $4::int),'[]') AS leads
 FROM providers p ORDER BY p.id`;
  return (
    await db().query(sql, [
      service || null,
      words,
      (page - 1) * size + 1,
      page * size,
      namedService,
      phone,
    ])
  ).rows;
}
export async function toolsReport({ eventPage = "1" } = {}) {
  check(
    typeof eventPage === "string" && /^[1-9]\d{0,5}$/.test(eventPage),
    "Invalid event page.",
  );
  const [providers, pending, notifications, payments, events] =
    await Promise.all([
      dashboard({}),
      db().query(
        "SELECT id,customer,service,reason FROM leads WHERE reason IS NOT NULL ORDER BY id",
      ),
      db().query(
        "SELECT lead,count(*)::int AS unsent,max(error) AS error FROM notifications WHERE sent IS NULL GROUP BY lead ORDER BY lead",
      ),
      db().query(
        "SELECT id,provider,created,status FROM payments WHERE status='pending' ORDER BY created DESC,id",
      ),
      db().query(
        "SELECT e.*,p.provider FROM payment_events e JOIN payments p ON e.payment=p.id ORDER BY e.created DESC,e.id LIMIT 11 OFFSET $1",
        [(Number(eventPage) - 1) * 10],
      ),
    ]);
  return {
    providers: providers.map(({ id, name, active, quota, used, credits }) => ({
      id,
      name,
      active,
      quota,
      used,
      credits,
    })),
    pending: pending.rows,
    notifications: notifications.rows,
    payments: payments.rows,
    events: events.rows.slice(0, 10),
    hasMoreEvents: events.rows.length > 10,
    eventPage: Number(eventPage),
  };
}
