import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const extensionDir = fileURLToPath(
  new URL("../dist/extension", import.meta.url),
);
const manifest = JSON.parse(
  readFileSync(join(extensionDir, "manifest.json"), "utf8"),
);
const archive = join(
  extensionDir,
  "..",
  `merlin-firefox-${manifest.version}.zip`,
);

execFileSync(
  "bsdtar",
  ["--format", "zip", "-cf", archive, "--", ...readdirSync(extensionDir)],
  { cwd: extensionDir, stdio: "inherit" },
);
