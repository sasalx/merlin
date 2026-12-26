import {
  mkdtemp,
  open,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parse, stringify } from "yaml";

import { parseConfiguration } from "./files.ts";
import { createConfigurationStore } from "./store.ts";
import {
  type Configuration,
  isValidConfiguration,
  isValidGridLayout,
  tabPagePath,
} from "#shared/configuration";
import { defaultSearchEngines } from "#shared/search";

vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:fs/promises")>();

  return {
    ...original,
    rename: vi.fn(original.rename),
    open: vi.fn(original.open),
  };
});

const configuration: Configuration = {
  version: 2,
  title: "Merlin",
  tabs: [{ id: "home", name: "Home" }],
};
let directory: string;
let filePath: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "merlin-save-"));
  filePath = join(directory, "config.yaml");
});

afterEach(async () => {
  vi.clearAllMocks();
  await rm(directory, { recursive: true, force: true });
});

describe("Tab configuration", () => {
  it("rejects the removed split widget format", () => {
    const source =
      "# Keep this comment\nversion: 2\ntitle: Merlin\ntabs:\n  - id: home\n    name: Home\n    layout:\n      - id: search-old\n        x: 2\n        y: 1\n        w: 6\n        h: 2\n    widgets:\n      - id: search-old\n        type: search\n        title: Search\n        engine: google\n        placeholder: Find\n        showTitle: false\n";

    expect(() => parseConfiguration(source)).toThrow();
  });

  it("validates and persists search settings and geometry together", async () => {
    const store = await createConfigurationStore(directory);
    const loaded = await store.load();
    const widget = {
      engines: defaultSearchEngines.map((engine) => ({ ...engine })),
      bangs: [],

      id: "search-main",
      type: "search" as const,
      title: "Search",
      engine: "duckduckgo" as const,
      placeholder: "Find something",
      layout: { x: 0, y: 0, w: 6, h: 2 },
    };
    const updated: Configuration = {
      ...configuration,
      tabs: [
        {
          id: "home",
          name: "Home",
          widgets: [widget],
        },
      ],
    };

    expect(isValidConfiguration(updated)).toBe(true);
    await store.save({ configuration: updated, revision: loaded.revision });

    const restarted = await createConfigurationStore(directory);

    expect((await restarted.load()).configuration).toEqual(updated);
    for (const invalidWidgets of [
      [{ ...widget, engine: "javascript:alert(1)" }],
      [{ ...widget, placeholder: "" }],
      [{ ...widget, title: "a".repeat(17) }],
      [widget, widget],
      [{ ...widget, layout: { x: 11, y: 0, w: 6, h: 2 } }],
      [{ ...widget, query: "private" }],
    ]) {
      expect(
        isValidConfiguration({
          ...updated,
          tabs: [{ ...updated.tabs[0], widgets: invalidWidgets }],
        }),
      ).toBe(false);
    }
    await restarted.save({
      configuration,
      revision: (await restarted.load()).revision,
    });
    expect((await restarted.load()).configuration).toEqual(configuration);
    expect(await readFile(filePath, "utf8")).not.toContain("widgets:");
  });

  it("persists custom engines and bangs across restart and refuses invalid replacements", async () => {
    const store = await createConfigurationStore(directory);
    const loaded = await store.load();
    const engines = [
      {
        id: "web",
        name: "Web",
        urlTemplate: "https://example.com/search?q={query}",
      },
      {
        id: "docs",
        name: "Docs",
        urlTemplate: "https://docs.example.com/{query}",
      },
    ];
    const bangs = [
      {
        name: "Web bang",
        bang: "!web",
        urlTemplate: "https://example.com/?q={query}",
      },
      {
        name: "YouTube",
        bang: "!yt",
        urlTemplate: "https://www.youtube.com/results?search_query={query}",
      },
    ];
    const updated: Configuration = {
      ...configuration,
      tabs: [
        {
          id: "home",
          name: "Home",
          widgets: [
            {
              id: "search-custom",
              type: "search",
              title: "Search",
              engine: "web",
              engines,
              bangs,
              placeholder: "Find",
              layout: { x: 0, y: 0, w: 6, h: 2 },
            },
          ],
        },
      ],
    };

    await store.save({ configuration: updated, revision: loaded.revision });

    const restarted = await createConfigurationStore(directory);
    const current = await restarted.load();

    expect(current.configuration).toEqual(updated);
    bangs[1]!.bang = "!WEB";
    await expect(
      restarted.save({ configuration: updated, revision: current.revision }),
    ).rejects.toThrow();
    expect((await restarted.load()).revision).toBe(current.revision);
    expect(
      (await restarted.load()).configuration.tabs[0]?.widgets?.[0],
    ).toHaveProperty("bangs.1.bang", "!yt");
  });

  it("accepts the required grid gap and rejects overlaps, invalid bounds and identifiers", () => {
    const layout = [
      { id: "large", x: 0, y: 0, w: 2, h: 2 },
      { id: "small", x: 2, y: 1, w: 1, h: 1 },
    ];

    expect(isValidGridLayout(layout)).toBe(true);
    for (const invalid of [
      [{ id: "bad", x: -1, y: 0, w: 1, h: 1 }],
      [{ id: "bad", x: 0.5, y: 0, w: 1, h: 1 }],
      [{ id: "bad", x: 11, y: 0, w: 2, h: 1 }],
      [{ id: "bad", x: 0, y: 191, w: 1, h: 2 }],
      [{ id: "bad", x: 0, y: 0, w: 0, h: 1 }],
      [{ id: "bad", x: 0, y: 0, w: 1, h: 1, content: "<script>" }],
      [layout[0], { ...layout[1], x: 1 }],
      [layout[0], { ...layout[1], id: "large" }],
    ]) {
      expect(isValidGridLayout(invalid)).toBe(false);
      expect(
        isValidConfiguration({
          ...configuration,
          tabs: [
            {
              id: "home",
              name: "Home",
              widgets: invalid.map((item) => {
                const { id, ...geometry } = item!;

                return {
                  engines: defaultSearchEngines.map((engine) => ({
                    ...engine,
                  })),
                  bangs: [],

                  id,
                  type: "search",
                  title: "Search",
                  engine: "google",
                  placeholder: "Find",
                  layout: geometry,
                };
              }),
            },
          ],
        }),
      ).toBe(false);
    }
  });

  it("allows 16 characters and rejects 17 for page titles and tab names", () => {
    const valid = {
      ...configuration,
      title: "a".repeat(16),
      tabs: [{ id: "home", name: "b".repeat(16) }],
    };

    expect(isValidConfiguration(valid)).toBe(true);
    expect(isValidConfiguration({ ...valid, title: "a".repeat(17) })).toBe(
      false,
    );

    expect(
      isValidConfiguration({
        ...valid,
        tabs: [{ id: "home", name: "b".repeat(17) }],
      }),
    ).toBe(false);
  });

  it("builds name-based paths and rejects ambiguous or reserved names", () => {
    expect(tabPagePath("My Work")).toBe("/my-work");
    expect(tabPagePath("  Work & Notes  ")).toBe("/work-notes");
    expect(tabPagePath("花")).toBe("/%E8%8A%B1");
    for (const tabs of [
      [
        { id: "first", name: "My Work" },
        { id: "second", name: "my-work" },
      ],
      [{ id: "first", name: "!!!" }],
      [{ id: "first", name: "API" }],
      [{ id: "first", name: "Assets" }],
    ]) {
      expect(isValidConfiguration({ ...configuration, tabs })).toBe(false);
    }
  });

  it.each([
    [],
    [
      { id: "home", name: "Home" },
      { id: "home", name: "Duplicate" },
    ],
    [{ id: "../private", name: "Unsafe" }],
    [{ id: "home", name: " " }],
    Array.from({ length: 33 }, (_unused, index) => ({
      id: `tab-${index}`,
      name: "Tab",
    })),
  ])("rejects empty/duplicate/invalid/excess tabs", (tabs) => {
    expect(isValidConfiguration({ ...configuration, tabs })).toBe(false);
  });
});

