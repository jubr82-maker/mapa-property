// Chantier 2B (dec. 2026) : tests du dossier de conformite (maquette 4) et
// de la liste des dossiers. Sans reseau, sans base (fausse base en memoire).
// Lancement : node --import tsx scripts/test-chantier2b-dossier.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createRequire } from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sceller } from "../lib/conformite/chiffrement";
import * as listes from "../lib/conformite/listes";
import {
  aujourdhuiLux, avancement, bandeauDossier, chargerEcranDossier, manquesDossier, correspond, deposerPiece, enregistrerDecision, enregistrerFiltrageManuel, enregistrerRisque, etatPieceIdentite,
  lignePieceIdentite, modifierChoix, modifierEtatPartie, modifierOuiNon, modifierPieceIdentite, modifierStatutPiece, rappelsDossiers, resultatApresRevue,
  revoirFiltrage, validerDecision, validerRisque, type DossierVue, type LigneDossier,
} from "../lib/conformite/ecrans/dossier";
import { DossierView } from "../app/admin/conformite/dossiers/_components/DossierView";
import { annuaireDepuis, nomAdmin } from "../lib/admin/nom-admin";
import { texteRaison } from "../lib/conformite/regles";

let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");

const lire = (f: string) => readFileSync(f, "utf8");
const walk = (dir: string): string[] =>
  !existsSync(dir) ? [] : readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

const ZONE = "app/admin/conformite/dossiers";
const ROUTE = "app/api/admin/conformite/pieces/[id]/route.ts";
const LIB = "lib/conformite/ecrans/dossier.ts";
const CAPTURES = "scripts/captures-2b/ecrans-dossier.tsx";
const ECRANS = [...walk(ZONE), ROUTE, LIB, CAPTURES];

// ---------------------------------------------------------------------------
// Fausse base : lignes en memoire, ecritures et journal captures.
// ---------------------------------------------------------------------------
type Ligne = Record<string, unknown>;
function fausseBase(tables: Record<string, Ligne[]>, opts: { journalKo?: boolean } = {}) {
  const ecritures: { table: string; type: string; valeur: unknown }[] = [];
  const journal: Ligne[] = [];
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let op: { type: string; valeur: unknown } | null = null;
    const res = async (un: boolean) => {
      if (op) {
        if (table === "journal_acces_conformite") {
          if (opts.journalKo) return { data: null, error: { code: "42501" } };
          journal.push(op.valeur as Ligne);
          return { data: null, error: null };
        }
        ecritures.push({ table, ...op });
        return { data: un ? { id: "nouveau" } : null, error: null };
      }
      return { data: un ? (rows[0] ?? null) : rows, error: null, count: rows.length };
    };
    const api: Record<string, unknown> = {
      select: () => api,
      order: () => api,
      limit: () => api,
      range: () => api,
      gte: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) >= v)), api),
      eq: (c: string, v: unknown) => {
        if (!op) rows = rows.filter((r) => r[c] === v);
        return api;
      },
      in: (c: string, vs: unknown[]) => {
        rows = rows.filter((r) => vs.includes(r[c]));
        return api;
      },
      insert: (v: unknown) => ((op = { type: "insert", valeur: v }), api),
      update: (v: unknown) => ((op = { type: "update", valeur: v }), api),
      upsert: (v: unknown) => ((op = { type: "upsert", valeur: v }), api),
      maybeSingle: () => res(true),
      single: () => res(true),
      then: (a: (x: unknown) => unknown, b?: (e: unknown) => unknown) => res(false).then(a, b),
    };
    return api;
  };
  const storage = {
    from: () => ({
      upload: async () => {
        ecritures.push({ table: "storage", type: "upload", valeur: null });
        return { error: null };
      },
    }),
  };
  return { svc: { from, storage } as unknown as SupabaseClient, ecritures, journal };
}

const DOSSIER_ID = "0b8f3c1e-5d2a-4f6b-9c7e-1a2b3c4d5e6f";
const dossierBase = (extra: Ligne = {}): Ligne => ({ id: DOSSIER_ID, reference: "KYC-2026-0058", partie_id: "p1", niveau_risque: null, valide_le: null, ...extra });
const ecrituresDossier = (e: { table: string }[]) => e.filter((x) => x.table !== "journal_acces_conformite");

