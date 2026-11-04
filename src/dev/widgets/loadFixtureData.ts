// TODO: Remove this test-only data loader with the lifecycle fixtures.
export async function loadFixtureData(
  name: string,
  signal: AbortSignal,
): Promise<{ message: string }> {
  const response = await fetch(`/__widget-fixtures/${name}`, {
    signal,
    cache: "no-store",
    redirect: "error",
  });

  if (!response.ok) {
    throw new Error("Fixture request failed.");
  }

  const payload: unknown = await response.json();

  if (
    typeof payload !== "object" ||
    payload === null ||
    !("message" in payload) ||
    typeof payload.message !== "string"
  ) {
    throw new Error("Invalid fixture response.");
  }
  return { message: payload.message };
}
