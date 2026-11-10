import { type Static, Type } from "typebox";
import { Value } from "typebox/value";

import {
  bangPattern,
  displayNamePattern,
  engineIdPattern,
  httpUrlPrefixRegex,
  templateBraceRegex,
  whitespaceOrBackslashRegex,
} from "./regex.ts";

export const SearchEnginesSchema = Type.Array(
  Type.Object(
    {
      id: Type.String({ pattern: engineIdPattern }),
      name: Type.String({
        minLength: 1,
        maxLength: 16,
        pattern: displayNamePattern,
      }),
      urlTemplate: Type.String({ minLength: 1, maxLength: 120 }),
      suggestionUrlTemplate: Type.Optional(
        Type.String({ minLength: 1, maxLength: 120 }),
      ),
    },
    { additionalProperties: false },
  ),
  { minItems: 1, maxItems: 16 },
);
export type SearchEngine = Static<typeof SearchEnginesSchema>[number];

export const defaultSearchEngines: readonly SearchEngine[] = [
  {
    id: "duckduckgo",
    name: "DuckDuckGo",
    urlTemplate: "https://duckduckgo.com/?q={query}&kl=uk-en",
    suggestionUrlTemplate:
      "https://duckduckgo.com/ac/?q={query}&type=list&kl=uk-en",
  },
  {
    id: "google",
    name: "Google",
    urlTemplate: "https://www.google.com/search?q={query}&hl=en&lr=lang_en",
    suggestionUrlTemplate:
      "https://suggestqueries.google.com/complete/search?client=firefox&q={query}&hl=en&gl=gb",
  },
];

export const SearchBangsSchema = Type.Array(
  Type.Object(
    {
      name: Type.String({
        minLength: 1,
        maxLength: 16,
        pattern: displayNamePattern,
      }),
      bang: Type.String({ pattern: bangPattern }),
      urlTemplate: Type.String({ minLength: 1, maxLength: 120 }),
    },
    { additionalProperties: false },
  ),
  { maxItems: 32 },
);
export type SearchBang = Static<typeof SearchBangsSchema>[number];

export const defaultSearchBangs: readonly SearchBang[] = [
  {
    name: "YouTube",
    bang: "!yt",
    urlTemplate: "https://www.youtube.com/results?search_query={query}",
  },
];

export function isSearchBangConfiguration(
  bangs: readonly SearchBang[],
): boolean {
  return (
    Value.Check(SearchBangsSchema, bangs) &&
    new Set(bangs.map((mapping) => mapping.bang.toLowerCase())).size ===
      bangs.length &&
    bangs.every((mapping) => isSearchUrlTemplate(mapping.urlTemplate))
  );
}

export function parseNavigationUrl(value: string): URL | undefined {
  if (
    value.length > 16384 ||
    !httpUrlPrefixRegex.test(value) ||
    whitespaceOrBackslashRegex.test(value) ||
    Array.from(value).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  ) {
    return undefined;
  }
  try {
    const destination = new URL(value);

    return destination.href.length <= 16384 &&
      destination.hostname &&
      !destination.username &&
      !destination.password
      ? destination
      : undefined;
  } catch {
    return undefined;
  }
}

export function isSearchUrlTemplate(template: string): boolean {
  if (
    template.length > 120 ||
    template.split("{query}").length !== 2 ||
    templateBraceRegex.test(template.replace("{query}", ""))
  ) {
    return false;
  }

  const marker = "merlin_query_marker";
  const destination = parseNavigationUrl(template.replace("{query}", marker));

  return Boolean(
    destination &&
    !destination.host.includes(marker) &&
    !destination.hash.includes(marker) &&
    (destination.pathname.includes(marker) ||
      destination.search.includes(marker)),
  );
}

export function isSearchEngineConfiguration(
  defaultEngine: string,
  engines: readonly SearchEngine[],
): boolean {
  if (!Value.Check(SearchEnginesSchema, engines)) {
    return false;
  }

  return (
    engines.some((engine) => engine.id === defaultEngine) &&
    new Set(engines.map((engine) => engine.id)).size === engines.length &&
    new Set(engines.map((engine) => engine.name.trim().toLowerCase())).size ===
      engines.length &&
    engines.every(
      (engine) =>
        isSearchUrlTemplate(engine.urlTemplate) &&
        (engine.suggestionUrlTemplate === undefined ||
          isSearchUrlTemplate(engine.suggestionUrlTemplate)),
    )
  );
}
