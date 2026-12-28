// Barriere IA (15 dec. 2026) : chiffrement des formulaires, recherche par
// empreinte, garde de sortie IA, alertes d'export, fiche piege, controle de
// fuite, rapport du jour, reprise des lignes existantes, recherche de cles.
// Sans reseau, sans vraie base : fausse base en memoire
// (test-helpers/fake-supabase.ts), faux environnement Next
// (test-helpers/fake-next.ts), donnees inventees et visiblement fausses
// (Client Exemple 1, +352 000 000 001, exemple1@domaine-test.lu), cles
// generees ici.
// Lancement :
//   env -i PATH="$PATH" HOME="$HOME" TMPDIR="$TMPDIR" TESTS_SANS_RESEAU=1 node --import tsx scripts/test-barriere-ia.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createTranslator } from "next-intl";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";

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
function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(join(root, dir))) {
    const p = join(dir, e);
    if (statSync(join(root, p)).isDirectory()) walk(p, out);
    else if (/\.(tsx?|mjs)$/.test(p)) out.push(p);
  }
  return out;
}
const code = [...walk("app"), ...walk("components"), ...walk("lib")];
const attendre = () => new Promise((r) => setTimeout(r, 30));

// Donnees inventees, jamais reelles.
const FAUX = { nom: "Client Exemple 1", email: "exemple1@domaine-test.lu", tel: "+352 000 000 001" };
const FAUSSES_VALEURS = ["Client Exemple", "exemple1@domaine-test.lu", "000 000 001", "Exemple 1"];
const key = randomBytes(32).toString("base64");
process.env.FIELD_ENCRYPTION_KEY = key;
delete process.env.SMTP_HOST;
delete process.env.SMTP_USER;
delete process.env.SMTP_PASS;
delete process.env.ANTHROPIC_API_KEY;

const db = installFakeSupabase({
  leads: [],
  estimation_requests: [],
  offmarket_requests: [],
  nda_requests: [],
  arcova_waitlist: [],
  securite_evenements: [],
  security_journal: [],
  admin_connections: [],
  admin_auth_log: [],
  controles_fuite: [],
  rapports_quotidiens: [],
  kyc_copies_hors_ligne: [],
  claude_usage: [],
  cron_runs: [],
  controle_runs: [],
  sanctions_listes: [],
  kyc_alertes: [],
  kyc_dossiers: [],
  crm_contacts: [],
  email_log: [],
});
db.unique.rapports_quotidiens = "jour";

const fc = await import("../lib/security/formulaires-crypto");
const { ID_PIEGE, REF_PIEGE, VALEURS_PIEGE, contientPiege } = await import("../lib/security/piege");

// ===========================================================================
// 1. Chiffrement des formulaires
// ===========================================================================
function ligneFausse(table: (typeof fc.TABLES_FORMULAIRES)[number]): Record<string, unknown> {
  const l: Record<string, unknown> = { id: `00000000-0000-4000-8000-${String(fc.TABLES_FORMULAIRES.indexOf(table) + 1).padStart(12, "0")}` };
  for (const c of fc.CHAMPS_FORMULAIRES[table]) l[c] = `${FAUX.nom} ${c}`;
  const src = fc.SOURCES_EMPREINTE[table];
  l[src.email] = FAUX.email;
  if (src.telephone) l[src.telephone] = FAUX.tel;
  for (const [col, cles] of Object.entries(fc.CHAMPS_JSON_FORMULAIRES[table] ?? {})) l[col] = Object.fromEntries([...cles.map((c) => [c, `${FAUX.nom} ${c}`]), ["surface", 120]]);
  l.workflow_history = [{ at: "2026-12-15T08:00:00Z", status: "nouveau", note: `${FAUX.nom} note`, reason: `${FAUX.nom} raison` }];
  // Cle propre a la table (property_search_private : search_id), sans colonne id.
  const cle = fc.cleFormulaire(table);
  if (cle !== "id") {
    l[cle] = l.id;
    delete l.id;
  }
  return l;
}

