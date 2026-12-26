import { Type } from "typebox";

import { detectBackgroundImageType, encodeBackgroundImage } from "./image.ts";
import type { createBackgroundStore } from "./store.ts";
import type { ServerApp } from "#server/http/types";
import {
  BackgroundIdSchema,
  backgroundImageTypes,
  backgroundsApiPath,
  BackgroundUploadResponseSchema,
  maximumBackgroundUploadBytes,
} from "#shared/backgrounds";

export function registerBackgroundRoutes(
  app: ServerApp,
  backgrounds: Awaited<ReturnType<typeof createBackgroundStore>>,
): void {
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

          const id = await backgrounds.storeBackground(image);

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
      const image = await backgrounds.openBackground(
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
}
