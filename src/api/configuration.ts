import { Value } from "typebox/value";

import {
  type ConfigurationResponse,
  ConfigurationResponseSchema,
  isValidConfiguration,
  type SaveConfiguration,
} from "~shared/configuration";

export type ConfigurationStartupWindow = Window & {
  merlinInitialConfiguration?: {
    controller: AbortController;
    response: Promise<Response>;
  } | null;
};

export async function loadConfiguration(
  signal: AbortSignal,
): Promise<ConfigurationResponse> {
  const startup =
    typeof window === "undefined"
      ? undefined
      : (window as ConfigurationStartupWindow);
  const initial = startup?.merlinInitialConfiguration;

  if (startup) {
    startup.merlinInitialConfiguration = null;
  }

  function cancelInitialRequest(): void {
    initial?.controller.abort(signal.reason);
  }

  if (initial) {
    if (signal.aborted) {
      cancelInitialRequest();
    }
    signal.addEventListener("abort", cancelInitialRequest, { once: true });
  }
  try {
    const response = await (initial?.response ??
      fetch("/api/configuration", {
        signal,
        cache: "no-store",
        credentials: "omit",
        redirect: "error",
      }));

    if (
      !response.ok ||
      !response.headers.get("content-type")?.startsWith("application/json")
    ) {
      throw new Error("Configuration request failed.");
    }
    return await readResponse(response);
  } finally {
    signal.removeEventListener("abort", cancelInitialRequest);
  }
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

  if (response.status === 413) {
    throw new Error(
      "The configuration exceeds the 1 MiB total or 256 KiB per-file limit.",
    );
  }
  if (response.status === 409) {
    throw new Error(
      "Settings changed elsewhere. Cancel and reload before saving again.",
    );
  }
  if (response.status === 422) {
    throw new Error(
      "A background is unavailable. Upload it again or remove it.",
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
