import { type Static, Type } from "typebox";
import { Value } from "typebox/value";

import { BackgroundIdSchema } from "./backgrounds.ts";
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
import { ThemeSchema } from "./theme.ts";

const titleSchema = Type.String({
  minLength: 1,
  maxLength: 16,
  pattern: displayNamePattern,
});

export const maximumConfigurationFileBytes = 256 * 1024;
export const maximumConfigurationBytes = 1024 * 1024;
export const maximumSaveConfigurationBytes = 4 * maximumConfigurationBytes;
export const maximumTabs = 32;
export const gridColumns = 12;
export const maximumGridRows = 192;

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

const TransparencySchema = Type.Integer({ minimum: 0, maximum: 100 });

export const SearchWidgetSchema = Type.Object(
  {
    id: Type.String({ pattern: identifierPattern }),
    type: Type.Literal("search"),
    layout: WidgetLayoutSchema,
    transparency: Type.Optional(TransparencySchema),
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

const rssWidgetProperties = {
  id: Type.String({ pattern: identifierPattern }),
  type: Type.Literal("rss"),
  layout: WidgetLayoutSchema,
  transparency: Type.Optional(TransparencySchema),
  title: titleSchema,
  showTitle: Type.Boolean(),
  showSource: Type.Boolean(),
  showTimestamp: Type.Boolean(),
  showExcerpt: Type.Boolean(),
};

export const maximumFeedSources = 32;

const RssSourceSchema = Type.Object(
  {
    ...FeedSourceSchema.properties,
    label: Type.Optional(
      Type.String({ minLength: 1, maxLength: 32, pattern: displayNamePattern }),
    ),
    itemLimit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100 })),
  },
  { additionalProperties: false },
);

const RssColumnSchema = Type.Object(
  {
    sourceIds: Type.Array(Type.String({ pattern: identifierPattern }), {
      minItems: 1,
      maxItems: maximumFeedSources,
    }),
    itemLimit: Type.Integer({ minimum: 1, maximum: 100 }),
  },
  { additionalProperties: false },
);

const RssWidgetSchema = Type.Object(
  {
    ...rssWidgetProperties,
    sources: Type.Array(RssSourceSchema, {
      minItems: 1,
      maxItems: maximumFeedSources,
    }),
    columns: Type.Array(RssColumnSchema, {
      minItems: 1,
      maxItems: maximumFeedSources,
    }),
  },
  { additionalProperties: false },
);

export type RssWidget = Static<typeof RssWidgetSchema>;
export type RssColumn = Static<typeof RssColumnSchema>;
export type RssSource = Static<typeof RssSourceSchema>;
export const WidgetSchema = Type.Union([SearchWidgetSchema, RssWidgetSchema]);
export type Widget = SearchWidget | RssWidget;

export const TabSchema = Type.Object(
  {
    id: Type.String({ pattern: identifierPattern }),
    name: titleSchema,
    backgroundId: Type.Optional(BackgroundIdSchema),
    widgets: Type.Optional(Type.Array(WidgetSchema, { maxItems: 64 })),
  },
  { additionalProperties: false },
);

export const ConfigurationSchema = Type.Object(
  {
    version: Type.Literal(2),
    title: titleSchema,
    theme: Type.Optional(ThemeSchema),
    widgetTransparency: Type.Optional(TransparencySchema),
    tabs: Type.Array(TabSchema, { minItems: 1, maxItems: maximumTabs }),
    feeds: Type.Optional(
      Type.Array(FeedSourceSchema, { maxItems: maximumFeedSources }),
    ),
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
  if (!Value.Check(RssWidgetSchema, value)) {
    return isSearchWidget(value);
  }

  const { sources, columns } = value;
  const sourceIds = new Set(sources.map((source) => source.id));
  const assignedIds = columns.flatMap((column) => column.sourceIds);

  return (
    sources.every((source) => isValidFeedUrl(source.url)) &&
    sourceIds.size === sources.length &&
    assignedIds.length === sourceIds.size &&
    new Set(assignedIds).size === sourceIds.size &&
    assignedIds.every((id) => sourceIds.has(id)) &&
    isValidGridLayout([{ id: value.id, ...value.layout }])
  );
}

export function getConfiguredFeeds(configuration: Configuration) {
  return [
    ...(configuration.feeds ?? []),
    ...configuration.tabs.flatMap((tab) =>
      (tab.widgets ?? []).flatMap((widget) =>
        widget.type === "rss" ? widget.sources : [],
      ),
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
  if (!Value.Check(ConfigurationSchema, value)) {
    return false;
  }

  const feeds = getConfiguredFeeds(value);

  return (
    feeds.length <= maximumFeedSources &&
    feeds.every((feed) => isValidFeedUrl(feed.url)) &&
    new Set(feeds.map((feed) => feed.id)).size === feeds.length &&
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
