import { constants } from "node:fs";
import { access, mkdir } from "node:fs/promises";

import { createApp } from "./app.ts";
import { readConfig } from "./config.ts";

try {
  const config = readConfig();

  await mkdir(config.dataDir, { recursive: true, mode: 0o700 });
  await access(config.dataDir, constants.R_OK | constants.W_OK);

  const app = await createApp(config);

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void app.close().catch(() => {
        process.exitCode = 1;
      });
    });
  }

  const address = await app.listen({ host: config.host, port: config.port });

  console.info(`Homepage listening at ${address}`);
} catch (error) {
  console.error(
    "Homepage startup failed:",
    error instanceof Error ? error.message : "Unknown startup error.",
  );
  process.exitCode = 1;
}
