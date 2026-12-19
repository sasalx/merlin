import type { TypeBoxTypeProvider } from "@fastify/type-provider-typebox";
import Fastify from "fastify";
import { Type } from "typebox";

import {
  BackgroundIdSchema,
  backgroundImageTypes,
  backgroundsApiPath,
  BackgroundUploadResponseSchema,
  maximumBackgroundUploadBytes,
} from "../shared/backgrounds.ts";
import {
  ConfigurationResponseSchema,
  getConfiguredFeeds,
  maximumSaveConfigurationBytes,
  SaveConfigurationSchema,
  tabPagePath,
} from "../shared/configuration.ts";
import { FeedSnapshotSchema } from "../shared/feeds.ts";
import { fetchAutocompleteSuggestions } from "./autocomplete.ts";
import {
  detectBackgroundImageType,
  encodeBackgroundImage,
} from "./backgroundImage.ts";
import type { ServerConfig } from "./config.ts";
import {
  ConfigurationConflictError,
  ConfigurationUnavailableError,
  createConfigurationStore,
} from "./configuration.ts";
import { ConfigurationSizeError } from "./configurationFiles.ts";
import { createFeedService } from "./feeds.ts";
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
  "form-action http: https:",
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
    synchronizeFeeds,
  );

  app.put(
    "/api/configuration",
    {
      bodyLimit: maximumSaveConfigurationBytes,
      schema: {
        body: SaveConfigurationSchema,
        response: { 200: ConfigurationResponseSchema },
      },
    },
    async (request) => {
      const current = await configurationStore.save(request.body);

      feeds.configureFeeds(getConfiguredFeeds(current.configuration));
      return current;
    },
  );

  app.register(async (uploads) => {
    const binaryMime = "application/octet-stream";
    let uploadActive = false;
    let receivingUpload: string | undefined;

    function releaseUnprocessedUpload(request: { id: string }): void {
      if (receivingUpload === request.id) {
        receivingUpload = undefined;
        uploadActive = false;
      }
    }

    uploads.addContentTypeParser(
      [...backgroundImageTypes, binaryMime],
      { parseAs: "buffer", bodyLimit: maximumBackgroundUploadBytes },
      (_request, body, done) => done(null, body),
    );
    uploads.post<{ Body: Buffer }>(
      backgroundsApiPath,
      {
        bodyLimit: maximumBackgroundUploadBytes,
        onRequest: async (request, reply) => {
          if (uploadActive) {
            return reply
              .code(429)
              .send({ error: "A background upload is in progress." });
          }
          receivingUpload = request.id;
          uploadActive = true;
        },
        onRequestAbort: async (request) => releaseUnprocessedUpload(request),
        onResponse: async (request) => releaseUnprocessedUpload(request),
        schema: { response: { 201: BackgroundUploadResponseSchema } },
      },
      async (request, reply) => {
        receivingUpload = undefined;
        try {
          const declared = request.headers["content-type"]
            ?.split(";", 1)[0]
            ?.trim()
            .toLowerCase();
          const detected = Buffer.isBuffer(request.body)
            ? detectBackgroundImageType(request.body)
            : null;

          if (!detected || (declared !== binaryMime && declared !== detected)) {
            return reply
              .code(415)
              .send({ error: "Choose a JPEG, PNG, or WebP image." });
          }

          const image = await encodeBackgroundImage(
            request.body,
            detected.slice("image/".length),
          );

          if (!image) {
            return reply.code(422).send({
              error: "The image is malformed, animated, or too large.",
            });
          }

          const id =
            await configurationStore.backgrounds.storeBackground(image);

          return reply.code(201).send({ id });
        } finally {
          uploadActive = false;
        }
      },
    );
  });

  app.get(
    `${backgroundsApiPath}/:backgroundId`,
    {
      schema: { params: Type.Object({ backgroundId: BackgroundIdSchema }) },
    },
    async (request, reply) => {
      const image = await configurationStore.backgrounds.openBackground(
        request.params.backgroundId,
      );

      if (!image) {
        return reply.code(404).send({ error: "Background not found." });
      }
      return reply
        .type("image/webp")
        .header("content-length", image.size)
        .header("cache-control", "private, max-age=3600, immutable")
        .send(image.handle.createReadStream());
    },
  );

  app.get(
    "/api/feeds/:feedId",
    {
      schema: {
        params: Type.Object({
          feedId: Type.String({ minLength: 1, maxLength: 64 }),
        }),
        response: {
          200: FeedSnapshotSchema,
          404: Type.Object({ error: Type.String() }),
        },
      },
    },
    async (request, reply) => {
      await synchronizeFeeds();

      const snapshot = feeds.getFeedSnapshot(request.params.feedId);

      return (
        snapshot ?? reply.code(404).send({ error: "Feed is not configured." })
      );
    },
  );

  let activeAutocompleteRequests = 0;

  app.post(
    "/api/autocomplete",
    {
      schema: {
        body: Type.Object(
          {
            widgetId: Type.String({ minLength: 1, maxLength: 64 }),
            engineId: Type.String({ minLength: 1, maxLength: 32 }),
            query: Type.String({ minLength: 1, maxLength: 120 }),
          },
          { additionalProperties: false },
        ),
        response: {
          "4xx": Type.Object({ error: Type.String() }),
          "5xx": Type.Object({ error: Type.String() }),
          200: Type.Object(
            {
              suggestions: Type.Array(Type.String({ maxLength: 256 }), {
                maxItems: 5,
              }),
            },
            { additionalProperties: false },
          ),
        },
      },
    },
    async (request, reply) => {
      if (
        !request.body.query.trim() ||
        request.body.query.trim().startsWith("!!")
      ) {
        return reply.code(400).send({ error: "Invalid autocomplete query." });
      }

      const current = await configurationStore.load();
      const widget = current.configuration.tabs
        .flatMap((tab) => tab.widgets ?? [])
        .find(
          (entry) =>
            entry.id === request.body.widgetId && entry.type === "search",
        );
      const engine =
        widget?.type === "search"
          ? widget.engines.find((entry) => entry.id === request.body.engineId)
          : undefined;

      if (!engine?.suggestionUrlTemplate) {
        return reply
          .code(404)
          .send({ error: "Autocomplete is not configured." });
      }
      if (activeAutocompleteRequests >= 4) {
        return reply.code(503).send({ error: "Autocomplete is busy." });
      }

      const cancellation = new AbortController();
      const cancelRequest = () => cancellation.abort();

      reply.raw.on("close", cancelRequest);
      activeAutocompleteRequests++;
      try {
        const url = new URL(
          engine.suggestionUrlTemplate.replace(
            "{query}",
            encodeURIComponent(request.body.query.trim()),
          ),
        );
        const suggestions = await fetchAutocompleteSuggestions(
          url,
          AbortSignal.any([cancellation.signal, AbortSignal.timeout(2500)]),
        );

        return { suggestions };
      } catch {
        return reply.code(502).send({ error: "Autocomplete is unavailable." });
      } finally {
        activeAutocompleteRequests--;
        reply.raw.off("close", cancelRequest);
      }
    },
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
