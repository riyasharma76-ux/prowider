# API reference

Use JSON request bodies. All paths below start with /api. The maximum POST body is 16 KiB. Successful reads and actions return 200 unless specified. Errors normally return an error string in JSON. Invalid input returns 400, missing or invalid credentials 401, missing payment 404, wrong method 405 and duplicate requests 409.

## Public

**POST /enquiries** returns 201 with id, service and status (assigned or pending).

```json
{
  "customer": "Demo Customer",
  "mobile": "9000000001",
  "city": "Pune",
  "service": 1,
  "description": "Please contact me about a service visit."
}
```

Name and city must be nonblank and at most 80 characters each. Description is required and limited to 1,000 characters. Mobile normalizes to ten digits. Service must be an integer 1, 2 or 3 or the matching single-character string. An omitted field or empty string defaults to 1. Booleans, arrays, null and objects return 400.

**GET /dashboard?q=Pune&service=1&page=1** returns all eight providers with services, active, quota, used (UTC month), credits (subscription), lifetime total, filtered matches and up to two leads each. All parameters are optional. An explicit service name such as Service 1 filters by service ID. A full mobile number matches the stored phone after removing spaces, parentheses, hyphens and the optional Indian country code. Each remaining search word must match the customer, mobile, city, service name or description. The requests field counts distinct matching enquiries across providers before pagination. Pages start at 1. Set `size=1` for a single lead per provider or use the default `size=2`.

## Protected simulator

Send the test key in the `x-tools-key` request header. The key is checked on the server for every call. IDs for providers and leads are positive integers.

| Method and path | Body | Result |
| --- | --- | --- |
| GET /tools?eventPage=1 | None | Quotas, credits, pending leads, unsent groups, all pending payments, ten historical events per page and hasMoreEvents |
| POST /subscribe | `{"provider":1}` | 201 with pending payment UUID |
| POST /tools/payment | `{"paymentId":"<uuid>","mode":"success"}` | Modes success, failed, duplicate or invalid. Duplicate returns first and replay results. Invalid returns 401. |
| POST /tools/lead | `{"service":1,"fail":false}` | 201 with generated lead and allocation result. Set fail to true for simulated email failure. |
| POST /tools/active | `{"provider":5,"active":false}` | Updated status |
| POST /tools/retry | `{"id":12}` | Re-evaluated lead or 409 if no longer pending |
| POST /tools/notify | `{"id":12}` | Number of unsent notifications delivered for this lead |

The 10 and 20 lead buttons initiate separate concurrent POST requests and collect individual results. Browser connection limits can queue some requests. The integration tests also issue concurrent requests directly.

## Payment gateway

**POST /webhook/payment-success** accepts a signed success or failure. Use the pending payment UUID and a new UUID for each event. The header `x-signature` contains the lowercase hexadecimal HMAC-SHA256 digest of the exact UTF-8 request body. The tools key is not used for this route.

Example for a trusted Node.js gateway with the server secret in its environment

```js
import { createHmac, randomUUID } from "node:crypto";

async function confirm(origin, paymentId) {
  const body = JSON.stringify({ eventId: randomUUID(), paymentId, status: "success" });
  const signature = createHmac("sha256", process.env.WEBHOOK_SECRET)
    .update(body).digest("hex");
  return fetch(origin + "/api/webhook/payment-success", {
    method: "POST",
    headers: { "content-type": "application/json", "x-signature": signature },
    body
  });
}
```

A successful payment restores ten subscription credits without changing monthly usage. Use `failed` for a failed payment. A first valid event returns status and duplicate=false. An event replay or finalized payment returns 409 with duplicate=true and the existing payment status.
