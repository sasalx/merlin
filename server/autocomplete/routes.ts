import { Type } from "typebox";

import { fetchAutocompleteSuggestions } from "./suggestions.ts";
import type { ServerApp } from "#server/http/types";
import type { ConfigurationResponse } from "#shared/configuration";

export function registerAutocompleteRoutes(
  app: ServerApp,
  loadConfiguration: () => Promise<ConfigurationResponse>,
): void {
  let activeAutocompleteRequests = 0;

  app.post(
    "/api/autocomplete",
    {
      schema: {
        body: Type.Object(
          {
            widgetId: Type.String({ minLength: 1, maxLength: 64 }),
            engineId: Type.String({ minLength: 1, maxLength: 32 }),
            query: Type.String({ minLength: 1, maxLength: 120 }),
          },
          { additionalProperties: false },
        ),
        response: {
          "4xx": Type.Object({ error: Type.String() }),
          "5xx": Type.Object({ error: Type.String() }),
          200: Type.Object(
            {
              suggestions: Type.Array(Type.String({ maxLength: 256 }), {
                maxItems: 5,
              }),
            },
            { additionalProperties: false },
          ),
        },
      },
    },
    async (request, reply) => {
      if (
        !request.body.query.trim() ||
        request.body.query.trim().startsWith("!!")
      ) {
        return reply.code(400).send({ error: "Invalid autocomplete query." });
      }

      const current = await loadConfiguration();
      const widget = current.configuration.tabs
        .flatMap((tab) => tab.widgets ?? [])
        .find(
          (entry) =>
            entry.id === request.body.widgetId && entry.type === "search",
        );
      const engine =
        widget?.type === "search"
          ? widget.engines.find((entry) => entry.id === request.body.engineId)
          : undefined;

      if (!engine?.suggestionUrlTemplate) {
        return reply
          .code(404)
          .send({ error: "Autocomplete is not configured." });
      }
      if (activeAutocompleteRequests >= 4) {
        return reply.code(503).send({ error: "Autocomplete is busy." });
      }

      const cancellation = new AbortController();
      const cancelRequest = () => cancellation.abort();

      reply.raw.on("close", cancelRequest);
      activeAutocompleteRequests++;
      try {
        const url = new URL(
          engine.suggestionUrlTemplate.replace(
            "{query}",
            encodeURIComponent(request.body.query.trim()),
          ),
        );
        const suggestions = await fetchAutocompleteSuggestions(
          url,
          AbortSignal.any([cancellation.signal, AbortSignal.timeout(2500)]),
        );

        return { suggestions };
      } catch {
        return reply.code(502).send({ error: "Autocomplete is unavailable." });
      } finally {
        activeAutocompleteRequests--;
        reply.raw.off("close", cancelRequest);
      }
    },
  );
}
