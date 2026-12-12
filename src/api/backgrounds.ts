import { Value } from "typebox/value";

import {
  backgroundsApiPath,
  BackgroundUploadResponseSchema,
} from "~shared/backgrounds";

export async function uploadBackgroundImage(
  file: File,
  signal: AbortSignal,
): Promise<string> {
  const response = await fetch(backgroundsApiPath, {
    method: "POST",
    body: file,
    headers: { "content-type": file.type || "application/octet-stream" },
    credentials: "omit",
    redirect: "error",
    signal,
  });

  if (!response.ok) {
    if (response.status === 413) {
      throw new Error("Choose an image no larger than 8 MB.");
    }
    if (response.status === 415 || response.status === 422) {
      throw new Error(
        "Choose a valid JPEG, PNG, or WebP image up to 4096 × 4096.",
      );
    }
    if (response.status === 429) {
      throw new Error("Background uploads are busy. Try again shortly.");
    }
    throw new Error("Could not upload the background. Try again.");
  }

  const payload: unknown = await response.json();

  if (!Value.Check(BackgroundUploadResponseSchema, payload)) {
    throw new Error("Could not read the upload response. Try again.");
  }
  return payload.id;
}
