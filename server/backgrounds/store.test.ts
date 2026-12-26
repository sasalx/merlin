import { mkdtemp, rm, symlink, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createConfigurationStore } from "#server/configuration/store";

const webp = Buffer.from(
  "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AA/v89WAAAAA==",
  "base64",
);
let directory: string;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "merlin-backgrounds-"));
});

afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});

describe("Stored tab backgrounds", () => {
  it("keeps a shared image until its final tab reference is removed", async () => {
    let store = await createConfigurationStore(directory);
    const imageId = await store.backgrounds.storeBackground(webp);
    const expiredImage = await store.backgrounds.storeBackground(webp);
    const freshImage = await store.backgrounds.storeBackground(webp);
    const expired = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const initial = await store.load();

    await store.save({
      revision: initial.revision,
      configuration: {
        ...initial.configuration,
        tabs: [
          { id: "home", name: "Home", backgroundId: imageId },
          { id: "work", name: "Work", backgroundId: imageId },
        ],
      },
    });
    for (const id of [imageId, expiredImage]) {
      await utimes(
        join(directory, "backgrounds", `${id}.webp`),
        expired,
        expired,
      );
    }

    store = await createConfigurationStore(directory);

    const loaded = await store.load();

    expect(loaded.configuration.tabs.map((tab) => tab.backgroundId)).toEqual([
      imageId,
      imageId,
    ]);
    await store.removeExpiredBackgrounds();
    expect(await store.backgrounds.openBackground(expiredImage)).toBeNull();

    const fresh = await store.backgrounds.openBackground(freshImage);

    expect(fresh).not.toBeNull();
    await fresh?.handle.close();

    const oneRemaining = await store.save({
      revision: loaded.revision,
      configuration: {
        ...loaded.configuration,
        tabs: [
          { id: "home", name: "Home" },
          { id: "work", name: "Work", backgroundId: imageId },
        ],
      },
    });

    await store.removeExpiredBackgrounds();

    const shared = await store.backgrounds.openBackground(imageId);

    expect(await shared?.handle.readFile()).toEqual(webp);
    await shared?.handle.close();
    await store.save({
      revision: oneRemaining.revision,
      configuration: initial.configuration,
    });
    await store.removeExpiredBackgrounds();
    expect(await store.backgrounds.openBackground(imageId)).toBeNull();
  });

  it("rejects missing, symlinked, and malformed references without replacing the configuration", async () => {
    const store = await createConfigurationStore(directory);
    const initial = await store.load();
    const linked = "a".repeat(32);

    await symlink(
      join(directory, "config.yaml"),
      join(directory, "backgrounds", `${linked}.webp`),
    );
    expect(await store.backgrounds.openBackground(linked)).toBeNull();
    expect(await store.backgrounds.openBackground("../config.yaml")).toBeNull();
    for (const backgroundId of ["b".repeat(32), linked, "../config.yaml"]) {
      await expect(
        store.save({
          revision: initial.revision,
          configuration: {
            ...initial.configuration,
            tabs: [{ id: "home", name: "Home", backgroundId }],
          },
        }),
      ).rejects.toMatchObject({
        statusCode: backgroundId.length === 32 ? 422 : 400,
      });
    }
    expect(await store.load()).toEqual(initial);
  });
});
