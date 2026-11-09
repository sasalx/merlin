import {
  bangQueryPrefixRegex,
  explicitUrlSchemeRegex,
  httpUrlPrefixRegex,
  unsafeUrlSchemeRegex,
} from "~common/regex";
import {
  isSearchBangConfiguration,
  isSearchEngineConfiguration,
  parseNavigationUrl,
  type SearchBang,
  type SearchEngine,
} from "~shared/search";

export function buildSearchUrl(
  query: string,
  defaultEngine: string,
  engines: readonly SearchEngine[],
  bangs: readonly SearchBang[],
): string | undefined {
  const trimmedQuery = query.trim();

  if (
    !trimmedQuery ||
    trimmedQuery.length > 2048 ||
    !isSearchEngineConfiguration(defaultEngine, engines) ||
    !isSearchBangConfiguration(bangs)
  ) {
    return undefined;
  }
  if (httpUrlPrefixRegex.test(trimmedQuery)) {
    return parseNavigationUrl(trimmedQuery)?.href;
  }
  if (
    unsafeUrlSchemeRegex.test(trimmedQuery) ||
    explicitUrlSchemeRegex.test(trimmedQuery)
  ) {
    return undefined;
  }

  const bangMatch = bangQueryPrefixRegex.exec(trimmedQuery);
  const bangMapping = bangMatch
    ? bangs.find(
        (mapping) => mapping.bang.toLowerCase() === bangMatch[1]?.toLowerCase(),
      )
    : undefined;
  const searchTarget =
    bangMapping ?? engines.find((engine) => engine.id === defaultEngine);
  const searchQuery = bangMapping
    ? trimmedQuery.slice(bangMatch![0].length).trim()
    : trimmedQuery;

  if (!searchTarget || !searchQuery) {
    return undefined;
  }
  try {
    return parseNavigationUrl(
      searchTarget.urlTemplate.replace(
        "{query}",
        encodeURIComponent(searchQuery),
      ),
    )?.href;
  } catch {
    return undefined;
  }
}