// Champs personnels attendus, ecrits ici en toutes lettres (28 dec. 2026) : un
// champ retire de la liste du code ne serait plus chiffre, et ce controle, qui
// relisait cette meme liste, ne le voyait pas.
const CHAMPS_ATTENDUS: Record<(typeof fc.TABLES_FORMULAIRES)[number], string[]> = {
  leads: ["name", "first_name", "last_name", "email", "phone", "message", "notes", "admin_notes"],
  estimation_requests: ["contact_name", "first_name", "last_name", "contact_email", "contact_phone", "message", "notes", "admin_notes"],
  offmarket_requests: ["prenom", "nom", "email", "telephone", "criteres_precis", "notes_admin", "admin_notes"],
  nda_requests: ["full_name", "email", "phone"],
  arcova_waitlist: ["full_name", "first_name", "last_name", "email", "phone", "company", "reason", "message", "admin_notes"],
  mandats: ["client_name", "client_email", "client_phone", "client_city", "bien_adresse", "notes", "admin_notes"],
  property_search_private: ["client_name", "client_email", "client_phone", "current_address", "notes"],
};
const JSON_ATTENDUS = ["contactEmail", "contactPhone", "contactName", "contactFirstName", "contactLastName", "message", "adresseBien"];
await test("formulaires : chaque champ personnel attendu (liste ecrite ici) sort chiffre, reponses de l'estimation comprises", () => {
  for (const t of fc.TABLES_FORMULAIRES) {
    const clair = Object.fromEntries(CHAMPS_ATTENDUS[t].map((c) => [c, `${FAUX.nom} ${c}`]));
    const s = fc.scellerFormulaire(t, { ...clair }) as Record<string, unknown>;
    for (const c of CHAMPS_ATTENDUS[t]) assert.match(String(s[c]), /^f1:/, `${t}.${c} reste en clair`);
    // Un champ ajoute dans le code s'inscrit aussi ici.
    assert.deepEqual([...fc.CHAMPS_FORMULAIRES[t]].sort(), [...CHAMPS_ATTENDUS[t]].sort(), t);
  }
  const inputs = Object.fromEntries(JSON_ATTENDUS.map((c) => [c, `${FAUX.nom} ${c}`]));
  const s = fc.scellerFormulaire("estimation_requests", { inputs }) as { inputs: Record<string, string> };
  for (const c of JSON_ATTENDUS) assert.match(s.inputs[c], /^f1:/, `estimation_requests.inputs.${c} reste en clair`);
  const h = fc.scellerFormulaire("leads", { workflow_history: [{ at: "2026-12-15T08:00:00Z", status: "nouveau", note: FAUX.nom, reason: FAUX.nom }] }) as { workflow_history: Record<string, string>[] };
  assert.match(h.workflow_history[0].note, /^f1:/, "note de suivi");
  assert.match(h.workflow_history[0].reason, /^f1:/, "motif de suivi");
});
await test("formulaires : chaque champ personnel des 7 tables chiffre (f1:), empreintes h1:, relu a l'identique", () => {
  // Audit du 28 dec. 2026 : mandats et donnees privees des recherches (A1, A2).
  assert.deepEqual([...fc.TABLES_FORMULAIRES].sort(), ["arcova_waitlist", "estimation_requests", "leads", "mandats", "nda_requests", "offmarket_requests", "property_search_private"]);
  for (const t of fc.TABLES_FORMULAIRES) {
    const l = ligneFausse(t);
    const s = fc.scellerFormulaire(t, l) as Record<string, unknown>;
    const json = JSON.stringify(s);
    for (const v of FAUSSES_VALEURS) assert.ok(!json.includes(v), `${t} : valeur en clair restee`);
    for (const c of fc.CHAMPS_FORMULAIRES[t]) assert.ok(String(s[c]).startsWith("f1:"), `${t}.${c}`);
    assert.match(String(s.empreinte_email), /^h1:/, `${t} empreinte e-mail`);
    if (fc.SOURCES_EMPREINTE[t].telephone) assert.match(String(s.empreinte_telephone), /^h1:/, `${t} empreinte telephone`);
    assert.equal((s as { inputs?: { surface?: number } }).inputs?.surface ?? 120, 120, "valeur non personnelle intacte");
    assert.deepEqual(fc.ouvrirFormulaire(t, s), l, `${t} relu`);
    assert.equal(fc.ligneEnClair(t, s), false);
    assert.equal(fc.ligneEnClair(t, l), true);
  }
});
await test("formulaires : contexte table.champ (valeur deplacee illisible), anciennes lignes en clair lues telles quelles", () => {
  const s = fc.scellerFormulaire("leads", { email: FAUX.email, phone: FAUX.tel }) as Record<string, unknown>;
  assert.equal(fc.ouvrirFormulaire("leads", { phone: s.email }).phone, fc.DONNEE_ILLISIBLE);
  const ancienne = { id: "a", email: FAUX.email, name: FAUX.nom, message: "Texte invente" };
  assert.deepEqual(fc.ouvrirFormulaire("leads", ancienne), ancienne);
  assert.deepEqual(fc.ouvrirFormulaires("nda_requests", [ancienne]), [ancienne]);
});
await test("formulaires : un texte de visiteur qui commence par f1: est chiffre aussi", () => {
  const faux = "f1:" + "A".repeat(50);
  const s = fc.scellerFormulaire("leads", { message: faux, email: "f1:exemple1@domaine-test.lu" }) as Record<string, string>;
  assert.notEqual(s.message, faux);
  assert.equal(fc.ouvrirFormulaire("leads", s).message, faux);
  assert.equal(fc.ouvrirFormulaire("leads", s).email, "f1:exemple1@domaine-test.lu");
  assert.match(s.empreinte_email, /^h1:/);
});
await test("formulaires : sans cle, rien ne change (degradation douce) ; lecture sans cle : illisible, jamais f1:", () => {
  const s = fc.scellerFormulaire("leads", { email: FAUX.email }) as Record<string, string>;
  delete process.env.FIELD_ENCRYPTION_KEY;
  const l = { email: FAUX.email, phone: FAUX.tel };
  assert.equal(fc.scellerFormulaire("leads", l), l);
  assert.equal(fc.ouvrirFormulaire("leads", s).email, fc.DONNEE_ILLISIBLE);
  process.env.FIELD_ENCRYPTION_KEY = key;
});
await test("formulaires : empreinte identique quelle que soit l'ecriture (recherche exacte)", () => {
  const a = fc.scellerFormulaire("leads", { email: " Exemple1@Domaine-Test.lu ", phone: "+352 000 000 001" }) as Record<string, string>;
  const b = fc.scellerFormulaire("offmarket_requests", { email: FAUX.email, telephone: "00352000000001" }) as Record<string, string>;
  assert.equal(a.empreinte_email, b.empreinte_email);
  assert.equal(a.empreinte_telephone, b.empreinte_telephone);
  const r = fc.empreintesRecherche("exemple1@domaine-test.lu");
  assert.equal(r.email, a.empreinte_email);
});
await test("formulaires : insertScelle ecrit chiffre ; recherche admin par empreinte retrouve la ligne", async () => {
  const { insertScelle } = await import("../lib/lead-insert");
  const { supabaseService } = await import("../lib/supabase-service");
  const { idsParEmpreinte } = await import("../lib/admin/recherche-empreinte");
  const svc = supabaseService();
  for (const t of fc.TABLES_FORMULAIRES) {
    const { error } = await insertScelle(svc, t, ligneFausse(t));
    assert.equal(error, null, t);
    const enBase = JSON.stringify(db.tables[t]);
    for (const v of FAUSSES_VALEURS) assert.ok(!enBase.includes(v), `${t} : en clair dans la base`);
    const ids = await idsParEmpreinte(svc, t, "EXEMPLE1@domaine-test.lu");
    assert.deepEqual([...ids], [String(ligneFausse(t)[fc.cleFormulaire(t)])], `${t} : recherche par empreinte`);
  }
  assert.equal((await idsParEmpreinte(svc, "leads", "Client Exemple 1")).size, 0, "un nom ne cherche pas par empreinte");
});
await test("formulaires : routes publiques et ecritures admin scellent ; lectures admin dechiffrent", () => {
  for (const f of ["app/api/contact/route.ts", "app/api/offmarket-request/route.ts", "app/api/nda-offmarket/route.ts", "app/api/arcova-waitlist/route.ts", "app/api/estimate/route.ts", "app/api/admin/estimations/route.ts"]) {
    assert.ok(/insertScelle|insertLeadWithConsent/.test(read(f)), f);
  }
  const tables = fc.TABLES_FORMULAIRES.join("|");
  const ecrit = new RegExp(`\\.from\\(["'](${tables})["']\\)[\\s\\S]{0,160}?\\.(insert|update|upsert)\\(`);
  const nonScelles = code.filter((f) => ecrit.test(read(f)) && !/scellerFormulaire|insertScelle|insertLeadWithConsent|sealLead/.test(read(f)));
  // Ecritures sans champ personnel (statut, suppression logique, consentement) : listees ici.
  // estimations/actions.ts : date d'envoi du complement seulement.
  // estimation/avis-serveur.ts : statut « avis envoye » seulement (27 dec. 2026).
  // La raison est changee par la base (estimation_changer, SQL 74) : elle seule est remplacee, les autres reponses ne sont ni lues ni reecrites.
  const permis = new Set<string>(["lib/pilotage/retention.ts", "app/admin/estimations/actions.ts", "lib/estimation/avis-serveur.ts"]);
  const ecritures = (f: string) => [...read(f).matchAll(/from\("estimation_requests"\)\.update\(([^)]*)\)/g)].map((x) => x[1]);
  assert.deepEqual([ecritures("app/admin/estimations/avis-actions.ts"), ecritures("lib/estimation/avis-serveur.ts"), ecritures("app/admin/estimations/visite-actions.ts")], [[], ['{ status: "avis_sent" }'], []], "avis et raison : seuls le statut et la raison sont ecrits");
  const sql74 = read("supabase/manual/74_suivi_des_visites_payantes.sql");
  assert.deepEqual([...sql74.matchAll(/UPDATE public\.estimation_requests SET (\w+) = ([^;]*?) WHERE id = p_id;/g)].map((x) => [x[1], x[2]]), [
    ["inputs", "jsonb_set(COALESCE(inputs, '{}'::jsonb), '{delaiVente}', to_jsonb(p_nouveau))"],
    ["refinement_sent_at", "COALESCE(refinement_sent_at, v_le)"],
  ], "SQL 74 : la raison et la date d'envoi, rien d'autre");
  assert.ok(!/ouvrirFormulaire/.test(read("app/admin/estimations/visite-actions.ts")));
  assert.deepEqual(nonScelles.filter((f) => !permis.has(f)), [], "ecriture d'une table de formulaire sans scellerFormulaire");
  const champs = [...new Set(Object.values(fc.CHAMPS_FORMULAIRES).flat())].filter((c) => !["notes", "message", "reason"].includes(c));
  const lit = new RegExp(`\\.from\\(["'](${tables})["']\\)\\s*\\.select\\(\\s*["'\`][^"'\`]*\\b(\\*|${champs.join("|")})\\b`);
  const nonOuverts = code.filter((f) => lit.test(read(f)) && !/ouvrirFormulaire|openLead|ouvrirFormulaires|chiffrer-existant/.test(read(f)));
  assert.deepEqual(nonOuverts, [], "lecture de champs personnels sans dechiffrement");
});

