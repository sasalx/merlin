import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach } from "vitest";
import { remote } from "webdriverio";
import { parse, stringify } from "yaml";

import { createApp } from "../../server/app.ts";
import type { Configuration } from "../../shared/configuration.ts";

export const origin = "http://127.0.0.1:4187";
export const headless = process.env.BROWSER_HEADLESS !== "0";
export let browser: Awaited<ReturnType<typeof remote>>;

let directory: string | undefined;

const fixture: Configuration = {
  version: 2,
  title: "Browser test",
  tabs: [
    { id: "home", name: "Home" },
    { id: "work", name: "Work" },
  ],
};

export function setupBrowserTests(
  options: {
    firefoxPreferences?: Record<string, string | number | boolean>;
    systemAccess?: boolean;
    beforeConfigurationLoad?: () => Promise<void>;
  } = {},
): void {
  let app: Awaited<ReturnType<typeof createApp>> | undefined;

  beforeAll(async () => {
    directory = await mkdtemp(join(tmpdir(), "merlin-browser-"));
    await writeFile(join(directory, "config.yaml"), stringify(fixture));
    app = await createApp({
      host: "127.0.0.1",
      port: 4187,
      publicOrigin: origin,
      dataDir: directory,
      clientDir: resolve("dist/client"),
    });
    if (options.beforeConfigurationLoad) {
      app.addHook("onRequest", async (request) => {
        if (request.method === "GET" && request.url === "/api/configuration") {
          await options.beforeConfigurationLoad?.();
        }
      });
    }
    await app.listen({ host: "127.0.0.1", port: 4187 });

    const previousSystemAccess = process.env.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS;

    if (options.systemAccess) {
      process.env.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = "1";
    }
    try {
      browser = await remote({
        logLevel: "error",
        connectionRetryCount: 0,
        waitforTimeout: 5000,
        capabilities: {
          browserName: "firefox",
          "moz:firefoxOptions": {
            args: headless ? ["-headless"] : [],
            prefs: options.firefoxPreferences ?? {},
          },
        },
      });
    } finally {
      if (previousSystemAccess === undefined) {
        delete process.env.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS;
      } else {
        process.env.MOZ_REMOTE_ALLOW_SYSTEM_ACCESS = previousSystemAccess;
      }
    }
  });

  beforeEach(async () => {
    await browser.mockRestoreAll();
    await writeFile(join(directory!, "config.yaml"), stringify(fixture));
    await resizeBrowserViewport(1440, 900);
    await browser.url(origin);
    await browser.$("aria/Edit homepage").waitForEnabled();
  });

  afterEach(async (context) => {
    if (context.task.result?.state === "fail" && browser) {
      await mkdir("artifacts/browser", { recursive: true });
      await browser.saveScreenshot(`artifacts/browser/${context.task.id}.png`);
    }
  });

  afterAll(async () => {
    try {
      await browser?.deleteSession();
    } finally {
      try {
        await app?.close();
      } finally {
        if (directory) {
          await rm(directory, { recursive: true, force: true });
        }
      }
    }
  });
}

export async function resizeBrowserViewport(
  width: number,
  height: number,
): Promise<void> {
  if (headless) {
    await browser.setViewport({ width, height });
  } else {
    // Firefox's BiDi viewport resize hangs in the headed desktop session.
    await browser.setWindowSize(width, height);
  }
}

export async function loadBrowserConfiguration(
  configuration: Configuration,
): Promise<void> {
  await writeFile(join(directory!, "config.yaml"), stringify(configuration));
  await browser.url(origin);
  await browser.$("aria/Edit homepage").waitForEnabled();
}

export async function saveAndReloadHomepage(): Promise<void> {
  await browser.$("button=Save").click();
  await browser.$("aria/Edit homepage").waitForEnabled();
  await browser.refresh();
  await browser.$("aria/Edit homepage").waitForEnabled();
}

export async function readSavedBrowserConfiguration(): Promise<Configuration> {
  return parse(
    await readFile(join(directory!, "config.yaml"), "utf8"),
  ) as Configuration;
}