// ---------------------------------------------------------------------------
// 1. Gardes
// ---------------------------------------------------------------------------
await test("actions : fichier « use server », chaque action verifie l'admin avant toute lecture ou ecriture", () => {
  const src = lire(`${ZONE}/actions.ts`);
  assert.ok(/^"use server";/.test(src));
  const fonctions = [...src.matchAll(/export async function (\w+)\s*\(/g)];
  assert.ok(fonctions.length >= 14, `${fonctions.length} actions`);
  for (const m of fonctions) {
    const corps = src.slice(m.index!, src.indexOf("\n}\n", m.index!));
    const garde = corps.indexOf("const admin = await requireAdmin();");
    const refus = corps.indexOf("if (!admin.ok) return");
    const premiere = Math.min(...["supabaseService()", ".from(", ".storage", "form.get(", "arrayBuffer("].map((g) => (corps.indexOf(g) < 0 ? Infinity : corps.indexOf(g))));
    assert.ok(garde > 0 && refus > garde && refus < premiere, m[1]);
  }
  assert.ok(!/throw new Error\(/.test(src), "aucune exception brute");
});

await test("route d'une piece : garde en tete, journal avant ouverture, piece jointe sans cache", () => {
  const src = lire(ROUTE);
  const corps = src.slice(src.indexOf("export async function GET"));
  const i = (x: string) => corps.indexOf(x);
  assert.ok(i("requireAdminRoute()") > 0);
  assert.ok(i("requireAdminRoute()") < i("supabaseService()") && i("supabaseService()") < i("ouvrirPiece(") && i("ouvrirPiece(") < i(".storage"));
  assert.ok(i('piece.erreur === "journal" ? 503') > 0, "journal indisponible : refus");
  assert.ok(/no-store/.test(src) && /attachment; filename=/.test(src) && /dechiffrerFichier\(/.test(src) && /nosniff/.test(src));
  assert.equal([...src.matchAll(/export async function (\w+)/g)].map((m) => m[1]).join(","), "GET");
});

await test("pages : garde en tete, dans la meme fonction que supabaseService()", () => {
  for (const f of [`${ZONE}/page.tsx`, `${ZONE}/[ref]/page.tsx`]) {
    const src = lire(f);
    const corps = src.slice(src.indexOf("export default async function Page"));
    assert.ok(corps.indexOf("await requireAdminPage();") > 0 || corps.indexOf("= await requireAdminPage();") > 0, f);
    assert.ok(corps.indexOf("requireAdminPage()") < corps.indexOf("supabaseService()"), f);
  }
});

await test("aucun composant client n'importe le chiffrement, la base ou une IA", () => {
  for (const f of walk(`${ZONE}/_components`).filter((x) => x.endsWith(".tsx"))) {
    const src = lire(f);
    if (/^"use client"/.test(src)) assert.ok(!/ecrans\/dossier"|chiffrement|supabase|field-crypto|fichiers"/.test(src.replace(/import type[^\n]+\n/g, "")), f);
  }
  for (const f of ECRANS.filter((x) => /\.(ts|tsx|mts)$/.test(x))) {
    const src = lire(f);
    assert.ok(!/versia|lib\/claude|lib\/elena|mistral|anthropic|openai/i.test(src), `IA dans ${f}`);
    assert.ok(!/\bfetch\(/.test(src), `reseau dans ${f}`);
    assert.ok(!/field-crypto/.test(src), `field-crypto importe dans ${f}`);
  }
});

// ---------------------------------------------------------------------------
// 2. Journal : sans journal, pas d'ouverture ni d'ecriture
// ---------------------------------------------------------------------------
await test("ouverture refusee si le journal echoue (aucune lecture du contenu)", async () => {
  let lectureComplete = false;
  const b = fausseBase({ kyc_dossiers: [dossierBase()] }, { journalKo: true });
  const from = b.svc.from.bind(b.svc);
  (b.svc as unknown as { from: (t: string) => unknown }).from = (t: string) => {
    const api = from(t) as unknown as Record<string, (...a: unknown[]) => unknown>;
    const sel = api.select;
    api.select = (c: unknown) => {
      if (t === "kyc_dossiers" && c === "*") lectureComplete = true;
      return sel(c);
    };
    return api;
  };
  const r = await chargerEcranDossier(b.svc, "exemple149@domaine-test.lu", "KYC-2026-0058");
  assert.deepEqual(r, { ok: false, erreur: "journal" });
  assert.equal(lectureComplete, false);
  const page = lire(`${ZONE}/[ref]/page.tsx`);
  assert.ok(/if \(!r\.ok\) return <DossierRefusView/.test(page));
});

await test("ecritures refusees si le journal echoue (rien n'est ecrit)", async () => {
  const cas: [string, (svc: SupabaseClient) => Promise<{ ok: boolean; erreur?: string } | { ok: true }>][] = [
    ["etat", (svc) => modifierEtatPartie(svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, lettre: "A", etat: "fait" })],
    ["choix", (svc) => modifierChoix(svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, champ: "objet", valeur: "residence" })],
    ["risque", (svc) => enregistrerRisque(svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, niveau: "faible", justification: "Aucun signal, client rencontré." })],
    ["piece", (svc) => modifierPieceIdentite(svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, type: "passeport", numero: "ZZ998877", expiration: "2030-01-01" })],
    ["depot", (svc) => deposerPiece(svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, typePiece: "accord_pret", contenu: new Uint8Array(Buffer.from("%PDF-1.4 essai")) }, async () => assert.fail("depot avant le journal"))],
  ];
  for (const [nom, fn] of cas) {
    const b = fausseBase({ kyc_dossiers: [dossierBase()] }, { journalKo: true });
    const r = await fn(b.svc);
    assert.deepEqual(r, { ok: false, erreur: "journal" }, nom);
    assert.equal(ecrituresDossier(b.ecritures).length, 0, nom);
  }
});