// ===========================================================================
// 2. Garde de sortie IA
// ===========================================================================
const versia = await import("../lib/conformite/versia");
const { callClaudeMessages } = await import("../lib/claude/client");
await test("IA : texte chiffre, empreinte, fiche piege ou valeur connue = appel bloque", () => {
  assert.equal(versia.controlerSortieIA("Demande du dossier KYC-2026-0001"), null);
  assert.equal(versia.controlerSortieIA("champ f1:AbCdEfGh123"), "chiffre");
  assert.equal(versia.controlerSortieIA("empreinte h1:abcdef0123"), "empreinte");
  assert.equal(versia.controlerSortieIA(`Bonjour ${VALEURS_PIEGE.prenom} ${VALEURS_PIEGE.nom}`), "piege");
  assert.equal(versia.controlerSortieIA("Bonjour Controle Piege"), "piege", "sans accents");
  assert.equal(versia.controlerSortieIA(`ref ${REF_PIEGE}`), "piege");
  assert.equal(versia.controlerSortieIA("appeler le +352 000 000 999"), "piege");
  assert.equal(versia.controlerSortieIA(`Lettre pour Exemplaria`, [{ type: "nom", valeur: "Exemplaria" } as never]), "valeur_connue");
  const ok = versia.texteVersIASur(`Ecrire a ${FAUX.email} pour ${FAUX.nom}`, [{ type: "nom", valeur: FAUX.nom } as never]);
  assert.ok(ok.ok && !ok.texte.includes(FAUX.email) && !ok.texte.includes(FAUX.nom), "masque puis controle");
});
await test("IA : callClaudeMessages bloque avant tout envoi et note l'evenement (sans le texte)", async () => {
  let appels = 0;
  const fetcher = (async () => {
    appels++;
    return new Response("{}", { status: 200 });
  }) as typeof fetch;
  const r = await callClaudeMessages({ system: "Assistant", messages: [{ role: "user", content: `Dossier de ${VALEURS_PIEGE.prenom} ${VALEURS_PIEGE.nom}` }], maxTokens: 50, usage: "elena" } as never, { apiKey: "cle-de-test-factice", fetcher });
  assert.equal(r.ok, false);
  assert.equal((r as { code?: string }).code, "blocked");
  assert.equal(appels, 0, "rien n'est parti");
  await attendre();
  const ev = db.tables.securite_evenements.filter((e) => e.type === "ia_bloquee");
  assert.equal(ev.length, 1);
  assert.ok(!contientPiege(JSON.stringify(ev)), "l'evenement ne contient pas la fiche");
});

