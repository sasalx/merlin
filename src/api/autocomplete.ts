export async function loadAutocompleteSuggestions(
  widgetId: string,
  engineId: string,
  query: string,
  signal: AbortSignal,
): Promise<string[]> {
  const response = await fetch("/api/autocomplete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ widgetId, engineId, query }),
    signal,
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error("Autocomplete is unavailable.");
  }

  const value: unknown = await response.json();

  if (
    !value ||
    typeof value !== "object" ||
    !("suggestions" in value) ||
    !Array.isArray(value.suggestions) ||
    value.suggestions.length > 5 ||
    !value.suggestions.every(
      (entry: unknown) =>
        typeof entry === "string" && entry.length > 0 && entry.length <= 256,
    )
  ) {
    throw new Error("Invalid autocomplete response.");
  }
  return value.suggestions;
}
