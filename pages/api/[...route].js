import { check, transaction } from "../../lib/db";
import { submit, notify, retry } from "../../lib/leads";
import { dashboard, toolsReport } from "../../lib/report";
import { matches, simulate, subscribe, webhook } from "../../lib/payments";
import { randomInt } from "node:crypto";
export const config = { api: { bodyParser: false } };
async function read(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    check(bytes <= 16384, "Payload too large.", 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
function number(n, max = 2147483647) {
  check(Number.isInteger(n) && n > 0 && n <= max, "Invalid ID.");
  return n;
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const path = req.query.route.join("/");
  try {
    const get = ["dashboard", "tools"].includes(path);
    check(req.method === (get ? "GET" : "POST"), "Method not allowed.", 405);
    if (path === "dashboard") return res.json(await dashboard(req.query));
    if (path === "webhook/payment-success") {
      const result = await webhook(await read(req), req.headers["x-signature"]);
      return res.status(result.duplicate ? 409 : 200).json(result);
    }
    if (path !== "enquiries") {
      const key = process.env.TEST_TOOLS_KEY;
      check(
        key?.length >= 24 && matches(req.headers["x-tools-key"], key),
        "Enter the correct test tools key.",
        401,
      );
    }
    if (path === "tools") return res.json(await toolsReport(req.query));
    const data = JSON.parse(await read(req));
    check(
      data && typeof data === "object" && !Array.isArray(data),
      "Invalid body.",
    );
    switch (path) {
      case "enquiries": {
        const { id, status, service } = await submit(data);
        return res.status(201).json({ id, status, service });
      }
      case "subscribe":
        return res.status(201).json(await subscribe(number(data.provider, 8)));
      case "tools/payment":
        return res.json(await simulate(data.paymentId, data.mode));
      case "tools/active": {
        check(typeof data.active === "boolean", "Invalid status.");
        await transaction((c) =>
          c.query("UPDATE providers SET active=$1 WHERE id=$2", [
            data.active,
            number(data.provider, 8),
          ]),
        );
        return res.json({ active: data.active });
      }
      case "tools/lead":
        return res.status(201).json(
          await submit(
            {
              customer: "Demo " + randomInt(1000, 10000),
              city: "Pune",
              mobile: "0" + randomInt(100000000, 1000000000),
              service: number(data.service, 3),
              description: "Sample service enquiry for allocation testing.",
            },
            data.fail === true,
          ),
        );
      case "tools/retry":
        return res.json(await retry(number(data.id)));
      case "tools/notify":
        return res.json({ sent: await notify(number(data.id)) });
      default:
        return res.status(404).json({ error: "Unknown endpoint." });
    }
  } catch (e) {
    if (e instanceof SyntaxError)
      return res.status(400).json({ error: "Invalid JSON." });
    if (!e.status) console.error("API error", path, e.code || e.name);
    res.status(e.status || 500).json({
      error: e.status
        ? e.message
        : "Request failed. Check database connectivity and setup.",
    });
  }
}
