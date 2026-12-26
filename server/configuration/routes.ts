import type { ServerApp } from "#server/http/types";
import {
  type ConfigurationResponse,
  ConfigurationResponseSchema,
  maximumSaveConfigurationBytes,
  type SaveConfiguration,
  SaveConfigurationSchema,
} from "#shared/configuration";

export function registerConfigurationRoutes(
  app: ServerApp,
  loadConfiguration: () => Promise<ConfigurationResponse>,
  saveConfiguration: (
    update: SaveConfiguration,
  ) => Promise<ConfigurationResponse>,
): void {
  app.get(
    "/api/configuration",
    { schema: { response: { 200: ConfigurationResponseSchema } } },
    loadConfiguration,
  );

  app.put(
    "/api/configuration",
    {
      bodyLimit: maximumSaveConfigurationBytes,
      schema: {
        body: SaveConfigurationSchema,
        response: { 200: ConfigurationResponseSchema },
      },
    },
    (request) => saveConfiguration(request.body),
  );
}