await test("une ecriture laisse une ligne au journal (objet dossier, action modification, sans nom)", async () => {
  const b = fausseBase({ kyc_dossiers: [dossierBase()] });
  const r = await modifierEtatPartie(b.svc, "Exemple149@Domaine-Test.lu", { dossierId: DOSSIER_ID, lettre: "F", etat: "fait" });
  assert.deepEqual(r, { ok: true });
  assert.equal(b.journal.length, 1);
  assert.equal(b.journal[0].objet, "dossier");
  assert.equal(b.journal[0].action, "modification");
  assert.equal(b.journal[0].cible_reference, "KYC-2026-0058");
  assert.deepEqual(b.ecritures[0].valeur, { etat_f_risque: "fait" });
});

// ---------------------------------------------------------------------------
// 3. Risque, decision
// ---------------------------------------------------------------------------
await test("justification obligatoire (au moins 10 caracteres)", async () => {
  assert.deepEqual(validerRisque({ niveau: "faible", justification: "  court  " }, {}), { ok: false, erreur: "justification" });
  assert.deepEqual(validerRisque({ niveau: "faible", justification: undefined }, {}), { ok: false, erreur: "justification" });
  assert.equal(validerRisque({ niveau: "faible", justification: "Aucun signal relevé." }, {}).ok, true);
  const b = fausseBase({ kyc_dossiers: [dossierBase()] });
  assert.deepEqual(await enregistrerRisque(b.svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, niveau: "moyen", justification: "bof" }), { ok: false, erreur: "justification" });
  assert.equal(b.ecritures.length + b.journal.length, 0);
});

await test("niveau interdit refuse quand un signal est a oui (seul Eleve passe)", async () => {
  const j = "Client exposé politiquement, vérifié.";
  assert.deepEqual(validerRisque({ niveau: "faible", justification: j }, { signal_ppe: true }), { ok: false, erreur: "niveau_interdit" });
  assert.deepEqual(validerRisque({ niveau: "moyen", justification: j }, { signal_paiement_tiers: true }), { ok: false, erreur: "niveau_interdit" });
  assert.equal(validerRisque({ niveau: "eleve", justification: j }, { signal_ppe: true }).ok, true);
  const b = fausseBase({ kyc_dossiers: [dossierBase({ signal_jamais_rencontre: true })] });
  assert.deepEqual(await enregistrerRisque(b.svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, niveau: "faible", justification: j }), { ok: false, erreur: "niveau_interdit" });
  assert.equal(ecrituresDossier(b.ecritures).length, 0);
  const b2 = fausseBase({ kyc_dossiers: [dossierBase({ signal_jamais_rencontre: true })] });
  assert.deepEqual(await enregistrerRisque(b2.svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, niveau: "eleve", justification: j }, new Date("2026-12-10T10:00:00Z")), { ok: true });
  const v = b2.ecritures[0].valeur as Ligne;
  assert.equal(v.niveau_risque, "eleve");
  assert.equal(v.prochaine_revue, "2027-06-10");
});

await test("un signal ne passe pas a oui si le niveau retenu n'est pas Eleve", async () => {
  const b = fausseBase({ kyc_dossiers: [dossierBase({ niveau_risque: "faible" })] });
  assert.deepEqual(await modifierOuiNon(b.svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, champ: "signal_ppe", valeur: true }), { ok: false, erreur: "signal_niveau" });
  assert.equal(b.ecritures.length, 0);
});

await test("decision sans validation, sans niveau ou sans conditions : refusee", async () => {
  assert.deepEqual(validerDecision({ decision: "accepter", validePar: "" }, "faible"), { ok: false, erreur: "validation" });
  assert.deepEqual(validerDecision({ decision: "accepter", validePar: "gerant" }, "faible"), { ok: false, erreur: "validation" });
  assert.deepEqual(validerDecision({ decision: "accepter", validePar: "responsable" }, null), { ok: false, erreur: "niveau_absent" });
  assert.deepEqual(validerDecision({ decision: "sous_conditions", validePar: "suppleant", conditions: " " }, "moyen"), { ok: false, erreur: "conditions" });
  assert.equal(validerDecision({ decision: "accepter", validePar: "responsable" }, "faible").ok, true);
  const b = fausseBase({ kyc_dossiers: [dossierBase({ niveau_risque: "faible" })] });
  assert.deepEqual(await enregistrerDecision(b.svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, decision: "accepter", validePar: null }), { ok: false, erreur: "validation" });
  assert.equal(b.ecritures.length + b.journal.length, 0);
  const b2 = fausseBase({ kyc_dossiers: [dossierBase({ niveau_risque: "faible" })] });
  assert.deepEqual(await enregistrerDecision(b2.svc, "exemple150@domaine-test.lu", { dossierId: DOSSIER_ID, decision: "accepter", validePar: "responsable" }, new Date("2026-12-10T10:00:00Z")), { ok: true });
  const v = b2.ecritures[0].valeur as Ligne;
  assert.ok(v.valide_par === "responsable" && typeof v.valide_le === "string" && v.prochaine_revue === "2028-12-10");
});

