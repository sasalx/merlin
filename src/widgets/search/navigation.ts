import type { SearchWidget } from "~shared/configuration";

const searchEndpoints = {
  duckduckgo: "https://duckduckgo.com/",
  google: "https://www.google.com/search",
  bing: "https://www.bing.com/search",
} as const;

export function buildSearchUrl(
  query: string,
  engine: SearchWidget["engine"],
): string | undefined {
  const trimmedQuery = query.trim();

  if (
    !trimmedQuery ||
    trimmedQuery.length > 2048 ||
    !Object.hasOwn(searchEndpoints, engine)
  ) {
    return undefined;
  }

  const destination = new URL(searchEndpoints[engine]);

  destination.searchParams.set("q", trimmedQuery);
  return destination.href;
}
