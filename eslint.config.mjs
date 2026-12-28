import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // generated backup of src/, not part of the app
    "restore-src.cjs",
    // generated WebAssembly glue (tools/sparrow-wasm)
    "public/nest/sparrow/nw.js",
  ]),
]);

export default eslintConfig;
