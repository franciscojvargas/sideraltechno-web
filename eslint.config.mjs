import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  // Lo que genera la compilación no se analiza.
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);
