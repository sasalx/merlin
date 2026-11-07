import { type Static, Type } from "typebox";
import { Value } from "typebox/value";

const titleSchema = Type.String({
  minLength: 1,
  maxLength: 16,
  pattern: "^(?=.*\\S)[^\\x00-\\x1f\\x7f]+$",
});

export const LegacyConfigurationSchema = Type.Object(
  { version: Type.Literal(1), title: titleSchema },
  { additionalProperties: false },
);

export const gridColumns = 12;
export const maximumGridRows = 64;

const GridLayoutSchema = Type.Array(
  Type.Object(
    {
      id: Type.String({ pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$" }),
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
    id: Type.String({ pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$" }),
    type: Type.Literal("search"),
    layout: WidgetLayoutSchema,
    showTitle: Type.Optional(Type.Boolean()),
    showButton: Type.Optional(Type.Boolean()),
    autofocus: Type.Optional(Type.Boolean()),
    focusShortcut: Type.Optional(Type.Boolean()),
    title: titleSchema,
    engine: Type.Union([
      Type.Literal("duckduckgo"),
      Type.Literal("google"),
      Type.Literal("bing"),
    ]),
    placeholder: Type.String({
      minLength: 1,
      maxLength: 24,
      pattern: "^[^\\x00-\\x1f\\x7f]+$",
    }),
  },
  { additionalProperties: false },
);
export type SearchWidget = Static<typeof SearchWidgetSchema>;

export const TabSchema = Type.Object(
  {
    id: Type.String({ pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$" }),
    name: titleSchema,
    widgets: Type.Optional(Type.Array(SearchWidgetSchema, { maxItems: 64 })),
  },
  { additionalProperties: false },
);

export const ConfigurationSchema = Type.Object(
  {
    version: Type.Literal(2),
    title: titleSchema,
    tabs: Type.Array(TabSchema, { minItems: 1, maxItems: 32 }),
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
    isValidGridLayout([{ id: value.id, ...value.layout }])
  );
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

export function isConfiguration(value: unknown): value is Configuration {
  return (
    Value.Check(ConfigurationSchema, value) &&
    new Set(value.tabs.map((tab) => tab.id)).size === value.tabs.length &&
    new Set(value.tabs.map((tab) => tabPagePath(tab.name))).size ===
      value.tabs.length &&
    value.tabs.every(
      (tab) => !["/", "/api", "/assets"].includes(tabPagePath(tab.name)),
    ) &&
    value.tabs.every((tab) =>
      isValidGridLayout(
        (tab.widgets ?? []).map((widget) => ({
          id: widget.id,
          ...widget.layout,
        })),
      ),
    )
  );
}

export const RevisionSchema = Type.String({ pattern: "^[a-f0-9]{64}$" });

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
