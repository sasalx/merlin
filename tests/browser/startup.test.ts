import { setTimeout } from "node:timers/promises";
import { describe, expect, it } from "vitest";

import {
  createSearchWidgetFixture,
  createWidgetConfiguration,
} from "./fixtures.ts";
import {
  browser,
  loadBrowserConfiguration,
  origin,
  setupBrowserTests,
} from "./setup.ts";

describe.skipIf(process.env.MERLIN_MEASURE_STARTUP !== "1")(
  "Firefox startup measurement",
  () => {
    let configurationDelay = 0;

    setupBrowserTests({
      clientDir: process.env.MERLIN_MEASURE_CLIENT_DIR ?? "dist/client",
      async beforeConfigurationLoad() {
        if (configurationDelay) {
          await setTimeout(configurationDelay);
        }
      },
    });

    async function measureNavigation() {
      await browser.url(origin);
      await browser
        .$("aria/Web search query")
        .waitForDisplayed({ interval: 25 });

      const searchObserved = await browser.execute(() => performance.now());

      await browser.waitUntil(
        () =>
          browser.execute(
            () =>
              performance.getEntriesByName("first-contentful-paint").length > 0,
          ),
        { interval: 25 },
      );

      const sample = await browser.execute(() => {
        const resources = performance
          .getEntriesByType("resource")
          .filter(
            (entry): entry is PerformanceResourceTiming =>
              entry instanceof PerformanceResourceTiming,
          );
        const configuration = resources.filter(
          (entry) => new URL(entry.name).pathname === "/api/configuration",
        );
        const assets = resources.filter((entry) =>
          /\.(?:css|js)$/.test(new URL(entry.name).pathname),
        );

        return {
          firstContent:
            performance.getEntriesByName("first-contentful-paint")[0]
              ?.startTime ?? 0,
          configurationReady: configuration[0]?.responseEnd ?? 0,
          configurationRequests: configuration.length,
          assetBytes: assets.reduce(
            (total, entry) => total + entry.decodedBodySize,
            0,
          ),
          assetTransferBytes: assets.reduce(
            (total, entry) => total + entry.transferSize,
            0,
          ),
        };
      });

      expect(sample.configurationRequests).toBe(1);
      expect(sample.firstContent).toBeGreaterThan(0);
      return { ...sample, searchObserved };
    }

    it("measures one Search widget with cold and warm assets and controlled API delay", async () => {
      const fixture = createWidgetConfiguration([createSearchWidgetFixture()]);

      fixture.theme = { background: "#17213a" };
      await loadBrowserConfiguration(fixture);

      for (const delay of [0, 120]) {
        configurationDelay = delay;

        for (let sample = 0; sample < 4; sample++) {
          await browser.reloadSession();

          let measurements = await measureNavigation();

          console.info(
            JSON.stringify({ delay, cache: "cold", ...measurements }),
          );
          await browser.url("about:blank");
          measurements = await measureNavigation();
          console.info(
            JSON.stringify({ delay, cache: "warm", ...measurements }),
          );
        }
      }
    }, 120_000);
  },
);
