// Etape 0, phase 6 (dec. 2026) : sauvegardes en Europe, chiffrement des
// donnees sensibles, historiques techniques sans donnees clients.
// Lancement : node --import tsx scripts/test-etape0-securite.mts
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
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
// Liste reelle etablie le 28 dec. 2026 a partir du code. Les trois listes sont
// FERMEES : un fichier ajoute ou disparu fait echouer le controle.
const code = [...walk("app"), ...walk("lib"), ...walk("components"), ...walk("i18n"), ...["proxy.ts", "instrumentation.ts", "instrumentation-client.ts"].filter((f) => existsSync(join(root, f)))];
/** Numero de la ligne (hors import et commentaire) qui repond a `re`, ou 0. */
const ligneDe = (f: string, re: RegExp) => {
  let dansImport = false;
  return (
    read(f)
      .split("\n")
      .findIndex((l) => {
        if (/^\s*import\b(?!\s*\()/.test(l)) dansImport = true;
        const ignoree = dansImport || /^\s*(\/\/|\/?\*)/.test(l);
        if (dansImport && /["'];?\s*$/.test(l)) dansImport = false;
        return !ignoree && re.test(l);
      }) + 1
  );
};

await test("chiffrement : utilise par les formulaires, la conformite, la barriere IA et les taches du jour seulement, ligne de chiffrement presente", () => {
  // Barriere IA (15 dec. 2026) : lead-crypto delegue a formulaires-crypto
  // (leads, estimations, liste d'attente, off-market, NDA, ARCOVA) ; le
  // controle de fuite ne lit que isFieldCryptoConfigured.
  // Serie 7 (decision de Julien) : lib/ia/contacts-base.ts dechiffre en memoire
  // les noms du CRM pour la barriere 2 (serie 4).
  // Phase B (27 dec. 2026, bc2a8dc) : lib/pilotage/journee.ts chiffre le texte
  // des taches ajoutees a la main. Avant : 5 fichiers ; apres : 6.
  const attendus: Record<string, RegExp[]> = {
    "lib/conformite/chiffrement.ts": [/out\[champ\] = encryptField\(String\(v\)\.trim\(\), \{ key, context: contexte\(table, champ\) \}\)/, /out\[champ\] = decryptField\(v, \{ key, context: contexte\(table, champ\) \}\)/],
    "lib/conformite/fichiers.ts": [/createCipheriv\("aes-256-gcm", key, iv\)/, /createDecipheriv\("aes-256-gcm", key, iv\)/],
    "lib/ia/contacts-base.ts": [/return decryptField\(v, \{ key, context: /],
    "lib/pilotage/journee.ts": [/from\("admin_taches"\)\.insert\(\{ libelle: encryptField\(net, CONTEXTE\) \}\)/, /libelle = decryptField\(m\.libelle, CONTEXTE\)/],
    "lib/security/controle-fuite.ts": [],
    "lib/security/formulaires-crypto.ts": [/\? encryptField\(v, \{ key, context: ctx \}\) : v;/, /return decryptField\(v, \{ key, context: ctx \}\)/],
  };
  // Toute forme d'import compte (statique, a la demande, require).
  const users = code.filter((f) => f !== "lib/security/field-crypto.ts" && /(from|import|\()\s*["'`][^"'`\n]*field-crypto(\.ts)?["'`]/.test(read(f))).sort();
  assert.deepEqual(users, Object.keys(attendus).sort());
  assert.ok(/import \{ isFieldCryptoConfigured \} from "@\/lib\/security\/field-crypto"/.test(read("lib/security/controle-fuite.ts")));
  const absentes = Object.entries(attendus).flatMap(([f, res]) => res.filter((re) => !ligneDe(f, re)).map((re) => `${f} : ligne absente ${re}`));
  assert.deepEqual(absentes, []);
});
await test("chiffrement : taches du jour, texte jamais enregistre en clair (une seule ecriture, refus sans cle)", () => {
  const ecritures = code.flatMap((f) => [...read(f).matchAll(/from\(\s*["'`]admin_taches["'`]\s*\)\s*\.(insert|upsert|update)\(([^\n]*)/g)].map((m) => `${f} ${m[1]} ${m[2].slice(0, 45)}`));
  assert.deepEqual(ecritures.sort(), [
    "lib/pilotage/journee.ts insert { libelle: encryptField(net, CONTEXTE) });",
    "lib/pilotage/journee.ts update { faite_le: faite ? maintenant.toISOString() ",
  ]);
  const s = read("lib/pilotage/journee.ts");
  const refus = s.indexOf('if (!isFieldCryptoConfigured()) return { ok: false, erreur: "chiffrement" };');
  assert.ok(refus > 0 && refus < s.indexOf("encryptField(net, CONTEXTE)"));
});
await test("chiffrement : fonctions de chiffrement de Node employees par cinq fichiers seulement", () => {
  // field-crypto : champs ; fichiers : pieces KYC ; copie-hors-ligne : copie KYC
  // de Julien ; backup : sauvegardes ; push : contenu des notifications.
  const users = code.filter((f) => ligneDe(f, /\b(createCipheriv|createDecipheriv|publicEncrypt|privateDecrypt|subtle\.(en|de)crypt)\(/)).sort();
  assert.deepEqual(users, ["lib/backup/crypto.ts", "lib/conformite/copie-hors-ligne.ts", "lib/conformite/fichiers.ts", "lib/push/chiffrement.ts", "lib/security/field-crypto.ts"]);
});
await test("chiffrement : liste fermee de chaque fichier qui chiffre ou dechiffre un champ sensible", () => {
  const MODULES = /["'`][^"'`\n]*(security\/field-crypto|conformite\/chiffrement|security\/formulaires-crypto|security\/lead-crypto|lead-insert|conformite\/fichiers|\.\/(field-crypto|chiffrement|formulaires-crypto|lead-crypto|fichiers))["'`]/;
  const CHIFFRE = /\b(encryptField|sceller|preparerContact|scellerFormulaire|sealLead|insertScelle|insertLeadWithConsent|chiffrerFichier)\b/;
  const DECHIFFRE = /\b(decryptField|ouvrir|ouvrirFormulaires?|openLeads?|dechiffrerFichier)\b/;
  const reel: Record<string, string> = {};
  for (const f of code) {
    if (f !== "lib/security/field-crypto.ts" && !MODULES.test(read(f))) continue;
    const c = ligneDe(f, CHIFFRE);
    const d = ligneDe(f, DECHIFFRE);
    if (!c && !d) continue;
    reel[f] = [c && "chiffre", d && "dechiffre"].filter(Boolean).join(" et ");
    if (process.argv.includes("--liste")) for (const n of [c, d]) if (n) console.log(`  ${f}:${n} | ${read(f).split("\n")[n - 1].trim().slice(0, 150)}`);
  }
  const LES_DEUX = ["app/admin/affaires/actions.ts", "app/admin/conformite/alertes/_components/serveur.ts", "app/admin/leads/actions.ts", "lib/conformite/chiffrement.ts", "lib/conformite/donnees.ts", "lib/conformite/ecrans/dossier.ts", "lib/conformite/fichiers.ts", "lib/crm/affaires.ts", "lib/crm/contacts.ts", "lib/crm/controles.ts", "lib/crm/import-apimo-serveur.ts", "lib/crm/vues-contacts.ts", "lib/pilotage/journee.ts", "lib/security/controle-fuite.ts", "lib/security/field-crypto.ts", "lib/security/formulaires-crypto.ts", "lib/security/lead-crypto.ts"];
  const CHIFFRE_SEUL = [
    "app/admin/arcova/actions.ts", "app/admin/conformite/documents-actions.ts", "app/admin/contacts/controles-actions.ts", "app/admin/liste-attente/actions.ts", "app/admin/offmarket/actions.ts",
    "app/api/admin/estimations/[id]/route.ts", "app/api/admin/estimations/route.ts", "app/api/arcova-waitlist/route.ts", "app/api/chatbot/route.ts", "app/api/contact/route.ts", "app/api/estimate/route.ts", "app/api/lead/route.ts", "app/api/liste-attente/route.ts", "app/api/nda-offmarket/route.ts", "app/api/nda-request/route.ts", "app/api/offmarket-request/route.ts",
    "lib/conformite/parcours/serveur.ts", "lib/conformite/ppe.ts", "lib/crm/anonymiser.ts", "lib/crm/pack.ts", "lib/lead-insert.ts",
  ];
  const DECHIFFRE_SEUL = [
    "app/admin/arcova/[id]/page.tsx", "app/admin/arcova/page.tsx", "app/admin/conformite/page.tsx", "app/admin/estimations/[id]/page.tsx", "app/admin/estimations/actions.ts", "app/admin/estimations/page.tsx", "app/admin/leads/[id]/page.tsx", "app/admin/leads/page.tsx", "app/admin/liste-attente/[id]/page.tsx", "app/admin/liste-attente/page.tsx",
    "app/admin/offmarket/[id]/requests/page.tsx", "app/admin/offmarket/requests/[id]/page.tsx", "app/admin/offmarket/requests/page.tsx",
    "app/api/admin/conformite/documents-signes/[id]/route.ts", "app/api/admin/conformite/pieces/[id]/route.ts",
    "app/api/admin/exports/estimations/[id]/avis-de-valeur/route.ts", "app/api/admin/exports/estimations/[id]/route.ts", "app/api/admin/exports/estimations/route.ts", "app/api/admin/exports/leads/[id]/route.ts", "app/api/admin/exports/leads/route.ts", "app/api/admin/exports/liste-attente/route.ts", "app/api/admin/exports/offmarket-requests/[id]/route.ts", "app/api/admin/exports/offmarket-requests/route.ts",
    "lib/crm/avant-premiere.ts", "lib/crm/demandes.ts", "lib/crm/vendeurs.ts", "lib/estimation/avis-serveur.ts", "lib/ia/contacts-base.ts", "lib/pilotage/leads-control.ts",
  ];
  const attendu = Object.fromEntries([...LES_DEUX.map((f) => [f, "chiffre et dechiffre"]), ...CHIFFRE_SEUL.map((f) => [f, "chiffre"]), ...DECHIFFRE_SEUL.map((f) => [f, "dechiffre"])]);
  assert.deepEqual(reel, attendu);
});
await test("chiffrement : chaque champ sensible deja chiffre un jour l'est toujours (essai reel, cle inventee)", async () => {
  // Union des champs de toutes les versions depuis la creation (7 dec. 2026).
  // On peut en ajouter ; en retirer un fait echouer le controle.
  const { CHAMPS_CHIFFRES, sceller, ouvrir } = await import("../lib/conformite/chiffrement");
  const { CHAMPS_FORMULAIRES, CHAMPS_JSON_FORMULAIRES, scellerFormulaire, ouvrirFormulaire } = await import("../lib/security/formulaires-crypto");
  const CRM: Record<string, string[]> = {
    crm_contacts: ["nom", "prenom", "telephone", "email", "adresse", "date_naissance", "lieu_naissance", "nationalite", "prochaine_action", "adresse_rue", "adresse_code_postal", "adresse_ville", "adresse_pays", "fiche_complete"],
    kyc_dossiers: ["piece_numero", "piece_expiration", "ppe_reponse_detail", "compte_titulaire", "compte_raison"],
    kyc_alertes: ["faits", "operation_montant", "analyse", "motifs", "instructions_crf", "suite"],
    crm_affaires: ["notaire", "bien_rue", "bien_code_postal", "bien_localite", "bien_pays"],
    crm_historique: ["texte"],
    crm_controles_manuels: ["note"],
    crm_imports: ["fichier_nom"],
    crm_demandes: ["message", "demande"],
    crm_vues_contacts: ["filtres"],
  };
  const FORMULAIRES: Record<string, string[]> = {
    leads: ["name", "first_name", "last_name", "email", "phone", "message", "notes", "admin_notes"],
    estimation_requests: ["contact_name", "first_name", "last_name", "contact_email", "contact_phone", "message", "notes", "admin_notes"],
    offmarket_requests: ["prenom", "nom", "email", "telephone", "criteres_precis", "notes_admin", "admin_notes"],
    nda_requests: ["full_name", "email", "phone"],
    arcova_waitlist: ["full_name", "first_name", "last_name", "email", "phone", "company", "reason", "message", "admin_notes"],
  };
  const INPUTS = ["contactEmail", "contactPhone", "contactName", "contactFirstName", "contactLastName", "message", "adresseBien"];
  const bad: string[] = [];
  const chiffree = (v: unknown) => typeof v === "string" && v.startsWith("f1:");
  // Une table ajoutee doit aussi entrer dans cette liste.
  assert.deepEqual(Object.keys(CHAMPS_CHIFFRES).sort(), Object.keys(CRM).sort());
  assert.deepEqual(Object.keys(CHAMPS_FORMULAIRES).sort(), Object.keys(FORMULAIRES).sort());
  for (const [t, champs] of Object.entries(CRM)) {
    const ligne = Object.fromEntries(champs.map((c) => [c, `Valeur inventee ${c}`]));
    const s = sceller(t as keyof typeof CHAMPS_CHIFFRES, ligne, { key }) as Record<string, unknown>;
    for (const c of champs) if (!chiffree(s[c])) bad.push(`${t}.${c}`);
    assert.deepEqual(ouvrir(t as keyof typeof CHAMPS_CHIFFRES, s, { key }), ligne, t);
  }
  for (const [t, champs] of Object.entries(FORMULAIRES)) {
    const ligne: Record<string, unknown> = Object.fromEntries(champs.map((c) => [c, `Valeur inventee ${c}`]));
    ligne.workflow_history = [{ status: "new", note: "Note inventee", reason: "Motif invente" }];
    if (t === "estimation_requests") ligne.inputs = Object.fromEntries(INPUTS.map((c) => [c, `Valeur inventee ${c}`]));
    const s = scellerFormulaire(t as keyof typeof CHAMPS_FORMULAIRES, ligne, { key }) as Record<string, unknown>;
    for (const c of champs) if (!chiffree(s[c])) bad.push(`${t}.${c}`);
    const h = (s.workflow_history as Record<string, unknown>[])[0];
    for (const c of ["note", "reason"]) if (!chiffree(h[c])) bad.push(`${t}.workflow_history.${c}`);
    if (t === "estimation_requests") for (const c of INPUTS) if (!chiffree((s.inputs as Record<string, unknown>)[c])) bad.push(`${t}.inputs.${c}`);
    assert.deepEqual(ouvrirFormulaire(t as keyof typeof CHAMPS_FORMULAIRES, s, { key }), ligne, t);
  }
  assert.ok(INPUTS.every((c) => CHAMPS_JSON_FORMULAIRES.estimation_requests?.inputs.includes(c)));
  assert.deepEqual(bad, [], "champs sensibles qui ne sont plus chiffres");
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
