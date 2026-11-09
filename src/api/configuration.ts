import { Value } from "typebox/value";

import {
  type ConfigurationResponse,
  ConfigurationResponseSchema,
  isValidConfiguration,
  type SaveConfiguration,
} from "~shared/configuration";

export async function loadConfiguration(
  signal: AbortSignal,
): Promise<ConfigurationResponse> {
  const response = await fetch("/api/configuration", {
    signal,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });

  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("application/json")
  ) {
    throw new Error("Configuration request failed.");
  }
  return readResponse(response);
}

async function readResponse(
  response: Response,
): Promise<ConfigurationResponse> {
  const payload: unknown = await response.json();

  if (
    !Value.Check(ConfigurationResponseSchema, payload) ||
    !isValidConfiguration(payload.configuration)
  ) {
    throw new Error("Could not read your settings. Try again.");
  }
  return payload;
}

export async function saveConfiguration(
  update: SaveConfiguration,
  signal: AbortSignal,
): Promise<ConfigurationResponse> {
  const response = await fetch("/api/configuration", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(update),
    signal,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });

  if (response.status === 409) {
    throw new Error(
      "Settings changed elsewhere. Cancel and reload before saving again.",
    );
  }
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("application/json")
  ) {
    throw new Error("Could not save. Your changes are still here. Try again.");
  }
  return readResponse(response);
}
