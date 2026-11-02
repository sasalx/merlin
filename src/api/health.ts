export async function checkHealth(signal: AbortSignal): Promise<void> {
  const response = await fetch("/api/health", {
    signal,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });

  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("application/json")
  ) {
    throw new Error("Health response was unsuccessful.");
  }

  const payload: unknown = await response.json();

  if (
    typeof payload !== "object" ||
    payload === null ||
    !("status" in payload) ||
    payload.status !== "ok"
  ) {
    throw new Error("Health response was invalid.");
  }
}
