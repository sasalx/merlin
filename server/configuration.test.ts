import { mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";

import {
  createConfigurationStore,
  parseConfiguration,
} from "./configuration.ts";

describe("YAML configuration validation", () => {
  it("reads comments and round-trips valid Unicode settings", () => {
    const configuration = { version: 1, title: "Merlin — 花" };

    expect(
      parseConfiguration("# Keep this comment\n" + stringify(configuration)),
    ).toEqual({
      ...configuration,
      version: 2,
      tabs: [{ id: "home", name: "Home" }],
    });
  });

  it.each([
    "",
    "[]",
    "version: 2\ntitle: Merlin",
    "version: '1'\ntitle: Merlin",
    "version: 1\ntitle: false",
    "version: 1\ntitle: ''",
    "version: 1\ntitle: '   '",
    `version: 1\ntitle: ${"a".repeat(81)}`,
    'version: 1\ntitle: "line\\nbreak"',
    'version: 1\ntitle: "\\0"',
    "%YAML 1.1\n---\nversion: 1\ntitle: Merlin",
    "version: 1\ntitle: Merlin\nextra: true",
    "version: 1\ntitle: first\ntitle: second",
    "version: 1\ntitle: [",
    "version: 1\ntitle: Merlin\n---\nversion: 1\ntitle: second",
    "version: 1\ntitle: !custom Merlin",
    "version: &version 1\ntitle: *version",
    "version: 1\ntitle: &title [*title]",
    `version: 1\ntitle: ${"[".repeat(2000)}1${"]".repeat(2000)}`,
    `# ${"a".repeat(16 * 1024)}\nversion: 1\ntitle: Merlin`,
    "version: 1\ntitle: Merlin\n__proto__: { polluted: true }",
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

    const source = "# My settings\nversion: 1\ntitle: Avalon # Keep this too\n";

    await writeFile(filePath, source);
    expect((await store.load()).configuration.title).toBe("Avalon");

    const restartedStore = await createConfigurationStore(directory);

    expect((await restartedStore.load()).configuration.title).toBe("Avalon");
    expect(await readFile(filePath, "utf8")).toBe(source);
  });

  it("keeps the last valid settings after an invalid edit and recovers after correction", async () => {
    await writeFile(filePath, "version: 1\ntitle: Avalon\n");

    const store = await createConfigurationStore(directory);

    await writeFile(filePath, "version: 2\ntitle: Broken\n");

    const result = await store.load();

    expect(result.configuration.title).toBe("Avalon");
    expect(result.warning).toContain("last valid");
    expect(await readFile(filePath, "utf8")).toContain("version: 2");
    await expect(createConfigurationStore(directory)).rejects.toThrow(
      "Fix the YAML",
    );
    await writeFile(filePath, "version: 1\ntitle: Recovered\n");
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

    await writeFile(filePath, Buffer.alloc(16 * 1024 + 1));
    expect((await store.load()).warning).not.toBeNull();
    await writeFile(filePath, Buffer.from([0xff]));
    expect((await store.load()).warning).not.toBeNull();
  });

  it("rejects symbolic links without reading or overwriting their targets", async () => {
    const target = join(directory, "private.yaml");

    await writeFile(target, "version: 1\ntitle: Private\n");
    await symlink(target, filePath);
    await expect(createConfigurationStore(directory)).rejects.toThrow(
      "Fix the YAML",
    );
    expect(await readFile(target, "utf8")).toContain("Private");
  });

  it("serializes concurrent reads and observes the next edit on the next request", async () => {
    const store = await createConfigurationStore(directory);

    await writeFile(filePath, "version: 1\ntitle: First\n");

    const firstLoad = store.load();

    expect(await store.load()).toEqual(await firstLoad);
    expect((await firstLoad).configuration.title).toBe("First");
    await writeFile(filePath, "version: 1\ntitle: Second\n");
    expect((await store.load()).configuration.title).toBe("Second");
  });
});
