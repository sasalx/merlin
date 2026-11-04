import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import Fastify from "fastify";

import {
  ConfigurationResponseSchema,
  SaveConfigurationSchema,
  tabPagePath,
} from "../shared/configuration.ts";
import type { ServerConfig } from "./config.ts";
import {
  ConfigurationConflictError,
  ConfigurationUnavailableError,
  createConfigurationStore,
} from "./configuration.ts";
import { loadStaticAssets } from "./static.ts";

const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'none'",
].join("; ");

export async function createApp(config: ServerConfig) {
  const assets = await loadStaticAssets(config.clientDir);
  const configurationStore = await createConfigurationStore(config.dataDir);
  const authority = new URL(config.publicOrigin).host;
  const app = Fastify({
    logger: false,
    trustProxy: false,
    bodyLimit: 16 * 1024,
    requestTimeout: 10000,
    connectionTimeout: 10000,
    keepAliveTimeout: 5000,
    ajv: {
      customOptions: {
        coerceTypes: false,
        removeAdditional: false,
        useDefaults: false,
      },
    },
  }).withTypeProvider<TypeBoxTypeProvider>();

  app.addHook("onRequest", async (request, reply) => {
    reply.headers({
      "content-security-policy": contentSecurityPolicy,
      "x-content-type-options": "nosniff",
      "x-frame-options": "DENY",
      "referrer-policy": "no-referrer",
      "permissions-policy": "camera=(), microphone=(), geolocation=()",
      "cross-origin-resource-policy": "same-origin",
      "cache-control": "no-store",
    });
    // Compare the actual Host; untrusted forwarded headers never grant access.
    if (
      request.headers.host !== authority ||
      (request.headers.origin !== undefined &&
        request.headers.origin !== config.publicOrigin) ||
      (["POST", "PUT", "PATCH", "DELETE"].includes(request.method) &&
        request.headers.origin !== config.publicOrigin) ||
      request.headers["sec-fetch-site"] === "cross-site"
    ) {
      return reply.code(403).send({ error: "Forbidden request origin." });
    }
  });

  app.get(
    "/api/health",
    {
      schema: {
        response: {
          200: {
            type: "object",
            required: ["status"],
            additionalProperties: false,
            properties: { status: { type: "string", const: "ok" } },
          },
        },
      },
    },
    async () => ({ status: "ok" as const }),
  );

  app.get(
    "/api/configuration",
    { schema: { response: { 200: ConfigurationResponseSchema } } },
    async () => configurationStore.load(),
  );

  app.put(
    "/api/configuration",
    {
      schema: {
        body: SaveConfigurationSchema,
        response: { 200: ConfigurationResponseSchema },
      },
    },
    async (request) => configurationStore.save(request.body),
  );

  app.get("/*", async (request, reply) => {
    const pathname = request.url.split("?", 1)[0] ?? "";
    let asset = assets.get(pathname);

    if (!asset && /^\/[^/]+$/.test(pathname)) {
      const current = await configurationStore.load();

      if (
        current.configuration.tabs.some(
          (tab) => tabPagePath(tab.name) === pathname,
        )
      ) {
        asset = assets.get("/");
      }
    }
    if (!asset) {
      return reply.code(404).send({ error: "Not found." });
    }
    return reply
      .type(asset.contentType)
      .header("cache-control", asset.cacheControl)
      .send(asset.body);
  });

  app.setNotFoundHandler(async (_request, reply) =>
    reply.code(404).send({ error: "Not found." }),
  );
  app.setErrorHandler(async (error, _request, reply) => {
    if (
      error instanceof ConfigurationConflictError ||
      error instanceof ConfigurationUnavailableError
    ) {
      return reply.code(error.statusCode).send({ error: error.message });
    }

    const status =
      error instanceof Error &&
      "statusCode" in error &&
      typeof error.statusCode === "number" &&
      error.statusCode >= 400 &&
      error.statusCode < 500
        ? error.statusCode
        : 500;

    return reply.code(status).send({
      error: status === 500 ? "Internal server error." : "Invalid request.",
    });
  });
  return app;
}
