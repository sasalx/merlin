import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import Fastify from "fastify";

import { registerAutocompleteRoutes } from "./autocomplete/routes.ts";
import { registerBackgroundRoutes } from "./backgrounds/routes.ts";
import type { ServerConfig } from "./config.ts";
import { ConfigurationSizeError } from "./configuration/files.ts";
import { registerConfigurationRoutes } from "./configuration/routes.ts";
import {
  ConfigurationConflictError,
  ConfigurationUnavailableError,
  createConfigurationStore,
} from "./configuration/store.ts";
import { registerFeedRoutes } from "./feeds/routes.ts";
import { createFeedService } from "./feeds/service.ts";
import { localRequestOrigin } from "./http/origin.ts";
import { loadStaticAssets, registerStaticRoutes } from "./http/static.ts";
import { getConfiguredFeeds } from "#shared/configuration";

const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action http: https:",
].join("; ");

export async function createApp(config: ServerConfig) {
  const assets = await loadStaticAssets(config.clientDir);
  const configurationStore = await createConfigurationStore(config.dataDir);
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

  const feeds = createFeedService();

  async function synchronizeFeeds() {
    const current = await configurationStore.load();

    feeds.configureFeeds(getConfiguredFeeds(current.configuration));
    return current;
  }

  await synchronizeFeeds();
  await configurationStore.removeExpiredBackgrounds();

  const feedSchedule = setInterval(() => {
    void synchronizeFeeds().catch(() => undefined);
  }, 30000);
  const backgroundCleanup = setInterval(
    () => {
      void configurationStore
        .removeExpiredBackgrounds()
        .catch((error: unknown) => {
          app.log.warn({ err: error }, "Could not remove expired backgrounds.");
        });
    },
    15 * 60 * 1000,
  );

  feedSchedule.unref();
  backgroundCleanup.unref();
  app.addHook("onClose", async () => {
    clearInterval(feedSchedule);
    clearInterval(backgroundCleanup);
    await feeds.close();
  });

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

    const { host, origin } = request.headers;
    const expectedOrigin = localRequestOrigin(host);
    const writeRequest = ["POST", "PUT", "PATCH", "DELETE"].includes(
      request.method,
    );

    if (
      !expectedOrigin ||
      ((origin !== undefined || writeRequest) && origin !== expectedOrigin) ||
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

  registerConfigurationRoutes(app, synchronizeFeeds, async (update) => {
    const current = await configurationStore.save(update);

    feeds.configureFeeds(getConfiguredFeeds(current.configuration));
    return current;
  });
  registerBackgroundRoutes(app, configurationStore.backgrounds);
  registerFeedRoutes(app, feeds, synchronizeFeeds);
  registerAutocompleteRoutes(app, configurationStore.load);
  registerStaticRoutes(app, assets, configurationStore.load);

  app.setNotFoundHandler(async (_request, reply) =>
    reply.code(404).send({ error: "Not found." }),
  );
  app.setErrorHandler(async (error, _request, reply) => {
    if (
      error instanceof ConfigurationConflictError ||
      error instanceof ConfigurationSizeError ||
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