describe("Revision-safe configuration writes", () => {
  it("persists grid coordinates through the existing comment-preserving save and restart", async () => {
    await writeFile(
      filePath,
      "# Keep settings\nversion: 2\ntitle: Merlin\ntabs:\n  - id: home\n    name: Home # Keep tab\n",
    );

    const store = await createConfigurationStore(directory);
    const loaded = await store.load();
    const layout = [
      { id: "large", x: 0, y: 0, w: 2, h: 2 },
      { id: "small", x: 2, y: 1, w: 1, h: 1 },
    ];
    const updated = {
      ...loaded.configuration,
      tabs: [
        {
          id: "home",
          name: "Home",
          widgets: layout.map((item) => ({
            engines: defaultSearchEngines.map((engine) => ({ ...engine })),
            bangs: [],

            id: item.id,
            type: "search" as const,
            title: "Search",
            engine: "duckduckgo" as const,
            placeholder: "Find",
            layout: { x: item.x, y: item.y, w: item.w, h: item.h },
          })),
        },
      ],
    };

    await store.save({ configuration: updated, revision: loaded.revision });

    const restarted = await createConfigurationStore(directory);

    expect((await restarted.load()).configuration.tabs[0]?.widgets).toEqual(
      updated.tabs[0]?.widgets,
    );
    expect(await readFile(filePath, "utf8")).toContain("# Keep tab");
    expect(await readFile(filePath, "utf8")).toContain("# Keep settings");

    const current = await restarted.load();

    await restarted.save({
      configuration: {
        ...current.configuration,
        tabs: [{ id: "home", name: "Home" }],
      },
      revision: current.revision,
    });

    expect(
      (await restarted.load()).configuration.tabs[0]?.widgets,
    ).toBeUndefined();
  });

  it("preserves current YAML comments across reorder/rename", async () => {
    const source =
      "# My homepage\nversion: 2\ntitle: Merlin # My title\ntabs:\n  - id: home\n    name: Home\n";

    await writeFile(filePath, source);

    const store = await createConfigurationStore(directory);
    const loaded = await store.load();

    expect(await readFile(filePath, "utf8")).toBe(source);

    const saved = await store.save({
      revision: loaded.revision,
      configuration: {
        ...loaded.configuration,
        title: "Avalon",
        tabs: [
          { id: "home", name: "Personal" },
          { id: "work", name: "Work" },
        ],
      },
    });

    expect(saved.revision).not.toBe(loaded.revision);
    expect(await readFile(filePath, "utf8")).toContain("# My title");
    expect(await readFile(filePath, "utf8")).toContain("# My homepage");

    const commented = (await readFile(filePath, "utf8")).replace(
      "name: Personal",
      "name: Personal # Tab note",
    );

    await writeFile(filePath, commented);

    const current = await store.load();
    const reordered = {
      ...current.configuration,
      tabs: [
        { id: "work", name: "Office" },
        { id: "home", name: "Private" },
      ],
    };

    await store.save({ configuration: reordered, revision: current.revision });
    expect(await readFile(filePath, "utf8")).toContain("# Tab note");

    const restarted = await createConfigurationStore(directory);

    expect((await restarted.load()).configuration).toEqual(reordered);
  });

  it("keeps separate widget files and detects manual tab edits before committing", async () => {
    const store = await createConfigurationStore(directory);
    const initial = await store.load();
    const saved = await store.save({
      configuration: {
        ...configuration,
        tabs: [
          { id: "home", name: "Home", widgets: [] },
          { id: "work", name: "Work", widgets: [] },
        ],
      },
      revision: initial.revision,
    });
    const core = parse(await readFile(filePath, "utf8"));
    const homeFile = join(directory, "tabs", core.tabs[0].widgetsFile);
    const workFile = join(directory, "tabs", core.tabs[1].widgetsFile);

    expect(core.tabs[0].widgetsFile).not.toBe(core.tabs[1].widgetsFile);
    expect(core.tabs[0].widgets).toBeUndefined();
    expect(parse(await readFile(homeFile, "utf8"))).toEqual({ widgets: [] });
    expect(parse(await readFile(workFile, "utf8"))).toEqual({ widgets: [] });

    const edited = "# Manually edited\nwidgets: []\n";

    await writeFile(workFile, edited);
    await expect(
      store.save({
        configuration: saved.configuration,
        revision: saved.revision,
      }),
    ).rejects.toMatchObject({ statusCode: 409 });

    const fresh = await store.load();

    await store.save({
      configuration: { ...fresh.configuration, title: "Updated title" },
      revision: fresh.revision,
    });
    expect(parse(await readFile(filePath, "utf8")).tabs).toEqual(core.tabs);
    expect(await readFile(workFile, "utf8")).toBe(edited);

    await rm(workFile);
    expect(await store.load()).toMatchObject({
      warning: expect.stringContaining("tab file"),
      configuration: { title: "Updated title" },
    });
  });

  it("allows exactly one of two concurrent saves from the same revision", async () => {
    const store = await createConfigurationStore(directory);
    const loaded = await store.load();
    const first = store.save({
      configuration: { ...configuration, title: "First" },
      revision: loaded.revision,
    });
    const second = store.save({
      configuration: { ...configuration, title: "Second" },
      revision: loaded.revision,
    });
    const outcomes = await Promise.allSettled([first, second]);

    expect(outcomes[0]?.status).toBe("fulfilled");
    expect(outcomes[1]).toMatchObject({
      status: "rejected",
      reason: { statusCode: 409 },
    });
    expect((await store.load()).configuration.title).toBe("First");
  });

  it("detects even comment-only manual changes and never overwrites them", async () => {
    const store = await createConfigurationStore(directory);
    const loaded = await store.load();
    const changed = "# External edit\n" + (await readFile(filePath, "utf8"));

    await writeFile(filePath, changed);
    await expect(
      store.save({ configuration, revision: loaded.revision }),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(await readFile(filePath, "utf8")).toBe(changed);
  });

  it("rechecks manual edits made while preparing the temporary file", async () => {
    const store = await createConfigurationStore(directory);
    const loaded = await store.load();
    const original =
      await vi.importActual<typeof import("node:fs/promises")>(
        "node:fs/promises",
      );
    const externalSource = stringify({
      ...configuration,
      title: "Edited on disk",
    });

    vi.mocked(open).mockImplementation(async (path, flags, mode) => {
      if (String(path).endsWith(".tmp")) {
        await writeFile(filePath, externalSource);
      }
      return original.open(path, flags, mode);
    });
    try {
      await expect(
        store.save({ configuration, revision: loaded.revision }),
      ).rejects.toMatchObject({ statusCode: 409 });
      expect(await readFile(filePath, "utf8")).toBe(externalSource);
      expect(
        (await readdir(directory)).filter((name) => name.endsWith(".tmp")),
      ).toEqual([]);
    } finally {
      vi.mocked(open).mockImplementation(original.open);
    }
  });

  it("leaves the original intact when replacement fails, cleans temporary files and permits retry", async () => {
    const store = await createConfigurationStore(directory);
    const loaded = await store.load();
    const original = await readFile(filePath, "utf8");

    vi.mocked(rename).mockRejectedValueOnce(
      new Error("Simulated filesystem failure"),
    );

    await expect(
      store.save({
        configuration: { ...configuration, title: "Changed" },
        revision: loaded.revision,
      }),
    ).rejects.toThrow("filesystem failure");
    expect(await readFile(filePath, "utf8")).toBe(original);
    expect(
      (await readdir(directory)).filter((name) => name.endsWith(".tmp")),
    ).toEqual([]);

    expect(
      (
        await store.save({
          configuration: { ...configuration, title: "Retry" },
          revision: loaded.revision,
        })
      ).configuration.title,
    ).toBe("Retry");
  });

  it("refuses saves over an invalid file or invalid tab data", async () => {
    const store = await createConfigurationStore(directory);
    const loaded = await store.load();

    await expect(
      store.save({
        revision: loaded.revision,
        configuration: { ...configuration, tabs: [] },
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await writeFile(filePath, "title: [");
    await expect(
      store.save({ configuration, revision: loaded.revision }),
    ).rejects.toMatchObject({ statusCode: 503 });
    expect(await readFile(filePath, "utf8")).toBe("title: [");
  });
});
