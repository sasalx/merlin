import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import { defineConfig, type Plugin } from "vite";

const startupEntry = fileURLToPath(
  new URL("./src/api/configurationStartup.ts", import.meta.url),
);
const configurationStartup: Plugin = {
  name: "merlin-configuration-startup",
  transformIndexHtml: {
    order: "post",
    handler(_html, { bundle }) {
      const entry =
        bundle &&
        Object.values(bundle).find(
          (output) =>
            output.type === "chunk" && output.facadeModuleId === startupEntry,
        );

      if (bundle && !entry) {
        throw new Error("Missing the configuration startup entry.");
      }
      return [
        {
          tag: "script",
          attrs: {
            src: entry
              ? `/${entry.fileName}`
              : "/src/api/configurationStartup.ts",
            type: "module",
            async: true,
          },
          injectTo: "head-prepend",
        },
      ];
    },
  },
};

export default defineConfig({
  resolve: {
    alias: {
      "~": fileURLToPath(new URL("./src", import.meta.url)),
      "~shared": fileURLToPath(new URL("./shared", import.meta.url)),
    },
  },
  plugins: [vue(), configurationStartup],
  build: {
    outDir: "dist/client",
    target: "es2022",
    rolldownOptions: {
      input: {
        index: fileURLToPath(new URL("./index.html", import.meta.url)),
        "configuration-startup": startupEntry,
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3000",
        changeOrigin: false,
      },
    },
  },
});
