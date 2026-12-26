import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";

import { parseConfiguration } from "./files.ts";
import { createConfigurationStore } from "./store.ts";
import { maximumConfigurationFileBytes } from "#shared/configuration";

describe("YAML configuration validation", () => {
  it("reads comments and round-trips valid Unicode settings", () => {
    const configuration = {
      version: 2,
      title: "Merlin — 花",
      tabs: [{ id: "home", name: "Home" }],
    };

    expect(
      parseConfiguration("# Keep this comment\n" + stringify(configuration)),
    ).toEqual(configuration);
  });

  it.each([
    "",
    "[]",
    "version: 2\ntitle: Merlin",
    "version: 1\ntitle: Merlin",
    "version: '2'\ntitle: Merlin",
    "version: 2\ntitle: false",
    "version: 2\ntitle: ''",
    "version: 2\ntitle: '   '",
    `version: 2\ntitle: ${"a".repeat(81)}`,
    'version: 2\ntitle: "line\\nbreak"',
    'version: 2\ntitle: "\\0"',
    "%YAML 1.1\n---\nversion: 2\ntitle: Merlin",
    "version: 2\ntitle: Merlin\nextra: true",
    "version: 2\ntitle: first\ntitle: second",
    "version: 2\ntitle: [",
    "version: 2\ntitle: Merlin\n---\nversion: 2\ntitle: second",
    "version: 2\ntitle: !custom Merlin",
    "version: &version 1\ntitle: *version",
    "version: 2\ntitle: &title [*title]",
    `version: 2\ntitle: ${"[".repeat(2000)}1${"]".repeat(2000)}`,
    "version: 2\ntitle: Merlin\n__proto__: { polluted: true }",
  ])("rejects invalid or unsafe YAML: %j", (source) => {
    expect(() => parseConfiguration(source)).toThrow();
  });
});

describe("Configuration file lifecycle", () => {
  let directory: string;
  let filePath: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "merlin-config-"));
    filePath = join(directory, "config.yaml");
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("creates defaults once and preserves manual edits, comments and settings across restart", async () => {
    const store = await createConfigurationStore(directory);

    expect(await store.load()).toEqual({
      configuration: {
        version: 2,
        title: "Merlin",
        tabs: [{ id: "home", name: "Home" }],
      },
      revision: expect.stringMatching(/^[a-f0-9]{64}$/),
      warning: null,
    });

    const source =
      "# My settings\nversion: 2\ntitle: Avalon # Keep this too\ntabs:\n  - id: home\n    name: Home\n";

    await writeFile(filePath, source);
    expect((await store.load()).configuration.title).toBe("Avalon");

    const restartedStore = await createConfigurationStore(directory);

    expect((await restartedStore.load()).configuration.title).toBe("Avalon");
    expect(await readFile(filePath, "utf8")).toBe(source);
  });

  it("keeps the last valid settings after an invalid edit and recovers after correction", async () => {
    await writeFile(
      filePath,
      "version: 2\ntitle: Avalon\ntabs:\n  - id: home\n    name: Home\n",
    );

    const store = await createConfigurationStore(directory);

    await writeFile(filePath, "version: 2\ntitle: Broken\n");

    const result = await store.load();

    expect(result.configuration.title).toBe("Avalon");
    expect(result.warning).toContain("last valid");
    expect(await readFile(filePath, "utf8")).toContain("version: 2");
    await expect(createConfigurationStore(directory)).rejects.toThrow(
      "Fix the YAML",
    );

    await writeFile(
      filePath,
      "version: 2\ntitle: Recovered\ntabs:\n  - id: home\n    name: Home\n",
    );

    expect(await store.load()).toEqual({
      configuration: {
        version: 2,
        title: "Recovered",
        tabs: [{ id: "home", name: "Home" }],
      },
      revision: expect.stringMatching(/^[a-f0-9]{64}$/),
      warning: null,
    });
  });

  it("does not recreate a deleted file while running", async () => {
    const store = await createConfigurationStore(directory);

    await rm(filePath);
    expect((await store.load()).warning).toContain("Could not load");
    await expect(readFile(filePath)).rejects.toMatchObject({ code: "ENOENT" });
  });

  it("fails first startup on invalid YAML without overwriting it", async () => {
    await writeFile(filePath, "title: [");
    await expect(createConfigurationStore(directory)).rejects.toThrow(
      "Fix the YAML",
    );
    expect(await readFile(filePath, "utf8")).toBe("title: [");
  });

  it("rejects oversized files and invalid UTF-8 while retaining valid settings", async () => {
    const store = await createConfigurationStore(directory);

    await writeFile(filePath, Buffer.alloc(maximumConfigurationFileBytes + 1));
    expect((await store.load()).warning).not.toBeNull();
    await writeFile(filePath, Buffer.from([0xff]));
    expect((await store.load()).warning).not.toBeNull();
  });

  it("rejects symbolic links without reading or overwriting their targets", async () => {
    const target = join(directory, "private.yaml");

    await writeFile(
      target,
      "version: 2\ntitle: Private\ntabs:\n  - id: home\n    name: Home\n",
    );
    await symlink(target, filePath);
    await expect(createConfigurationStore(directory)).rejects.toThrow(
      "Fix the YAML",
    );
    expect(await readFile(target, "utf8")).toContain("Private");
  });

  it("serializes concurrent reads and observes the next edit on the next request", async () => {
    const store = await createConfigurationStore(directory);

    await writeFile(
      filePath,
      "version: 2\ntitle: First\ntabs:\n  - id: home\n    name: Home\n",
    );

    const firstLoad = store.load();

    expect(await store.load()).toEqual(await firstLoad);
    expect((await firstLoad).configuration.title).toBe("First");
    await writeFile(
      filePath,
      "version: 2\ntitle: Second\ntabs:\n  - id: home\n    name: Home\n",
    );
    expect((await store.load()).configuration.title).toBe("Second");
  });
});