// ---------------------------------------------------------------------------
// 4. Listes fermees
// ---------------------------------------------------------------------------
await test("valeurs hors liste refusees (aucune ecriture)", async () => {
  const b = fausseBase({ kyc_dossiers: [dossierBase()] });
  const s = b.svc;
  const refus = [
    await modifierEtatPartie(s, "a", { dossierId: DOSSIER_ID, lettre: "A", etat: "termine" }),
    await modifierEtatPartie(s, "a", { dossierId: DOSSIER_ID, lettre: "Z", etat: "fait" }),
    await modifierChoix(s, "a", { dossierId: DOSSIER_ID, champ: "decision", valeur: "accepter" }),
    await modifierChoix(s, "a", { dossierId: DOSSIER_ID, champ: "objet", valeur: "speculation" }),
    await modifierOuiNon(s, "a", { dossierId: DOSSIER_ID, champ: "niveau_risque", valeur: true }),
    await modifierOuiNon(s, "a", { dossierId: DOSSIER_ID, champ: "e_coherence", valeur: "oui" }),
    await modifierStatutPiece(s, "a", { dossierId: DOSSIER_ID, typePiece: "facture_libre", statut: "recue" }),
    await modifierStatutPiece(s, "a", { dossierId: DOSSIER_ID, typePiece: "accord_pret", statut: "perdue" }),
    await modifierPieceIdentite(s, "a", { dossierId: DOSSIER_ID, type: "permis_conduire", numero: "1", expiration: "" }),
    await enregistrerRisque(s, "a", { dossierId: DOSSIER_ID, niveau: "tres_eleve", justification: "Justification assez longue." }),
    await enregistrerDecision(s, "a", { dossierId: DOSSIER_ID, decision: "peut_etre", validePar: "responsable" }),
    await enregistrerFiltrageManuel(s, "a", { dossierId: DOSSIER_ID, source: "sanctions_ue", resultat: "aucune_correspondance", date: "2026-12-10" }),
    await enregistrerFiltrageManuel(s, "a", { dossierId: DOSSIER_ID, source: "presse_defavorable", resultat: "rien", date: "2026-12-10" }),
    await revoirFiltrage(s, "a", { filtrageId: DOSSIER_ID, revue: "peut_etre" }),
    await modifierEtatPartie(s, "a", { dossierId: "pas-un-uuid", lettre: "A", etat: "fait" }),
  ];
  refus.forEach((r, i) => assert.ok(!r.ok, `cas ${i}`));
  assert.equal(b.ecritures.length + b.journal.length, 0);
});

await test("depot : contenu verifie (PDF, JPEG, PNG), fichier chiffre dans l'espace prive", async () => {
  const b = fausseBase({ kyc_dossiers: [dossierBase()] });
  const deposes: Buffer[] = [];
  const depot = async (_chemin: string, chiffre: Buffer) => (deposes.push(chiffre), true);
  assert.deepEqual(await deposerPiece(b.svc, "a", { dossierId: DOSSIER_ID, typePiece: "accord_pret", contenu: new Uint8Array(Buffer.from("<html>")) }, depot), { ok: false, erreur: "fichier" });
  assert.deepEqual(await deposerPiece(b.svc, "a", { dossierId: DOSSIER_ID, typePiece: "accord_pret", contenu: new Uint8Array(Buffer.from("%PDF-1.7 essai")) }, depot, new Date("2026-12-10T10:00:00Z")), { ok: true });
  assert.equal(deposes.length, 1);
  assert.ok(deposes[0].subarray(0, 6).toString("latin1") === "MAPAF1" && !deposes[0].includes(Buffer.from("%PDF")), "fichier depose chiffre");
  const ins = b.ecritures.find((e) => e.table === "kyc_pieces")!.valeur as Ligne;
  assert.ok(/^KYC-2026-0058\/piece\/[0-9a-f-]{36}\.enc$/.test(String(ins.fichier_chemin)));
  assert.equal(ins.statut, "recue");
  assert.equal(ins.date_reception, "2026-12-10");
  assert.equal(b.journal[0].objet, "piece");
});

