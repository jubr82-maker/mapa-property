// Audit du 28 decembre 2026, lot 6 : documents de securite (D3, D4, D18, D25,
// D26, D29). Prouve la logique de scripts/test-etape1-documents.mts, qui
// reste lance par Julien. Aucun fichier de cles ouvert, aucun reseau, fausses
// cles calculees a partir de noms fixes : meme resultat a chaque passage.
// Lancement : pnpm test:documents
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { clesDansDocument, tiretsLongs, variablesAbsentes, variablesLues } from "./securite/controle-documents.mjs";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let reussis = 0;
let echecs = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`OK   ${nom}`);
  } catch (e) {
    echecs++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const suivis = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter((f) => f && existsSync(join(root, f)));
const doc = read("docs/securite/rotation-des-cles.md");
/** Echec court : combien de fausses cles non vues, et les premiers numeros. */
const aucune = (manquees: string[]) => assert.equal(manquees.length, 0, `${manquees.length} non vue(s), exemples ${manquees.slice(0, 5).join(", ")}`);
/** 32 octets toujours identiques pour un meme nom : le test donne le meme resultat a chaque passage. */
const octets = (nom: string) => createHash("sha256").update(`essai-mapa-${nom}`).digest();
const LETTRES = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
/** Fausse cle de 43 caracteres (taille de 32 octets en base64), tiree d'un alphabet donne. */
const cleFixe = (nom: string, alphabet: string) => [...octets(nom), ...octets(`${nom}-suite`)].slice(0, 43).map((o) => alphabet[o % alphabet.length]).join("");

await test("D29 : variables reconnues sous toutes leurs formes, plateforme ignoree", () => {
  assert.deepEqual(variablesLues('process.env.AAA_KEY; env.BBB_KEY; process.env["CCC_KEY"]; process.env?.X; const { DDD_KEY, EEE_KEY: e } = process.env; process.env.NODE_ENV'), ["AAA_KEY", "BBB_KEY", "CCC_KEY", "DDD_KEY", "EEE_KEY"]);
});
await test("D29 : une variable du code ou un nom secret absent du document est signale", () => {
  const complet = doc;
  assert.deepEqual(variablesAbsentes(complet, ["process.env.VARIABLE_INVENTEE"]), ["VARIABLE_INVENTEE"]);
  assert.deepEqual(variablesAbsentes(complet.replaceAll("`KYC_OFFLINE_KEY`", ""), []), ["KYC_OFFLINE_KEY"]);
});
await test("D3 : chaque variable lue par le code et par les scripts est dans rotation-des-cles.md", () => {
  const code = suivis.filter((f) => /^(app|components|lib|i18n)\/.*\.(tsx?|mjs)$|^(proxy|next\.config)\.ts$/.test(f));
  const scripts = suivis.filter((f) => /^scripts\/.*\.(ts|mts|mjs)$/.test(f) && !/(^|\/)(test-|proof-|_)|test-helpers|\/stubs\/|captures|controle-visuel/.test(f));
  assert.ok(code.length > 500 && scripts.length > 20, `${code.length} ${scripts.length}`);
  assert.deepEqual(variablesAbsentes(doc, [...code, ...scripts].map(read)), []);
});
await test("D3 : les six variables ont un role ecrit, sans valeur", () => {
  for (const n of ["IONOS_IMAP_PASSWORD", "KYC_OFFLINE_KEY"]) assert.match(doc, new RegExp(`^\\| \`${n}\` \\|[^|]{20,}\\|[^|]{10,}\\|[^|]{10,}\\|$`, "m"), n);
  for (const n of ["IONOS_IMAP_HOST", "IONOS_IMAP_USER", "OUTLOOK_BROUILLONS_ACTIF", "OUTLOOK_COPIE_ENVOYES_ACTIF"]) assert.ok(doc.includes(`\`${n}\``), n);
});
await test("D29 : une cle inventee ajoutee au document est vue, avec ou sans nom, jamais affichee", () => {
  assert.deepEqual(clesDansDocument(doc), [], "document propre");
  for (let i = 0; i < 40; i++) {
    const o = octets(`serie-${i}`);
    for (const v of [o.toString("base64"), o.toString("hex"), o.toString("base64url"), `SMTP_PASSWORD=${o.subarray(0, 9).toString("hex")}`]) {
      const types = clesDansDocument(`${doc}\nvaleur : ${v}\n`);
      assert.ok(types.length > 0, `non vue, exemple ${i}, longueur ${v.length}`);
      assert.ok(!JSON.stringify(types).includes(v));
    }
  }
});
// Trou du 30 dec. 2026 : une cle de 32 octets en base64 (43 caracteres) sans
// aucun chiffre, ou coupee en petits morceaux par / _ ou -, passait parfois.
await test("D29 : une cle base64 sans aucun chiffre est toujours vue", () => {
  const manquees = [];
  for (let i = 0; i < 200000; i++) {
    const v = cleFixe(`sans-chiffre-${i}`, LETTRES);
    assert.ok(v.length === 43 && !/\d/.test(v));
    if (!clesDansDocument(`valeur : ${v}=\n`).length || !clesDansDocument(`valeur : ${v}\n`).length) manquees.push(`${i}`);
  }
  aucune(manquees);
});
await test("D29 : une cle base64 coupee par / _ ou -, avec un ou zero chiffre, est toujours vue", () => {
  const manquees = [];
  for (let i = 0; i < 5000; i++) {
    for (const s of ["/", "_", "-"]) {
      const c = [...cleFixe(`coupee-${i}`, LETTRES)];
      for (const p of [9, 19, 30]) c[p] = s;
      if (i % 2) c[i % 9] = String(i % 10);
      if (!clesDansDocument(`valeur : ${c.join("")}\n`).length) manquees.push(`${i} ${s}`);
    }
  }
  aucune(manquees);
});
await test("D29 : grande serie fixe de cles base64 et base64url, toutes vues", () => {
  const manquees = [];
  for (let i = 0; i < 20000; i++) for (const f of ["base64", "base64url"] as const) if (!clesDansDocument(`valeur : ${octets(`grande-${i}`).toString(f)}\n`).length) manquees.push(`${i} ${f}`);
  aucune(manquees);
});
await test("D29 : aucun faux positif sur les textes du site ni sur les noms longs du code", () => {
  const textes = suivis.filter((f) => /^messages\/.*\.json$|^(app|components|lib)\/.*\.tsx?$|^docs\/securite\/.*\.md$/.test(f));
  assert.ok(textes.length > 500, String(textes.length));
  const vus = textes.filter((f) => clesDansDocument(read(f)).includes("suite_au_hasard"));
  assert.deepEqual(vus, []);
  for (const n of ["verifierLaCapaciteFinanciereDeLAcquereur", "components/mandats/MandatRechercheFormulaire", "docs/nuit-2026-12-27/BilanDeLaNuitPourJulien", "ORGANIZATION_ADDRESS_LUXEMBOURG_Dudelange", "https://mapaproperty.lu/fr/off-market/marche-off-market"]) assert.deepEqual(clesDansDocument(n), [], n);
});
await test("D29 : test-etape1-documents n'ouvre plus aucun fichier de cles et garde toutes ses regles", () => {
  const src = read("scripts/test-etape1-documents.mts");
  assert.ok(!new RegExp(["\\.env", "local"].join("\\.")).test(src) && !/dotenv/.test(src));
  for (const f of ["variablesAbsentes(", "tiretsLongs(", "clesDansDocument("]) assert.ok(src.includes(f), f);
  assert.match(src, /process\.exit\(fail \? 1 : 0\)/);
});
await test("Documents de securite : aucun tiret long, aucune cle", () => {
  for (const f of suivis.filter((x) => /^docs\/(securite\/.*|bilan-etape1|textes-a-valider-etape1)\.md$/.test(x))) {
    assert.deepEqual(tiretsLongs(f, read(f)), []);
    assert.deepEqual(clesDansDocument(read(f)), [], f);
  }
  assert.deepEqual(tiretsLongs("x.md", "a\nb \u2014 c"), ["x.md:2"]);
});
await test("D4 : la section de la cle de chiffrement dit tout ce qu'elle protege, et le document et l'exemple disent la meme chose", async () => {
  const section = doc.split("### `FIELD_ENCRYPTION_KEY`")[1].split("\n### ")[0];
  const fc = await import("../lib/security/formulaires-crypto");
  const ch = await import("../lib/conformite/chiffrement");
  for (const t of [...fc.TABLES_FORMULAIRES, ...Object.keys(ch.CHAMPS_CHIFFRES)]) assert.ok(section.includes(`\`${t}\``), t);
  assert.match(section, /[Nn]e jamais la changer/);
  const exemple = read(".env.example").split("# ===== Chiffrement")[1].split("FIELD_ENCRYPTION_KEY=")[0];
  assert.match(exemple, /KYC/);
  assert.ok(!/telephone et le message des NOUVEAUX leads/.test(exemple));
});
await test("D18 : le double usage de la cle de service est ecrit", () => {
  const section = doc.split("### `SUPABASE_SERVICE_ROLE_KEY`")[1]?.split("\n## ")[0] ?? "";
  assert.match(section, /import/);
  assert.match(section, /empreinte/);
});
await test("D25, D26 : .env.example complet, sans variable morte", () => {
  const noms = [...read(".env.example").matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]);
  assert.equal(new Set(noms).size, noms.length, "doublon");
  for (const n of ["KYC_OFFLINE_KEY", "GOOGLE_SERVICE_ACCOUNT_KEY", "CONTROLE_SITE_BASE", "PG_DUMP_BIN", "PSQL_BIN"]) assert.ok(noms.includes(n), `${n} absente`);
  for (const n of ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "CLOUDFLARE_ZONE_ID", "VERCEL_API_TOKEN", "VERCEL_PROJECT_ID", "VERCEL_TEAM_ID"]) {
    assert.ok(!noms.includes(n), `${n} morte`);
    assert.ok(doc.split("**Variables qui ne servent plus**")[1].split("\n")[0].includes(`\`${n}\``), `${n} : a supprimer de Vercel`);
    const lecteurs = suivis.filter((f) => /^(app|components|lib|scripts)\/.*\.(tsx?|mts|mjs)$/.test(f) && !/(^|\/)test-/.test(f) && variablesLues(read(f)).includes(n));
    assert.deepEqual(lecteurs, [], `${n} lue`);
  }
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
