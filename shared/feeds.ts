import { type Static, Type } from "typebox";
import { Value } from "typebox/value";

import { identifierPattern } from "./regex.ts";

export const FeedSourceSchema = Type.Object(
  {
    id: Type.String({ pattern: identifierPattern }),
    url: Type.String({ minLength: 1, maxLength: 120 }),
    refreshMinutes: Type.Integer({ minimum: 5, maximum: 1440 }),
  },
  { additionalProperties: false },
);

export type FeedSource = Static<typeof FeedSourceSchema>;

export function isValidFeedUrl(value: string): boolean {
  try {
    const url = new URL(value);

    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      url.href.length <= 120
    );
  } catch {
    return false;
  }
}

export const FeedSnapshotSchema = Type.Object({
  status: Type.Union([
    Type.Literal("loading"),
    Type.Literal("ready"),
    Type.Literal("stale"),
    Type.Literal("error"),
  ]),
  title: Type.String({ maxLength: 256 }),
  items: Type.Array(
    Type.Object({
      id: Type.String({ maxLength: 64 }),
      title: Type.String({ maxLength: 256 }),
      url: Type.String({ maxLength: 120 }),
      publishedAt: Type.Union([Type.String(), Type.Null()]),
      excerpt: Type.String({ maxLength: 1000 }),
      points: Type.Optional(
        Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
      ),
      commentCount: Type.Optional(
        Type.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
      ),
      discussionUrl: Type.Optional(Type.String({ maxLength: 120 })),
    }),
    { maxItems: 100 },
  ),
  updatedAt: Type.Union([Type.String(), Type.Null()]),
  error: Type.Union([Type.String(), Type.Null()]),
});

export type FeedSnapshot = Static<typeof FeedSnapshotSchema>;
export type FeedItem = FeedSnapshot["items"][number];

export function isValidFeedSnapshot(value: unknown): value is FeedSnapshot {
  return (
    Value.Check(FeedSnapshotSchema, value) &&
    (value.updatedAt === null ||
      Number.isFinite(Date.parse(value.updatedAt))) &&
    value.items.every(
      (item) =>
        isValidArticleUrl(item.url) &&
        (item.discussionUrl === undefined ||
          isValidArticleUrl(item.discussionUrl)) &&
        (item.publishedAt === null ||
          Number.isFinite(Date.parse(item.publishedAt))),
    )
  );
}

function isValidArticleUrl(value: string): boolean {
  try {
    const url = new URL(value);

    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}