await test("revue d'une correspondance : faux positif => aucune correspondance, confirmee => confirmee", async () => {
  assert.equal(resultatApresRevue("faux_positif"), "aucune_correspondance");
  assert.equal(resultatApresRevue("confirme"), "confirmee");
  const F = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
  const b = fausseBase({ kyc_filtrages: [{ id: F, dossier_id: DOSSIER_ID, resultat: "a_examiner", revue: null }], kyc_dossiers: [dossierBase()] });
  assert.deepEqual(await revoirFiltrage(b.svc, "exemple151@domaine-test.lu", { filtrageId: F, revue: "confirme" }), { ok: true });
  const v = b.ecritures[0].valeur as Ligne;
  assert.ok(v.revue === "confirme" && v.resultat === "confirmee" && v.revue_par === "exemple151@domaine-test.lu" && typeof v.revue_le === "string");
  const b2 = fausseBase({ kyc_filtrages: [{ id: F, dossier_id: DOSSIER_ID, resultat: "aucune_correspondance", revue: null }], kyc_dossiers: [dossierBase()] });
  assert.deepEqual(await revoirFiltrage(b2.svc, "a", { filtrageId: F, revue: "faux_positif" }), { ok: false, erreur: "pas_a_examiner" });
});

// ---------------------------------------------------------------------------
// 5. Chiffrement du numero de piece
// ---------------------------------------------------------------------------
await test("numero et expiration de la piece jamais ecrits en clair", async () => {
  const b = fausseBase({ kyc_dossiers: [dossierBase()] });
  assert.deepEqual(await modifierPieceIdentite(b.svc, "a", { dossierId: DOSSIER_ID, type: "passeport", numero: "ZZ998877", expiration: "2030-01-01" }), { ok: true });
  const v = b.ecritures[0].valeur as Ligne;
  assert.equal(v.piece_type, "passeport");
  assert.ok(String(v.piece_numero).startsWith("f1:") && !String(v.piece_numero).includes("ZZ998877"));
  assert.ok(String(v.piece_expiration).startsWith("f1:") && !String(v.piece_expiration).includes("2030"));
  assert.ok(!JSON.stringify(b.journal).includes("ZZ998877"));
  const l = lignePieceIdentite({ type: "carte_identite", numero: "AB123456", expiration: null });
  assert.ok(String(l.piece_numero).startsWith("f1:"));
  // Sans cle : refus, rien d'ecrit.
  const cle = process.env.FIELD_ENCRYPTION_KEY;
  delete process.env.FIELD_ENCRYPTION_KEY;
  const b2 = fausseBase({ kyc_dossiers: [dossierBase()] });
  assert.deepEqual(await modifierPieceIdentite(b2.svc, "a", { dossierId: DOSSIER_ID, type: "passeport", numero: "ZZ998877", expiration: "" }), { ok: false, erreur: "cle_absente" });
  assert.equal(b2.ecritures.length, 0);
  process.env.FIELD_ENCRYPTION_KEY = cle;
  // Aucune autre ecriture de piece_numero dans le code de l'ecran.
  const lib = lire(LIB);
  assert.ok(/sceller\("kyc_dossiers", \{ piece_type: input\.type, piece_numero: input\.numero, piece_expiration: input\.expiration \}/.test(lib), "piece_numero passe par sceller");
  for (const f of ECRANS.filter((x) => x !== CAPTURES && /\.(ts|tsx)$/.test(x))) {
    const src = lire(f);
    assert.ok(!/\.(update|insert|upsert)\(\{[^}]*piece_(numero|expiration)/.test(src), `ecriture directe du numero dans ${f}`);
    if (f !== LIB) assert.ok(!/piece_numero:/.test(src), f);
  }
});

// ---------------------------------------------------------------------------
// 6. Alerte : jamais revelee a un non-responsable
// ---------------------------------------------------------------------------
const reglages = { id: 1, responsable_email: "exemple152@domaine-test.lu", suppleant_email: "exemple153@domaine-test.lu", responsable_nom: "Responsable Fictif", suppleant_nom: "Suppleant Fictif" };
const baseEcran = () => {
  const contact = sceller("crm_contacts", { id: "c1", reference: "C-2026-0142", type_contact: "personne_physique", nom: "Exemple 1", prenom: "Client", langue: "fr" });
  return fausseBase({
    kyc_dossiers: [dossierBase({ cree_le: "2026-12-08T09:00:00Z", etat_a_partie_operation: "fait" })],
    crm_parties: [{ id: "p1", role: "acquereur", avec_pret: true, affaire_id: "a1", contact_id: "c1", societe_representee_id: null, contact, societe: null, kyc_dossiers: [] }],
    crm_contacts: [contact],
    crm_affaires: [{ id: "a1", reference: "A-2026-0017", type_affaire: "vente", prix: 1490000, statut: "en_cours", date_compromis_prevue: null, notaire: null, properties: null }],
    conformite_reglages: [reglages],
    kyc_alertes: [{ id: "al1", affaire_id: "a1", statut: "ouverte" }],
  });
};

await test("alerte interne : absente des donnees de l'ecran pour un non-responsable, presente pour le responsable", async () => {
  const autre = await chargerEcranDossier(baseEcran().svc, "exemple136@domaine-test.lu", "KYC-2026-0058");
  assert.ok(autre.ok);
  assert.ok(!("alerteOuverte" in autre.vue), "aucune cle alerteOuverte");
  assert.ok(!JSON.stringify(autre.vue).includes("al1"));
  const resp = await chargerEcranDossier(baseEcran().svc, "exemple152@domaine-test.lu", "KYC-2026-0058");
  assert.ok(resp.ok);
  assert.equal(resp.vue.alerteOuverte, true);
  assert.equal(resp.vue.contact.nom, "Client Exemple 1");
  assert.equal(resp.vue.validateurs.responsable, "Responsable Fictif");
});

// Meme copie de next-intl que les ecrans (CommonJS, comme le programme des captures).
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
// Routeur inerte : les composants appellent useRouter() sans condition (IA104).
const { AppRouterContext } = createRequire(import.meta.url)("next/dist/shared/lib/app-router-context.shared-runtime") as typeof import("next/dist/shared/lib/app-router-context.shared-runtime");
const rien = () => {};
const routeur = { back: rien, forward: rien, refresh: rien, push: rien, replace: rien, prefetch: rien };
const messages = (loc: string) => JSON.parse(lire(`messages/${loc}.json`)) as Record<string, Record<string, unknown>>;
const rendre = (v: DossierVue) =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider as unknown as (p: Record<string, unknown>) => null, { locale: "fr", messages: messages("fr"), timeZone: "Europe/Luxembourg", onError: () => {} },
      createElement(AppRouterContext.Provider as unknown as (p: Record<string, unknown>) => null, { value: routeur }, createElement(DossierView, v))),
  );

