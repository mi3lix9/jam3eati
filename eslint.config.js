//  @ts-check

import { tanstackConfig } from "@tanstack/eslint-config"

export default [
  ...tanstackConfig,
  {
    rules: {
      "import/no-cycle": "off",
      "import/order": "off",
      "import/consistent-type-specifier-style": "off",
      "sort-imports": "off",
      "@typescript-eslint/array-type": "off",
      "@typescript-eslint/require-await": "off",
      "pnpm/json-enforce-catalog": "off",
    },
  },
  {
    // src/components/ui is vendored by the shadcn CLI; keep it pristine.
    // public/ is served as-is (plain browser JS, outside the TS project).
    ignores: [
      "eslint.config.js",
      ".prettierrc",
      "src/components/ui/**",
      "public/**",
    ],
  },
]
