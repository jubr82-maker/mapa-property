// Chantier 2B (dec. 2026) : tests des alertes internes (maquette 6). Sans
// reseau, avec une fausse base en memoire.
//  - garde administrateur en tete de chaque action et de chaque page ;
//  - un administrateur qui n'est ni responsable ni suppleant est refuse
//    partout (refus journalise), sauf pour signaler un fait ;
//  - motifs obligatoires, cloture sans decision refusee ;
//  - champs chiffres jamais en clair ; le dossier ne pointe jamais vers
//    l'alerte ; resume goAML jamais envoye (aucun fetch, mail ni IA) ;
//  - les 4 liens officiels exacts ; pas de tiret long ou moyen ni
//    d'hexadecimal ; traductions presentes en fr, en et de.
// Lancement : node --import tsx scripts/test-chantier2b-alertes.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import { preparerContact, sceller } from "../lib/conformite/chiffrement";
import { DECISIONS_ALERTE } from "../lib/conformite/listes";
import {
  construireResume,
  DECISIONS_PRISES,
  ERREURS_ALERTE,
  LIENS_OFFICIELS,
  trierRegistre,
  URL_GOAML,
  validerSaisieAlerte,
  validerSignalement,
  type FicheAlerte,
  type LibellesResume,
} from "../app/admin/conformite/alertes/_components/regles";
import { chargerFiche, controlerResponsable, creerSignalement, enregistrerAlerte } from "../app/admin/conformite/alertes/_components/serveur";
import { AlerteView } from "../app/admin/conformite/alertes/_components/AlerteView";

// Meme exemplaire de next-intl que les vues (chargees en CommonJS par tsx).
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");

