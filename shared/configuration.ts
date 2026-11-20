import { type Static, Type } from "typebox";
import { Value } from "typebox/value";

import { FeedSourceSchema, isValidFeedUrl } from "./feeds.ts";
import {
  displayNamePattern,
  engineIdPattern,
  identifierPattern,
  plainTextPattern,
  revisionPattern,
} from "./regex.ts";
import {
  isSearchBangConfiguration,
  isSearchEngineConfiguration,
  SearchBangsSchema,
  SearchEnginesSchema,
} from "./search.ts";

const titleSchema = Type.String({
  minLength: 1,
  maxLength: 16,
  pattern: displayNamePattern,
});

export const gridColumns = 12;
export const maximumGridRows = 64;

const GridLayoutSchema = Type.Array(
  Type.Object(
    {
      id: Type.String({ pattern: identifierPattern }),
      x: Type.Integer({ minimum: 0, maximum: gridColumns - 1 }),
      y: Type.Integer({ minimum: 0, maximum: maximumGridRows - 1 }),
      w: Type.Integer({ minimum: 1, maximum: gridColumns }),
      h: Type.Integer({ minimum: 1, maximum: maximumGridRows }),
    },
    { additionalProperties: false },
  ),
  { maxItems: 64 },
);

const WidgetLayoutSchema = Type.Object(
  {
    x: Type.Integer({ minimum: 0, maximum: gridColumns - 1 }),
    y: Type.Integer({ minimum: 0, maximum: maximumGridRows - 1 }),
    w: Type.Integer({ minimum: 1, maximum: gridColumns }),
    h: Type.Integer({ minimum: 1, maximum: maximumGridRows }),
  },
  { additionalProperties: false },
);

export const SearchWidgetSchema = Type.Object(
  {
    id: Type.String({ pattern: identifierPattern }),
    type: Type.Literal("search"),
    layout: WidgetLayoutSchema,
    showTitle: Type.Optional(Type.Boolean()),
    showButton: Type.Optional(Type.Boolean()),
    autofocus: Type.Optional(Type.Boolean()),
    focusShortcut: Type.Optional(Type.Boolean()),
    title: titleSchema,
    engine: Type.String({ pattern: engineIdPattern }),
    engines: SearchEnginesSchema,
    bangs: SearchBangsSchema,
    placeholder: Type.String({
      minLength: 1,
      maxLength: 24,
      pattern: plainTextPattern,
    }),
  },
  { additionalProperties: false },
);
export type SearchWidget = Static<typeof SearchWidgetSchema>;

export const RssWidgetSchema = Type.Object(
  {
    id: Type.String({ pattern: identifierPattern }),
    type: Type.Literal("rss"),
    layout: WidgetLayoutSchema,
    title: titleSchema,
    showTitle: Type.Boolean(),
    source: Type.Omit(FeedSourceSchema, ["id"]),
    showSource: Type.Boolean(),
    showTimestamp: Type.Boolean(),
    showExcerpt: Type.Boolean(),
    itemLimit: Type.Integer({ minimum: 1, maximum: 100 }),
  },
  { additionalProperties: false },
);

export type RssWidget = Static<typeof RssWidgetSchema>;
export const WidgetSchema = Type.Union([SearchWidgetSchema, RssWidgetSchema]);
export type Widget = SearchWidget | RssWidget;

export const TabSchema = Type.Object(
  {
    id: Type.String({ pattern: identifierPattern }),
    name: titleSchema,
    widgets: Type.Optional(Type.Array(WidgetSchema, { maxItems: 64 })),
  },
  { additionalProperties: false },
);

export const ConfigurationSchema = Type.Object(
  {
    version: Type.Literal(2),
    title: titleSchema,
    tabs: Type.Array(TabSchema, { minItems: 1, maxItems: 32 }),
    feeds: Type.Optional(Type.Array(FeedSourceSchema, { maxItems: 32 })),
  },
  { additionalProperties: false },
);

export type Configuration = Static<typeof ConfigurationSchema>;
export type GridLayout = Static<typeof GridLayoutSchema>;

export function isValidGridLayout(layout: unknown): layout is GridLayout {
  return (
    Value.Check(GridLayoutSchema, layout) &&
    new Set(layout.map((item) => item.id)).size === layout.length &&
    layout.every(
      (item, index) =>
        item.x + item.w <= gridColumns &&
        item.y + item.h <= maximumGridRows &&
        layout
          .slice(index + 1)
          .every(
            (other) =>
              item.x + item.w <= other.x ||
              other.x + other.w <= item.x ||
              item.y + item.h <= other.y ||
              other.y + other.h <= item.y,
          ),
    )
  );
}

export function isSearchWidget(value: unknown): value is SearchWidget {
  return (
    Value.Check(SearchWidgetSchema, value) &&
    isSearchEngineConfiguration(value.engine, value.engines) &&
    isSearchBangConfiguration(value.bangs) &&
    isValidGridLayout([{ id: value.id, ...value.layout }])
  );
}

export function isValidWidget(value: unknown): value is Widget {
  return (
    isSearchWidget(value) ||
    (Value.Check(RssWidgetSchema, value) &&
      isValidFeedUrl(value.source.url) &&
      isValidGridLayout([{ id: value.id, ...value.layout }]))
  );
}

export function getConfiguredFeeds(configuration: Configuration) {
  return [
    ...(configuration.feeds ?? []),
    ...configuration.tabs.flatMap((tab) =>
      (tab.widgets ?? [])
        .filter((widget): widget is RssWidget => widget.type === "rss")
        .map((widget) => ({ id: widget.id, ...widget.source })),
    ),
  ];
}

export function tabPagePath(name: string): string {
  const slug = name
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");

  return `/${encodeURIComponent(slug)}`;
}

export function isValidConfiguration(value: unknown): value is Configuration {
  return (
    Value.Check(ConfigurationSchema, value) &&
    getConfiguredFeeds(value).length <= 32 &&
    getConfiguredFeeds(value).every((feed) => isValidFeedUrl(feed.url)) &&
    new Set(getConfiguredFeeds(value).map((feed) => feed.id)).size ===
      getConfiguredFeeds(value).length &&
    new Set(value.tabs.map((tab) => tab.id)).size === value.tabs.length &&
    new Set(value.tabs.map((tab) => tabPagePath(tab.name))).size ===
      value.tabs.length &&
    value.tabs.every(
      (tab) => !["/", "/api", "/assets"].includes(tabPagePath(tab.name)),
    ) &&
    value.tabs.every(
      (tab) =>
        (tab.widgets ?? []).every(isValidWidget) &&
        isValidGridLayout(
          (tab.widgets ?? []).map((widget) => ({
            id: widget.id,
            ...widget.layout,
          })),
        ),
    )
  );
}

export const RevisionSchema = Type.String({ pattern: revisionPattern });

export const ConfigurationResponseSchema = Type.Object(
  {
    configuration: ConfigurationSchema,
    warning: Type.Union([Type.String({ maxLength: 200 }), Type.Null()]),
    revision: RevisionSchema,
  },
  { additionalProperties: false },
);

export type ConfigurationResponse = Static<typeof ConfigurationResponseSchema>;

export const SaveConfigurationSchema = Type.Object(
  { configuration: ConfigurationSchema, revision: RevisionSchema },
  { additionalProperties: false },
);

export type SaveConfiguration = Static<typeof SaveConfigurationSchema>;