await test("alerte interne : la ligne n'est rendue que pour le responsable ou le suppleant", async () => {
  const r = await chargerEcranDossier(baseEcran().svc, "exemple136@domaine-test.lu", "KYC-2026-0058");
  assert.ok(r.ok);
  const libelle = String((messages("fr").admin_dossier.h as Record<string, string>).alerte);
  assert.ok(!rendre(r.vue).includes(libelle));
  assert.ok(rendre({ ...r.vue, alerteOuverte: false }).includes(libelle));
  assert.ok(rendre(r.vue).includes("/admin/conformite/alertes/nouvelle?dossier=KYC-2026-0058"), "lien vers une nouvelle alerte toujours present");
});

await test("affaire illisible : jamais de bandeau vert « rien ne bloque »", async () => {
  const r = await chargerEcranDossier(baseEcran().svc, "exemple136@domaine-test.lu", "KYC-2026-0058");
  assert.ok(r.ok);
  assert.equal(r.vue.blocageInconnu, false);
  const html = rendre({ ...r.vue, raisons: [], blocageInconnu: true });
  assert.ok(!html.includes("k-band-vert") && html.includes("k-band-jaune"));
});

// ---------------------------------------------------------------------------
// 7. Calculs de l'ecran et de la liste
// ---------------------------------------------------------------------------
await test("avancement, etat de la piece d'identite, rappels et filtres de la liste", () => {
  assert.equal(avancement({ etat_a_partie_operation: "fait", etat_c_beneficiaires: "sans_objet", etat_h_decision: "a_faire" }), 2);
  assert.equal(etatPieceIdentite("2026-12-09", "2026-12-10"), "expiree");
  assert.equal(etatPieceIdentite("2027-02-01", "2026-12-10"), "expire_bientot");
  assert.equal(etatPieceIdentite("2031-05-14", "2026-12-10"), "valide");
  assert.equal(etatPieceIdentite(null, "2026-12-10"), null);
  assert.equal(aujourdhuiLux(new Date("2026-12-31T23:30:00Z")), "2027-01-01");
  const l = (x: Partial<LigneDossier>): LigneDossier => ({ ppe_controle_fait: true, beneficiaires_a_faire: false, reference: "KYC-2026-0001", contact_reference: "C-2026-0001", contact_nom: "", affaire_reference: null, role: "vendeur", avancement: 8, niveau_risque: "faible", decision: "accepter", prochaine_revue: null, piece_expiration: null, date_acte: null, filtrages: [], ...x });
  const lignes = [
    l({ reference: "KYC-2026-0002", date_acte: "2026-12-22", filtrages: [{ source: "sanctions_ue", fait_le: "2026-11-01T09:00:00Z", resultat: "aucune_correspondance" }] }),
    l({ reference: "KYC-2026-0003", prochaine_revue: "2026-12-30" }),
    l({ reference: "KYC-2026-0004", piece_expiration: "2027-01-15", decision: null, avancement: 6, niveau_risque: "eleve" }),
    l({ reference: "KYC-2026-0005", date_acte: "2026-11-01", filtrages: [{ source: "sanctions_ue", fait_le: "2026-01-01T09:00:00Z", resultat: "aucune_correspondance" }] }),
  ];
  const r = rappelsDossiers(lignes, "2026-12-10");
  assert.deepEqual(r.map((x) => `${x.type}:${x.dossier}`), ["filtrage:KYC-2026-0002", "revue:KYC-2026-0003", "expiration:KYC-2026-0004"]);
  assert.equal(lignes.filter((x) => correspond(x, "a_decider", "2026-12-10")).length, 1);
  assert.equal(lignes.filter((x) => correspond(x, "incomplets", "2026-12-10")).length, 1);
  assert.equal(lignes.filter((x) => correspond(x, "risque_eleve", "2026-12-10")).length, 1);
  assert.equal(lignes.filter((x) => correspond(x, "revue", "2026-12-10")).length, 1);
});

