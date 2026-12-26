import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../", import.meta.url));
const manifest = new URL("../package.json", import.meta.url);

function git(args, stdio = "pipe") {
  return execFileSync("git", args, { cwd: project, encoding: "utf8", stdio });
}

function releaseApp(bump) {
  const parts = ["major", "minor", "patch"];
  const bumpIndex = parts.indexOf(bump);

  if (process.argv.length !== 3 || bumpIndex === -1) {
    throw new Error("Usage: pnpm release <major|minor|patch>");
  }
  if (git(["status", "--porcelain"])) {
    throw new Error("Commit or stash your changes before releasing.");
  }

  const branch = git(["branch", "--show-current"]).trim();

  if (!branch) {
    throw new Error("Check out a branch before releasing.");
  }
  git(["remote", "get-url", "--push", "origin"]);

  const original = readFileSync(manifest, "utf8");
  const metadata = JSON.parse(original);
  const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

  if (
    typeof metadata.version !== "string" ||
    !stableVersion.test(metadata.version)
  ) {
    throw new Error("package.json must have a major.minor.patch version.");
  }
  metadata.version = metadata.version
    .split(".")
    .map((part, index) => {
      if (index < bumpIndex) {
        return part;
      }
      return index === bumpIndex ? (BigInt(part) + 1n).toString() : "0";
    })
    .join(".");

  const tag = `v${metadata.version}`;

  if (git(["tag", "--list", tag]).trim()) {
    throw new Error(`Tag ${tag} already exists.`);
  }

  const updated = `${JSON.stringify(metadata, null, 2)}\n`;

  writeFileSync(manifest, updated);
  try {
    git(
      ["commit", "--only", "-m", `Release ${tag}`, "--", "package.json"],
      "inherit",
    );
  } catch (error) {
    if (readFileSync(manifest, "utf8") === updated) {
      writeFileSync(manifest, original);
    }
    throw error;
  }
  git(["tag", "-a", tag, "-m", `Release ${tag}`], "inherit");

  try {
    git(
      [
        "push",
        "--atomic",
        "origin",
        `HEAD:refs/heads/${branch}`,
        `refs/tags/${tag}`,
      ],
      "inherit",
    );
  } catch {
    throw new Error(
      `Release ${tag} is ready locally. From the same branch, retry with git push --atomic origin HEAD refs/tags/${tag}.`,
    );
  }
}

try {
  releaseApp(process.argv[2]);
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
