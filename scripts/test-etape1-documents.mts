// Etape 1 (dec. 2026) : documents de securite a jour avec le code. Chaque
// variable lue par le code est dans rotation-des-cles.md, aucun tiret long ni
// moyen, aucune valeur secrete. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1-documents.mts
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";

let pass = 0;
let fail = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};
const walk = (dir: string): string[] => readdirSync(dir).flatMap((e) => (statSync(`${dir}/${e}`).isDirectory() ? walk(`${dir}/${e}`) : [`${dir}/${e}`]));
const read = (f: string) => readFileSync(f, "utf8");

/** Donnees par la plateforme ou reglages locaux : rien a changer en cas de vol. */
const PLATFORM = /^(NODE_ENV|CI|VERCEL(_ENV|_URL|_GIT_[A-Z_]+|_REGION)?|BUILD_TIMESTAMP|NEXT_RUNTIME|NEXT_PHASE|PORT|HOME)$/;

test("rotation-des-cles.md : chaque variable du code y figure", () => {
  const doc = read("docs/securite/rotation-des-cles.md");
  const names = new Set<string>();
  for (const f of [...["app", "components", "lib", "i18n"].flatMap(walk), "proxy.ts", "next.config.ts", "scripts/backup-supabase-to-r2.mjs", "scripts/restore-backup.mjs"].filter((x) => /\.(ts|tsx|mjs)$/.test(x))) {
    for (const m of read(f).matchAll(/(?:process\.env|\benv)(?:\.|\[["'])([A-Z][A-Z0-9_]{2,})/g)) if (!PLATFORM.test(m[1])) names.add(m[1]);
  }
  const missing = [...names].filter((n) => !doc.includes(`\`${n}\``)).sort();
  assert.ok(missing.length === 0, `absentes du document : ${missing.join(", ")}`);
});
const DOCS = [...walk("docs/securite"), "docs/textes-a-valider-etape1.md", "docs/bilan-etape1.md"].filter((f) => f.endsWith(".md") && existsSync(f));
test("documents de l'etape 1 : aucun tiret long ni moyen", () => {
  const bad = DOCS.flatMap((f) => read(f).split("\n").map((l, i) => (/[–—]/.test(l) ? `${f}:${i + 1}` : "")).filter(Boolean));
  assert.deepEqual(bad, []);
});
test("documents de l'etape 1 : aucune valeur de .env.local, aucun jeton", () => {
  const values = existsSync(".env.local") ? read(".env.local").split("\n").map((l) => l.match(/^([A-Z0-9_]+)=["']?(.{12,}?)["']?\s*$/)).filter((m) => m && !m[1].startsWith("NEXT_PUBLIC_") && /(SECRET|KEY|TOKEN|PASSWORD|SALT|DB_URL)/.test(m[1])).map((m) => m![2]) : [];
  for (const f of DOCS) {
    const s = read(f);
    assert.ok(!values.some((v) => s.includes(v)), `${f} contient une valeur secrete`);
    assert.ok(!/eyJ[A-Za-z0-9_-]{20,}|sk-ant-|-----BEGIN/.test(s), f);
  }
});

console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