// ---------------------------------------------------------------------------
// 8. Textes : ni tiret long ou moyen, ni hexadecimal ; traductions completes
// ---------------------------------------------------------------------------
await test("aucun tiret long ou moyen ni code hexadecimal dans les fichiers d'ecran", () => {
  for (const f of ECRANS) {
    const src = lire(f);
    assert.ok(!/[–—]/.test(src), `tiret dans ${f}`);
    if (/\.(tsx|css)$/.test(f)) assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(src), `hexadecimal dans ${f}`);
  }
  for (const loc of ["fr", "en", "de"]) assert.ok(!/[–—]/.test(JSON.stringify(messages(loc).admin_dossier)), `tiret dans admin_dossier (${loc})`);
  for (const f of walk(ZONE).filter((x) => x.endsWith(".css"))) {
    const src = lire(f);
    const regles = src.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((x) => x.trim()).filter((x) => x.includes("{"));
    for (const r of regles) assert.ok(/^(body\[data-admin\]|@media)/.test(r) || r.startsWith("body[data-admin]"), `regle non limitee a l'admin : ${r.slice(0, 60)}`);
  }
});

const cles = (o: unknown, p = ""): string[] =>
  o && typeof o === "object" ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => cles(v, p ? `${p}.${k}` : k)) : [p];

await test("cles de traduction admin_dossier presentes en fr, en et de", () => {
  const fr = new Set(cles(messages("fr").admin_dossier));
  const en = new Set(cles(messages("en").admin_dossier));
  const de = new Set(cles(messages("de").admin_dossier));
  assert.ok(fr.size > 100);
  assert.deepEqual([...fr].filter((k) => !en.has(k) || !de.has(k)), []);
  assert.deepEqual([...en].filter((k) => !fr.has(k)), []);
  // Cles citees dans les fichiers (litteraux dans t(...), y compris dans les ternaires).
  const utilisees = new Set<string>();
  for (const f of walk(ZONE).filter((x) => x.endsWith(".tsx"))) {
    const src = lire(f);
    for (const m of src.matchAll(/\bt\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)) {
      // Litteraux compares (=== "compromis") : des valeurs, pas des cles.
      for (const s of m[1].matchAll(/(?<![=!]==\s*)"([a-z_]+(?:\.[A-Za-z_0-9]+)*)"/g)) if (s[1] !== "inconnu") utilisees.add(s[1]);
    }
  }
  // Cles dynamiques (gabarits).
  for (const l of ["A", "B", "C", "D", "E", "F", "G", "H"]) utilisees.add(`sections.${l}`);
  for (const k of ["questionnaire", "notice"]) utilisees.add(`cote.doc_${k}`);
  for (const k of ["oui", "manquants", "aucun"]) utilisees.add(`f.propose_${k}`);
  for (const k of ["origine", "justificatifs", "raison", "accord", "suivi"]) utilisees.add(`g.${k}`);
  for (const k of ["dossier", "contact", "affaire", "role", "avancement", "risque", "decision", "revue"]) utilisees.add(`liste.col.${k}`);
  for (const k of ["tous", "a_decider", "incomplets", "risque_eleve", "revue"]) utilisees.add(`liste.filtres.${k}`);
  for (const k of ["filtrage", "revue", "expiration"]) utilisees.add(`liste.type_${k}`);
  const codes = lire(LIB).match(/export type CodeErreur =([\s\S]*?);/)![1].match(/"([a-z_0-9]+)"/g)!.map((x) => x.slice(1, -1));
  const connus = lire(`${ZONE}/_components/DossierFormulaires.tsx`).match(/ERREURS_CONNUES = new Set\(\[([\s\S]*?)\]\)/)![1].match(/"([a-z_0-9]+)"/g)!.map((x) => x.slice(1, -1));
  for (const c of [...codes, ...connus, "inconnu"]) utilisees.add(`erreurs.${c}`);
  assert.deepEqual(codes.filter((c) => !connus.includes(c)), [], "chaque code d'erreur est traduit a l'ecran");
  const manquantes = [...utilisees].filter((k) => !fr.has(k) || !en.has(k) || !de.has(k));
  assert.deepEqual(manquantes, []);
});

