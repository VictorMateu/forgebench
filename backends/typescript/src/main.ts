import { isIP } from "node:net";
import { buildApp } from "./app.js";

async function main(): Promise<void> {
  const host = process.env.HOST ?? "127.0.0.1";
  const port = process.env.PORT ?? "3000";
  if (
    !isIP(host) ||
    host.includes("%") ||
    !/^[0-9]{1,5}$/.test(port) ||
    Number(port) > 65535
  ) {
    throw new Error(
      "HOST must be an IP address and PORT must be between 0 and 65535",
    );
  }
  const app = buildApp();
  const shutdown = () => {
    void app.close().catch(() => {
      console.error("Failed to shut down the server");
      process.exitCode = 1;
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  const address = await app.listen({ host, port: Number(port) });
  console.log("READY " + address);
}

main().catch((error: unknown) => {
  console.error(
    "Failed to start the server:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
});
