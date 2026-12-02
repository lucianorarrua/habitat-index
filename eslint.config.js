import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.turbo/**", "packages/db/migrations/**", "evals/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Pipeline layers: a slice's domain/ and application/ know neither infrastructure/, nor another
    // slice, nor the database. Only the composition root (src/composition.ts) wires the slices.
    files: ["apps/pipeline/src/*/domain/**/*.ts", "apps/pipeline/src/*/application/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { regex: "(^|/)infrastructure(/|$)", message: "domain/ and application/ do not import infrastructure/." },
            { regex: "^\\.\\./\\.\\./", message: "A slice does not import another slice from domain/ or application/." },
            { regex: "^(@habitat/db|drizzle-orm|postgres)(/|$)", message: "The database lives in infrastructure/." },
          ],
        },
      ],
    },
  },
);
