import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/.turbo/**", "packages/db/migrations/**", "evals/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Capas del pipeline: domain/ y application/ de un slice no conocen infrastructure/,
    // ni otro slice, ni la base de datos. Solo la composición (src/composicion.ts) arma los slices.
    files: ["apps/pipeline/src/*/domain/**/*.ts", "apps/pipeline/src/*/application/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { regex: "(^|/)infrastructure(/|$)", message: "domain/ y application/ no importan infrastructure/." },
            { regex: "^\\.\\./\\.\\./", message: "Un slice no importa otro slice desde domain/ ni application/." },
            { regex: "^(@habitat/db|drizzle-orm|postgres)(/|$)", message: "La base de datos vive en infrastructure/." },
          ],
        },
      ],
    },
  },
);