// ===========================================================================
// 3. Alertes d'export et fiche piege
// ===========================================================================
const alertes = await import("../lib/security/alertes-securite");
await test("export : inhabituel au-dela de 50 lignes ou de 3 exports en 24 h", () => {
  assert.equal(alertes.exportInhabituel(50, 3), false);
  assert.equal(alertes.exportInhabituel(51, 0), true);
  assert.equal(alertes.exportInhabituel(5, 4), true);
  assert.equal(alertes.exportInhabituel(5, null), false);
});
await test("export : chaque export note un evenement (quoi, combien), rouge si inhabituel, jamais de donnee", async () => {
  db.tables.securite_evenements.length = 0;
  await alertes.alerteExport({ quoi: "leads", format: "xlsx", lignes: 12, qui: "exemple90@domaine-test.lu" });
  await alertes.alerteExport({ quoi: "estimation_requests", format: "xlsx", lignes: 80, qui: "exemple90@domaine-test.lu" });
  const ev = db.tables.securite_evenements;
  assert.deepEqual(ev.map((e) => [e.type, e.gravite]), [["export", "info"], ["export_inhabituel", "rouge"]]);
  assert.equal((ev[1].detail as { lignes: number }).lignes, 80);
  assert.ok(!JSON.stringify(ev).includes("@"));
  assert.deepEqual(alertes.detailSur({ nom: FAUX.nom, email: FAUX.email, n: 3, Mauvais: "x" }), { n: 3 });
});
await test("export : le journal des exports declenche l'alerte (logSensitive action export)", () => {
  assert.ok(/action === "export"[\s\S]{0,200}alerteExport/.test(read("lib/security/journal.ts")));
  assert.ok(/alerteExport/.test(read("app/api/admin/exports/estimations/[id]/avis-de-valeur/route.ts")));
});
await test("fiche piege : reconnue (accents, telephone espace, reference) ; une fiche ordinaire non", () => {
  assert.ok(contientPiege("controle piege"));
  assert.ok(contientPiege("CONTRÔLE PIÈGE"));
  assert.ok(contientPiege("+352000000999"));
  assert.ok(contientPiege(VALEURS_PIEGE.email.toUpperCase()));
  assert.ok(!contientPiege(REF_PIEGE));
  assert.ok(contientPiege(REF_PIEGE, { reference: true }));
  assert.ok(!contientPiege(`${FAUX.nom} ${FAUX.email} ${FAUX.tel}`));
});
await test("fiche piege : lue hors du controle = alerte ; lue par le controle = rien", async () => {
  const { ouvrir } = await import("../lib/conformite/chiffrement");
  const { lirePiegeAutorise } = await import("../lib/security/piege-lecture");
  db.tables.securite_evenements.length = 0;
  ouvrir("crm_contacts", { id: ID_PIEGE, reference: REF_PIEGE, nom: null });
  await attendre();
  assert.deepEqual(db.tables.securite_evenements.map((e) => e.type), ["piege_lu"]);
  db.tables.securite_evenements.length = 0;
  await lirePiegeAutorise(async () => ouvrir("crm_contacts", { id: ID_PIEGE, reference: REF_PIEGE, nom: null }));
  await attendre();
  assert.equal(db.tables.securite_evenements.length, 0);
  ouvrir("crm_contacts", { id: "00000000-0000-4000-8000-000000000001", reference: "C-2026-0001", nom: null });
  await attendre();
  assert.equal(db.tables.securite_evenements.length, 0, "fiche ordinaire");
});
await test("fiche piege : dans un export Excel ou un e-mail = alerte", async () => {
  const { buildExcelWorkbook } = await import("../lib/admin/exports/excel");
  const { sendMail } = await import("../lib/email/smtp");
  db.tables.securite_evenements.length = 0;
  await buildExcelWorkbook({ sheetName: "Contacts", columns: [{ header: "Nom", key: "nom", value: (r: { nom: string }) => r.nom } as never], rows: [{ nom: `${VALEURS_PIEGE.prenom} ${VALEURS_PIEGE.nom}` }] });
  await sendMail({ to: "exemple91@domaine-test.lu", subject: "Essai", text: `Joindre ${VALEURS_PIEGE.email}`, kind: "test" });
  await attendre();
  assert.deepEqual(db.tables.securite_evenements.map((e) => e.type).sort(), ["piege_email", "piege_export"]);
  db.tables.securite_evenements.length = 0;
  await buildExcelWorkbook({ sheetName: "Contacts", columns: [{ header: "Nom", key: "nom", value: (r: { nom: string }) => r.nom } as never], rows: [{ nom: FAUX.nom }] });
  assert.equal(db.tables.securite_evenements.length, 0);
});
await test("fiche piege : reconnue aussi en colonnes separees (JSON, CSV), pas dans un texte ordinaire", () => {
  assert.ok(contientPiege(JSON.stringify({ prenom: VALEURS_PIEGE.prenom, nom: VALEURS_PIEGE.nom })));
  assert.ok(contientPiege(`"${VALEURS_PIEGE.nom}";"${VALEURS_PIEGE.prenom}"`));
  assert.ok(!contientPiege("Fiche piège : événements 0, dernier contrôle 15/12/2026"));
});
await test("fiche piege : jamais fusionnee avec un vrai contact (alerte, refus)", () => {
  const s = read("lib/crm/contacts.ts");
  const i = s.indexOf("export async function fusionner");
  assert.ok(i > 0 && /estFichePiege\(brutG\) \|\| estFichePiege\(brutA\)/.test(s.slice(i, i + 3000)) && /fusion_contacts/.test(s.slice(i, i + 3000)));
  assert.ok(/after\(envoyer\)/.test(read("lib/security/piege-lecture.ts")), "alerte de lecture gardee en vie apres la reponse");
});
await test("fiche piege : jamais dans les listes (contacts, affaires, conformite, copie hors ligne)", () => {
  assert.ok(/sansPiege/.test(read("lib/crm/contacts.ts")) && /neq\("reference", REF_PIEGE\)/.test(read("lib/crm/contacts.ts")));
  assert.ok(/REF_PIEGE/.test(read("lib/crm/affaires.ts")));
  assert.ok(/REF_PIEGE/.test(read("lib/conformite/donnees.ts")));
  assert.ok(/ID_PIEGE/.test(read("lib/conformite/copie-hors-ligne.ts")));
  assert.ok(/'C-1999-9999'/.test(read("supabase/sql/56_barriere_ia.sql")));
});

