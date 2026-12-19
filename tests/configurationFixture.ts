import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { stringify } from "yaml";

import { splitConfigurationFiles } from "../server/configurationFiles.ts";
import type { Configuration } from "../shared/configuration.ts";

export async function writeConfigurationFixture(
  directory: string,
  configuration: Configuration,
): Promise<void> {
  const { core, newFiles } = splitConfigurationFiles(stringify(configuration));
  const tabsDirectory = join(directory, "tabs");

  await mkdir(tabsDirectory, { recursive: true });
  await Promise.all(
    newFiles.map(({ filename, source }) =>
      writeFile(join(tabsDirectory, filename), source),
    ),
  );
  await writeFile(join(directory, "config.yaml"), core);
}
