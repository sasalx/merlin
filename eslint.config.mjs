import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier/flat";
import simpleImportSort from "eslint-plugin-simple-import-sort";
import vue from "eslint-plugin-vue";
import globals from "globals";
import tseslint from "typescript-eslint";

const declarationSpacing = [
  { blankLine: "always", prev: ["const", "let", "var"], next: "*" },
  { blankLine: "always", prev: "*", next: ["const", "let", "var"] },
  {
    blankLine: "any",
    prev: ["const", "let", "var"],
    next: ["const", "let", "var"],
  },
];

export default defineConfig(
  globalIgnores([
    "dist/**",
    "coverage/**",
    "artifacts/**",
    "data/**",
    "private/**",
    "patches/**",
  ]),
  {
    files: ["**/*.{js,mjs,cjs,ts,vue}"],
    extends: [js.configs.recommended],
    plugins: { "simple-import-sort": simpleImportSort },
    rules: {
      "simple-import-sort/imports": [
        "error",
        {
          groups: [
            ["^node:", "^@?\\w"],
            [
              "^~/components",
              "\\.vue\\u0000?$",
              "^~/(?:utils?|helpers)(?:/|$)",
            ],
            ["^"],
          ],
        },
      ],
    },
  },
  {
    files: ["**/*.{ts,vue}"],
    extends: [tseslint.configs.recommended],
  },
  {
    files: ["**/*.vue"],
    extends: [vue.configs["flat/recommended"]],
    languageOptions: {
      parserOptions: { parser: tseslint.parser },
    },
  },
  {
    files: ["src/**/*.{ts,vue}"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["src/extension/**/*.{ts,vue}"],
    languageOptions: { globals: { browser: "readonly" } },
  },
  {
    files: ["server/**/*.ts", "scripts/**/*.mjs", "*.{js,mjs,cjs,ts}"],
    languageOptions: { globals: globals.node },
  },
  prettier,
  {
    rules: {
      curly: ["error", "all"],
      "padding-line-between-statements": ["error", ...declarationSpacing],
    },
  },
  {
    files: ["**/*.{test,spec}.{js,mjs,cjs,ts,tsx}"],
    rules: {
      "padding-line-between-statements": [
        "error",
        ...declarationSpacing,
        {
          blankLine: "always",
          prev: "multiline-expression",
          next: "multiline-expression",
        },
      ],
    },
  },
);
