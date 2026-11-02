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

export const TabSchema = Type.Object(
  {
    id: Type.String({ pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$" }),
    name: titleSchema,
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