await test("libelles des listes fermees (admin_listes) presents en fr, en et de", () => {
  const familles: Record<string, readonly { code: string }[]> = {
    etats_partie: listes.ETATS_PARTIE, modes_rencontre: listes.MODES_RENCONTRE, objets_operation: listes.OBJETS_OPERATION, statuts_piece: listes.STATUTS_PIECE,
    types_piece_identite: listes.TYPES_PIECE_IDENTITE, types_controle: listes.TYPES_CONTROLE, resultats_filtrage: listes.RESULTATS_FILTRAGE, reponses_ppe: listes.REPONSES_PPE,
    niveaux_risque: listes.NIVEAUX_RISQUE, decisions: listes.DECISIONS, validateurs: listes.VALIDATEURS, roles: listes.ROLES, types_contact: listes.TYPES_CONTACT,
    sources_filtrage: listes.SOURCES_FILTRAGE, revues_filtrage: listes.REVUES_FILTRAGE, objets_journal: listes.OBJETS_JOURNAL, actions_journal: listes.ACTIONS_JOURNAL,
    types_piece: listes.TYPES_PIECE, signaux: listes.SIGNAUX.map((s) => ({ code: s.colonne })),
  };
  const manquantes: string[] = [];
  for (const loc of ["fr", "en", "de"]) {
    const l = messages(loc).admin_listes as Record<string, Record<string, string>> | undefined;
    assert.ok(l, `admin_listes absent (${loc})`);
    for (const [fam, items] of Object.entries(familles)) for (const { code } of items) if (typeof l[fam]?.[code] !== "string") manquantes.push(`${loc}:${fam}.${code}`);
  }
  assert.deepEqual(manquantes, []);
});

await test("bandeau du dossier : parties A a H a faire au lieu de « dossier pas encore valide », autres raisons gardees", async () => {
  const etats = { A: "fait", B: "fait", C: "sans_objet", D: "fait", E: "a_faire", F: "a_faire", G: "sans_objet", H: "a_faire" } as const;
  assert.deepEqual(manquesDossier(etats), ["E", "FH"]);
  assert.deepEqual(manquesDossier({ ...etats, F: "fait" }), ["E", "H"]);
  const piece = { cle: "piece_manquante", contact: "C-2026-0142", role: "acquereur", piece: "accord_pret" } as const;
  const b = bandeauDossier([{ cle: "dossier_non_valide", dossier: "KYC-2026-0058", contact: "C-2026-0142", role: "acquereur" }, piece], etats);
  assert.deepEqual(b, { manques: ["E", "FH"], autres: [piece] });
  assert.deepEqual(bandeauDossier([piece], etats), { manques: [], autres: [piece] }, "sans raison sur le dossier lui-meme : rien de remplace");
  assert.deepEqual(bandeauDossier([{ cle: "dossier_non_ouvert", contact: "C-2026-0142", role: "acquereur" }], { A: "fait" }).manques, ["H"]);
  for (const l of ["fr", "en", "de"]) for (const k of ["A", "B", "C", "D", "E", "F", "G", "H", "FH"]) assert.ok((messages(l).admin_dossier.bandeau_parties as Record<string, string>)[k], `${l} ${k}`);
  const r = await chargerEcranDossier(baseEcran().svc, "exemple136@domaine-test.lu", "KYC-2026-0058");
  assert.ok(r.ok);
  const html = rendre({ ...r.vue, blocageInconnu: false, raisons: b.autres.length ? [{ cle: "dossier_non_valide", dossier: "KYC-2026-0058", contact: "C-2026-0142", role: "acquereur" }, piece] : [], dossier: { ...r.vue.dossier, etats } });
  assert.ok(!/pas encore validé/.test(html), "phrase du dossier lui-meme absente de sa page");
  assert.ok(html.includes("l&#x27;origine des fonds (partie E) et ta décision (parties F et H)"), "liste courte des parties a faire");
});

await test("nom d'un administrateur : prenom de conformite_reglages, sinon partie avant le @", () => {
  const a = annuaireDepuis({ responsable_email: "Exemple152@Domaine-Test.lu", responsable_nom: "Agent Exemple", suppleant_email: null, suppleant_nom: "Sans Adresse" });
  assert.deepEqual(a, { "exemple152@domaine-test.lu": "Agent" });
  assert.equal(nomAdmin("exemple152@domaine-test.lu", a), "Agent");
  assert.equal(nomAdmin("exemple131@domaine-test.lu", a), "exemple131");
  assert.equal(nomAdmin("Julien", a), "Julien");
  assert.equal(nomAdmin(null, a), "");
});

await test("raisons traduites : memes variables en fr, en et de ; texteRaison (2A) inchange", () => {
  const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  const raisons = (l: string) => messages(l).admin_raisons as Record<string, string>;
  const fr = raisons("fr");
  for (const l of ["en", "de"]) for (const k of Object.keys(fr)) assert.equal(vars(raisons(l)[k]), vars(fr[k]), `${l} ${k}`);
  for (const k of Object.keys(fr)) if (/\{role\}/.test(fr[k])) assert.ok(fr[k].startsWith("{role}"), `role en premier : ${k}`);
  assert.equal(texteRaison({ cle: "dossier_non_valide", dossier: "KYC-2026-0058", contact: "C-2026-0142", role: "acquereur" }), "Le dossier KYC-2026-0058 de C-2026-0142 (acquéreur) n'est pas encore validé.");
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
if (ko) process.exitCode = 1;
