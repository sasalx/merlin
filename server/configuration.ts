import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, rename, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isMap, isSeq, parseDocument, stringify, type YAMLSeq } from "yaml";

import {
  type Configuration,
  type ConfigurationResponse,
  isValidConfiguration,
  type SaveConfiguration,
} from "../shared/configuration.ts";
import { createBackgroundStore } from "./backgroundStore.ts";

const maximumBytes = 16 * 1024;
const defaultConfiguration: Configuration = {
  version: 2,
  title: "Merlin",
  tabs: [{ id: "home", name: "Home" }],
};

export class ConfigurationConflictError extends Error {
  statusCode = 409;
  constructor() {
    super("Configuration changed. Cancel and reload before saving again.");
  }
}

export class ConfigurationUnavailableError extends Error {
  statusCode = 503;
  constructor() {
    super(
      "Cannot save while config.yaml is missing or invalid. Fix the file and reload.",
    );
  }
}

function readDocument(source: string) {
  if (Buffer.byteLength(source, "utf8") > maximumBytes) {
    throw new Error("Configuration exceeds the 16 KiB limit.");
  }

  const yamlDocument = parseDocument(source, {
    version: "1.2",
    schema: "core",
    uniqueKeys: true,
    stringKeys: true,
    prettyErrors: false,
  });

  if (
    yamlDocument.errors.length ||
    yamlDocument.warnings.length ||
    yamlDocument.directives.yaml.version !== "1.2"
  ) {
    throw new Error(
      "Configuration must be a single valid YAML 1.2 document without custom tags.",
    );
  }
  return yamlDocument;
}

export function parseConfiguration(source: string): Configuration {
  const configuration: unknown = readDocument(source).toJS({
    maxAliasCount: 0,
  });

  if (!isValidConfiguration(configuration)) {
    throw new Error(
      "Configuration requires version: 2, a title and 1–32 tabs with unique IDs and name-based URLs (api/assets are reserved).",
    );
  }
  return configuration;
}

function revisionOf(source: string): string {
  return createHash("sha256").update(source).digest("hex");
}

