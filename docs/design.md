# Design decisions

## Data model

| Table | Responsibility |
| --- | --- |
| services | Service names and last rotating provider selected for each service |
| providers | Active flag, monthly quota, monthly usage, available subscription credits and UTC accounting month |
| offers | Composite service/provider key and mandatory flag |
| leads | Enquiry details, creation time and pending reason. The mobile/service pair is unique. |
| assignments | One row per lead and provider, with delivery time. The pair is the primary key. |
| notifications | One send record per assignment, including attempts, latest error and sent time |
| payments | Subscription request, provider and payment state |
| payment_events | Unique gateway event ID, payment reference, outcome, application flag and timestamp |

The setup transaction inserts missing seed rows and preserves existing quotas, cursors and data. All state needed for recovery lives in PostgreSQL. A connection pool only manages database connections.

## Routing

| Service | Mandatory | Rotation | Slots from rotation |
| --- | --- | --- | --- |
| 1 | 1 | 2, 3, 4 | 2 |
| 2 | 5 | 6, 7, 8 | 2 |
| 3 | 1, 4 | 2, 3, 5, 6, 7, 8 | 1 |

The brief allows submission without selecting a service. Since each rule needs a service, the form visibly preselects Service 1 and the API uses it when omitted. The form takes ten digits. The API also normalizes common spacing, dashes, parentheses and an optional Indian country code. Duplicate protection covers pending requests and persists across months.

For each service, start after its stored cursor and wrap in ascending provider order. Skip inactive and full rotating providers. With fresh quotas, Service 1 rotates through (2,3), (4,2), (3,4). Mandatory recipients never move the cursor. If a mandatory provider is unavailable or the rotating pool is too small, store a pending reason and leave usage, assignments and cursor untouched. A manual retry evaluates the current rules again.

## What happens under load

1. Start a transaction on a single connection and acquire a shared application-wide PostgreSQL advisory transaction lock. Only one allocation, status change or payment transaction enters this section at a time, including across Node processes.
2. Reset prior-month usage and restore ten credits when the first write crosses a UTC month boundary. Reads also treat old usage as zero. Insert the enquiry with a database uniqueness check.
3. Choose all three recipients. A conditional update requires active status and both spare monthly capacity and a positive credit balance for each. It increments usage and deducts one credit per assignment. Verify exactly three updated rows. The database also checks usage is between zero and ten.
4. Insert assignments and corresponding notification rows, then advance the service cursor. Any exception rolls the transaction back. A pending enquiry commits with zero assignments.
5. After commit, simulate delivery. Unsent rows remain visible even if the process stops immediately after commit. Resend only touches unsent notification rows. The demo records delivery in PostgreSQL and sends no external email.

A single writer lock simplifies reasoning because providers are shared across services. This trades throughput for predictable ordering at assignment scale. At larger volume, consider ordered row locks, indexed search, a delivery worker and a gateway with idempotent email sends. The dashboard polls one database query approximately every three seconds.

## Billing

A subscription request creates a pending payment. Only the signed callback can apply a payment. The server checks an HMAC-SHA256 signature over the unmodified JSON text using a separate secret and a timing-safe comparison for equal-length signatures. Invalid signatures are rejected before database writes. The simulator calls the same verification function as the HTTP webhook.

The transaction locks the payment, inserts a unique event ID and accepts only a pending payment. A replay of the same ID creates no new row. A different ID for a finalized payment is recorded as ignored. Failed payments leave provider state unchanged and require a new payment to try again.

## Calendar limit and renewal

Two balances enforce the two requirements independently. The provider starts active, with 10 subscription credits and 10 available monthly slots. Each assignment spends one credit and one slot across all services. A successful payment reactivates the provider and sets credits to 10. It never erases assignments or usage for that calendar month. A renewal at 7 deliveries leaves 3 available monthly slots. At 10 deliveries the next request waits, even after payment. The first write of the next UTC month resets usage and restores credits. Reads show the new period immediately. Pending requests can be retried in Test tools.

The transaction records one accounting timestamp after acquiring its lock. The monthly check and all three assignment timestamps use this same instant. Existing installations receive a one-time migration that reconstructs monthly usage from the assignment history, capped at ten. Repeating setup preserves the new counters.
