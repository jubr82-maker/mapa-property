// Etape 0, phase 6 (dec. 2026) : sauvegardes en Europe, chiffrement des
// donnees sensibles, historiques techniques sans donnees clients.
// Lancement : node --import tsx scripts/test-etape0-securite.mts
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let pass = 0;
let fail = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};
function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(join(root, dir))) {
    const p = join(dir, e);
    if (statSync(join(root, p)).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
}

const { backupR2Endpoint } = await import("../lib/r2");
const { encryptField, decryptField, fieldKey, FieldCryptoError } = await import("../lib/security/field-crypto");
const { safeError } = await import("../lib/security/safe-log");

await test("sauvegardes : adresse .eu avec R2_BACKUP_JURISDICTION=eu, inchangee sinon", () => {
  assert.equal(backupR2Endpoint("abc123", "eu"), "https://abc123.eu.r2.cloudflarestorage.com");
  assert.equal(backupR2Endpoint("abc123", " EU "), "https://abc123.eu.r2.cloudflarestorage.com");
  assert.equal(backupR2Endpoint("abc123", undefined), "https://abc123.r2.cloudflarestorage.com");
  assert.equal(backupR2Endpoint("abc123", ""), "https://abc123.r2.cloudflarestorage.com");
  assert.ok(read("lib/r2.ts").includes("process.env.R2_BACKUP_JURISDICTION"));
  assert.ok(read("docs/sauvegarde.md").includes("Specify jurisdiction"));
});
const key = randomBytes(32);
await test("chiffrement : un texte chiffre puis dechiffre revient identique", () => {
  for (const s of ["", "Texte de test inventé", "Pièce n° FAUX-0000 ; Ünïcödé €", "x".repeat(10_000)]) {
    const c = encryptField(s, { key, context: "kyc.test" });
    assert.ok(c.startsWith("f1:") && !c.includes(s.slice(0, 8) || "\u0000"));
    assert.equal(decryptField(c, { key, context: "kyc.test" }), s);
  }
  assert.notEqual(encryptField("meme texte", { key }), encryptField("meme texte", { key }), "vecteur aleatoire");
});
await test("chiffrement : mauvaise cle, texte modifie ou autre champ = echec", () => {
  const c = encryptField("Donnee fictive", { key, context: "kyc.a" });
  assert.throws(() => decryptField(c, { key: randomBytes(32), context: "kyc.a" }), FieldCryptoError);
  const raw = Buffer.from(c.slice(3), "base64url");
  raw[raw.length - 1] ^= 1;
  assert.throws(() => decryptField("f1:" + raw.toString("base64url"), { key, context: "kyc.a" }), /decrypt_failed/);
  assert.throws(() => decryptField(c, { key, context: "kyc.b" }), /decrypt_failed/);
  assert.throws(() => decryptField("texte en clair", { key }), /format_invalid/);
});
await test("chiffrement : cle absente ou invalide refusee sans citer la cle", () => {
  assert.throws(() => fieldKey(""), /key_missing/);
  try {
    fieldKey("pas-une-cle");
    assert.fail("cle invalide acceptee");
  } catch (e) {
    assert.ok(e instanceof FieldCryptoError && e.message === "key_invalid");
  }
  assert.ok(Buffer.isBuffer(fieldKey(randomBytes(32).toString("base64"))));
});
await test("chiffrement : utilise par les formulaires (barriere IA, ex-leads de l'etape 1) et la conformite (chantier 2A) seulement", () => {
  const users = walk("app").concat(walk("lib")).filter((f) => f !== "lib/security/field-crypto.ts" && /from "[^"]*field-crypto"/.test(read(f))).sort();
  // Barriere IA (15 dec. 2026) : lead-crypto delegue a formulaires-crypto
  // (leads, estimations, liste d'attente, off-market, NDA, ARCOVA) ; le
  // controle de fuite ne lit que isFieldCryptoConfigured.
  // Serie 7 (decision de Julien) : lib/ia/contacts-base.ts dechiffre en memoire
  // les noms du CRM pour la barriere 2 (serie 4). Avant : 4 fichiers ; apres : 5.
  assert.deepEqual(users, ["lib/conformite/chiffrement.ts", "lib/conformite/fichiers.ts", "lib/ia/contacts-base.ts", "lib/security/controle-fuite.ts", "lib/security/formulaires-crypto.ts"]);
  assert.ok(/import \{ isFieldCryptoConfigured \} from "@\/lib\/security\/field-crypto"/.test(read("lib/security/controle-fuite.ts")));
});
await test("cles dans le code : aucune cle reconnaissable dans les fichiers suivis (cherche-cles)", async () => {
  const { chercherDansDepot } = await import("./securite-ia/cherche-cles.mjs");
  const trouves = (chercherDansDepot("suivis") as { fichier: string; type: string }[]).map((c) => `${c.fichier} : ${c.type}`);
  assert.deepEqual(trouves, []);
});
await test("erreurs : seulement le code et le type, jamais le message", () => {
  const e = Object.assign(new Error('Key (email)=(exemple161@domaine-test.lu) already exists'), { code: "23505" });
  const s = JSON.stringify(safeError(e));
  assert.ok(!s.includes("fictif") && s.includes("23505"));
  assert.equal(safeError({ message: "Jean Fictif", details: "x" }).code, "unknown_error");
});
await test("console du serveur : aucune IP, adresse, nom ni texte de message", () => {
  const server = walk("app").concat(walk("lib"), ["proxy.ts"]).filter((f) => !read(f).startsWith('"use client"'));
  const bad: string[] = [];
  const PII = /console\.(log|warn|error|info)\([^;]*(\$\{ip\}|\bip\b[,)]|\bemail\b[,)]|\.email\b|\bphone\b[,)]|\bfirstName\b|\blastName\b|\bbody\.message\b|\bmessage:\s*body|\btranscript\b|\bquestion\b[,)]|error\.message|\(e as Error\)\.message|\berr\)|\be\)|\berror\))/;
  for (const f of server) {
    const lines = read(f).split("\n");
    lines.forEach((l, i) => {
      // safeError(...) et errorCode(...) ne gardent que le code : retires.
      const chunk = lines.slice(i, i + 4).join(" ").replace(/(safeError|errorCode)\([^)]*\)/g, "");
      if (/console\.(log|warn|error|info)\(/.test(l) && PII.test(chunk.slice(chunk.indexOf("console."), chunk.indexOf("console.") + 220))) bad.push(`${f}:${i + 1}`);
    });
  }
  // Lectures publiques de tables sans donnees clients (biens, articles, avis,
  // questions frequentes, recherches publiees, modeles d'annonce) : le
  // message d'erreur de lecture n'en contient pas.
  const allowed = /^(lib\/data\.ts|lib\/faq\/data\.ts|lib\/searches\/data\.ts|lib\/listing\/(model-server|public-templates)\.ts|lib\/blog\/standard-ending-data\.ts|lib\/published-property-keys\.ts|lib\/admin\/offmarket-server\.ts|app\/admin\/properties\/(page|actions)\.tsx?|app\/admin\/properties\/\[id\]\/page\.tsx|app\/\[locale\]\/(biens|off-market)\/|lib\/site-content\.ts|lib\/turnstile\.ts|app\/api\/estimate\/route\.ts|app\/admin\/contenu\/page\.tsx|app\/api\/cron\/apimo-sync)/;
  assert.deepEqual(bad.filter((b) => !allowed.test(b)), []);
});
await test("contact-reveal : plus d'adresse IP ni de navigateur dans la console", () => {
  const s = read("app/api/contact-reveal/route.ts");
  assert.ok(!/console\.log\([^)]*\$\{ip\}/.test(s) && !/console\.log\([^)]*ua\.slice/.test(s));
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