// ===========================================================================
// 4. Controle de fuite (faux site, faux Supabase public)
// ===========================================================================
const cf = await import("../lib/security/controle-fuite");
const reponse = (status: number, corps = "", type = "text/plain") => new Response(corps, { status, headers: { "content-type": type } });
await test("fuite : page publique avec un e-mail ou un telephone non officiel, ou la fiche piege", () => {
  assert.deepEqual(cf.analyserPage(`<a href="mailto:j.brebion@mapagroup.org">x</a> <a href="tel:+352691620127">+352 691 620 127</a>`), { emails: 0, telephones: 0, piege: false });
  assert.equal(cf.analyserPage(`Contact ${FAUX.email}`).emails, 1);
  assert.equal(cf.analyserPage("Appeler le +352 621 000 012").telephones, 1);
  assert.equal(cf.analyserPage(`Votre numero <input placeholder="+352 621 000 000">`).telephones, 0, "exemple de saisie");
  assert.equal(cf.analyserPage(`${VALEURS_PIEGE.prenom} ${VALEURS_PIEGE.nom}`).piege, true);
  assert.equal(cf.analyserPage('<img src="logo' + '@2x.png">').emails, 0);
});
await test("fuite : /.env, /.git ou une sauvegarde qui repond = rouge ; pages HTML de repli = vert", async () => {
  const ouvert = (async (u: string | URL | Request) => (String(u).endsWith("/.env") ? reponse(200, "X=1") : reponse(404))) as typeof fetch;
  const r = await cf.controleFichiersSensibles({ base: "https://site.test", fetcher: ouvert });
  assert.equal(r.etat, "rouge");
  assert.deepEqual(r.objets, ["/.env"]);
  const ferme = (async () => reponse(200, "<html></html>", "text/html")) as typeof fetch;
  assert.equal((await cf.controleFichiersSensibles({ base: "https://site.test", fetcher: ferme })).etat, "vert");
});
await test("fuite : table sensible lisible avec la cle publique = rouge", async () => {
  const lisible = (async (u: string | URL | Request) => (String(u).includes("/rest/v1/leads?") ? reponse(200, "[{\"id\":1}]", "application/json") : reponse(200, "[]", "application/json"))) as typeof fetch;
  const r = await cf.controleTablesPubliques({ url: "https://public.test", cle: "anon-factice", fetcher: lisible });
  assert.equal(r.etat, "rouge");
  assert.deepEqual(r.objets, ["leads"]);
  const ferme = (async () => reponse(401, "{\"code\":\"42501\"}", "application/json")) as typeof fetch;
  assert.equal((await cf.controleTablesPubliques({ url: "https://public.test", cle: "anon-factice", fetcher: ferme })).etat, "vert");
});
// Fausse cle fabriquee a l'execution (jamais ecrite dans un fichier du depot).
const fausseCle = () => ["sk", "ant", "api03", randomBytes(30).toString("base64url")].join("-");
await test("fuite : cle serveur dans le code publie = rouge (type seulement)", async () => {
  const cle = fausseCle();
  const site = (async (u: string | URL | Request) => {
    const s = String(u);
    if (s.endsWith("/fr")) return reponse(200, `<script src="/_next/static/chunks/a.js"></script>`, "text/html");
    if (s.endsWith("/_next/static/chunks/a.js")) return reponse(200, `const k="${cle}";`, "application/javascript");
    return reponse(404);
  }) as typeof fetch;
  const r = await cf.controleClesPubliques({ base: "https://site.test", fetcher: site });
  assert.equal(r.etat, "rouge");
  assert.ok(!JSON.stringify(r).includes(cle));
  assert.deepEqual(r.objets, ["cle_anthropic"]);
});
await test("fuite : resultat note dans controles_fuite et lu par la page Securite", async () => {
  const { supabaseService } = await import("../lib/supabase-service");
  await cf.noterControle(supabaseService(), { controle: "fichiers_sensibles", etat: "vert", detail: { adresses: 6 } }, "manuel");
  const d = await cf.derniersControlesFuite(supabaseService());
  assert.equal(d.disponible, true);
  assert.equal(d.controles.find((c) => c.controle === "fichiers_sensibles")?.etat, "vert");
  assert.ok(/derniersControlesFuite/.test(read("app/admin/securite/page.tsx")) && /id="controle-fuite"/.test(read("app/admin/securite/page.tsx")));
  assert.ok(/lancerControleFuite/.test(read("app/admin/pilotage-actions.ts")));
});

// ===========================================================================
// 5. Rapport du jour
// ===========================================================================
const rq = await import("../lib/security/rapport-quotidien");
const messages = (l: string) => JSON.parse(read(`messages/${l}.json`));
const traduire = (l: string): import("../lib/security/rapport-quotidien").Traduire => {
  const t = createTranslator({ locale: l, namespace: "admin_rapport", messages: messages(l), timeZone: "Europe/Luxembourg", onError: (e) => { throw e; } });
  return (cle, v) => t(cle as never, v as never);
};
// Base peuplee de fausses donnees de clients et de la fiche piege : rien ne doit en sortir.
const maintenant = new Date("2026-12-15T06:00:00Z");
db.tables.crm_contacts.push({ id: ID_PIEGE, reference: REF_PIEGE, nom: VALEURS_PIEGE.nom, prenom: VALEURS_PIEGE.prenom, email: VALEURS_PIEGE.email });
db.tables.crm_contacts.push({ id: "00000000-0000-4000-8000-000000000101", reference: "C-2026-0101", nom: FAUX.nom, email: FAUX.email, telephone: FAUX.tel });
db.tables.kyc_dossiers.push({ id: "00000000-0000-4000-8000-000000000201", reference: "KYC-2026-0001", etat_a: "fait", etat_b: "a_faire", contact_nom: FAUX.nom });
db.tables.kyc_alertes.push({ id: "00000000-0000-4000-8000-000000000301", reference: "AL-2026-001", statut: "ouverte", faits: "f1:xxxx", signale_par: FAUX.email });
db.tables.securite_evenements.push({ id: 1, type: "export_inhabituel", gravite: "rouge", detail: { lignes: 80 }, cree_le: "2026-12-15T05:00:00Z" });
db.tables.claude_usage.push({ created_at: "2026-12-15T05:30:00Z", cost_usd: 0.42, prompt: `${FAUX.nom}` });
db.tables.cron_runs.push({ task: "sanctions_ue", ok: true, detail: "a_jour", created_at: "2026-12-15T05:10:00Z" });
db.tables.cron_runs.push({ task: "sanctions_onu", ok: true, detail: "a_jour", created_at: "2026-12-15T05:11:00Z" });
db.tables.sanctions_listes.push({ liste: "ue", telecharge_le: "2026-12-15T05:10:00Z", nb_entrees: 5000, active: true });
db.tables.kyc_copies_hors_ligne.push({ faite_le: "2026-10-01T10:00:00Z", taille_octets: 1000 });

