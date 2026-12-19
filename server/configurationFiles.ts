import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { Type } from "typebox";
import { Value } from "typebox/value";
import { Document, isMap, isSeq, parseDocument } from "yaml";

import {
  type Configuration,
  ConfigurationSchema,
  isValidConfiguration,
  maximumConfigurationBytes,
  maximumConfigurationFileBytes,
  maximumTabs,
  TabSchema,
} from "../shared/configuration.ts";

const storedTabProperties = Type.Omit(TabSchema, ["widgets"]).properties;
const CoreConfigurationSchema = Type.Object(
  {
    ...ConfigurationSchema.properties,
    tabs: Type.Array(
      Type.Object(
        {
          ...storedTabProperties,
          widgetsFile: Type.Optional(
            Type.String({
              pattern: "^[a-zA-Z0-9][a-zA-Z0-9_-]{0,100}\\.yaml$",
            }),
          ),
        },
        { additionalProperties: false },
      ),
      { minItems: 1, maxItems: maximumTabs },
    ),
  },
  { additionalProperties: false },
);

export const generatedTabFilename = /-[a-f0-9]{32}\.yaml$/;

type TabFile = { filename: string; source: string };
type StoredConfiguration = {
  configuration: Configuration;
  revision: string;
  source: string;
  tabFiles: Map<string, TabFile>;
};

export class ConfigurationSizeError extends Error {
  statusCode = 413;
  constructor() {
    super(
      "The configuration exceeds the 1 MiB total or 256 KiB per-file limit.",
    );
  }
}

function checkSize(bytes: number, limit: number): void {
  if (bytes > limit) {
    throw new ConfigurationSizeError();
  }
}

export function readDocument(source: string) {
  checkSize(Buffer.byteLength(source), maximumConfigurationBytes);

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
      "Expected a single valid YAML 1.2 document without custom tags.",
    );
  }
  return document;
}

function validateConfiguration(value: unknown): Configuration {
  if (!isValidConfiguration(value)) {
    throw new Error(
      "Configuration requires version: 2, a title and 1–32 tabs with unique IDs and name-based URLs (api/assets are reserved).",
    );
  }
  return value;
}

export function parseConfiguration(source: string): Configuration {
  return validateConfiguration(readDocument(source).toJS({ maxAliasCount: 0 }));
}

async function readYamlFile(
  path: string,
  remainingBytes: number,
): Promise<string> {
  const file = await open(
    path,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );

  try {
    const stat = await file.stat();

    if (!stat.isFile()) {
      throw new Error("Expected a regular configuration file.");
    }
    checkSize(
      stat.size,
      Math.min(remainingBytes, maximumConfigurationFileBytes),
    );

    const buffer = Buffer.alloc(stat.size + 1);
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
    if (totalBytes !== stat.size) {
      throw new Error("Configuration file changed while reading it.");
    }
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      buffer.subarray(0, totalBytes),
    );
  } finally {
    await file.close();
  }
}

function configurationRevision(
  core: string,
  tabFiles: Iterable<TabFile>,
): string {
  const hash = createHash("sha256").update(JSON.stringify(core));

  for (const { filename, source } of tabFiles) {
    hash.update(JSON.stringify([filename, source]));
  }
  return hash.digest("hex");
}

export async function readConfigurationFiles(
  corePath: string,
  tabsDirectory: string,
): Promise<StoredConfiguration> {
  const source = await readYamlFile(corePath, maximumConfigurationFileBytes);

  const document = readDocument(source);
  const core: unknown = document.toJS({ maxAliasCount: 0 });

  if (!Value.Check(CoreConfigurationSchema, core)) {
    throw new Error("Invalid core configuration.");
  }

  const tabFiles = new Map<string, TabFile>();
  const filenames = new Set<string>();
  const tabs = document.get("tabs", true);
  let bytes = Buffer.byteLength(source);

  if (!isSeq(tabs)) {
    throw new Error("Expected a tab list.");
  }
  for (const [index, tab] of core.tabs.entries()) {
    if (tab.widgetsFile === undefined) {
      continue;
    }
    if (filenames.has(tab.widgetsFile)) {
      throw new Error("Each tab must reference a different widget file.");
    }
    filenames.add(tab.widgetsFile);

    const tabSource = await readYamlFile(
      join(tabsDirectory, tab.widgetsFile),
      maximumConfigurationBytes - bytes,
    );
    const tabDocument = readDocument(tabSource);
    const tabNode = tabs.items[index];

    if (
      !isMap(tabNode) ||
      !isMap(tabDocument.contents) ||
      tabDocument.contents.items.some((pair) => String(pair.key) !== "widgets")
    ) {
      throw new Error("Invalid tab widget file.");
    }
    bytes += Buffer.byteLength(tabSource);
    tabFiles.set(tab.id, { filename: tab.widgetsFile, source: tabSource });
    tabNode.delete("widgetsFile");

    const widgets = tabDocument.contents.items[0];

    if (widgets) {
      tabNode.items.push(widgets);
    }
  }

  const configuration = validateConfiguration(
    document.toJS({ maxAliasCount: 0 }),
  );

  return {
    configuration,
    revision: configurationRevision(source, tabFiles.values()),
    get source() {
      const assembledSource = document.toString();

      checkSize(Buffer.byteLength(assembledSource), maximumConfigurationBytes);
      return assembledSource;
    },
    tabFiles,
  };
}

export function splitConfigurationFiles(
  source: string,
  previous?: StoredConfiguration,
) {
  const configuration = parseConfiguration(source);
  const document = readDocument(source);
  const tabs = document.get("tabs", true);
  const tabFiles = new Map<string, TabFile>();
  const newFiles: TabFile[] = [];
  let bytes = 0;

  if (!isSeq(tabs)) {
    throw new Error("Expected a tab list.");
  }
  for (const [index, tab] of configuration.tabs.entries()) {
    const tabNode = tabs.items[index];
    const oldFile = previous?.tabFiles.get(tab.id);
    const oldTab = previous?.configuration.tabs.find(
      (entry) => entry.id === tab.id,
    );

    if (!isMap(tabNode)) {
      throw new Error("Expected tab settings.");
    }

    let tabFile: TabFile;

    if (oldFile && isDeepStrictEqual(oldTab?.widgets, tab.widgets)) {
      tabFile = oldFile;
    } else {
      const tabDocument = new Document({});
      const widgets = tabNode.items.find(
        (pair) => String(pair.key) === "widgets",
      );

      if (widgets && isMap(tabDocument.contents)) {
        tabDocument.contents.items.push(widgets);
      }
      tabFile = {
        filename: `${tab.id}-${randomUUID().replaceAll("-", "")}.yaml`,
        source: tabDocument.toString(),
      };
      newFiles.push(tabFile);
    }
    tabNode.delete("widgets");
    tabNode.set("widgetsFile", tabFile.filename);
    tabFiles.set(tab.id, tabFile);

    const tabBytes = Buffer.byteLength(tabFile.source);

    checkSize(tabBytes, maximumConfigurationFileBytes);
    bytes += tabBytes;
  }

  const core = document.toString();
  const coreBytes = Buffer.byteLength(core);

  checkSize(coreBytes, maximumConfigurationFileBytes);
  checkSize(bytes + coreBytes, maximumConfigurationBytes);
  return {
    core,
    newFiles,
    tabFiles,
  };
}
