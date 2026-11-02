import { Value } from "typebox/value";

import {
  type ConfigurationResponse,
  ConfigurationResponseSchema,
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
  const payload: unknown = await response.json();
  if (!Value.Check(ConfigurationResponseSchema, payload)) {
    throw new Error("Configuration response was invalid.");
  }
  return payload;
}
