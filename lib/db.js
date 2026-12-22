import pg from "pg";
export function db() {
  if (!process.env.DATABASE_URL) throw Error("Missing DATABASE_URL");
  return (globalThis.prowiderPool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 10000,
  }));
}
export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export const month =
  "date_trunc('month',statement_timestamp() AT TIME ZONE 'UTC')::date";
export async function transaction(fn) {
  const c = await db().connect();
  try {
    await c.query("BEGIN");
    // All writers take the same transaction-scoped lock across app instances.
    await c.query("SELECT pg_advisory_xact_lock(731092)");
    // Pin the accounting time after the lock, even if a transaction spans midnight.
    await c.query(
      "SELECT set_config('prowider.allocated_at',clock_timestamp()::text,true)",
    );
    const accountingMonth =
      "date_trunc('month',current_setting('prowider.allocated_at')::timestamptz AT TIME ZONE 'UTC')::date";
    await c.query(
      `UPDATE providers SET used=0,credits=quota,period=${accountingMonth} WHERE period<>${accountingMonth}`,
    );
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
