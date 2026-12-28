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
    // Copies de travail, sorties d'essai et brouillons non suivis par git :
    // ce n'est pas le code du site. Aucune regle n'est baissee.
    ".claude/**",
    ".remember/**",
    "scripts/output/**",
    "**/._*",
    "**/_*.tmp.*",
  ]),
]);

export default eslintConfig;
