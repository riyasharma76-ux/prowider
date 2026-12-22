# Publishing the demo

Use a Node.js web service and a persistent PostgreSQL database. Static hosting cannot run the API routes. Use a dedicated demo database with fictional records.

## 1. Prepare GitHub

Extract the ZIP and open the project folder containing package.json. Create an empty GitHub repository named prowider. Use the contents of the extracted prowider folder as the repository root. Keep Start Prowider.cmd alongside package.json. If using Git, run these commands with your own repository URL.

```sh
git init -b main
git add .
git status --short
git commit -m "Build Prowider enquiry routing and subscription demo"
git remote add origin https://github.com/YOUR-USERNAME/prowider.git
git push -u origin main
```

Before committing, verify .env, .pgdata, node_modules and .next are absent from the staged files. Keep .env.example and package-lock.json. If uploading through the browser, include hidden files such as .gitignore and the .github workflow. Ensure the evaluator can access the repository.

## 2. Configure PostgreSQL and secrets

Create a PostgreSQL database with a managed host. Use a connection string supplied by the host, retaining its required TLS settings. Allow the application role to create tables and indexes in the selected database. Keep the database near the app.

| Server environment variable | Value |
| --- | --- |
| DATABASE_URL | PostgreSQL connection string for this environment |
| TEST_TOOLS_KEY | A random private key shared only with the evaluator |
| WEBHOOK_SECRET | A separate random signing secret, kept server-side |

Run this command twice and use one output per key. The app requires at least 24 characters for each key. Never add NEXT_PUBLIC_ to these names.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

For an existing external database during local development, copy .env.example to .env in a fresh checkout, populate the three variables and run `npm ci`, `npm run setup`, then `npm run dev`. Skip the local database helper in this configuration. The setup script reads .env or injected environment variables.

## 3. Deploy a Node web service

For example, connect the GitHub repository to a Railway web service with PostgreSQL in the same project. Set the service's DATABASE_URL from the database connection variable and enter the two keys in the web service environment. Use the repository root and Node.js 24.

| Setting | Command or value |
| --- | --- |
| Build | `npm ci && npm run build` |
| Pre-deploy | `npm run setup` |
| Start | `npm start` |
| Health check | `/api/dashboard` |

If there is no pre-deploy hook, use `npm run setup && npm start` as the start command for a single instance. The schema script is safe to rerun on this version. Next.js reads the host's PORT. Enable a public HTTPS domain for the web service. Keep PostgreSQL private where possible. Do not run the local database helper in the cloud.

For a serverless Next.js deployment, configure the same variables, initialize the database once using db/schema.sql in the database SQL console, and use a pooled runtime URL appropriate for that host. Ensure the pool supports transactions.

## 4. Check before sending

- Open the HTTPS domain in a private window. Verify the home route opens the enquiry form and the dashboard lists all eight after selecting **Show all providers**.
- Follow the README review using fictional data. Restart the web service and verify the same leads remain.
- Confirm a wrong tools key is rejected. Share only TEST_TOOLS_KEY privately. Do not publish it in the repository or demo links.
- Send the live URL and repository URL together. Keep hosting active during evaluation and check any free-tier sleep or expiry limits.
- This demo exposes the shared dashboard by design. Add authentication, provider-level access controls, abuse prevention and an actual email adapter before collecting real personal data.
