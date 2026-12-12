import { Type } from "typebox";

export const backgroundIdPattern = "^[a-f0-9]{32}$";
export const BackgroundIdSchema = Type.String({
  pattern: backgroundIdPattern,
  minLength: 32,
  maxLength: 32,
});
export const BackgroundUploadResponseSchema = Type.Object(
  { id: BackgroundIdSchema },
  { additionalProperties: false },
);
export const maximumBackgroundUploadBytes = 8 * 1024 * 1024;
export const maximumBackgroundDimension = 4096;
export const backgroundImageTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export const backgroundsApiPath = "/api/backgrounds";

export function backgroundImagePath(id: string): string {
  return `${backgroundsApiPath}/${encodeURIComponent(id)}`;
}
