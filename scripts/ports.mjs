import { createServer } from "node:net";
// Reserve a loopback port briefly to check whether a previous demo is using it.
export function availablePort(preferred) {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", (err) => {
      if (preferred && err.code === "EADDRINUSE") resolve(availablePort(0));
      else reject(err);
    });
    probe.listen(preferred, "127.0.0.1", () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}
