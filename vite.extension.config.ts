import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

const extensionRoot = fileURLToPath(
  new URL("./extensions/firefox-history", import.meta.url),
);

export default defineConfig({
  root: extensionRoot,
  publicDir: false,
  resolve: {
    alias: {
      "~": fileURLToPath(new URL("./src", import.meta.url)),
      "~shared": fileURLToPath(new URL("./shared", import.meta.url)),
    },
  },
  plugins: [
    vue(),
    {
      name: "extension-assets",
      async generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "manifest.json",
          source: await readFile(
            new URL(
              "./extensions/firefox-history/manifest.json",
              import.meta.url,
            ),
            "utf8",
          ),
        });
        this.emitFile({
          type: "asset",
          fileName: "merlin-logo.svg",
          source: await readFile(
            new URL("./public/merlin-logo.svg", import.meta.url),
            "utf8",
          ),
        });
      },
    },
  ],
  build: {
    outDir: fileURLToPath(new URL("./dist/extension", import.meta.url)),
    emptyOutDir: true,
    target: "es2022",
    modulePreload: false,
    rollupOptions: {
      input: {
        options: `${extensionRoot}/options.html`,
        newtab: `${extensionRoot}/newtab.html`,
        background: fileURLToPath(
          new URL("./src/extension/background.ts", import.meta.url),
        ),
        content: fileURLToPath(
          new URL("./src/extension/content.ts", import.meta.url),
        ),
      },
      output: { entryFileNames: "[name].js" },
    },
  },
});
