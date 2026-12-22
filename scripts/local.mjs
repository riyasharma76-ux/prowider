import { availablePort } from "./ports.mjs";
import EmbeddedPostgres from "embedded-postgres";
import { resolve } from "node:path";
import { existsSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
const secret = () => randomBytes(32).toString("hex");
if (!existsSync(".env")) {
  if (existsSync(".pgdata/PG_VERSION"))
    throw Error("Restore the original .env for this database before starting.");
  const port = await availablePort(55439);
  writeFileSync(
    ".env",
    `DATABASE_URL=postgresql://postgres:${secret()}@127.0.0.1:${port}/postgres
TEST_TOOLS_KEY=${secret()}
WEBHOOK_SECRET=${secret()}
`,
  );
}
process.loadEnvFile(".env");
const url = new URL(process.env.DATABASE_URL);
if (
  url.hostname !== "127.0.0.1" ||
  !url.port ||
  url.username !== "postgres" ||
  url.pathname !== "/postgres"
)
  throw Error("Use npm run setup for an external database");
const port = Number(url.port);
if ((await availablePort(port)) !== port)
  throw Error(
    "PostgreSQL port " +
      port +
      " is already in use. If npm run local is running, leave it open and use npm run dev in another terminal. Otherwise stop the earlier demo first.",
  );
const pg = new EmbeddedPostgres({
  databaseDir: resolve(".pgdata"),
  user: "postgres",
  password: url.password,
  port,
  postgresFlags: ["-h", "127.0.0.1"],
  persistent: true,
});
if (!existsSync(".pgdata/PG_VERSION")) await pg.initialise();
await pg.start();
await import("./setup.mjs");
console.log("Keep this terminal open. Find your TEST_TOOLS_KEY in .env.");
process.on("SIGINT", async () => {
  await pg.stop();
  process.exit(0);
});
