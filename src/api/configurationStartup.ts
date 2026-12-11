import type { ConfigurationStartupWindow } from "~/api/configuration";

const startup = window as ConfigurationStartupWindow;

if (startup.merlinInitialConfiguration === undefined) {
  const controller = new AbortController();
  const response = fetch("/api/configuration", {
    signal: controller.signal,
    cache: "no-store",
    credentials: "omit",
    redirect: "error",
  });

  startup.merlinInitialConfiguration = { controller, response };
  // The app handles the failure when it takes ownership of the request.
  void response.catch(() => {});
}
