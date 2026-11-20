import type { Component } from "vue";

export interface WidgetModule {
  component: Component;
  loadData?: (signal: AbortSignal) => Promise<unknown>;
}

export type WidgetLoader = () => Promise<WidgetModule>;

export const widgetRegistry: Readonly<Record<string, WidgetLoader>> = {
  search: () => import("~/widgets/search"),
  rss: () => import("~/widgets/rss"),
};
