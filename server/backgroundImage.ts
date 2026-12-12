import { maximumBackgroundDimension } from "../shared/backgrounds.ts";

export function detectBackgroundImageType(image: Buffer) {
  if (image.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return "image/jpeg";
  }
  if (image.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
    return "image/png";
  }
  if (
    image.toString("latin1", 0, 4) === "RIFF" &&
    image.toString("latin1", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export async function encodeBackgroundImage(
  input: Buffer,
  expectedFormat: string,
): Promise<Buffer | null> {
  const { default: sharp } = await import("sharp");

  try {
    const image = sharp(input, {
      failOn: "warning",
      limitInputPixels: maximumBackgroundDimension ** 2,
      limitInputChannels: 4,
    });
    const { format, width, height, pages } = await image.metadata();

    if (
      format !== expectedFormat ||
      !width ||
      !height ||
      width > maximumBackgroundDimension ||
      height > maximumBackgroundDimension ||
      (pages ?? 1) > 1
    ) {
      return null;
    }
    return await image
      .autoOrient()
      .webp({ quality: 82 })
      .timeout({ seconds: 5 })
      .toBuffer();
  } catch {
    return null;
  }
}
