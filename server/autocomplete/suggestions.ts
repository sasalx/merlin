import { fetchPublicResource } from "#server/http/publicHttp";

export function parseAutocompleteSuggestions(value: unknown): string[] {
  if (!Array.isArray(value)) {
    throw new Error("Invalid autocomplete response.");
  }

  const candidates: unknown[] =
    typeof value[0] === "string" && Array.isArray(value[1])
      ? value[1]
      : value.map((entry: unknown) =>
          entry && typeof entry === "object" && "phrase" in entry
            ? entry.phrase
            : entry,
        );
  const suggestions: string[] = [];

  for (const candidate of candidates.slice(0, 100)) {
    if (
      typeof candidate === "string" &&
      candidate.trim() &&
      candidate.length <= 256 &&
      !Array.from(candidate).some(
        (character) => character.charCodeAt(0) < 32,
      ) &&
      !suggestions.includes(candidate.trim())
    ) {
      suggestions.push(candidate.trim());
      if (suggestions.length === 5) {
        break;
      }
    }
  }
  return suggestions;
}

export async function fetchAutocompleteSuggestions(
  destination: URL,
  signal: AbortSignal,
): Promise<string[]> {
  const response = await fetchPublicResource(destination, {
    signal,
    maximumBytes: 32 * 1024,
    maximumRedirects: 0,
    accept: "application/json",
  });

  return parseAutocompleteSuggestions(
    JSON.parse(response.body.toString("utf8")),
  );
}