export async function createConfigurationStore(dataDir: string) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });

  const filePath = join(dataDir, "config.yaml");
  const backgrounds = await createBackgroundStore(dataDir);

  try {
    await writeFile(
      filePath,
      "# Shared homepage settings.\n" + stringify(defaultConfiguration),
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

  async function readSource(): Promise<string> {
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

        if (!bytesRead) {
          break;
        }
        totalBytes += bytesRead;
      }
      if (totalBytes > maximumBytes) {
        throw new Error("Configuration exceeds the 16 KiB limit.");
      }
      return new TextDecoder("utf-8", { fatal: true }).decode(
        buffer.subarray(0, totalBytes),
      );
    } finally {
      await file.close();
    }
  }

  function snapshot(source: string): ConfigurationResponse {
    return {
      configuration: parseConfiguration(source),
      revision: revisionOf(source),
      warning: null,
    };
  }

  let lastValid: ConfigurationResponse;

  try {
    lastValid = snapshot(await readSource());
  } catch (error) {
    throw new Error(
      "Cannot load config.yaml. Fix the YAML before starting Merlin.",
      { cause: error },
    );
  }

  // Serialize reads and writes for this single-instance service.
  let queue: Promise<unknown> = Promise.resolve();

  function serialize<Result>(
    operation: () => Promise<Result>,
  ): Promise<Result> {
    const result = queue.then(operation);

    queue = result.catch(() => undefined);
    return result;
  }

  return {
    backgrounds,
    removeExpiredBackgrounds(): Promise<void> {
      return serialize(async () => {
        let configuration: Configuration;

        try {
          configuration = parseConfiguration(await readSource());
        } catch {
          return;
        }
        await backgrounds.removeExpiredBackgrounds(
          configuration,
          lastValid.configuration,
        );
      });
    },
    load(): Promise<ConfigurationResponse> {
      return serialize(async () => {
        try {
          lastValid = snapshot(await readSource());
          return lastValid;
        } catch {
          return {
            ...lastValid,
            warning:
              "Could not load config.yaml. Using the last valid configuration; fix the file and refresh.",
          };
        }
      });
    },
    save(update: SaveConfiguration): Promise<ConfigurationResponse> {
      return serialize(async () => {
        if (!isValidConfiguration(update.configuration)) {
          throw Object.assign(
            new Error("Invalid configuration or duplicate tab IDs."),
            { statusCode: 400 },
          );
        }

        let source: string;

        try {
          source = await readSource();
          parseConfiguration(source);
        } catch {
          throw new ConfigurationUnavailableError();
        }
        if (revisionOf(source) !== update.revision) {
          throw new ConfigurationConflictError();
        }
        await backgrounds.validateBackgroundReferences(update.configuration);

        // Modify the YAML document so existing comments survive. Reuse tab nodes
        // by ID so their comments follow them when tabs are renamed/reordered.
        const yamlDocument = readDocument(source);
        const oldTabs = yamlDocument.get("tabs", true);
        const tabs: YAMLSeq = yamlDocument.createNode(
          update.configuration.tabs,
        );

        if (isSeq(oldTabs)) {
          for (const [index, tab] of update.configuration.tabs.entries()) {
            const existing = oldTabs.items.find(
              (node) => isMap(node) && node.get("id") === tab.id,
            );

            if (isMap(existing)) {
              existing.set("name", tab.name);
              if (tab.backgroundId !== undefined) {
                existing.set("backgroundId", tab.backgroundId);
              } else {
                existing.delete("backgroundId");
              }
              if (tab.widgets !== undefined) {
                existing.set("widgets", yamlDocument.createNode(tab.widgets));
              } else {
                existing.delete("widgets");
              }
              tabs.items[index] = existing;
            }
          }
          if (oldTabs.commentBefore !== undefined) {
            tabs.commentBefore = oldTabs.commentBefore;
          }
          if (oldTabs.comment !== undefined) {
            tabs.comment = oldTabs.comment;
          }
        }
        yamlDocument.set("version", 2);
        yamlDocument.set("title", update.configuration.title);
        yamlDocument.set("tabs", tabs);
        if (update.configuration.theme !== undefined) {
          yamlDocument.set(
            "theme",
            yamlDocument.createNode(update.configuration.theme),
          );
        } else {
          yamlDocument.delete("theme");
        }
        if (update.configuration.widgetTransparency !== undefined) {
          yamlDocument.set(
            "widgetTransparency",
            update.configuration.widgetTransparency,
          );
        } else {
          yamlDocument.delete("widgetTransparency");
        }
        if (update.configuration.feeds !== undefined) {
          yamlDocument.set(
            "feeds",
            yamlDocument.createNode(update.configuration.feeds),
          );
        } else {
          yamlDocument.delete("feeds");
        }

        const nextSource = yamlDocument.toString();
        const result = snapshot(nextSource);
        const temporaryPath = join(dataDir, `.config-${randomUUID()}.tmp`);

        try {
          const temporary = await open(temporaryPath, "wx", 0o600);

          try {
            await temporary.writeFile(nextSource, "utf8");
            await temporary.sync();
          } finally {
            await temporary.close();
          }
          // Catch manual edits made while preparing the replacement.
          if (revisionOf(await readSource()) !== update.revision) {
            throw new ConfigurationConflictError();
          }
          await rename(temporaryPath, filePath);
          lastValid = result;

          const directory = await open(dataDir, constants.O_RDONLY);

          try {
            await directory.sync();
          } finally {
            await directory.close();
          }
          return result;
        } finally {
          await unlink(temporaryPath).catch((error: unknown) => {
            if (!(
              error instanceof Error &&
              "code" in error &&
              error.code === "ENOENT"
            )) {
              throw error;
            }
          });
        }
      });
    },
  };
}
