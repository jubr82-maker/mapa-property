// Etape 0, phase 6 (dec. 2026) : sauvegardes en Europe, chiffrement des
// donnees sensibles, historiques techniques sans donnees clients.
// Lancement : node --import tsx scripts/test-etape0-securite.mts
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { appelsChiffrement } from "./test-helpers/appels-chiffrement";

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
    else if (/\.(ts|tsx|js|jsx|mjs|mts)$/.test(e)) out.push(p);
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
        if (dansImport && /["'];?\s*(\/\/.*|\/\*.*)?$/.test(l)) dansImport = false;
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
    // Audit du 28 dec. 2026 (A12) : adresse des preferences d'e-mail, ecrite chiffree, ouverte pour le report d'un refus et masquee au journal.
    "lib/email/preferences.ts": [/email_chiffre: encryptField\(a, \{ context: CONTEXTE_ADRESSE \}\)/],
    "lib/email/refus.ts": [/isEncryptedField\(l\.email\) \? decryptField\(l\.email, \{ context: CONTEXTE_ADRESSE \}\)/],
    "lib/email/smtp.ts": [/return maskEmail\(decryptField\(email, \{ context: CONTEXTE_ADRESSE \}\)\)/],
    "lib/ia/contacts-base.ts": [/return decryptField\(v, \{ key, context: /],
    // Audit du 28 dec. 2026 (A3) : demande seulement si la cle existe, pour alerter.
    "lib/lead-insert.ts": [/if \(!isFieldCryptoConfigured\(\) && process\.env\.VERCEL_ENV === "production"\) await/],
    "lib/pilotage/journee.ts": [/from\("admin_taches"\)\.insert\(\{ libelle: encryptField\(net, CONTEXTE\) \}\)/, /libelle = decryptField\(m\.libelle, CONTEXTE\)/],
    "lib/security/controle-fuite.ts": [],
    "lib/security/formulaires-crypto.ts": [/\? encryptField\(v, \{ key, context: ctx \}\) : v;/, /return decryptField\(v, \{ key, context: ctx \}\)/],
  };
  // Toute forme d'import compte (statique, a la demande, require).
  const users = code.filter((f) => f !== "lib/security/field-crypto.ts" && /(from|import|\()\s*["'`][^"'`\n]*field-crypto(\.ts)?["'`]/.test(read(f))).sort();
  assert.deepEqual(users, Object.keys(attendus).sort());
  for (const f of ["lib/security/controle-fuite.ts", "lib/lead-insert.ts"]) assert.ok(/import \{ isFieldCryptoConfigured \} from "@\/lib\/security\/field-crypto"/.test(read(f)), f);
  const absentes = Object.entries(attendus).flatMap(([f, res]) => res.filter((re) => !ligneDe(f, re)).map((re) => `${f} : ligne absente ${re}`));
  assert.deepEqual(absentes, []);
});
await test("chiffrement : taches du jour, texte jamais enregistre en clair (une seule ecriture, refus sans cle)", () => {
  const ecritures = code.flatMap((f) => [...read(f).matchAll(/from\(\s*["'`]admin_taches["'`]\s*\)\s*\.(insert|upsert|update)\(([^\n]*)/g)].map((m) => `${f} ${m[1]} ${m[2]}`));
  assert.deepEqual(ecritures.sort(), [
    "lib/pilotage/journee.ts insert { libelle: encryptField(net, CONTEXTE) });",
    "lib/pilotage/journee.ts update { faite_le: faite ? maintenant.toISOString() : null }).eq(\"id\", id);",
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
  // Chaque appel compte (scripts/test-helpers/appels-chiffrement.ts) : retirer
  // un seul chiffrement dans un fichier qui en a plusieurs fait echouer.
  // scripts/chiffrer-existant.mts : reprise des anciennes lignes, lancee par Julien.
  const reel: Record<string, string> = {};
  const relais: string[] = [];
  for (const f of [...code, "scripts/chiffrer-existant.mts"]) {
    const a = appelsChiffrement(f, read(f));
    if (a.relais) relais.push(f);
    if (!a.chiffre.length && !a.dechiffre.length) continue;
    reel[f] = `${a.chiffre.length} chiffre, ${a.dechiffre.length} dechiffre`;
    if (process.argv.includes("--liste")) for (const [sens, lignes] of [["chiffre", a.chiffre], ["dechiffre", a.dechiffre]] as const) for (const n of lignes) console.log(`  ${sens} | ${f}:${n} | ${read(f).split("\n")[n - 1].trim().slice(0, 150)}`);
  }
  assert.deepEqual(relais, [], "fichier qui redonne une fonction de chiffrement : ses utilisateurs echapperaient a la liste");
  /** Fichier : [appels qui chiffrent, appels qui dechiffrent]. */
  const ATTENDU: Record<string, [number, number]> = {
    "app/admin/affaires/actions.ts": [1, 1],
    "app/admin/arcova/[id]/page.tsx": [0, 2],
    // IA14 : lecture par pages, un seul endroit ouvre les lignes.
    "app/admin/arcova/page.tsx": [0, 1],
    // cbbe21d : les noms d'une alerte sont ouverts a un seul endroit (nomComplet), qui refuse un nom illisible.
    "app/admin/conformite/alertes/_components/serveur.ts": [2, 1],
    "app/admin/conformite/documents-actions.ts": [1, 0],
    // 645b667 (A16) : registres, texte libre chiffre a l'ecriture, ouvert a l'ecran et dans l'export AED.
    "app/admin/conformite/espace-actions.ts": [1, 0],
    "app/admin/conformite/page.tsx": [0, 1],
    "app/admin/conformite/registres/[registre]/page.tsx": [0, 1],
    "app/admin/contacts/controles-actions.ts": [1, 0],
    // Audit du 28 dec. 2026 (G15) : note « e-mail prepare », une seule fois par fiche.
    "app/admin/emails/outlook-actions.ts": [0, 1],
    "app/admin/estimations/[id]/page.tsx": [0, 1],
    "app/admin/estimations/actions.ts": [0, 1],
    "app/admin/estimations/page.tsx": [0, 1],
    "app/admin/leads/[id]/page.tsx": [0, 2],
    // Audit du 28 dec. 2026 (A1, A2) : mandat ecrit chiffre a la conversion et ouvert a l'export.
    // IA81 : statut et note du suivi (arcova, leads, liste d'attente, mandats, off-market)
    // sont ecrits par lib/admin/suivi.ts seul ; deux appels de moins dans chacun de ces fichiers.
    // 761f15f : l'ancienne action de note a part (updateLeadNotes) est retiree, un appel de moins.
    "app/admin/leads/actions.ts": [1, 3],
    "app/admin/leads/page.tsx": [0, 1],
    "app/admin/liste-attente/[id]/page.tsx": [0, 2],
    "app/admin/liste-attente/page.tsx": [0, 1],
    "app/admin/mandats/[id]/page.tsx": [0, 1],
    "app/admin/mandats/actions.ts": [1, 1],
    "app/admin/mandats/page.tsx": [0, 1],
    "app/admin/offmarket/[id]/requests/page.tsx": [0, 1],
    "app/admin/offmarket/actions.ts": [2, 0],
    "app/admin/offmarket/requests/[id]/page.tsx": [0, 2],
    "app/admin/offmarket/requests/page.tsx": [0, 2],
    "app/admin/recherches/actions.ts": [1, 0],
    "app/admin/recherches/load.ts": [0, 2],
    "app/admin/recherches/page.tsx": [0, 1],
    "app/api/admin/conformite/documents-signes/[id]/route.ts": [0, 1],
    "app/api/admin/conformite/pieces/[id]/route.ts": [0, 1],
    "app/api/admin/estimations/[id]/route.ts": [1, 0],
    "app/api/admin/estimations/route.ts": [1, 0],
    "app/api/admin/exports/estimations/[id]/avis-de-valeur/route.ts": [0, 1],
    "app/api/admin/exports/estimations/[id]/route.ts": [0, 1],
    "app/api/admin/exports/estimations/route.ts": [0, 1],
    "app/api/admin/exports/leads/[id]/route.ts": [0, 1],
    "app/api/admin/exports/leads/route.ts": [0, 1],
    "app/api/admin/exports/liste-attente/route.ts": [0, 1],
    "app/api/admin/exports/mandats/[id]/route.ts": [0, 1],
    "app/api/admin/exports/mandats/route.ts": [0, 1],
    "app/api/admin/exports/offmarket-requests/[id]/route.ts": [0, 2],
    // dd7fbc5 : lecture par pages, un seul endroit ouvre les lignes.
    "app/api/admin/exports/offmarket-requests/route.ts": [0, 1],
    "app/api/arcova-waitlist/route.ts": [1, 0],
    "app/api/chatbot/route.ts": [1, 0],
    "app/api/contact/route.ts": [1, 0],
    "app/api/estimate/route.ts": [1, 0],
    "app/api/lead/route.ts": [1, 0],
    "app/api/liste-attente/route.ts": [1, 0],
    "app/api/nda-offmarket/route.ts": [1, 0],
    "app/api/nda-request/route.ts": [1, 0],
    "app/api/offmarket-request/route.ts": [2, 0],
    "lib/admin/suivi.ts": [1, 0],
    "lib/conformite/chiffrement.ts": [2, 1],
    "lib/conformite/donnees.ts": [2, 8],
    // 645b667 (A16) : justification du risque et conditions de la decision, dossier et parcours.
    "lib/conformite/ecrans/dossier.ts": [5, 4],
    "lib/conformite/export-aed.ts": [0, 1],
    "lib/conformite/fichiers.ts": [1, 1],
    "lib/conformite/parcours/serveur.ts": [5, 1],
    "lib/conformite/ppe.ts": [2, 0],
    "lib/crm/affaires.ts": [1, 3],
    "lib/crm/avant-premiere.ts": [0, 1],
    "lib/crm/contacts.ts": [8, 6],
    "lib/crm/controles.ts": [1, 1],
    "lib/crm/demandes.ts": [0, 1],
    // bca2962 : « Anonyme » est ecrit chiffre par l'effacement (avant : lib/crm/anonymiser.ts).
    "lib/crm/effacement.ts": [2, 0],
    "lib/crm/import-apimo-serveur.ts": [4, 2],
    "lib/crm/pack.ts": [1, 0],
    "lib/crm/vendeurs.ts": [0, 1],
    "lib/crm/vues-contacts.ts": [1, 1],
    // Audit du 28 dec. 2026 (E6) : documents deposes dans l'admin, chiffres comme les pieces KYC.
    "lib/documents/fichier-document.ts": [1, 1],
    // Audit du 28 dec. 2026 (A12, G3) : preferences d'e-mail et report d'un refus.
    "lib/email/preferences.ts": [1, 0],
    "lib/email/refus.ts": [0, 2],
    "lib/email/smtp.ts": [0, 1],
    "lib/estimation/avis-serveur.ts": [0, 1],
    "lib/ia/contacts-base.ts": [0, 1],
    "lib/lead-insert.ts": [2, 0],
    "lib/pilotage/journee.ts": [1, 1],
    "lib/pilotage/leads-control.ts": [0, 2],
    "lib/security/controle-fuite.ts": [1, 1],
    "lib/security/field-crypto.ts": [1, 1],
    "lib/security/formulaires-crypto.ts": [1, 3],
    "lib/security/lead-crypto.ts": [1, 2],
    "scripts/chiffrer-existant.mts": [1, 2],
  };
  assert.deepEqual(reel, Object.fromEntries(Object.entries(ATTENDU).map(([f, [c, d]]) => [f, `${c} chiffre, ${d} dechiffre`])));
});
await test("chiffrement : suivi, une seule ecriture, chiffree, et les cinq modules passent par elle (IA81)", () => {
  assert.deepEqual([...read("lib/admin/suivi.ts").matchAll(/\.(insert|upsert|update)\(([^\n]*?)\)\.eq/g)].map((m) => `${m[1]} ${m[2]}`), ["update scellerFormulaire(table, valeurs)"]);
  for (const m of ["arcova", "leads", "liste-attente", "mandats", "offmarket"]) {
    const s = read(`app/admin/${m}/actions.ts`);
    assert.equal([...s.matchAll(/await ajouterAuSuivi\(/g)].length, 2, `${m} : statut et note`);
    assert.ok(!/history\.push\(/.test(s), `${m} : historique ecrit a part`);
  }
});
await test("chiffrement : chaque champ sensible deja chiffre un jour l'est toujours (essai reel, cle inventee)", async () => {
  // Union des champs de toutes les versions depuis la creation (7 dec. 2026).
  // On peut en ajouter ; en retirer un fait echouer le controle.
  const { CHAMPS_CHIFFRES, sceller, ouvrir } = await import("../lib/conformite/chiffrement");
  const { CHAMPS_FORMULAIRES, CHAMPS_JSON_FORMULAIRES, scellerFormulaire, ouvrirFormulaire } = await import("../lib/security/formulaires-crypto");
  const CRM: Record<string, string[]> = {
    crm_contacts: ["nom", "prenom", "telephone", "email", "adresse", "date_naissance", "lieu_naissance", "nationalite", "prochaine_action", "adresse_rue", "adresse_code_postal", "adresse_ville", "adresse_pays", "fiche_complete"],
    kyc_dossiers: ["piece_numero", "piece_expiration", "ppe_reponse_detail", "compte_titulaire", "compte_raison", "justification_risque", "conditions_decision"],
    // Audit du 28 dec. 2026 (A16) : textes libres des registres.
    registre_incidents_donnees: ["description"],
    registre_demandes_autorites: ["objet"],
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
    // Audit du 28 dec. 2026 (A1, A2) : identite du client des mandats et des recherches.
    mandats: ["client_name", "client_email", "client_phone", "client_city", "bien_adresse", "notes", "admin_notes"],
    property_search_private: ["client_name", "client_email", "client_phone", "current_address", "notes"],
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
await test("chiffrement : les fonctions d'enregistrement n'ecrivent jamais un champ sensible en clair (essai reel, base en memoire)", async () => {
  const { insertScelle, insertLeadWithConsent } = await import("../lib/lead-insert");
  const { sealLead, openLead } = await import("../lib/security/lead-crypto");
  const { preparerContact } = await import("../lib/conformite/chiffrement");
  const { chiffrerFichier, dechiffrerFichier } = await import("../lib/conformite/fichiers");
  const ecrit: Record<string, unknown>[] = [];
  const base = { from: () => ({ insert: async (l: Record<string, unknown>) => (ecrit.push(l), { data: null, error: null }) }) } as unknown as Parameters<typeof insertScelle>[0];
  const ligne = { name: "Nom invente", email: "exemple161@domaine-test.lu", phone: "+352 000 000 001", message: "Texte invente" };
  const avant = process.env.FIELD_ENCRYPTION_KEY;
  process.env.FIELD_ENCRYPTION_KEY = key.toString("base64");
  try {
    assert.equal((await insertScelle(base, "leads", ligne)).error, null);
    assert.equal((await insertLeadWithConsent(base, "leads", ligne, "2026-12-28T08:00:00Z")).ok, true);
    ecrit.push(sealLead(ligne), preparerContact({ nom: ligne.name, email: ligne.email, telephone: ligne.phone }));
    assert.equal(ecrit.length, 4);
    for (const l of ecrit) {
      for (const v of Object.values(ligne)) assert.ok(!JSON.stringify(l).includes(v), "valeur en clair");
      assert.ok(String(l.email).startsWith("f1:"));
    }
    assert.equal(openLead(ecrit[0]).email, ligne.email);
  } finally {
    if (avant === undefined) delete process.env.FIELD_ENCRYPTION_KEY;
    else process.env.FIELD_ENCRYPTION_KEY = avant;
  }
  const piece = chiffrerFichier(Buffer.from("Piece inventee"), "essai/a.enc", { key });
  assert.ok(!piece.includes("Piece inventee"));
  assert.equal(dechiffrerFichier(piece, "essai/a.enc", { key }).toString(), "Piece inventee");
});
await test("cles dans le code : aucune cle reconnaissable dans les fichiers suivis (cherche-cles)", async () => {
  const { chercherDansDepot } = await import("./securite-ia/cherche-cles.mjs");
  const trouves = (chercherDansDepot("suivis") as { fichier: string; type: string }[]).map((c) => `${c.fichier} : ${c.type}`);
  assert.deepEqual(trouves, []);
});
await test("erreurs : seulement le code et le type, jamais le message", () => {
  const e = Object.assign(new Error('Key (email)=(exemple161@domaine-test.lu) already exists'), { code: "23505" });
  const s = JSON.stringify(safeError(e));
  // 28 dec. 2026 : l'adresse d'essai avait change (6d2fa1f), le mot cherche non ;
  // une fuite du message n'etait plus vue. Les deux morceaux sont cherches.
  assert.ok(e.message.includes("exemple161") && !/exemple161|domaine-test|already exists/.test(s) && s.includes("23505"));
  assert.equal(safeError({ message: "Jean Fictif", details: "x" }).code, "unknown_error");
});
await test("console du serveur : aucune IP, adresse, nom ni texte de message", () => {
  const server = walk("app").concat(walk("lib"), ["proxy.ts"]).filter((f) => !read(f).startsWith('"use client"'));
  const bad: string[] = [];
  const PII = /console\.(log|warn|error|info)\([^;]*(\$\{ip\}|\bip\b[,)]|\bemail\b[,)]|\.email\b|\bphone\b[,)]|\bfirstName\b|\blastName\b|\bbody\.message\b|\bmessage:\s*body|\btranscript\b|\bquestion\b[,)]|\.message\b|\berr\)|\be\)|\berror\))/;
  for (const f of server) {
    const lines = read(f).split("\n");
    lines.forEach((l, i) => {
      // safeError(...) et errorCode(...) ne gardent que le code : retires.
      const chunk = lines.slice(i, i + 4).join(" ").replace(/(safeError|errorCode)\([^)]*\)/g, "");
      if (/console\.(log|warn|error|info)\(/.test(l) && PII.test(chunk.slice(chunk.indexOf("console."), chunk.indexOf("console.") + 220))) bad.push(`${f} | ${l.trim()}${/\($/.test(l.trim()) ? ` ${lines[i + 1]?.trim()} ${lines[i + 2]?.trim()}` : ""}`);
    });
  }
  assert.ok(server.length > 500, `seulement ${server.length} fichiers lus`);
  // 28 dec. 2026 (D5) : des fichiers entiers etaient exemptes, dont la route
  // d'estimation. Il reste ces lignes exactes : elles notent l'erreur d'une
  // LECTURE de table publique (biens, textes du site, questions, recherches
  // publiees, modeles d'annonce), sans donnee de client. Une ligne corrigee doit
  // quitter la liste, une nouvelle ligne doit etre corrigee dans le code.
  const LIGNES_PERMISES = [
    'app/[locale]/biens/[slug]/page.tsx | console.warn("[biens/[slug]] generateStaticParams failed:", e);',
    'app/[locale]/off-market/[id]/page.tsx | console.warn("[off-market/[id]] generateStaticParams failed:", e);',
    'app/admin/contenu/page.tsx | console.error( "[admin/contenu] erreur lecture", contentRes.error?.message,',
    'app/admin/properties/page.tsx | console.error("[admin/properties] query error:", error);',
    'lib/admin/offmarket-server.ts | console.error("[admin] fetchOffmarketAdminList", error.message);',
    'lib/admin/offmarket-server.ts | console.error("[admin] fetchOffmarketAdminById", error.message);',
    'lib/blog/standard-ending-data.ts | console.error("[blog] fin standard", e instanceof Error ? e.message : String(e));',
    'lib/elena/qa.ts | console.error("[elena] reponses illisibles, celles du fichier servent", { code: e instanceof Error ? e.message.slice(0, 80) : "inconnu" });',
    'lib/faq/data.ts | console.error("[faq] lecture publique", e instanceof Error ? e.message : String(e));',
    'lib/listing/model-server.ts | console.error("[listing] modeles : lecture impossible", e instanceof Error ? e.message : String(e));',
    'lib/listing/public-templates.ts | console.error("[listing] tronc public : lecture impossible, modele par defaut", e instanceof Error ? e.message : String(e));',
    'lib/published-property-keys.ts | console.error("[legacy] biens publies : lecture impossible", e instanceof Error ? e.message : String(e));',
    'lib/published-property-keys.ts | console.error("[legacy] biens off-market : lecture impossible", e instanceof Error ? e.message : String(e));',
    'lib/searches/data.ts | console.error("[searches] lecture publique", e instanceof Error ? e.message : String(e));',
    'lib/searches/data.ts | console.error("[searches] lecture publique (localite)", e instanceof Error ? e.message : String(e));',
    'lib/searches/data.ts | console.error("[searches] lecture publique (commune)", e instanceof Error ? e.message : String(e));',
    'lib/site-content.ts | console.error("[site-design-tokens] unexpected error", e);',
  ];
  assert.deepEqual(bad.sort(), LIGNES_PERMISES.sort());
});
await test("contact-reveal : plus d'adresse IP ni de navigateur dans la console", () => {
  const s = read("app/api/contact-reveal/route.ts");
  assert.ok(!/console\.log\([^)]*\$\{ip\}/.test(s) && !/console\.log\([^)]*ua\.slice/.test(s));
});

console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
