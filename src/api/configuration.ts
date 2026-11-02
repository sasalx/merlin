import { Value } from "typebox/value";

import {
  type ConfigurationResponse,
  ConfigurationResponseSchema,
  isConfiguration,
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
    !isConfiguration(payload.configuration)
  ) {
    throw new Error("Configuration response was invalid.");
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
      "Configuration changed in another window or on disk. Cancel and reload before saving again.",
    );
  }
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("application/json")
  ) {
    throw new Error(
      "Save failed. Your edits are kept here; check the server and config.yaml, then retry or cancel.",
    );
  }
  return readResponse(response);
}
