import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHmac } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import next from "next";
import pg from "pg";

test("PostgreSQL + production Next API", async (t) => {
  const schema = "test_" + randomUUID().replaceAll("-", "");
  const url = new URL(
    process.env.TEST_DATABASE_URL || process.env.DATABASE_URL,
  );
  assert.ok(
    ["localhost", "127.0.0.1"].includes(url.hostname),
    "Use local PostgreSQL for tests",
  );
  const admin = new pg.Client({ connectionString: url.href });
  await admin.connect();
  await admin.query("CREATE SCHEMA " + schema);
  url.searchParams.set("options", "-c search_path=" + schema);
  process.env.DATABASE_URL = url.href;
  const key = (process.env.TEST_TOOLS_KEY = randomUUID());
  const secret = (process.env.WEBHOOK_SECRET = randomUUID());
  const c = new pg.Client({ connectionString: url.href });
  const app = next({ dev: false });
  const server = createServer(app.getRequestHandler());
  t.after(async () => {
    server.close();
    await app.close();
    await globalThis.prowiderPool?.end();
    await c.end();
    await admin.query("DROP SCHEMA " + schema + " CASCADE");
    await admin.end();
  });
  await c.connect();
  const query = async (sql) => (await c.query(sql)).rows;
  assert.equal((await query("SELECT current_schema() s"))[0].s, schema);
  await query(await readFile("db/schema.sql", "utf8"));
  await app.prepare();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  async function api(
    path,
    body,
    status = 200,
    headers = { "x-tools-key": key },
  ) {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        method: body ? "POST" : "GET",
        headers,
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    const result = await response.json();
    if (status) assert.equal(response.status, status, JSON.stringify(result));
    return result;
  }
  const sample = {
    customer: "Test",
    mobile: "9999999999",
    city: "Pune",
    description: "Test request",
  };
  const issue = (service, fail = false) =>
    api("tools/lead", { service, fail }, 201);
  const batch = (n, fn) => Promise.all(Array.from({ length: n }, fn));
  await t.test(
    "service type rejects malformed JSON values before saving",
    async () => {
      for (const service of [
        true,
        false,
        null,
        [],
        [1],
        {},
        0,
        4,
        1.1,
        "01",
        "3.0",
        " 1 ",
      ])
        await api("enquiries", { ...sample, service }, 400, {});
      assert.equal(
        (await query("SELECT count(*)::int AS n FROM leads"))[0].n,
        0,
      );
    },
  );
  await t.test(
    "validation, public default, concurrent duplicates and cross-service use",
    async () => {
      await api("tools", null, 401, {});
      await api("subscribe", { provider: 1 }, 401, {});
      await api("enquiries", {}, 400);
      const results = await batch(20, () => api("enquiries", sample, 0, {}));
      assert.equal(results.filter((r) => r.status === "assigned").length, 1);
      assert.equal(
        results.filter((r) => r.error?.includes("already")).length,
        19,
      );
      await api(
        "enquiries",
        { ...sample, mobile: "+91 9999999999", service: 1 },
        409,
      );
      await api("enquiries", { ...sample, service: 2 }, 201);
      const rows = await api("dashboard?q=Pune&service=2");
      assert.equal(rows.length, 8);
      assert.deepEqual(
        rows.filter((p) => p.matches).map((p) => p.id),
        [5, 6, 7],
      );
    },
  );
  await t.test(
    "service phrases, formatted phones and combined filters",
    async () => {
      for (const q of [
        "Service 1",
        "service1 Pune",
        "PUNE  Service 1",
        "+91 99999-99999 Service 1",
      ]) {
        const rows = await api("dashboard?q=" + encodeURIComponent(q));
        assert.equal(rows[0].requests, 1);
        assert.deepEqual(
          rows.flatMap((p) => p.leads.map((l) => l.service)),
          [1, 1, 1],
        );
      }
      for (const q of ["+91 99999 99999", "919999999999", "(999) 999-9999"]) {
        assert.equal(
          (await api("dashboard?q=" + encodeURIComponent(q)))[0].requests,
          2,
        );
      }
      assert.equal(
        (await api("dashboard?q=Service%201&service=2"))[0].requests,
        0,
      );
      assert.equal((await api("dashboard?q=Service%209"))[0].requests, 0);
      assert.equal((await api("dashboard?q=Service%202"))[0].requests, 1);
    },
  );
  await t.test(
    "rotation and mandatory providers for all three services",
    async () => {
      assert.deepEqual((await issue(1)).providers.sort(), [1, 2, 4]);
      assert.deepEqual((await issue(1)).providers.sort(), [1, 3, 4]);
      assert.deepEqual((await issue(2)).providers.sort(), [5, 6, 8]);
      for (const n of [2, 3, 5, 6, 7, 8])
        assert.deepEqual((await issue(3)).providers.sort(), [1, 4, n].sort());
    },
  );
  await t.test(
    "inactive provider, recovery and independent notification retry",
    async () => {
      const active = (active) => api("tools/active", { provider: 5, active });
      await active(false);
      const { id, reason } = await issue(2);
      assert.match(reason, /inactive/);
      await active(true);
      await api("tools/retry", { id });
      await api("tools/retry", { id }, 409);
      const lead = await issue(2, true);
      assert.equal(lead.notifications, "failed");
      assert.equal((await api("tools/notify", { id: lead.id })).sent, 3);
      assert.equal((await api("tools/notify", { id: lead.id })).sent, 0);
    },
  );
  await t.test(
    "month change, simultaneous allocation, pagination and consistency",
    async () => {
      await query("UPDATE providers SET period='2000-01-01'");
      const rows = await batch(20, () => issue(1));
      assert.equal(rows.filter((r) => r.status === "assigned").length, 10);
      assert.equal(rows.filter((r) => r.reason?.includes("quota")).length, 10);
      assert.equal(
        (await api("dashboard?page=2&service=1"))[0].leads.length,
        2,
      );
      assert.deepEqual(
        await query(
          "SELECT l.id FROM leads l LEFT JOIN assignments a ON l.id=a.lead GROUP BY l.id HAVING count(distinct provider)<>CASE WHEN reason IS NULL THEN 3 ELSE 0 END",
        ),
        [],
      );
      assert.deepEqual(
        await query("SELECT id FROM providers WHERE used>10"),
        [],
      );
    },
  );
  await t.test(
    "signed webhook, failure, concurrent replay and new ID for same payment",
    async () => {
      const create = async () =>
        (await api("subscribe", { provider: 1 }, 201)).id;
      const used = async () => (await api("dashboard"))[0].used;
      const pay = (body, status) =>
        api("webhook/payment-success", body, status, {
          "x-signature": createHmac("sha256", secret)
            .update(JSON.stringify(body))
            .digest("hex"),
        });
      const body = {
        paymentId: await create(),
        eventId: randomUUID(),
        status: "failed",
      };
      await api("webhook/payment-success", body, 401, {});
      await pay(body, 200);
      assert.equal(await used(), 10);
      await api("tools/active", { provider: 1, active: false });
      const success = {
        paymentId: await create(),
        eventId: randomUUID(),
        status: "success",
      };
      const events = await batch(10, () => pay(success, 0));
      assert.equal(events.filter((r) => r.duplicate).length, 9);
      assert.equal(await used(), 10);
      assert.equal((await api("dashboard"))[0].credits, 10);
      const held = (await api("tools")).pending.find((l) => l.service === 1);
      assert.equal(
        (await api("tools/retry", { id: held.id })).status,
        "pending",
      );
      assert.equal((await issue(1)).status, "pending");
      assert.equal((await api("dashboard"))[0].used, 10);
      await query("UPDATE providers SET period='2000-01-01'");
      assert.equal((await api("dashboard"))[0].active, true);
      await issue(1);
      await pay(success, 409);
      await pay({ ...success, eventId: randomUUID() }, 409);
      assert.equal(await used(), 1);
      assert.equal((await api("dashboard"))[0].credits, 9);
      await pay(
        { ...success, paymentId: await create(), eventId: randomUUID() },
        200,
      );
      assert.equal(await used(), 1);
      assert.equal((await api("dashboard"))[0].credits, 10);
      const attempts = await batch(20, () => issue(1));
      assert.equal(attempts.filter((r) => r.status === "assigned").length, 9);
      assert.equal((await api("dashboard"))[0].credits, 1);
      await query("UPDATE providers SET period='2000-01-01'");
    },
  );
  await t.test(
    "insufficient rotating providers leave all quotas untouched",
    async () => {
      for (const provider of [2, 3])
        await api("tools/active", { provider, active: false });
      const before = await api("dashboard");
      const pending = await issue(1);
      assert.match(pending.reason, /Insufficient/);
      assert.deepEqual(await api("dashboard"), before);
      for (const provider of [2, 3])
        await api("tools/active", { provider, active: true });
    },
  );
  await t.test(
    "60 mixed concurrent enquiries keep monthly usage equal to deliveries",
    async () => {
      const before = await api("dashboard");
      const rows = await batch(60, (_, i) =>
        api(
          "enquiries",
          { ...sample, mobile: String(9200000000 + i), service: (i % 3) + 1 },
          201,
          {},
        ),
      );
      const after = await api("dashboard");
      for (const p of after) {
        assert.ok(p.used <= 10);
        assert.equal(p.total - before[p.id - 1].total, p.used);
        assert.equal(p.credits, 10 - p.used);
      }
      assert.equal(
        after.reduce((sum, p) => sum + p.used, 0),
        rows.filter((r) => r.status === "assigned").length * 3,
      );
      assert.deepEqual(
        await query(
          "SELECT l.id FROM leads l LEFT JOIN assignments a ON a.lead=l.id GROUP BY l.id HAVING count(distinct a.provider)<>CASE WHEN reason IS NULL THEN 3 ELSE 0 END",
        ),
        [],
      );
    },
  );
  await t.test(
    "payment selector keeps older pending payments and paginates history",
    async () => {
      const created = [];
      for (let i = 0; i < 32; i++)
        created.push((await api("subscribe", { provider: 1 }, 201)).id);
      const report = await api("tools");
      assert.ok(
        created.every((id) => report.payments.some((p) => p.id === id)),
      );
      for (const paymentId of created.slice(0, 12))
        await api("tools/payment", { paymentId, mode: "failed" });
      const first = await api("tools"),
        second = await api("tools?eventPage=2");
      assert.equal(first.events.length, 10);
      assert.equal(first.hasMoreEvents, true);
      assert.ok(
        second.events.length > 0 &&
          second.events.every((e) => !first.events.some((f) => e.id === f.id)),
      );
      await api("tools?eventPage=0", null, 400);
    },
  );
  await t.test(
    "renewal at seven deliveries leaves exactly three slots, including after setup",
    async () => {
      await query("UPDATE providers SET period='2000-01-01'");
      for (let i = 0; i < 7; i++)
        assert.equal((await issue(1)).status, "assigned");
      const payment = await api("subscribe", { provider: 1 }, 201);
      await api("tools/payment", { paymentId: payment.id, mode: "success" });
      await query(await readFile("db/schema.sql", "utf8"));
      const provider = (await api("dashboard"))[0];
      assert.equal(provider.credits, 10);
      assert.equal(provider.used, 7);
      const next = await batch(10, () => issue(1));
      assert.equal(next.filter((r) => r.status === "assigned").length, 3);
      assert.equal((await api("dashboard"))[0].used, 10);
    },
  );
  await t.test(
    "legacy installations recover usage hidden by earlier payment resets",
    async () => {
      await query(
        "ALTER TABLE providers DROP COLUMN credits; UPDATE providers SET used=0 WHERE id=1",
      );
      await query(await readFile("db/schema.sql", "utf8"));
      const p = (await api("dashboard"))[0];
      assert.equal(p.used, 10);
      assert.equal(p.credits, 10);
      assert.equal((await issue(1)).status, "pending");
    },
  );
  if (process.env.BROWSER_TEST)
    await t.test(
      "mobile form, live dashboard and payment controls",
      async () => {
        await query(
          "TRUNCATE notifications,assignments,leads; UPDATE providers SET used=0,credits=10; UPDATE services SET last_pick=NULL",
        );
        const { browserTest } = await import("../scripts/browser.mjs");
        await browserTest("http://127.0.0.1:" + server.address().port, key);
      },
    );
});