let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message || e.stack : String(e)}`);
  }
};
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");

const ZONE = "app/admin/conformite/alertes";
const walk = (dir: string, re = /\.(ts|tsx|css)$/): string[] =>
  !existsSync(dir) ? [] : readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? walk(p, re) : re.test(e) ? [p] : [];
  });
const lire = (f: string) => readFileSync(f, "utf8");
const FICHIERS = [...walk(ZONE), "scripts/captures-2b/ecrans-alertes.tsx"];

// ---------------------------------------------------------------------------
// Fausse base : lignes en memoire, journal et ecritures captures.
// ---------------------------------------------------------------------------
type Ligne = Record<string, unknown>;
const RESP = { responsable_email: "responsable@mapagroup.org", suppleant_email: "j.brebion@mapagroup.org" };
const AUTRE = "admin@mapagroup.org";
const PLAIN = { faits: "Acompte verse par une societe etrangere Zorglub", operation_montant: "Achat appartement 640000", analyse: "Analyse secrete Quux", motifs: "Motif tres precis Plugh", instructions_crf: "Instruction Xyzzy", suite: "Suite Frobozz" };

const base = (opts: { alerte?: Ligne | null } = {}) => {
  const journal: Ligne[] = [];
  const ecritures: { table: string; op: string; row: Ligne }[] = [];
  const lectures: string[] = [];
  const alerte =
    opts.alerte === undefined
      ? sceller("kyc_alertes", { id: "x", reference: "AL-2026-001", statut: "ouverte", decision: "en_analyse", signale_le: "2026-12-09T14:20:00Z", signale_par: "agent@mapagroup.org", dossier_id: "d1", affaire_id: "a1", personnes_concernees: ["c1"], operation_suspendue: true, echeance_operation: "2026-12-16", faits: PLAIN.faits, operation_montant: PLAIN.operation_montant })
      : opts.alerte;
  const from = (table: string) => {
    const etat: { op: string; row: Ligne | null } = { op: "select", row: null };
    const resultat = () => {
      if (etat.op === "insert") {
        if (table === "journal_acces_conformite") {
          journal.push(etat.row as Ligne);
          return { data: null, error: null };
        }
        ecritures.push({ table, op: "insert", row: etat.row as Ligne });
        return { data: { id: "22222222-2222-4222-8222-222222222222", reference: "AL-2026-004" }, error: null };
      }
      if (etat.op === "update") {
        ecritures.push({ table, op: "update", row: etat.row as Ligne });
        return { data: null, error: null };
      }
      lectures.push(table);
      if (table === "conformite_reglages") return { data: { ...RESP, responsable_nom: "Frederic Test", suppleant_nom: "Julien Test", goaml_acces_le: null }, error: null };
      if (table === "kyc_alertes") return { data: alerte, error: null };
      if (table === "kyc_dossiers") return { data: { id: "d1", reference: "KYC-2026-0021", partie: { role: "acquereur", affaire_id: "a1", contact: { reference: "C-2026-0171" } } }, error: null };
      if (table === "crm_affaires") return { data: { id: "a1", reference: "A-2026-0012", prix: 640000, date_compromis_prevue: "2026-12-16" }, error: null };
      if (table === "crm_parties")
        return {
          data: [
            { role: "acquereur", contact: { id: "c1", reference: "C-2026-0171", ...preparerContact({ nom: "Exemplex", prenom: "Clientey" }) } },
            { role: "vendeur", contact: { id: "c2", reference: "C-2026-0158" } },
          ],
          error: null,
        };
      return { data: null, error: null };
    };
    const api: Record<string, unknown> = {
      select: () => api,
      eq: () => api,
      in: () => api,
      order: () => api,
      limit: () => api,
      insert: (row: Ligne) => ((etat.op = "insert"), (etat.row = row), api),
      update: (row: Ligne) => ((etat.op = "update"), (etat.row = row), api),
      maybeSingle: async () => resultat(),
      single: async () => resultat(),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(resultat()).then(res, rej),
    };
    return api;
  };
  return { svc: { from } as unknown as SupabaseClient, journal, ecritures, lectures };
};

const saisieOk = { reference: "AL-2026-001", operation_suspendue: true, analyse: PLAIN.analyse, decision: "declaration_crf", motifs: PLAIN.motifs, declaration_goaml_le: "2026-12-11", reference_goaml: "LU-1", instructions_crf: PLAIN.instructions_crf, suite: PLAIN.suite, cloturer: true };

// ---------------------------------------------------------------------------
// 1. Gardes
// ---------------------------------------------------------------------------
await test("chaque action serveur commence par requireAdmin(), avant toute lecture ou ecriture", () => {
  const src = lire(`${ZONE}/actions.ts`);
  assert.ok(/^"use server";/.test(src));
  const fonctions = [...src.matchAll(/export async function (\w+)\s*\(/g)];
  assert.equal(fonctions.length, 3);
  for (const m of fonctions) {
    const corps = src.slice(m.index!, src.indexOf("\n}\n", m.index!));
    assert.ok(/^export async function \w+\([^)]*\)[^{]*\{\s*const admin = await requireAdmin\(\);\s*if \(!admin\.ok\) return \{ ok: false, erreur: "interdit" \};/.test(corps), m[1]);
    const g = corps.indexOf("requireAdmin()");
    for (const op of ["supabaseService()", ".from(", "chargerFiche(", "creerSignalement(", "enregistrerAlerte("]) {
      const i = corps.indexOf(op);
      assert.ok(i < 0 || g < i, `${m[1]} : ${op} avant la garde`);
    }
  }
});

await test("chaque page : requireAdminPage() avant supabaseService(), controle responsable avant la lecture des alertes", () => {
  for (const f of [`${ZONE}/page.tsx`, `${ZONE}/[ref]/page.tsx`, `${ZONE}/nouvelle/page.tsx`]) {
    const corps = lire(f).slice(lire(f).indexOf("export default async function"));
    const g = corps.indexOf("await requireAdminPage()");
    assert.ok(g > 0 && g < corps.indexOf("supabaseService()"), f);
  }
  const reg = lire(`${ZONE}/page.tsx`);
  assert.ok(reg.indexOf("controlerResponsable(") < reg.indexOf("lireRegistre(") && /return <RefusView \/>/.test(reg));
  const fiche = lire(`${ZONE}/[ref]/page.tsx`);
  assert.ok(fiche.indexOf("chargerFiche(") < fiche.indexOf("lireRegistre(") && /"reserve"\) return <RefusView \/>/.test(fiche));
  const srv = lire(`${ZONE}/_components/serveur.ts`);
  for (const fn of ["chargerFiche", "enregistrerAlerte"]) {
    const corps = srv.slice(srv.indexOf(`export async function ${fn}`));
    assert.ok(corps.indexOf("controlerResponsable(") > 0 && corps.indexOf("controlerResponsable(") < corps.indexOf(".from("), fn);
  }
});

await test("vues et formulaires : aucun acces base ni cle de service", () => {
  for (const f of walk(`${ZONE}/_components`, /\.tsx$/)) {
    const src = lire(f);
    assert.ok(!/supabaseService|\.from\(|lib\/supabase|serveur"/.test(src), f);
  }
});

// ---------------------------------------------------------------------------
// 2. Acces : responsable et suppleant seulement (sauf signalement)
// ---------------------------------------------------------------------------
await test("non responsable : registre refuse, refus journalise", async () => {
  const b = base();
  assert.equal(await controlerResponsable(b.svc, AUTRE, { detail: "registre" }), false);
  assert.equal(b.journal.length, 1);
  assert.equal(b.journal[0].objet, "alerte");
  assert.equal(b.journal[0].action, "refus");
  assert.ok(!b.lectures.includes("kyc_alertes"));
});

await test("non responsable : fiche refusee, aucune lecture de l'alerte, refus journalise", async () => {
  const b = base();
  const r = await chargerFiche(b.svc, AUTRE, "AL-2026-001");
  assert.deepEqual(r, { ok: false, erreur: "reserve" });
  assert.ok(!b.lectures.includes("kyc_alertes"));
  assert.deepEqual(b.journal.map((j) => [j.objet, j.action, j.cible_reference]), [["alerte", "refus", "AL-2026-001"]]);
});

await test("non responsable : modification refusee, rien n'est ecrit, refus journalise", async () => {
  const b = base();
  const v = validerSaisieAlerte(saisieOk);
  assert.ok(v.ok);
  const r = await enregistrerAlerte(b.svc, AUTRE, v.valeur);
  assert.deepEqual(r, { ok: false, erreur: "reserve" });
  assert.equal(b.ecritures.length, 0);
  assert.equal(b.journal.at(-1)?.action, "refus");
});

await test("non responsable : le signalement passe, sans reference en retour (ne peut pas relire)", async () => {
  const b = base();
  const v = validerSignalement({ dossier: "KYC-2026-0021", personnes: ["C-2026-0171"], faits: PLAIN.faits, operation_montant: PLAIN.operation_montant, operation_suspendue: true, echeance_operation: "2026-12-16" });
  assert.ok(v.ok);
  const r = await creerSignalement(b.svc, AUTRE, v.valeur);
  assert.deepEqual(r, { ok: true, reference: null });
  assert.equal(b.ecritures.length, 1);
  const row = b.ecritures[0].row;
  assert.equal(b.ecritures[0].table, "kyc_alertes");
  assert.equal(row.signale_par, AUTRE);
  assert.equal(row.dossier_id, "d1");
  assert.equal(row.affaire_id, "a1");
  assert.deepEqual(row.personnes_concernees, ["c1"]);
  assert.ok(!("reference" in row), "reference attribuee par la base");
  // Audit C18 : trace ecrite AVANT l'alerte, reliee par son numero (la reference AL- n'existe pas encore).
  assert.deepEqual(b.journal.map((j) => [j.objet, j.action, j.cible_id]), [["alerte", "creation", row.id]]);
  assert.match(String(row.id), /^[0-9a-f-]{36}$/);
});

await test("responsable et suppleant : signalement avec reference, fiche ouverte et journalisee", async () => {
  for (const qui of ["j.brebion@mapagroup.org", "Responsable@MapaGroup.org"]) {
    const b = base();
    const v = validerSignalement({ affaire: "A-2026-0012", personnes: [], faits: "Fait", operation_suspendue: false });
    assert.ok(v.ok);
    assert.deepEqual(await creerSignalement(b.svc, qui, v.valeur), { ok: true, reference: "AL-2026-004" });
    const b2 = base();
    const f = await chargerFiche(b2.svc, qui, "AL-2026-001");
    assert.ok(f.ok, qui);
    assert.equal(f.valeur.faits, PLAIN.faits);
    assert.equal(f.valeur.affaire_reference, "A-2026-0012");
    assert.equal(f.valeur.dossier_reference, "KYC-2026-0021");
    assert.deepEqual(f.valeur.partie_dossier, { reference: "C-2026-0171", role: "acquereur" });
    assert.equal(f.valeur.personnes[0].nom, undefined, "pas de nom a l'ecran");
    assert.ok(b2.journal.some((j) => j.action === "ouverture" && j.cible_reference === "AL-2026-001"));
  }
});

await test("signalement : personne hors de l'affaire refusee", async () => {
  const b = base();
  const v = validerSignalement({ affaire: "A-2026-0012", personnes: ["C-2026-9999"], faits: "Fait", operation_suspendue: false });
  assert.ok(v.ok);
  assert.deepEqual(await creerSignalement(b.svc, AUTRE, v.valeur), { ok: false, erreur: "personne" });
  assert.equal(b.ecritures.length, 0);
});

// ---------------------------------------------------------------------------
// 3. Motifs, cloture, validation, listes fermees
// ---------------------------------------------------------------------------
await test("motifs obligatoires dans les deux cas", async () => {
  for (const decision of DECISIONS_PRISES) assert.deepEqual(validerSaisieAlerte({ ...saisieOk, decision, motifs: "  " }), { ok: false, erreur: "motifs" });
  assert.ok(validerSaisieAlerte({ ...saisieOk, decision: "en_analyse", motifs: "", cloturer: false }).ok);
  const b = base();
  const v0 = validerSaisieAlerte(saisieOk);
  assert.ok(v0.ok);
  const r = await enregistrerAlerte(b.svc, RESP.suppleant_email, { ...v0.valeur, motifs: "" });
  assert.deepEqual(r, { ok: false, erreur: "motifs" });
  assert.equal(b.ecritures.length, 0);
});

await test("cloture sans decision refusee (saisie et alerte deja close)", async () => {
  assert.deepEqual(validerSaisieAlerte({ ...saisieOk, decision: "en_analyse", cloturer: true }), { ok: false, erreur: "cloture" });
  const close = sceller("kyc_alertes", { id: "x", reference: "AL-2026-001", statut: "close", decision: "pas_de_declaration" });
  const b = base({ alerte: close });
  const v = validerSaisieAlerte({ ...saisieOk, decision: "en_analyse", motifs: "", cloturer: false });
  assert.ok(v.ok);
  assert.deepEqual(await enregistrerAlerte(b.svc, RESP.suppleant_email, v.valeur), { ok: false, erreur: "cloture" });
  assert.equal(b.ecritures.length, 0);
});

await test("cloture avec decision : statut close et date, journal modification avant l'ecriture", async () => {
  const b = base();
  const v = validerSaisieAlerte(saisieOk);
  assert.ok(v.ok);
  assert.deepEqual(await enregistrerAlerte(b.svc, RESP.responsable_email, v.valeur), { ok: true });
  const row = b.ecritures[0].row;
  assert.equal(row.statut, "close");
  assert.match(String(row.cloture_le), /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(row.decision, "declaration_crf");
  assert.equal(b.journal.at(-1)?.action, "modification");
});

await test("validation : decision hors liste, references, dates et longueurs refusees", () => {
  assert.equal(validerSaisieAlerte({ ...saisieOk, decision: "autre" }).ok, false);
  assert.equal(validerSaisieAlerte({ ...saisieOk, reference: "AL-26-1" }).ok, false);
  assert.equal(validerSaisieAlerte({ ...saisieOk, declaration_goaml_le: "2026-02-30" }).ok, false);
  assert.equal(validerSaisieAlerte({ ...saisieOk, motifs: "x".repeat(5001) }).ok, false);
  assert.equal(validerSaisieAlerte({ ...saisieOk, operation_suspendue: "oui" }).ok, false);
  assert.equal(validerSaisieAlerte(null).ok, false);
  assert.equal(validerSignalement({ dossier: "KYC-1", faits: "x", operation_suspendue: true }).ok, false);
  assert.equal(validerSignalement({ affaire: "A-2026-0012", personnes: ["Dupont"], faits: "x", operation_suspendue: true }).ok, false);
  assert.deepEqual(validerSignalement({ faits: "  ", operation_suspendue: true }), { ok: false, erreur: "faits" });
  assert.equal(validerSignalement({ faits: "x", operation_suspendue: true, echeance_operation: "16/12/2026" }).ok, false);
  // Liste fermee : codes de DECISIONS_ALERTE seulement.
  assert.deepEqual([...DECISIONS_PRISES].sort(), ["declaration_crf", "pas_de_declaration"]);
});

await test("registre : alertes ouvertes d'abord, puis les plus recentes", () => {
  const l = trierRegistre([
    { reference: "AL-2026-001", statut: "close", signale_le: "2026-12-01" },
    { reference: "AL-2026-002", statut: "ouverte", signale_le: "2026-01-01" },
    { reference: "AL-2026-003", statut: "ouverte", signale_le: "2026-06-01" },
  ]);
  assert.deepEqual(l.map((x) => x.reference), ["AL-2026-003", "AL-2026-002", "AL-2026-001"]);
});

// ---------------------------------------------------------------------------
// 4. Chiffrement, dossier, resume goAML
// ---------------------------------------------------------------------------
await test("champs chiffres jamais en clair (creation et modification)", async () => {
  const b = base();
  const s = validerSignalement({ affaire: "A-2026-0012", faits: PLAIN.faits, operation_montant: PLAIN.operation_montant, operation_suspendue: true });
  assert.ok(s.ok);
  await creerSignalement(b.svc, AUTRE, s.valeur);
  const m = validerSaisieAlerte(saisieOk);
  assert.ok(m.ok);
  await enregistrerAlerte(b.svc, RESP.suppleant_email, m.valeur);
  assert.equal(b.ecritures.length, 2);
  const tout = JSON.stringify(b.ecritures) + JSON.stringify(b.journal);
  for (const v of Object.values(PLAIN)) assert.ok(!tout.includes(v), v);
  const ins = b.ecritures[0].row;
  const upd = b.ecritures[1].row;
  for (const k of ["faits", "operation_montant"]) assert.match(String(ins[k]), /^f1:/, k);
  for (const k of ["analyse", "motifs", "instructions_crf", "suite"]) assert.match(String(upd[k]), /^f1:/, k);
});

await test("sans cle de chiffrement : rien n'est ecrit (cle_absente)", async () => {
  const b = base();
  const cle = process.env.FIELD_ENCRYPTION_KEY;
  delete process.env.FIELD_ENCRYPTION_KEY;
  try {
    const s = validerSignalement({ faits: PLAIN.faits, operation_suspendue: true });
    assert.ok(s.ok);
    assert.deepEqual(await creerSignalement(b.svc, AUTRE, s.valeur), { ok: false, erreur: "cle_absente" });
    assert.equal(b.ecritures.length, 0);
  } finally {
    process.env.FIELD_ENCRYPTION_KEY = cle;
  }
});

await test("aucun lien du dossier vers l'alerte (aucune colonne, aucune ecriture dans kyc_dossiers)", () => {
  const sql49 = lire("supabase/sql/49_crm_conformite.sql");
  const table = sql49.slice(sql49.indexOf("CREATE TABLE IF NOT EXISTS public.kyc_dossiers"), sql49.indexOf(");", sql49.indexOf("CREATE TABLE IF NOT EXISTS public.kyc_dossiers")));
  assert.ok(table.length > 100 && !/alerte/i.test(table));
  const sql50 = lire("supabase/sql/50_chantier2b.sql");
  assert.ok(![...sql50.matchAll(/ALTER TABLE (?:IF EXISTS )?public\.kyc_dossiers[^;]*;/g)].some((m) => /alerte/i.test(m[0])));
  for (const f of FICHIERS) assert.ok(!/from\(["']kyc_dossiers["']\)[^;]*\.(update|insert|upsert)\(/.test(lire(f)), f);
  // Les ecrans du dossier KYC ne citent jamais une alerte precise.
  for (const f of walk("app/admin/conformite/dossiers")) {
    const src = lire(f);
    assert.ok(!/kyc_alertes|alertes\/AL-|alertes\/\$\{/.test(src), f);
  }
});

await test("resume goAML : faits, personnes (references et noms), montants, dates, decision ; jamais envoye", async () => {
  const b = base();
  const f = await chargerFiche(b.svc, RESP.suppleant_email, "AL-2026-001", { avecNoms: true });
  assert.ok(f.ok);
  const l: LibellesResume = {
    titre: (r) => `T ${r}`, signale: (d, q) => `S ${d} ${q}`, affaire: (r) => `A ${r}`, dossier: (r) => `D ${r}`, personnes: "P", personne: (r, ref, n) => `${r} ${ref} ${n}`,
    aucune_personne: "-", operation: (v) => `O ${v}`, suspendue: (v) => `SU ${v}`, echeance: (v) => `E ${v}`, faits: "F", analyse: "AN", decision: (v) => `DE ${v}`, motifs: "M",
    goaml: (d, r) => `G ${d} ${r}`, oui: "oui", non: "non", vide: "vide", role: (c) => String(c), decisionLibelle: (c) => c,
  };
  const texte = construireResume(f.valeur as FicheAlerte, l);
  for (const x of [PLAIN.faits, PLAIN.operation_montant, "acquereur C-2026-0171 Clientey Exemplex", "A A-2026-0012", "D KYC-2026-0021", "S 09/12/2026", "E 16/12/2026", "DE en_analyse", "SU oui"]) assert.ok(texte.includes(x), x);
  for (const f2 of [`${ZONE}/actions.ts`, `${ZONE}/_components/serveur.ts`, `${ZONE}/_components/regles.ts`, ...walk(`${ZONE}/_components`, /\.tsx$/)]) {
    const src = lire(f2);
    assert.ok(!/\bfetch\(|sendMail|nodemailer|lib\/email|lib\/claude|anthropic|mistral|versIA|lib\/conformite\/versia|lib\/conformite\/mail/i.test(src), f2);
  }
});

// ---------------------------------------------------------------------------
// 5. Ecran : liens officiels, textes, traductions
// ---------------------------------------------------------------------------
const OFFICIELS = [
  "https://crf.public.lu/en/comment/soumettre.html",
  "https://crf.public.lu/dam-assets/publications/lignes-directrices/2026-01-06-lignes-directrices-dos-v22.pdf",
  "https://crf.public.lu/dam-assets/publications/lignes-directrices/2026-01-06-lignes-directrices-blocage-v211.pdf",
  // Documents exacts (11/12/2026) : page de l'AED (l'ancienne page du ministere menait a une 404).
  "https://pfi.public.lu/fr/blanchiment/sanctions-financieres-internationale.html",
];
const messages = (l: string) => JSON.parse(lire(`messages/${l}.json`)) as Record<string, Record<string, unknown>>;

await test("les 4 references officielles exactes (et goAML) sont a l'ecran de l'alerte", () => {
  assert.deepEqual(LIENS_OFFICIELS.map((l) => l.href), OFFICIELS);
  assert.equal(URL_GOAML, "https://goaml.b2g.etat.lu/");
  const fiche: FicheAlerte = {
    reference: "AL-2026-001", signale_le: "2026-12-09T14:20:00Z", signale_par: "exemple136@domaine-test.lu", faits: "F", operation_montant: "O", operation_suspendue: true, echeance_operation: null, analyse: null,
    decision: "en_analyse", motifs: null, declaration_goaml_le: null, reference_goaml: null, instructions_crf: null, suite: null, statut: "ouverte", cloture_le: null, illisible: false,
    affaire_reference: "A-2026-0012", dossier_reference: null, partie_dossier: null, personnes: [],
  };
  const all = messages("fr");
  // Lancement (dec. 2026) : mots composes rendus dans un span
  // « mot-entier-souple » (TexteEntier) ; le texte compare reste le meme.
  const html = renderToStaticMarkup(
    createElement(NextIntlClientProvider as never, { locale: "fr", messages: all, timeZone: "Europe/Luxembourg", onError: () => {} } as never,
      createElement(AlerteView, { fiche, registre: [], responsables: { responsable_nom: "R", suppleant_nom: "S", goaml_acces_le: null } })),
  ).replace(/<span class="mot-entier-souple">([^<]*)<\/span>/g, "$1");
  const hrefs = [...html.matchAll(/href="(https:[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(hrefs, [URL_GOAML, ...OFFICIELS], hrefs.join(" "));
  for (const k of ["ref_crf_goaml", "ref_crf_declaration", "ref_crf_blocage", "ref_mfin"]) assert.ok(html.includes(String(all.admin_alertes[k]).replace(/'/g, "&#x27;")), k);
  assert.ok(html.includes("sanctions@fi.etat.lu"));
  assert.ok(html.includes(String(all.admin_alertes.bandeau_titre)));
});

await test("aucun tiret long ou moyen, aucun hexadecimal, aucun emoji dans les fichiers d'ecran", () => {
  for (const f of FICHIERS) {
    const src = lire(f);
    assert.ok(!/[–—]/.test(src), `${f} : tiret`);
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(src), `${f} : hexadecimal`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(src), `${f} : emoji`);
  }
  for (const l of ["fr", "en", "de"]) assert.ok(!/[–—]/.test(JSON.stringify(messages(l).admin_alertes)), l);
});

await test("cles de traduction admin_alertes presentes en fr, en et de (memes variables)", () => {
  const cles = new Set<string>();
  for (const f of FICHIERS.filter((x) => /\.tsx?$/.test(x))) for (const m of lire(f).matchAll(/\bt\("([a-z0-9_.]+)"/g)) cles.add(m[1]);
  for (const c of DECISIONS_ALERTE) cles.add(`decision.${c.code}`);
  for (const c of DECISIONS_PRISES) cles.add(`decision_choix.${c}`);
  for (const e of ERREURS_ALERTE) cles.add(`err.${e}`);
  for (const l of LIENS_OFFICIELS) cles.add(l.cle);
  assert.ok(cles.size > 60, String(cles.size));
  const valeur = (o: unknown, k: string) => k.split(".").reduce<unknown>((x, p) => (x && typeof x === "object" ? (x as Record<string, unknown>)[p] : undefined), o);
  const vars = (s: string) => [...s.matchAll(/\{(\w+)[},]/g)].map((m) => m[1]).sort().join(",");
  const fr = messages("fr").admin_alertes;
  for (const l of ["fr", "en", "de"]) {
    const ns = messages(l).admin_alertes;
    const manquantes = [...cles].filter((k) => typeof valeur(ns, k) !== "string");
    assert.deepEqual(manquantes, [], l);
    for (const k of cles) assert.equal(vars(String(valeur(ns, k))), vars(String(valeur(fr, k))), `${l} ${k}`);
  }
  // Roles traduits par admin_listes, dans les trois langues.
  for (const l of ["fr", "en", "de"]) {
    const listes = messages(l).admin_listes as unknown as Record<string, Record<string, string>>;
    for (const r of ["vendeur", "acquereur", "bailleur", "locataire", "mandataire"]) assert.ok(typeof listes.roles[r] === "string" && listes.roles[r].trim(), `${l} ${r}`);
  }
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
if (ko) process.exitCode = 1;
