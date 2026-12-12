import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  lstat,
  mkdir,
  open,
  readdir,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";

import { backgroundIdPattern } from "../shared/backgrounds.ts";
import type { Configuration } from "../shared/configuration.ts";

const backgroundId = new RegExp(backgroundIdPattern);
const maximumStoredImages = 64;
const maximumStoredBytes = 4 * 1024 * 1024;
const draftLifetimeMs = 60 * 60 * 1000;

function isStoredBackgroundId(id: string): boolean {
  return id.length === 32 && backgroundId.test(id);
}

function getBackgroundReferences(configuration: Configuration): Set<string> {
  return new Set(configuration.tabs.flatMap((tab) => tab.backgroundId ?? []));
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export async function createBackgroundStore(dataDir: string) {
  const directory = join(dataDir, "backgrounds");

  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (!(await lstat(directory)).isDirectory()) {
    throw new Error("Backgrounds must be stored in a regular directory.");
  }

  function imagePath(id: string): string {
    return join(directory, `${id}.webp`);
  }

  async function listBackgroundIds(): Promise<string[]> {
    return (await readdir(directory)).flatMap((entry) => {
      const id = entry.slice(0, -5);

      return entry.endsWith(".webp") && isStoredBackgroundId(id) ? [id] : [];
    });
  }

  async function openBackground(id: string) {
    if (!isStoredBackgroundId(id)) {
      return null;
    }

    const handle = await open(
      imagePath(id),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    ).catch((error: unknown) => {
      if (
        isMissingFile(error) ||
        (error instanceof Error && "code" in error && error.code === "ELOOP")
      ) {
        return null;
      }
      throw error;
    });

    if (!handle) {
      return null;
    }
    try {
      const info = await handle.stat();

      if (info.isFile() && info.size > 0 && info.size <= maximumStoredBytes) {
        return { handle, size: info.size };
      }
    } catch (error) {
      await handle.close();
      throw error;
    }
    await handle.close();
    return null;
  }

  return {
    openBackground,
    async storeBackground(image: Buffer): Promise<string> {
      if (!image.length || image.length > maximumStoredBytes) {
        throw Object.assign(
          new Error("The processed image exceeds the size limit."),
          {
            statusCode: 413,
          },
        );
      }
      if ((await listBackgroundIds()).length >= maximumStoredImages) {
        throw Object.assign(new Error("Background storage is full."), {
          statusCode: 507,
        });
      }

      const id = randomUUID().replaceAll("-", "");

      await writeFile(imagePath(id), image, {
        flag: "wx",
        mode: 0o600,
        flush: true,
      });

      const handle = await open(directory, constants.O_RDONLY);

      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
      return id;
    },
    async validateBackgroundReferences(
      configuration: Configuration,
    ): Promise<void> {
      for (const id of getBackgroundReferences(configuration)) {
        const image = await openBackground(id);

        if (!image) {
          throw Object.assign(
            new Error("A tab references an unavailable background."),
            {
              statusCode: 422,
            },
          );
        }
        await image.handle.close();
      }
    },
    async removeExpiredBackgrounds(
      ...configurations: Configuration[]
    ): Promise<void> {
      const referenced = new Set(
        configurations.flatMap((config) => [
          ...getBackgroundReferences(config),
        ]),
      );
      const expiredBefore = Date.now() - draftLifetimeMs;

      for (const id of await listBackgroundIds()) {
        if (referenced.has(id)) {
          continue;
        }

        const file = imagePath(id);
        const info = await lstat(file).catch((error: unknown) => {
          if (isMissingFile(error)) {
            return undefined;
          }
          throw error;
        });

        if (info?.isFile() && info.mtimeMs < expiredBefore) {
          await unlink(file).catch((error: unknown) => {
            if (!isMissingFile(error)) {
              throw error;
            }
          });
        }
      }
    },
  };
}
