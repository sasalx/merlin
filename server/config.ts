import { resolve } from "node:path";

export interface ServerConfig {
  host: string;
  port: number;
  dataDir: string;
  clientDir: string;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const portInput = env.PORT ?? "9889";
  const port = Number(portInput);

  if (
    !/^\d+$/.test(portInput) ||
    !Number.isSafeInteger(port) ||
    port < 1 ||
    port > 65535
  ) {
    throw new Error("PORT must be an integer from 1 to 65535.");
  }

  if (env.DATA_DIR !== undefined && !env.DATA_DIR.trim()) {
    throw new Error("DATA_DIR must not be empty.");
  }

  const host = env.HOST ?? "127.0.0.1";

  if (!host.trim()) {
    throw new Error("HOST must not be empty.");
  }
  return {
    host,
    port,
    dataDir: resolve(env.DATA_DIR ?? "data"),
    clientDir: resolve("dist/client"),
  };
}
