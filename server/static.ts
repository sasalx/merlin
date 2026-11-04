import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

interface StaticAsset {
  body: Buffer;
  contentType: string;
  cacheControl: string;
}

// Only built entry points and hashed JS/CSS are exposed. Request paths are never
// passed to the filesystem. app.ts also serves this HTML for known tab routes;
// there is no general SPA fallback or data-directory mount.
export async function loadStaticAssets(
  clientDir: string,
): Promise<Map<string, StaticAsset>> {
  const assets = new Map<string, StaticAsset>();

  async function add(
    route: string,
    file: string,
    contentType: string,
    immutable = false,
  ): Promise<void> {
    if (!(await lstat(file)).isFile()) {
      throw new Error(`Static entry must be a regular file: ${route}`);
    }
    assets.set(route, {
      body: await readFile(file),
      contentType,
      cacheControl: immutable
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    });
  }

  await add("/", join(clientDir, "index.html"), "text/html; charset=utf-8");

  const index = assets.get("/");

  if (index) {
    assets.set("/index.html", index);
  }

  await add("/favicon.svg", join(clientDir, "favicon.svg"), "image/svg+xml");
  await add(
    "/merlin-logo.svg",
    join(clientDir, "merlin-logo.svg"),
    "image/svg+xml",
  );

  const assetDir = join(clientDir, "assets");

  if (!(await lstat(assetDir)).isDirectory()) {
    throw new Error("Built assets must be a regular directory.");
  }

  for (const entry of await readdir(assetDir, { withFileTypes: true })) {
    if (!entry.isFile() || !/^[\w-]+-[\w-]{8,}\.(js|css)$/.test(entry.name)) {
      continue;
    }
    await add(
      `/assets/${entry.name}`,
      join(assetDir, entry.name),
      entry.name.endsWith(".js")
        ? "text/javascript; charset=utf-8"
        : "text/css; charset=utf-8",
      true,
    );
  }

  const routes = [...assets.keys()];

  if (
    !routes.some((route) => route.endsWith(".js")) ||
    !routes.some((route) => route.endsWith(".css"))
  ) {
    throw new Error("Build is incomplete: expected JavaScript and CSS assets.");
  }

  return assets;
}
