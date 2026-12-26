import { Type } from "typebox";

import type { createFeedService } from "./service.ts";
import type { ServerApp } from "#server/http/types";
import { FeedSnapshotSchema } from "#shared/feeds";

export function registerFeedRoutes(
  app: ServerApp,
  feeds: ReturnType<typeof createFeedService>,
  synchronizeFeeds: () => Promise<unknown>,
): void {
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
}
