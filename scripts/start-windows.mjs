import { createServer } from "node:http";
import { execFile } from "node:child_process";
import next from "next";

import { availablePort } from "./ports.mjs";
const port = await availablePort(3000);
const origin = "http://127.0.0.1:" + port;

function openBrowser() {
  console.log("Prowider is ready at " + origin + "/request-service");
  if (!process.argv.includes("--no-open")) {
    execFile(
      "rundll32.exe",
      ["url.dll,FileProtocolHandler", origin + "/request-service"],
      (error) => {
        if (error) console.log("Open the address above in your browser.");
      },
    );
  }
}
async function ready() {
  const response = await fetch(origin + "/api/dashboard", {
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw Error("Dashboard HTTP " + response.status);
  const providers = await response.json();
  if (providers.length !== 8 || providers[0]?.name !== "Provider 1")
    throw Error("Unexpected dashboard response");
  const form = await fetch(origin + "/request-service");
  if (!form.ok || !(await form.text()).includes("Submit enquiry"))
    throw Error("Enquiry form failed to load");
  console.log("Verified enquiry form and all eight providers.");
}
async function start() {
  console.log("Starting PostgreSQL...");
  await import("./local.mjs");
  console.log("Starting Next.js...");
  const app = next({ dev: true, webpack: true, hostname: "127.0.0.1", port });
  await app.prepare();
  const server = createServer(app.getRequestHandler());
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  await ready();
  console.log("Keep this window open. Press Ctrl+C to stop.");
  openBrowser();
}
start().catch((error) => {
  console.error(
    "Startup failed:",
    error?.message ||
      "PostgreSQL failed to start. Check free space and the messages above.",
  );
  if (error?.cause) console.error(error.cause.message);
  process.exit(1);
});
