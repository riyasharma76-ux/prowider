# Prowider

A Next.js and PostgreSQL demo that routes a customer enquiry to three providers, rotates eligible recipients and records requests that cannot yet be assigned.

![Enquiry form](docs/request.png)

## Windows quick start

1. Install Node.js 24 with npm. Extract the entire ZIP to a writable folder. Run as a regular user.
2. In File Explorer, double-click **Start Prowider.cmd** inside the prowider folder. First run downloads dependencies. Keep the window open while using the app.
3. Wait for “Verified enquiry form and all eight providers.” The launcher opens the default browser. If needed, copy the exact printed URL. It prefers http://127.0.0.1:3000 and automatically chooses another available port when busy.
4. Open the local .env file and copy only the TEST_TOOLS_KEY value to unlock Test tools. Never share the other values.

The launcher runs PostgreSQL and Next.js together. Use either this launcher or the two-terminal setup below. If startup fails, read the error in the window, check free disk space and stop any previous copy from the same folder. Do not delete .pgdata or .env to resolve a port conflict.

## Two-terminal setup

Use Node.js 24 with npm. Run commands in the directory containing package.json. The local helper starts an actual PostgreSQL server on a loopback port (55439 by default, with a free port chosen on first run if needed) and stores its files in .pgdata. No separate database installation is needed on supported platforms. Run as a regular user.

**Terminal 1**

```sh
npm ci
npm run local
```

Wait for “Database ready”. Leave this terminal running. On first launch the helper creates a private .env with a database password and two random keys. Keep it with the local database between runs. Do not copy .env.example over it.

**Terminal 2**

```sh
npm run dev
```

| Page | Purpose |
| --- | --- |
| [Request service](http://localhost:3000/request-service) | Submit an enquiry. Service 1 is preselected. |
| [Dashboard](http://localhost:3000/dashboard) | Empty inboxes are hidden by default. Choose **Show all providers** to inspect all eight. Search and service filters apply to leads. Choose one or two requests per provider. The default is two. |
| [Test tools](http://localhost:3000/test-tools) | Enter TEST_TOOLS_KEY from .env. Refreshing this page clears the key from React state. |

Payment resets the subscription quota to ten credits. The separate monthly delivery limit stays at ten across all services, including renewals. See [billing rules](docs/design.md#billing).

The shared dashboard displays contact details publicly for evaluation. **Use fictional data only.** Never publish .env or the test key. Share the deployed test key privately with the evaluator. The webhook secret stays on the server.

Stop the app and database with Ctrl+C. Restart with the same two commands, skipping npm ci. In PowerShell, use npm.cmd if script execution is restricted.

## Verify the application

Keep PostgreSQL running and stop the development server before building.

```sh
npm run build
npm test
npm start
```

The tests start the built application on a temporary port. They create and remove a unique schema in local PostgreSQL. The database user needs schema creation rights. The test runner refuses remote database URLs. Set TEST_DATABASE_URL to a separate local PostgreSQL URL if needed. GitHub Actions runs the build and API tests on push and pull requests.

The suite covers malformed service types, duplicates, all three rotations, a simulated UTC rollover, 60 concurrent mixed-service submissions, a mid-month renewal, payment replay, history pagination and notification recovery.

For the optional browser check, install Google Chrome and run the following in PowerShell after building.

```powershell
$env:BROWSER_TEST="1"
npm test
```

On macOS or Linux use `BROWSER_TEST=1 npm test`. This adds a mobile viewport check, a two-tab delivery check and payment control tests.

## Five-minute review

1. Open the dashboard and enquiry form in separate tabs. Send Service 1 using 9000000001. On a fresh database, Providers 1, 2 and 3 receive it within a polling interval.
2. Repeat the request. Expect a duplicate warning. Switch to Service 2 with the same number. Providers 5, 6 and 7 can now receive it.
3. Unlock the tools. Select Service 3, enable notification failure and generate one lead. Check the three assignments, then resend the unsent notifications. Lead counts stay unchanged.
4. Disable Provider 5 and generate a Service 2 lead. Check the recorded reason, re-enable Provider 5 and retry the pending row.
5. Generate 20 Service 1 leads at once. The remaining quota of Provider 1 limits assignments. On a completely fresh database the split is 10 assigned and 10 pending. Earlier tests consume quota.
6. Create a payment for Provider 1. Try an invalid signature, then Duplicate. The first valid callback restores ten subscription credits and the replay is ignored. Retry a pending lead. If Provider 1 has already received ten leads this UTC month, it stays pending until the next month. Use a separate payment to test failure. Pending payments are grouped by provider and shown ten at a time.

## Design and deployment

- [Schema and business rules](docs/design.md)
- [API reference](docs/api.md)
- [Database setup, GitHub and deployment](docs/deployment.md)
- [SQL schema and seed data](db/schema.sql)

The project uses the Next.js Pages Router, React, the pg driver and parameterized SQL. The HTTP layer is in pages/api. Allocation, reporting, payments and transaction handling are separate modules in lib. Notification delivery and payment gateway callbacks are simulated.
