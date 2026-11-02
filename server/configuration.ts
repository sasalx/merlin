import { constants } from "node:fs";
import { mkdir, open, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Value } from "typebox/value";
import { parseDocument, stringify } from "yaml";

import {
  type Configuration,
  type ConfigurationResponse,
  ConfigurationSchema,
} from "../shared/configuration.ts";

const maximumBytes = 16 * 1024;
const defaultConfiguration: Configuration = { version: 1, title: "Merlin" };

export function parseConfiguration(source: string): Configuration {
  if (Buffer.byteLength(source, "utf8") > maximumBytes) {
    throw new Error("Configuration exceeds the 16 KiB limit.");
  }
  const document = parseDocument(source, {
    version: "1.2",
    schema: "core",
    uniqueKeys: true,
    stringKeys: true,
    prettyErrors: false,
  });
  if (
    document.errors.length ||
    document.warnings.length ||
    document.directives.yaml.version !== "1.2"
  ) {
    throw new Error(
      "Configuration must be a single valid YAML 1.2 document without custom tags.",
    );
  }
  // This small configuration needs no aliases; reject them before expansion.
  const configuration: unknown = document.toJS({ maxAliasCount: 0 });
  if (!Value.Check(ConfigurationSchema, configuration)) {
    throw new Error(
      "Configuration requires version: 1 and a title of 1–80 visible characters, with no extra fields.",
    );
  }
  return configuration;
}

export async function createConfigurationStore(dataDir: string) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  const filePath = join(dataDir, "config.yaml");
  try {
    await writeFile(
      filePath,
      "# Shared homepage settings. Edit, then refresh the page.\n" +
        stringify(defaultConfiguration),
      { flag: "wx", mode: 0o600 },
    );
  } catch (error) {
    if (!(
      error instanceof Error &&
      "code" in error &&
      error.code === "EEXIST"
    )) {
      throw new Error("Could not create config.yaml in DATA_DIR.", {
        cause: error,
      });
    }
  }

  async function readConfiguration(): Promise<Configuration> {
    // Open once, reject symlinks/special files, and bound reads even if it grows.
    const file = await open(
      filePath,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > maximumBytes) {
        throw new Error(
          "config.yaml must be a regular file no larger than 16 KiB.",
        );
      }
      const buffer = Buffer.alloc(maximumBytes + 1);
      let totalBytes = 0;
      while (totalBytes < buffer.length) {
        const { bytesRead } = await file.read(
          buffer,
          totalBytes,
          buffer.length - totalBytes,
          null,
        );
        if (!bytesRead) break;
        totalBytes += bytesRead;
      }
      return parseConfiguration(
        new TextDecoder("utf-8", { fatal: true }).decode(
          buffer.subarray(0, totalBytes),
        ),
      );
    } finally {
      await file.close();
    }
  }

  let lastValid: Configuration;
  try {
    lastValid = await readConfiguration();
  } catch (error) {
    throw new Error(
      "Cannot load config.yaml. Fix the YAML before starting Merlin.",
      { cause: error },
    );
  }

  let pendingLoad: Promise<ConfigurationResponse> | undefined;
  async function load(): Promise<ConfigurationResponse> {
    try {
      lastValid = await readConfiguration();
      return { configuration: lastValid, warning: null };
    } catch {
      return {
        configuration: lastValid,
        warning:
          "Could not load config.yaml. Using the last valid configuration; fix the file and refresh.",
      };
    }
  }

  return {
    load(): Promise<ConfigurationResponse> {
      // Concurrent refreshes share one read and cannot apply results out of order.
      pendingLoad ??= load().finally(() => {
        pendingLoad = undefined;
      });
      return pendingLoad;
    },
  };
}
