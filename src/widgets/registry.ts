import type { Component } from "vue";

export interface WidgetModule {
  component: Component;
  loadData?: (signal: AbortSignal) => Promise<unknown>;
}

export type WidgetLoader = () => Promise<WidgetModule>;

// Real widget types are added here when their implementation stage begins.
// TODO: Remove development entries once real widgets cover lifecycle tests.
export const widgetRegistry: Readonly<Record<string, WidgetLoader>> =
  import.meta.env.DEV
    ? {
        "fixture-fast": () => import("~/dev/widgets/fast"),
        "fixture-slow": () => import("~/dev/widgets/slow"),
        "fixture-failure": () => import("~/dev/widgets/failure"),
        "fixture-offscreen": () => import("~/dev/widgets/offscreen"),
        "fixture-inactive": () => import("~/dev/widgets/inactive"),
        "fixture-render-error": () => import("~/dev/widgets/renderError"),
      }
    : {};
