// Lance tous les tests du projet qui tournent sans reseau ni serveur, l'un
// apres l'autre, et affiche un resume (etape 1, dec. 2026). Le reseau est
// coupe dans chaque test (scripts/test-helpers/no-network.mjs).
// Lancement : node scripts/test-tout.mjs   (ou avec un mot du nom : node scripts/test-tout.mjs etape1)
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const SKIP = new Set([
  "scripts/seo/test-rendu-build.mjs", // demande une compilation (next build) et un serveur
  "scripts/securite/test-attaque-exterieure.mjs", // vise la vraie base : lance par Julien seulement
  "scripts/test-tout.mjs",
]);
const files = [];
const walk = (dir) => {
  for (const e of readdirSync(join(root, dir))) {
    const p = `${dir}/${e}`;
    if (statSync(join(root, p)).isDirectory()) {
      if (!/test-helpers|stubs/.test(p)) walk(p);
    } else if (/^test-.*\.(mts|mjs|ts)$/.test(e) && !SKIP.has(p)) files.push(p);
  }
};
walk("scripts");
const word = process.argv[2];
let bad = 0;
for (const f of files.sort().filter((x) => !word || x.includes(word))) {
  const r = spawnSync(process.execPath, ["--import", "./scripts/test-helpers/no-network.mjs", "--import", "tsx", f], { cwd: root, env: { ...process.env, TESTS_SANS_RESEAU: "1" }, encoding: "utf8", timeout: 240_000, maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout ?? ""}\n${r.stderr ?? ""}`;
  const ok = r.status === 0;
  if (!ok) bad++;
  const last = (r.stdout?.trim() || out).trim().split("\n").filter((l) => l.trim()).pop() ?? "";
  console.log(`${ok ? "OK    " : "ECHEC "} ${f} : ${last.slice(0, 140)}`);
  if (!ok) {
    const lines = out.split("\n");
    const i = lines.map((l, k) => (/^\s*(FAIL|ECHEC|KO|✗|not ok)/.test(l) ? k : -1)).filter((k) => k >= 0);
    const show = i.length ? i.slice(0, 12).flatMap((k) => lines.slice(k, k + 4)) : lines.slice(-15);
    console.log(show.map((l) => `        ${l.slice(0, 300)}`).join("\n"));
  }
}
console.log(bad ? `\n${bad} fichier(s) de test en echec` : "\nTous les tests sont reussis");
process.exit(bad ? 1 : 0);
