import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const project = fileURLToPath(new URL("../", import.meta.url));
const manifest = new URL("../package.json", import.meta.url);
const changelog = new URL("../CHANGELOG.md", import.meta.url);
const changelogTitle = "# Changelog\n";
const stableVersion = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const commitFormat = /^(\w+)(?:\(([\w./-]+)\))?(!)?: (.+)$/;

function git(args, stdio = "pipe") {
  return execFileSync("git", args, { cwd: project, encoding: "utf8", stdio });
}

function getCleanBranch() {
  if (git(["status", "--porcelain"])) {
    throw new Error("Commit or stash your changes first.");
  }

  const branch = git(["branch", "--show-current"]).trim();

  if (!branch) {
    throw new Error("Check out a branch first.");
  }
  return branch;
}

function parseManifest(source) {
  const metadata = JSON.parse(source);

  if (
    typeof metadata.version !== "string" ||
    !stableVersion.test(metadata.version)
  ) {
    throw new Error("package.json must have a major.minor.patch version.");
  }
  return metadata;
}

function generateChangelogEntry(version) {
  const previousTag = git([
    "tag",
    "--merged",
    "HEAD",
    "--sort=-version:refname",
  ])
    .split("\n")
    .find((tag) => tag.startsWith("v") && stableVersion.test(tag.slice(1)));
  const range = previousTag ? `${previousTag}..HEAD` : "HEAD";
  const subjects = git(["log", "--no-merges", "--format=%s", range])
    .trim()
    .split("\n")
    .filter(Boolean);
  const sections = new Map([
    ["Breaking changes", []],
    ["Features", []],
    ["Fixes", []],
    ["Maintenance", []],
    ["Other changes", []],
  ]);
  const headings = { feat: "Features", fix: "Fixes", chore: "Maintenance" };

  for (const subject of subjects) {
    const [, type, scope, breaking, summary = subject] =
      commitFormat.exec(subject) ?? [];

    if (type === "release") {
      continue;
    }

    const heading = breaking
      ? "Breaking changes"
      : Object.hasOwn(headings, type)
        ? headings[type]
        : "Other changes";
    const description = summary.replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const entry = scope ? `\`${scope}\` — ${description}` : description;

    sections.get(heading).push(`- ${entry}`);
  }

  const body = Array.from(sections)
    .filter(([, entries]) => entries.length)
    .map(([heading, entries]) => `### ${heading}\n\n${entries.join("\n")}`)
    .join("\n\n");

  return `## ${version}\n\n${body || "No changes."}`;
}

function readReleaseNotes(version) {
  const entry = readFileSync(changelog, "utf8")
    .split(/^## /m)
    .find((section) => section.startsWith(`${version}\n`))
    ?.slice(version.length)
    .trim();

  if (!entry) {
    throw new Error(`CHANGELOG.md has no release notes for ${version}.`);
  }
  return entry;
}

function bumpAppVersion(bump) {
  const bumpIndex = ["major", "minor", "patch"].indexOf(bump);

  if (bumpIndex === -1) {
    throw new Error("Usage: pnpm version:bump <major|minor|patch>");
  }
  getCleanBranch();

  const original = readFileSync(manifest, "utf8");
  const metadata = parseManifest(original);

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

  const originalChangelog = readFileSync(changelog, "utf8");
  const previousEntries = originalChangelog.slice(changelogTitle.length).trim();
  const entry = generateChangelogEntry(metadata.version);
  const files = [
    {
      path: manifest,
      original,
      updated: `${JSON.stringify(metadata, null, 2)}\n`,
    },
    {
      path: changelog,
      original: originalChangelog,
      updated: `${[changelogTitle.trim(), entry, previousEntries].filter(Boolean).join("\n\n")}\n`,
    },
  ];

  try {
    for (const { path, updated } of files) {
      writeFileSync(path, updated);
    }
    git(
      [
        "commit",
        "--only",
        "-m",
        `release(app): ${metadata.version}`,
        "--",
        "package.json",
        "CHANGELOG.md",
      ],
      "inherit",
    );
  } catch (error) {
    for (const { path, original, updated } of files) {
      if (readFileSync(path, "utf8") === updated) {
        writeFileSync(path, original);
      }
    }
    throw error;
  }
}

function releaseApp() {
  const branch = getCleanBranch();
  const { version } = parseManifest(readFileSync(manifest, "utf8"));
  const tag = `v${version}`;
  const tagRef = `refs/tags/${tag}`;

  readReleaseNotes(version);
  git(["remote", "get-url", "--push", "origin"]);
  if (git(["tag", "--list", tag]).trim()) {
    if (
      git(["rev-parse", `${tagRef}^{commit}`]) !== git(["rev-parse", "HEAD"])
    ) {
      throw new Error(`Tag ${tag} already points to a different commit.`);
    }
  } else {
    git(["tag", "-a", tag, "-m", `Release ${tag}`], "inherit");
  }

  try {
    git(
      ["push", "--atomic", "origin", `HEAD:refs/heads/${branch}`, tagRef],
      "inherit",
    );
  } catch {
    throw new Error(
      `Release ${tag} is ready locally. After resolving the push error, rerun pnpm release from the same commit.`,
    );
  }
}

try {
  const [command, ...args] = process.argv.slice(2);

  if (command === "bump" && args.length === 1) {
    bumpAppVersion(args[0]);
  } else if (command === "publish" && args.length === 0) {
    releaseApp();
  } else if (command === "notes" && args.length === 0) {
    const { version } = parseManifest(readFileSync(manifest, "utf8"));

    process.stdout.write(`${readReleaseNotes(version)}\n`);
  } else {
    throw new Error(
      "Usage: pnpm version:bump <major|minor|patch> or pnpm release",
    );
  }
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