const sansFaux = (s: string, ou: string, chiffresPermis = false) => {
  for (const v of [...FAUSSES_VALEURS, VALEURS_PIEGE.nom, VALEURS_PIEGE.email, "000 000 999", REF_PIEGE, ID_PIEGE, ...(chiffresPermis ? [] : ["f1:", "h1:"])]) assert.ok(!s.includes(v), `${ou} contient ${v}`);
  assert.ok(!contientPiege(s, { reference: true }), `${ou} contient la fiche piege`);
};

await test("rapport : blocs dans l'ordre, etats, references seulement, aucune donnee de client ni fiche piege", async () => {
  const { supabaseService } = await import("../lib/supabase-service");
  const r = await rq.construireRapport(supabaseService(), maintenant);
  // E-mails clients (16 dec. 2026) : bloc « emails » en dernier.
  assert.deepEqual(r.blocs.map((b) => b.cle), ["securite", "ia", "kyc", "sauvegardes", "site", "emails"]);
  assert.equal(r.jour, "2026-12-15");
  assert.equal(r.blocs[0].lignes.find((l) => l.cle === "exports")?.etat, "rouge", "export inhabituel");
  assert.equal(r.etat, "rouge");
  const copie = r.blocs[3].lignes.find((l) => l.cle === "copie_hors_ligne")!;
  assert.equal(copie.etat, "orange");
  assert.equal(copie.valeurs.rappel, 1, "plus de 31 jours");
  assert.equal(r.blocs[2].lignes.find((l) => l.cle === "alertes_internes")?.refs?.[0], "AL-2026-001");
  assert.equal(r.blocs[1].lignes.find((l) => l.cle === "cout")?.valeurs.jour, 0.42);
  assert.ok(rq.rapportSansDonnee(r));
  sansFaux(JSON.stringify(r), "rapport");
});
await test("rapport : e-mail (texte et HTML) et page en fr, en, de, sans donnee ; liens de l'admin", async () => {
  const { supabaseService } = await import("../lib/supabase-service");
  const { emailClient } = await import("../lib/email/layout");
  const r = await rq.construireRapport(supabaseService(), maintenant);
  for (const l of ["fr", "en", "de"]) {
    const t = traduire(l);
    const a = rq.afficherRapport(r, t);
    const c = rq.corpsEmailRapport(a, t, "https://mapaproperty.lu");
    const m = emailClient({ lang: l, corps: c.texte, corpsHtmlPret: c.html });
    sansFaux(m.text + m.html, `e-mail ${l}`);
    assert.ok(m.html.includes("#FFFFFF") && m.html.includes("Julien Brebion"), "format MAPA (fond blanc, signature)");
    assert.ok(m.html.includes("https://mapaproperty.lu/admin/journal"));
    assert.ok(/#DC2626/.test(m.html) && /#EA580C/.test(m.html), "couleurs vives");
    // Seule exception : « MAPA Property — ... » des mentions grises, voulu par Julien (16 dec. 2026).
    assert.ok(!/[–—]/.test(m.text.replace(/MAPA Property — [^\n]*/g, "")), "pas de tiret long ni moyen");
    assert.ok(!/cliquez|click|klicken/i.test(m.text));
  }
  assert.equal(rq.afficherRapport(r, traduire("fr")).rien, null);
});
await test("rapport : rien a signaler = ligne verte en tete", () => {
  const vert: import("../lib/security/rapport-quotidien").Rapport = { jour: "2026-12-15", genere_le: maintenant.toISOString(), etat: "vert", blocs: [{ cle: "site", etat: "vert", lignes: [{ cle: "controle_site", etat: "vert", valeurs: { date: "2026-12-14", a_corriger: 0 }, lien: "/admin/controle-google" }] }] };
  const t = traduire("fr");
  const a = rq.afficherRapport(vert, t);
  assert.equal(a.rien, "Rien à signaler : tout est au vert.");
  assert.ok(rq.corpsEmailRapport(a, t).html.indexOf("Rien à signaler") < rq.corpsEmailRapport(a, t).html.indexOf("Site"));
});
await test("rapport : verification refuse un nom, un e-mail, un telephone, la fiche piege ou un lien externe", () => {
  const base = (l: Partial<import("../lib/security/rapport-quotidien").LigneRapport>): import("../lib/security/rapport-quotidien").Rapport => ({ jour: "2026-12-15", genere_le: maintenant.toISOString(), etat: "vert", blocs: [{ cle: "kyc", etat: "vert", lignes: [{ cle: "a_finir", etat: "vert", valeurs: { nombre: 1 }, lien: "/admin/conformite/dossiers", ...l }] }] });
  assert.ok(rq.rapportSansDonnee(base({ refs: ["KYC-2026-0001 : B D"] })));
  assert.ok(!rq.rapportSansDonnee(base({ refs: [FAUX.nom] })));
  assert.ok(!rq.rapportSansDonnee(base({ valeurs: { nom: FAUX.nom } })));
  assert.ok(!rq.rapportSansDonnee(base({ valeurs: { e: FAUX.email } })));
  assert.ok(!rq.rapportSansDonnee(base({ valeurs: { t: FAUX.tel } })));
  assert.ok(!rq.rapportSansDonnee(base({ refs: [REF_PIEGE] })));
  assert.ok(!rq.rapportSansDonnee(base({ lien: "https://ailleurs.test/x" })));
});
await test("rapport : refuse = alerte immediate ; historique reverifie avant affichage", () => {
  const s = read("lib/security/rapport-quotidien.ts");
  assert.ok(/rapportSansDonnee\(r\)\) \{[\s\S]{0,300}sendAdminAlert\("leak_detected"/.test(s));
  for (const l of ["fr", "en", "de"]) assert.ok(messages(l).admin_alerts.leak_check_rapport_du_jour);
  assert.ok(/filter\(\(r\) => rapportSansDonnee\(r\.contenu\)\)/.test(read("app/admin/rapport-du-jour/page.tsx")));
});
await test("rapport : tache du matin enregistre le rapport (30 jours d'historique), un seul envoi par jour", async () => {
  const { supabaseService } = await import("../lib/supabase-service");
  const svc = supabaseService();
  const r1 = await rq.envoyerRapportDuJour(maintenant, { svc, t: traduire("fr") });
  // SMTP absent : rien ne part, le rapport est quand meme enregistre.
  assert.equal(r1.ok, false);
  assert.match(r1.detail, /smtp_not_configured/);
  assert.equal(db.tables.rapports_quotidiens.length, 1);
  assert.equal(db.tables.rapports_quotidiens[0].envoye_le, null);
  sansFaux(JSON.stringify(db.tables.rapports_quotidiens), "rapport enregistre");
  db.tables.rapports_quotidiens[0].envoye_le = maintenant.toISOString();
  const r2 = await rq.envoyerRapportDuJour(maintenant, { svc, t: traduire("fr") });
  assert.match(r2.detail, /^deja_envoye/);
  assert.equal(db.tables.rapports_quotidiens.length, 1);
  const h = await rq.chargerHistorique(svc, maintenant);
  assert.equal(h.disponible, true);
  assert.equal(h.rapports.length, 1);
  const s = read("lib/pilotage/daily-task.ts");
  assert.ok(s.indexOf('step("controle_fuite"') > 0 && s.indexOf('step("rapport_du_jour"') > s.indexOf("await sanctions"), "rapport en dernier");
  assert.equal(JSON.parse(read("vercel.json")).crons.find((c: { path: string }) => c.path === "/api/cron/daily").schedule, "0 6 * * *");
});

// ===========================================================================
// 6. Reprise des lignes existantes (scripts/chiffrer-existant.mts)
// ===========================================================================
type Principal = (args: string[], env: Record<string, string | undefined>, sortie: { info: (l: string) => void; erreur: (l: string) => void }, opts?: { taillePage?: number }) => Promise<number>;
const { principal: reprise } = (await import(pathToFileURL(join(import.meta.dirname, "chiffrer-existant.mts")).href)) as { principal: Principal };
await test("reprise : essai par defaut (rien d'ecrit), appliquee ensuite, relancable ; seulement des nombres", async () => {
  for (const t of fc.TABLES_FORMULAIRES) db.tables[t] = [];
  db.tables.leads.push({ id: "1", email: FAUX.email, phone: FAUX.tel, name: FAUX.nom, message: "Texte invente", empreinte_email: null, empreinte_telephone: null });
  db.tables.leads.push({ id: "2", ...fc.scellerFormulaire("leads", { email: "exemple2@domaine-test.lu", name: "Client Exemple 2" }), empreinte_email: null, empreinte_telephone: null });
  db.tables.estimation_requests.push({ id: "3", contact_email: FAUX.email, contact_name: FAUX.nom, inputs: { contactEmail: FAUX.email, surface: 90 }, empreinte_email: null, empreinte_telephone: null });
  db.tables.nda_requests.push({ id: "4", ...fc.scellerFormulaire("nda_requests", { email: "exemple3@domaine-test.lu", full_name: "Client Exemple 3" }) });
  const env = { NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "fake-service", FIELD_ENCRYPTION_KEY: key };
  const lignes: string[] = [];
  const sortie = { info: (l: string) => lignes.push(l), erreur: (l: string) => lignes.push(l) };
  const avant = JSON.stringify(db.tables.leads);
  assert.equal(await reprise([], env, sortie, { taillePage: 1 }), 0);
  assert.equal(JSON.stringify(db.tables.leads), avant, "essai : rien d'ecrit");
  assert.ok(lignes.some((l) => /^leads : 2 lues, 1 a chiffrer, 2 empreintes a calculer, 0 deja faites, 0 illisibles$/.test(l)), lignes.join("\n"));
  lignes.length = 0;
  assert.equal(await reprise(["--appliquer"], env, sortie, { taillePage: 1 }), 0);
  assert.ok(lignes.some((l) => /^leads : 2 lues, .*2 ecrites, 0 echecs$/.test(l)), lignes.join("\n"));
  sansFaux(lignes.join("\n"), "sortie du script");
  for (const t of ["leads", "estimation_requests"]) sansFaux(JSON.stringify(db.tables[t]), `base ${t}`, true);
  assert.ok(db.tables.leads.every((l) => String(l.empreinte_email).startsWith("h1:")));
  assert.equal((db.tables.estimation_requests[0].inputs as { surface: number }).surface, 90);
  assert.deepEqual(fc.ouvrirFormulaire("leads", db.tables.leads[0]), { id: "1", email: FAUX.email, phone: FAUX.tel, name: FAUX.nom, message: "Texte invente" });
  const deja = JSON.stringify(db.tables.leads);
  lignes.length = 0;
  assert.equal(await reprise(["--appliquer"], env, sortie), 0);
  assert.equal(JSON.stringify(db.tables.leads), deja, "deuxieme passage : rien ne change");
  assert.ok(lignes.some((l) => /^leads : 2 lues, 0 a chiffrer, 0 empreintes a calculer, 2 deja faites/.test(l)));
});
await test("reprise : cle absente ou SQL 56 absent = refus clair, rien d'ecrit", async () => {
  const lignes: string[] = [];
  const sortie = { info: (l: string) => lignes.push(l), erreur: (l: string) => lignes.push(l) };
  assert.equal(await reprise([], { NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "x" }, sortie), 1);
  assert.match(lignes.join(" "), /FIELD_ENCRYPTION_KEY/);
  db.tables.arcova_waitlist = [{ id: "9", email: FAUX.email, full_name: FAUX.nom }];
  lignes.length = 0;
  assert.equal(await reprise(["--appliquer"], { NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "x", FIELD_ENCRYPTION_KEY: key }, sortie), 1);
  assert.match(lignes.join("\n"), /arcova_waitlist : colonnes d'empreinte absentes/);
  assert.equal(db.tables.arcova_waitlist[0].email, FAUX.email);
  assert.equal(await reprise(["--inconnu"], {}, sortie), 2);
});

// ===========================================================================
// 7. Recherche de cles dans le depot
// ===========================================================================
const motifs = await import("../lib/security/motifs-cles.mjs");
await test("cles : reconnues par type, valeurs d'exemple ignorees", () => {
  assert.deepEqual(motifs.chercherCles(`k = "${fausseCle()}"`), ["cle_anthropic"]);
  assert.deepEqual(motifs.chercherCles(`SMTP_PASS=${randomBytes(9).toString("base64url")}`), ["mot_de_passe_smtp"]);
  assert.deepEqual(motifs.chercherCles(`FIELD_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`), ["cle_chiffrement"]);
  const charge = Buffer.from(JSON.stringify({ role: "service_role", iss: "supabase" })).toString("base64url");
  const entete = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  assert.deepEqual(motifs.chercherCles(`${entete}.${charge}.${randomBytes(20).toString("base64url")}`), ["jeton_supabase_service"]);
  const anon = Buffer.from(JSON.stringify({ role: "anon" })).toString("base64url");
  assert.deepEqual(motifs.chercherCles(`${entete}.${anon}.${randomBytes(20).toString("base64url")}`), []);
  assert.deepEqual(motifs.chercherCles("SMTP_PASS=" + "x" + randomBytes(9).toString("hex")), ["mot_de_passe_smtp"], "une vraie cle qui commence par x compte");
  assert.deepEqual(motifs.chercherCles("SMTP_PASS=" + "0" + randomBytes(9).toString("hex")), ["mot_de_passe_smtp"]);
  assert.deepEqual(motifs.chercherCles("SMTP_PASS=changeme\nANTHROPIC_API_KEY=${ANTHROPIC_API_KEY}\nFIELD_ENCRYPTION_KEY=process.env.X"), []);
  assert.deepEqual(motifs.chercherCles(`SMTP_PASS=${randomBytes(9).toString("base64url")}`, { publie: true }), [], "code publie : motifs de valeur seulement");
});
await test("cles : script sur un depot jetable, fichier et type affiches, jamais la valeur ; code de sortie", () => {
  const dir = mkdtempSync(join(tmpdir(), "cherche-cles-"));
  const git = (...a: string[]) => spawnSync("git", a, { cwd: dir, encoding: "utf8" });
  git("init", "-q");
  git("config", "user.email", "exemple92@domaine-test.lu");
  git("config", "user.name", "Test");
  const cle = fausseCle();
  writeFileSync(join(dir, "config.ts"), `export const k = "${cle}";\n`);
  writeFileSync(join(dir, "propre.ts"), "export const x = 1;\n");
  git("add", ".");
  const script = join(root, "scripts/securite-ia/cherche-cles.mjs");
  const env = { PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", TMPDIR: process.env.TMPDIR ?? "" } as unknown as NodeJS.ProcessEnv;
  const idx = spawnSync(process.execPath, [script, "--index"], { cwd: dir, encoding: "utf8", env });
  assert.equal(idx.status, 1);
  assert.ok(idx.stdout.includes("config.ts : cle_anthropic") && !idx.stdout.includes(cle) && !idx.stdout.includes("propre.ts"));
  git("commit", "-qm", "essai");
  writeFileSync(join(dir, "config.ts"), "export const k = process.env.ANTHROPIC_API_KEY;\n");
  git("commit", "-qam", "retrait");
  assert.equal(spawnSync(process.execPath, [script], { cwd: dir, encoding: "utf8", env }).status, 0, "fichiers suivis propres");
  const h = spawnSync(process.execPath, [script, "--historique"], { cwd: dir, encoding: "utf8", env });
  assert.equal(h.status, 1, "l'historique garde la trace");
  assert.ok(h.stdout.includes("config.ts (historique) : cle_anthropic") && !h.stdout.includes(cle));
});

// ===========================================================================
// 8. Textes (fr, en, de)
// ===========================================================================
await test("textes : cles du rapport, du controle de fuite et des alertes dans les 3 langues, sans tiret long ni « cliquez »", () => {
  const fr = messages("fr");
  for (const l of ["en", "de"]) {
    const m = messages(l);
    for (const ns of ["admin_rapport"]) assert.deepEqual(Object.keys(m[ns]).sort(), Object.keys(fr[ns]).sort(), `${l} ${ns}`);
    const cles = (o: Record<string, string>, re: RegExp) => Object.keys(o).filter((k) => re.test(k)).sort();
    assert.deepEqual(cles(m.admin_security, /^fuite_/), cles(fr.admin_security, /^fuite_/), `${l} fuite`);
    assert.deepEqual(cles(m.admin_alerts, /^(export_|trap_|ai_|leak_|fact_|device_)/), cles(fr.admin_alerts, /^(export_|trap_|ai_|leak_|fact_|device_)/), `${l} alertes`);
    assert.ok(m.admin_nav.daily_report);
  }
  for (const l of ["fr", "en", "de"]) {
    const m = messages(l);
    const textes = JSON.stringify([m.admin_rapport, Object.entries(m.admin_security).filter(([k]) => k.startsWith("fuite_")), m.admin_alerts]);
    assert.ok(!/[–—]/.test(textes), `${l} : tiret long ou moyen`);
    assert.ok(!/cliquez|click|klick/i.test(textes), `${l} : clic`);
  }
  for (const k of ["export_done", "export_unusual", "trap_touched", "ai_blocked", "leak_detected"]) for (const l of ["fr", "en", "de"]) {
    assert.ok(messages(l).admin_alerts[`${k}_subject`] && messages(l).admin_alerts[`${k}_body`], `${l} ${k}`);
  }
});

console.log(`\n${reussis} reussis, ${echecs} echoues`);
process.exit(echecs ? 1 : 0);
