import eslint from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import tseslint from "typescript-eslint";

const files = ["apps/**/*.{ts,tsx}", "packages/**/*.{ts,tsx}"];

export default tseslint.config(
  {
    ignores: ["**/dist/**", "pnpm-lock.yaml", "**/*.lock"],
  },
  {
    files,
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      eslintConfigPrettier,
    ],
  },
);
