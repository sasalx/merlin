import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  link,
  lstat,
  mkdir,
  open,
  rename,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { isMap, isSeq, stringify, type YAMLSeq } from "yaml";

import {
  type Configuration,
  type ConfigurationResponse,
  isValidConfiguration,
  type SaveConfiguration,
} from "../shared/configuration.ts";
import { createBackgroundStore } from "./backgroundStore.ts";
import {
  generatedTabFilename,
  readConfigurationFiles,
  readDocument,
  splitConfigurationFiles,
} from "./configurationFiles.ts";

export { parseConfiguration } from "./configurationFiles.ts";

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
  constructor(
    message = "Cannot save while config.yaml or a tab file is missing or invalid. Fix the file and reload.",
  ) {
    super(message);
  }
}

function serializeConfiguration(
  source: string,
  configuration: Configuration,
): string {
  // Reuse tab nodes by ID so their comments follow renames and reordering.
  const document = readDocument(source);
  const oldTabs = document.get("tabs", true);
  const tabs: YAMLSeq = document.createNode(configuration.tabs);

  if (isSeq(oldTabs)) {
    for (const [index, tab] of configuration.tabs.entries()) {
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
          existing.set("widgets", document.createNode(tab.widgets));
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
  document.set("version", configuration.version);
  document.set("title", configuration.title);
  document.set("tabs", tabs);
  for (const key of ["theme", "widgetTransparency", "feeds"] as const) {
    const value = configuration[key];

    if (value !== undefined) {
      document.set(key, document.createNode(value));
    } else {
      document.delete(key);
    }
  }
  return document.toString();
}

async function syncDirectory(path: string): Promise<void> {
  const directory = await open(path, constants.O_RDONLY);

  try {
    await directory.sync();
  } finally {
    await directory.close();
  }
}

async function removeFileIfPresent(path: string): Promise<void> {
  await unlink(path).catch((error: unknown) => {
    if (!isMissingFile(error)) {
      throw error;
    }
  });
}

function isMissingFile(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

export async function createConfigurationStore(dataDir: string) {
  await mkdir(dataDir, { recursive: true, mode: 0o700 });

  const filePath = join(dataDir, "config.yaml");
  const tabsDirectory = join(dataDir, "tabs");
  const backgrounds = await createBackgroundStore(dataDir);

  await mkdir(tabsDirectory, { recursive: true, mode: 0o700 });
  if (!(await lstat(tabsDirectory)).isDirectory()) {
    throw new Error("Tab files must be stored in a regular directory.");
  }

  const readFiles = (path = filePath) =>
    readConfigurationFiles(path, tabsDirectory);

  const coreExists = await lstat(filePath).then(
    () => true,
    (error: unknown) => {
      if (!isMissingFile(error)) {
        throw error;
      }
      return false;
    },
  );

  if (!coreExists) {
    const { core, newFiles } = splitConfigurationFiles(
      "# Shared homepage settings.\n" + stringify(defaultConfiguration),
    );
    const options = { flag: "wx", mode: 0o600, flush: true } as const;
    const temporaryPath = join(dataDir, `.config-${randomUUID()}.tmp`);
    const createdTabPaths: string[] = [];
    let published = false;

    try {
      for (const { filename, source } of newFiles) {
        const path = join(tabsDirectory, filename);

        createdTabPaths.push(path);
        await writeFile(path, source, options);
      }
      await syncDirectory(tabsDirectory);
      await writeFile(temporaryPath, core, options);
      try {
        await link(temporaryPath, filePath);
        published = true;
        await syncDirectory(dataDir);
      } catch (error) {
        if (!(
          error instanceof Error &&
          "code" in error &&
          error.code === "EEXIST"
        )) {
          throw error;
        }
      }
    } finally {
      await removeFileIfPresent(temporaryPath);
      if (!published) {
        await Promise.all(createdTabPaths.map(removeFileIfPresent));
      }
    }
  }

  async function readSnapshot(path = filePath): Promise<ConfigurationResponse> {
    const { configuration, revision } = await readFiles(path);

    return { configuration, revision, warning: null };
  }

  let lastValid: ConfigurationResponse;

  try {
    lastValid = await readSnapshot();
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
          configuration = (await readFiles()).configuration;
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
          lastValid = await readSnapshot();
          return lastValid;
        } catch {
          return {
            ...lastValid,
            warning:
              "Could not load config.yaml or a tab file. Using the last valid configuration; fix the file and refresh.",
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

        let current: Awaited<ReturnType<typeof readFiles>>;

        try {
          current = await readFiles();
        } catch {
          throw new ConfigurationUnavailableError();
        }
        if (current.revision !== update.revision) {
          throw new ConfigurationConflictError();
        }

        const temporaryPath = join(dataDir, `.config-${randomUUID()}.tmp`);
        const createdTabPaths: string[] = [];
        let published = false;

        try {
          const configuration = update.configuration;

          await backgrounds.validateBackgroundReferences(configuration);

          const source = isDeepStrictEqual(current.configuration, configuration)
            ? current.source
            : serializeConfiguration(current.source, configuration);
          const files = splitConfigurationFiles(source, current);

          for (const { filename, source } of files.newFiles) {
            const path = join(tabsDirectory, filename);
            const tabFile = await open(path, "wx", 0o600);

            createdTabPaths.push(path);
            try {
              await tabFile.writeFile(source, "utf8");
              await tabFile.sync();
            } finally {
              await tabFile.close();
            }
          }
          if (createdTabPaths.length) {
            await syncDirectory(tabsDirectory);
          }

          const temporary = await open(temporaryPath, "wx", 0o600);

          try {
            await temporary.writeFile(files.core, "utf8");
            await temporary.sync();
          } finally {
            await temporary.close();
          }

          const prepared = await readFiles(temporaryPath);

          if (!isDeepStrictEqual(prepared.configuration, configuration)) {
            throw new Error("The prepared tab files do not match the draft.");
          }

          const result: ConfigurationResponse = {
            configuration: prepared.configuration,
            revision: prepared.revision,
            warning: null,
          };

          // Publish only after both the old revision and the new linked files are verified.
          const latest = await readFiles().catch(() => undefined);

          if (latest?.revision !== update.revision) {
            throw new ConfigurationConflictError();
          }
          await rename(temporaryPath, filePath);
          published = true;
          lastValid = result;
          await syncDirectory(dataDir);

          const retained = new Set(
            [...files.tabFiles.values()].map(({ filename }) => filename),
          );

          for (const { filename } of current.tabFiles.values()) {
            if (
              generatedTabFilename.test(filename) &&
              !retained.has(filename)
            ) {
              await removeFileIfPresent(join(tabsDirectory, filename)).catch(
                () => undefined,
              );
            }
          }
          return result;
        } finally {
          await removeFileIfPresent(temporaryPath);
          if (!published) {
            await Promise.all(createdTabPaths.map(removeFileIfPresent));
          }
        }
      });
    },
  };
}
