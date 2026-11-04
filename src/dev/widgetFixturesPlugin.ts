import type { Plugin } from "vite";

// TODO: Remove these development-only endpoints with the widget lifecycle fixtures.
export function widgetFixturesPlugin(): Plugin {
  return {
    name: "widget-lifecycle-fixtures",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(
        "/__widget-fixtures",
        (request, response, next) => {
          const name = request.url?.split("?")[0]?.slice(1);

          if (
            !name ||
            !["fast", "slow", "failure", "offscreen", "inactive"].includes(name)
          ) {
            return next();
          }
          response.setHeader("content-type", "application/json");
          response.setHeader("cache-control", "no-store");
          if (request.method !== "GET") {
            response.statusCode = 405;
            response.end();
            return;
          }

          const timer = setTimeout(
            () => {
              response.statusCode = name === "failure" ? 503 : 200;
              response.end(JSON.stringify({ message: `${name} ready` }));
            },
            name === "slow" ? 10000 : 30,
          );

          response.once("close", () => clearTimeout(timer));
        },
      );
    },
  };
}
