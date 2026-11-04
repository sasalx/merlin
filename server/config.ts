import { resolve } from "node:path";

export interface ServerConfig {
  host: string;
  port: number;
  publicOrigin: string;
  dataDir: string;
  clientDir: string;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const input = env.PUBLIC_ORIGIN ?? "http://localhost:3000";
  let url: URL;

  try {
    url = new URL(input);
  } catch {
    throw new Error("PUBLIC_ORIGIN must be an HTTP(S) origin.");
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.origin === "null"
  ) {
    throw new Error(
      "PUBLIC_ORIGIN must be an HTTP(S) origin without credentials, path, query, or fragment.",
    );
  }

  const portInput = env.PORT ?? "3000";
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
    publicOrigin: url.origin,
    dataDir: resolve(env.DATA_DIR ?? "data"),
    clientDir: resolve("dist/client"),
  };
}
