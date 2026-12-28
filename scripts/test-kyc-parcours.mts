// Refonte KYC, etapes 2 et 3 (23 dec. 2026) : tests du parcours en questions.
// Sans reseau, sans base (fausse base en memoire), donnees fictives.
// Lancement : node --import tsx scripts/test-kyc-parcours.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ouvrir, sceller } from "../lib/conformite/chiffrement";
import { SIGNAUX, type ColonneSignal } from "../lib/conformite/listes";
import {
  applicable, avancementParties, calculRisque, CODES_QUESTIONS, contexte, decisionPossible, etatQuestion, etatsDossierAMettreAJour, manquesAvantDecision,
  niveauApres, premiereDePartie, QUESTIONS, questionsApplicables, reprise, suivante, precedente, type CodeQuestion, type Instantane,
} from "../lib/conformite/parcours/questions";
import { CODES_ATTENTE, attentePossible } from "../lib/conformite/parcours/questions";
import { validerFiche, dateExiste } from "../lib/crm/fiche";
import { modifierPieceIdentite } from "../lib/conformite/ecrans/dossier";
import type { EtapeVue } from "../lib/crm/kyc4-listes";
import {
  etatDeLaFiche, apresReponse, enregistrerDecisionParcours, enregistrerRisqueManuel, enregistrerSignaux, enregistrerVigilanceParcours, mettreEnAttente, repondre, tracerReponse,
} from "../lib/conformite/parcours/serveur";
import { retirerValidationApresRefus } from "../lib/crm/kyc4-serveur";
import { MOTIFS_REFUS } from "../lib/crm/kyc4-listes";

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
// Cle de chiffrement de test, aleatoire, propre a ce lancement (comme les autres tests de conformite).
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const lire = (f: string) => readFileSync(f, "utf8");
const walk = (dir: string): string[] =>
  !existsSync(dir) ? [] : readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });

// ---------------------------------------------------------------------------
// Instantanes fictifs
// ---------------------------------------------------------------------------
const signauxVides = () => Object.fromEntries(SIGNAUX.map((s) => [s.colonne, null])) as Record<ColonneSignal, boolean | null>;
const tousNon = () => Object.fromEntries(SIGNAUX.map((s) => [s.colonne, false])) as Record<ColonneSignal, boolean>;
const COL = SIGNAUX.map((s) => s.colonne);

function instant(extra: Partial<Instantane> = {}, dossier: Partial<Instantane["dossier"]> = {}): Instantane {
  const base: Instantane = {
    role: "acquereur",
    societe: false,
    typeAffaire: "vente",
    prix: null,
    dossier: {
      mode_rencontre: null, pour_autrui: null, piece_vue_original_le: null, financement: null, e_compte_payeur_au_nom: null, compte_recoit_au_nom: null,
      signaux: signauxVides(), niveau_risque: null, niveau_risque_mode: null, vr: { origine: false, pret: false, comptes_societe: false, accord: false }, decision: null, ppe_controle_fait: false,
    },
    fiche: { identiteManquante: ["nom"], piece_type: null, piece_numero: false, piece_pays: null, piece_expiration: null, secteur: null },
    pieces: {},
    rbe_fiche: false,
    beneficiaires: [],
    sanctions: { ue: false, onu: false, a_examiner: 0 },
    presse: null,
    attentes: {},
  };
  return { ...base, ...extra, dossier: { ...base.dossier, ...dossier } };
}

/** Acquereur personne, tout repondu sauf la decision. */
function acquereurComplet(): Instantane {
  return instant(
    {
      prix: 750000,
      fiche: { identiteManquante: [], piece_type: "passeport", piece_numero: true, piece_pays: "LU", piece_expiration: "2030-01-01", secteur: "salarie" },
      pieces: { justificatif_domicile: { statut: "recue", a_fichier: true }, accord_pret: { statut: "recue", a_fichier: true } },
      sanctions: { ue: true, onu: true, a_examiner: 0 },
      presse: "aucune_correspondance",
    },
    {
      mode_rencontre: "en_personne", pour_autrui: false, piece_vue_original_le: "2026-12-20", financement: "pret_bancaire", e_compte_payeur_au_nom: true,
      signaux: tousNon(), niveau_risque: "faible", niveau_risque_mode: "auto", ppe_controle_fait: true,
    },
  );
}

// ---------------------------------------------------------------------------
// 1. Les 27 questions
// ---------------------------------------------------------------------------
await test("27 questions, codes uniques, parties A a H dans l'ordre", () => {
  assert.equal(QUESTIONS.length, 27);
  assert.equal(new Set(CODES_QUESTIONS).size, 27);
  const parties = QUESTIONS.map((q) => q.partie).join("");
  assert.equal(parties, [...parties].sort().join(""));
  assert.equal(new Set(parties).size, 8);
});

await test("profession : « Investisseur » parmi les choix, et dans les secteurs de la fiche", () => {
  assert.ok(QUESTIONS.find((q) => q.code === "profession")!.choix.includes("investisseur" as never));
  assert.ok(/"investisseur"/.test(lire("lib/crm/fiche.ts")));
});

// ---------------------------------------------------------------------------
// 2. Branchements
// ---------------------------------------------------------------------------
await test("personne (P) : questions de la personne, pas celles de la societe", () => {
  const i = instant();
  for (const q of ["fiche", "piece", "original", "expiration", "domicile", "profession"] as CodeQuestion[]) assert.ok(applicable(q, i), q);
  for (const q of ["rcs", "statuts", "rbe", "ube"] as CodeQuestion[]) assert.ok(!applicable(q, i), q);
  assert.ok(!applicable("pouvoirs", i), "pouvoirs sans agir pour autrui");
});

await test("societe (S) : questions de la societe et pouvoirs, pas celles de la personne", () => {
  const i = instant({ societe: true });
  for (const q of ["rcs", "statuts", "rbe", "ube", "pouvoirs"] as CodeQuestion[]) assert.ok(applicable(q, i), q);
  for (const q of ["fiche", "piece", "original", "expiration", "domicile", "profession"] as CodeQuestion[]) assert.ok(!applicable(q, i), q);
});

await test("pour autrui Oui (ou mandataire existant) : pouvoirs demandes", () => {
  assert.ok(applicable("pouvoirs", instant({}, { pour_autrui: true })));
  assert.ok(applicable("pouvoirs", instant({ role: "mandataire" })));
  assert.ok(!applicable("pouvoirs", instant({}, { pour_autrui: false })));
});

await test("acquereur (ACH) : financement, justificatif, compte ; pas titre ni compte qui recoit", () => {
  const i = instant({ role: "acquereur" });
  for (const q of ["financement", "justif", "compte"] as CodeQuestion[]) assert.ok(applicable(q, i), q);
  for (const q of ["titre", "recoit"] as CodeQuestion[]) assert.ok(!applicable(q, i), q);
});

await test("vendeur (VEN) : titre et compte qui recoit ; pas les questions de l'acquereur", () => {
  const i = instant({ role: "vendeur" });
  for (const q of ["titre", "recoit"] as CodeQuestion[]) assert.ok(applicable(q, i), q);
  for (const q of ["financement", "justif", "compte"] as CodeQuestion[]) assert.ok(!applicable(q, i), q);
});

await test("location sous 10 000 EUR par mois : aucune question d'argent", () => {
  for (const role of ["locataire", "bailleur"] as const) {
    const i = instant({ role, typeAffaire: "location_inferieure", prix: 9999 });
    const c = contexte(i);
    assert.ok(!c.ach && !c.ven, role);
    for (const q of ["financement", "justif", "compte", "titre", "recoit"] as CodeQuestion[]) assert.ok(!applicable(q, i), `${role} ${q}`);
  }
});

await test("location a 10 000 EUR ou plus : locataire = questions de l'acquereur, bailleur = titre et compte qui recoit", () => {
  const loc = instant({ role: "locataire", typeAffaire: "location_10000_plus", prix: 10000 });
  for (const q of ["financement", "justif", "compte"] as CodeQuestion[]) assert.ok(applicable(q, loc), q);
  const bail = instant({ role: "bailleur", typeAffaire: "location_10000_plus", prix: 12000 });
  assert.ok(applicable("recoit", bail), "compte qui recoit ouvert au bailleur");
  assert.ok(applicable("titre", bail));
  assert.ok(!applicable("financement", bail));
});

await test("vigilance renforcee (G) : seulement si le risque est Eleve", () => {
  assert.ok(!applicable("vr", instant({}, { niveau_risque: "faible" })));
  assert.ok(!applicable("vr", instant({}, { niveau_risque: "moyen" })));
  assert.ok(applicable("vr", instant({}, { niveau_risque: "eleve" })));
});

await test("suivante et precedente sautent les questions sans objet", () => {
  const i = instant();
  assert.equal(suivante("pourautrui", i), "fiche", "pouvoirs saute pour une personne qui agit pour elle-meme");
  assert.equal(precedente("fiche", i), "pourautrui");
  const s = instant({ societe: true });
  assert.equal(suivante("pourautrui", s), "pouvoirs");
  assert.equal(suivante("pouvoirs", s), "rcs");
  assert.equal(suivante("decision", i), null);
});

// ---------------------------------------------------------------------------
// 3. Risque
// ---------------------------------------------------------------------------
await test("risque : Eleve des qu'un signal est a Oui, justification en codes", () => {
  const s = { ...signauxVides(), [COL[2]]: true };
  const r = calculRisque(s, { niveau: null, mode: null });
  assert.ok(r.ecrire && r.niveau === "eleve" && r.mode === "auto");
  assert.ok(r.ecrire && r.justification.includes(COL[2]) && r.justification.length >= 10);
});

await test("risque : Faible quand les 8 signaux sont a Non (aucun niveau ou niveau auto)", () => {
  const r = calculRisque(tousNon(), { niveau: null, mode: null });
  assert.ok(r.ecrire && r.niveau === "faible");
  const r2 = calculRisque(tousNon(), { niveau: "eleve", mode: "auto" });
  assert.ok(r2.ecrire && r2.niveau === "faible", "un niveau calcule suit le calcul");
});

await test("risque : signaux incomplets sans Oui, rien n'est ecrit ; Moyen jamais calcule", () => {
  const s = { ...signauxVides(), [COL[0]]: false };
  assert.deepEqual(calculRisque(s, { niveau: null, mode: null }), { ecrire: false });
  for (const sig of [tousNon(), { ...tousNon(), [COL[1]]: true }]) {
    const r = calculRisque(sig, { niveau: null, mode: null });
    assert.ok(!r.ecrire || r.niveau !== "moyen");
  }
});

await test("risque : JAMAIS de baisse automatique d'un niveau choisi a la main (ou ancien, sans mode)", () => {
  for (const niveau of ["moyen", "eleve"] as const) {
    for (const mode of ["manuel", null] as const) {
      assert.deepEqual(calculRisque(tousNon(), { niveau, mode }), { ecrire: false }, `${niveau}/${mode}`);
      assert.equal(niveauApres(tousNon(), { niveau, mode }), niveau);
    }
  }
  // Eleve a la main + un Oui : reste tel quel (pas de reecriture de la justification).
  assert.deepEqual(calculRisque({ ...tousNon(), [COL[0]]: true }, { niveau: "eleve", mode: "manuel" }), { ecrire: false });
  // Moyen a la main + un Oui : la hausse reste obligatoire (regle de la base).
  const h = calculRisque({ ...tousNon(), [COL[0]]: true }, { niveau: "moyen", mode: "manuel" });
  assert.ok(h.ecrire && h.niveau === "eleve");
});

await test("risque : meme calcul deja enregistre, aucune ecriture en double", () => {
  const r = calculRisque(tousNon(), { niveau: null, mode: null });
  assert.ok(r.ecrire);
  assert.deepEqual(calculRisque(tousNon(), { niveau: "faible", mode: "auto", justification: r.ecrire ? r.justification : "" }), { ecrire: false });
});

// ---------------------------------------------------------------------------
// 4. Etats, reprise, decision
// ---------------------------------------------------------------------------
await test("attente puis levee : en attente tant que la reponse manque, faite quand elle arrive", () => {
  const i = instant({ attentes: { rencontre: true } });
  assert.equal(etatQuestion("rencontre", i), "en_attente");
  assert.equal(avancementParties(i).A, "en_attente");
  const j = instant({ attentes: { rencontre: true } }, { mode_rencontre: "en_personne" });
  assert.equal(etatQuestion("rencontre", j), "faite", "la reponse l'emporte sur l'attente");
  const k = instant({ attentes: { [COL[0]]: true } });
  assert.equal(etatQuestion("signaux", k), "en_attente");
});

await test("reprise au premier point manquant (a faire ou en attente), dans l'ordre A a H", () => {
  assert.equal(reprise(instant()), "prix");
  const i = acquereurComplet();
  assert.equal(reprise(i), "decision");
  i.dossier.mode_rencontre = null;
  i.attentes = { rencontre: true };
  assert.equal(reprise(i), "rencontre");
  i.dossier.mode_rencontre = "a_distance";
  i.attentes = {};
  // A distance : l'original est remplace par la copie certifiee (piece d'identite deposee).
  assert.equal(reprise(i), "original");
});

await test("decision H bloquee tant qu'une question applicable n'est pas faite, puis debloquee", () => {
  const i = acquereurComplet();
  i.dossier.financement = null;
  assert.ok(!decisionPossible(i));
  assert.ok(manquesAvantDecision(i).includes("financement"));
  i.dossier.financement = "pret_bancaire";
  assert.deepEqual(manquesAvantDecision(i), []);
  assert.ok(decisionPossible(i));
  i.attentes = { presse: true };
  i.presse = null;
  assert.ok(!decisionPossible(i), "une question en attente bloque aussi");
});

await test("barre : clic sur une partie = premiere question a faire de cette partie", () => {
  const i = acquereurComplet();
  i.dossier.e_compte_payeur_au_nom = null;
  assert.equal(premiereDePartie("E", i), "compte");
  assert.equal(premiereDePartie("A", i), "role");
  assert.equal(premiereDePartie("G", i), null);
});

await test("etats A a H du dossier : jamais remis a « A faire »", () => {
  const i = acquereurComplet();
  const m = etatsDossierAMettreAJour(i, { A: "a_faire", B: "fait", G: "a_faire" });
  assert.equal(m.A, "fait");
  assert.equal(m.G, "sans_objet");
  assert.ok(!("B" in m));
  const vide = etatsDossierAMettreAJour(instant(), { A: "fait" });
  assert.deepEqual(vide, {});
});

await test("questions applicables d'un acquereur personne : 19 (sans pouvoirs, societe, vendeur, G)", () => {
  assert.equal(questionsApplicables(acquereurComplet()).length, 27 - 1 - 4 - 2 - 1);
});

// ---------------------------------------------------------------------------
// 5. Serveur, fausse base : journal d'abord, une seule ecriture
// ---------------------------------------------------------------------------
type Ligne = Record<string, unknown>;
const DOSSIER_ID = "0b8f3c1e-5d2a-4f6b-9c7e-1a2b3c4d5e6f";
function fausseBase(dossier: Ligne = {}, opts: { journalKo?: boolean; attentes?: Ligne[]; role?: string; typeContact?: string; affaire?: Ligne; contact?: Ligne } = {}) {
  const log: { table: string; type: string; valeur: unknown; filtres: string[] }[] = [];
  const tables: Record<string, Ligne[]> = {
    kyc_dossiers: [{ id: DOSSIER_ID, reference: "KYC-2026-0001", partie_id: "p1", niveau_risque: null, niveau_risque_mode: null, valide_le: null, ...dossier }],
    crm_parties: [{ id: "p1", role: opts.role ?? "acquereur", affaire_id: "a1", contact_id: "c1", societe_representee_id: null }],
    crm_contacts: [{ id: "c1", reference: "C-2026-0001", type_contact: opts.typeContact ?? "personne", ...(opts.contact ?? {}) }],
    crm_affaires: [{ id: "a1", type_affaire: "vente", prix: 750000, ...(opts.affaire ?? {}) }],
    kyc_parcours_attentes: opts.attentes ?? [],
  };
  const from = (table: string) => {
    let rows = [...(tables[table] ?? [])];
    let op: { type: string; valeur: unknown } | null = null;
    const filtres: string[] = [];
    const res = async (un: boolean) => {
      if (op) {
        if (table === "journal_acces_conformite" && opts.journalKo) return { data: null, error: { code: "42501" } };
        log.push({ table, ...op, filtres });
        return { data: null, error: null };
      }
      return { data: un ? (rows[0] ?? null) : rows, error: null };
    };
    const api: Record<string, unknown> = {
      select: () => api,
      order: () => api,
      limit: () => api,
      range: () => api,
      neq: (c: string, v: unknown) => {
        if (!op) rows = rows.filter((r) => r[c] !== v);
        return api;
      },
      eq: (c: string, v: unknown) => {
        filtres.push(`${c}=${String(v)}`);
        if (!op) rows = rows.filter((r) => r[c] === v);
        return api;
      },
      in: (c: string, vs: unknown[]) => {
        filtres.push(`${c} in ${vs.join(",")}`);
        if (!op) rows = rows.filter((r) => vs.includes(r[c]));
        return api;
      },
      is: (c: string, v: unknown) => {
        filtres.push(`${c} is ${String(v)}`);
        if (!op) rows = rows.filter((r) => (r[c] ?? null) === v);
        return api;
      },
      insert: (v: unknown) => ((op = { type: "insert", valeur: v }), api),
      update: (v: unknown) => ((op = { type: "update", valeur: v }), api),
      maybeSingle: () => res(true),
      single: () => res(true),
      then: (a: (x: unknown) => unknown, b?: (e: unknown) => unknown) => res(false).then(a, b),
    };
    return api;
  };
  return { svc: { from } as unknown as SupabaseClient, log, ecritures: () => log.filter((x) => x.table !== "journal_acces_conformite") };
}

await test("signaux : un Oui = signal, niveau Eleve, justification, mode auto et date de revue dans UNE seule ecriture, journal avant", async () => {
  const b = fausseBase();
  const r = await enregistrerSignaux(b.svc, "exemple1@domaine-test.lu", { dossierId: DOSSIER_ID, signaux: { [COL[3]]: true } });
  assert.deepEqual(r, { ok: true });
  const majs = b.log.filter((x) => x.table === "kyc_dossiers");
  assert.equal(majs.length, 1);
  const v = majs[0].valeur as Ligne;
  assert.equal(v[COL[3]], true);
  assert.equal(v.niveau_risque, "eleve");
  assert.equal(v.niveau_risque_mode, "auto");
  assert.ok(String(v.justification_risque).length >= 10);
  assert.ok(typeof v.prochaine_revue === "string");
  assert.equal(b.log[0].table, "journal_acces_conformite", "journal en premier");
  const j = b.log[0].valeur as Ligne;
  assert.ok(String(j.detail).includes("risque_auto:eleve"));
  assert.ok(!/exemple1@|Client/.test(String(j.detail)), "aucun nom dans le detail");
});

await test("signaux : journal indisponible, rien n'est ecrit", async () => {
  const b = fausseBase({}, { journalKo: true });
  const r = await enregistrerSignaux(b.svc, "exemple1@domaine-test.lu", { dossierId: DOSSIER_ID, signaux: tousNon() });
  assert.deepEqual(r, { ok: false, erreur: "journal" });
  assert.equal(b.ecritures().length, 0);
});

await test("signaux : 8 Non sur un niveau Moyen choisi a la main, le niveau n'est pas touche", async () => {
  const b = fausseBase({ niveau_risque: "moyen", niveau_risque_mode: "manuel", justification_risque: "Choix motive du responsable" });
  assert.deepEqual(await enregistrerSignaux(b.svc, "a", { dossierId: DOSSIER_ID, signaux: tousNon() }), { ok: true });
  const v = b.log.find((x) => x.table === "kyc_dossiers")!.valeur as Ligne;
  assert.ok(!("niveau_risque" in v) && !("niveau_risque_mode" in v) && !("justification_risque" in v));
});

await test("signaux : valeur hors liste refusee avant toute lecture", async () => {
  const b = fausseBase();
  assert.deepEqual(await enregistrerSignaux(b.svc, "a", { dossierId: DOSSIER_ID, signaux: { niveau_risque: "faible" } }), { ok: false, erreur: "saisie" });
  assert.deepEqual(await enregistrerSignaux(b.svc, "a", { dossierId: DOSSIER_ID, signaux: { [COL[0]]: "oui" } }), { ok: false, erreur: "saisie" });
  assert.equal(b.log.length, 0);
});

await test("risque a la main : Moyen avec justification, mode manuel ; justification trop courte refusee", async () => {
  const b = fausseBase();
  assert.deepEqual(await enregistrerRisqueManuel(b.svc, "a", { dossierId: DOSSIER_ID, niveau: "moyen", justification: "court" }), { ok: false, erreur: "justification" });
  assert.equal(b.log.length, 0);
  assert.deepEqual(await enregistrerRisqueManuel(b.svc, "a", { dossierId: DOSSIER_ID, niveau: "moyen", justification: "Profil connu, operation coherente" }), { ok: true });
  const v = b.log.find((x) => x.table === "kyc_dossiers")!.valeur as Ligne;
  assert.equal(v.niveau_risque, "moyen");
  assert.equal(v.niveau_risque_mode, "manuel");
  assert.equal(b.log[0].table, "journal_acces_conformite");
});

await test("risque a la main : avec un signal a Oui, seul Eleve est permis (regle de la base)", async () => {
  const b = fausseBase({ [COL[0]]: true, niveau_risque: "eleve", niveau_risque_mode: "auto" });
  const r = await enregistrerRisqueManuel(b.svc, "a", { dossierId: DOSSIER_ID, niveau: "faible", justification: "Tentative de baisse du niveau" });
  assert.equal(r.ok, false);
  assert.equal(b.ecritures().length, 0);
});

await test("attente : « Je n'ai pas encore l'info » cree la ligne d'attente, journal avant", async () => {
  const b = fausseBase();
  assert.deepEqual(await mettreEnAttente(b.svc, "Exemple1@Domaine-Test.lu", { dossierId: DOSSIER_ID, question: "rencontre" }), { ok: true });
  assert.equal(b.log[0].table, "journal_acces_conformite");
  const ins = b.log.find((x) => x.table === "kyc_parcours_attentes")!;
  assert.equal(ins.type, "insert");
  const v = ins.valeur as Ligne;
  assert.equal(v.question, "rencontre");
  assert.equal(v.dossier_id, DOSSIER_ID);
  assert.equal(v.par, "exemple1@domaine-test.lu");
});

await test("attente : signaux = seulement les signaux sans reponse ; tous repondus = refus", async () => {
  const b = fausseBase({ [COL[0]]: false, [COL[1]]: true, niveau_risque: "eleve" });
  assert.deepEqual(await mettreEnAttente(b.svc, "a", { dossierId: DOSSIER_ID, question: "signaux" }), { ok: true });
  const q = b.log.filter((x) => x.table === "kyc_parcours_attentes").map((x) => (x.valeur as Ligne).question);
  assert.deepEqual(q, COL.slice(2));
  const plein = fausseBase(Object.fromEntries(COL.map((c) => [c, false])));
  assert.deepEqual(await mettreEnAttente(plein.svc, "a", { dossierId: DOSSIER_ID, question: "signaux" }), { ok: false, erreur: "deja_repondu" });
});

await test("attente : question sans objet refusee (branchement), rien d'ecrit", async () => {
  const b = fausseBase();
  assert.deepEqual(await mettreEnAttente(b.svc, "a", { dossierId: DOSSIER_ID, question: "rcs" }), { ok: false, erreur: "branchement" });
  assert.equal(b.log.length, 0);
});

await test("levee : la reponse arrivee remplit levee_le des attentes encore ouvertes", async () => {
  const b = fausseBase({}, { attentes: [{ id: "x1", dossier_id: DOSSIER_ID, question: "rencontre", levee_le: null }] });
  const maintenant = new Date("2026-12-23T10:00:00Z");
  await apresReponse(b.svc, DOSSIER_ID, "rencontre", maintenant);
  const u = b.log.find((x) => x.table === "kyc_parcours_attentes")!;
  assert.equal(u.type, "update");
  assert.deepEqual(u.valeur, { levee_le: maintenant.toISOString() });
  assert.ok(u.filtres.includes("levee_le is null"));
  assert.ok(u.filtres.includes("question in rencontre"));
});

await test("signaux enregistres : attentes des signaux repondus levees", async () => {
  const b = fausseBase();
  await enregistrerSignaux(b.svc, "a", { dossierId: DOSSIER_ID, signaux: { [COL[0]]: false } });
  const u = b.log.find((x) => x.table === "kyc_parcours_attentes")!;
  assert.ok(u.filtres.includes(`question in ${COL[0]}`));
});

await test("depot : seulement la piece portee par la question (justificatif selon le financement)", async () => {
  const b = fausseBase({ financement: "pret_bancaire" });
  assert.deepEqual(await tracerReponse(b.svc, "a", { dossierId: DOSSIER_ID, question: "justif", code: "oui_depose", typePiece: "extrait_rcs" }), { ok: false, erreur: "saisie" });
  assert.equal(b.log.length, 0, "refus avant le journal");
  const r = await tracerReponse(b.svc, "a", { dossierId: DOSSIER_ID, question: "justif", code: "oui_depose", typePiece: "accord_pret" });
  assert.equal(r.ok, true);
  assert.equal(b.log[0].table, "journal_acces_conformite");
});

await test("vigilance renforcee : refusee hors risque Eleve ; 4 choix vers les colonnes, date d'accord du jour", async () => {
  const b = fausseBase({ niveau_risque: "faible" });
  assert.deepEqual(await enregistrerVigilanceParcours(b.svc, "a", { dossierId: DOSSIER_ID, choix: ["origine"] }), { ok: false, erreur: "branchement" });
  const e = fausseBase({ niveau_risque: "eleve" });
  assert.deepEqual(await enregistrerVigilanceParcours(e.svc, "a", { dossierId: DOSSIER_ID, choix: ["origine", "accord"] }, new Date("2026-12-23T10:00:00Z")), { ok: true });
  const v = e.log.find((x) => x.table === "kyc_dossiers")!.valeur as Ligne;
  assert.equal(v.vr_origine_patrimoine, true);
  assert.equal(v.vr_pret_documente, false);
  assert.equal(v.vr_comptes_societe_verifies, false);
  assert.equal(v.vr_accord_gerant, true);
  assert.equal(v.vr_accord_gerant_le, "2026-12-23");
});

// ---------------------------------------------------------------------------
// 6. Defaut corrige : preuve PPE journalisee AVANT l'ecriture
// ---------------------------------------------------------------------------
await test("controle PPE : journal (modification) avant le depot de la preuve, refus si journal indisponible", () => {
  const src = lire("lib/conformite/ppe.ts");
  const debut = src.indexOf("export async function enregistrerControlePpe");
  assert.ok(debut > 0);
  const corps = src.slice(debut, src.indexOf("\n}\n", debut));
  const j = corps.indexOf("journaliser(");
  const up = corps.indexOf(".upload(");
  assert.ok(j > 0 && up > 0 && j < up, "journal avant le depot");
  assert.ok(/action:\s*"modification"/.test(corps.slice(j, j + 300)));
  assert.ok(/erreur:\s*"journal"/.test(corps));
});

await test("ancien ecran : un niveau choisi a la main est marque « manuel »", () => {
  const src = lire("lib/conformite/ecrans/dossier.ts");
  const debut = src.indexOf("export async function enregistrerRisque");
  const corps = src.slice(debut, src.indexOf("\n}\n", debut));
  assert.ok(/niveau_risque_mode:\s*"manuel"/.test(corps));
});

// ---------------------------------------------------------------------------
// 6 bis. Piece et expiration : fiche contact (fait foi) ET copie du dossier
// ---------------------------------------------------------------------------
const ficheFictive = (f: Ligne) => sceller("crm_contacts", { fiche_complete: JSON.stringify(f) });
const PIECE_FICTIVE = { piece_type: "passeport", piece_numero: "EX000001", piece_expiration: "2031-05-14", secteur: "salarie_prive" };
const ficheEcrite = (b: ReturnType<typeof fausseBase>) => {
  const u = b.log.find((x) => x.table === "crm_contacts" && x.type === "update")!;
  return JSON.parse(String(ouvrir("crm_contacts", u.valeur as Ligne).fiche_complete)) as Ligne;
};
const copieDossier = (b: ReturnType<typeof fausseBase>) => {
  const u = b.log.find((x) => x.table === "kyc_dossiers" && x.type === "update");
  return u ? (ouvrir("kyc_dossiers", u.valeur as Ligne) as Ligne) : null;
};

await test("expiration : fiche contact ET copie du dossier (type, numero, expiration), deux lignes au journal avant les ecritures", async () => {
  const b = fausseBase({}, { contact: ficheFictive(PIECE_FICTIVE) });
  assert.deepEqual(await repondre(b.svc, "exemple1@domaine-test.lu", { dossierId: DOSSIER_ID, question: "expiration", valeur: "2032-01-31" }), { ok: true });
  assert.equal(ficheEcrite(b).piece_expiration, "2032-01-31");
  const c = copieDossier(b)!;
  assert.equal(c.piece_type, "passeport");
  assert.equal(c.piece_numero, "EX000001");
  assert.equal(c.piece_expiration, "2032-01-31");
  const brut = b.log.find((x) => x.table === "kyc_dossiers")!.valeur as Ligne;
  assert.ok(String(brut.piece_numero).startsWith("f1:") && String(brut.piece_expiration).startsWith("f1:"), "numero et expiration chiffres dans le dossier");
  const ordre = b.log.map((x) => x.table);
  assert.deepEqual(ordre.slice(0, 4), ["journal_acces_conformite", "journal_acces_conformite", "crm_contacts", "kyc_dossiers"]);
  const details = b.log.filter((x) => x.table === "journal_acces_conformite").map((x) => String((x.valeur as Ligne).detail));
  assert.deepEqual(details, ["parcours:expiration=renseigne", "parcours:expiration=copie_dossier"]);
  assert.ok(!details.some((x) => x.includes("2032") || x.includes("EX0")), "ni date ni numero au journal");
});

await test("piece : nouveau type et numero sur la fiche, recopies dans le dossier avec l'expiration de la fiche", async () => {
  const b = fausseBase({}, { contact: ficheFictive(PIECE_FICTIVE) });
  assert.deepEqual(await repondre(b.svc, "a", { dossierId: DOSSIER_ID, question: "piece", valeur: "carte_identite", numero: "EX000002" }), { ok: true });
  const f = ficheEcrite(b);
  assert.equal(f.piece_type, "carte_identite");
  assert.equal(f.piece_numero, "EX000002");
  const c = copieDossier(b)!;
  assert.deepEqual([c.piece_type, c.piece_numero, c.piece_expiration], ["carte_identite", "EX000002", "2031-05-14"]);
});

await test("piece : une valeur absente de la fiche ne vide jamais celle deja saisie dans le dossier", async () => {
  const b = fausseBase({}, { contact: ficheFictive({ secteur: "salarie_prive" }) });
  assert.deepEqual(await repondre(b.svc, "a", { dossierId: DOSSIER_ID, question: "piece", valeur: "passeport", numero: "EX000004" }), { ok: true });
  const brut = b.log.find((x) => x.table === "kyc_dossiers")!.valeur as Ligne;
  assert.deepEqual(Object.keys(brut).sort(), ["piece_numero", "piece_type"], "pas d'expiration vide recopiee");
});

await test("prix : l'affaire ecrite est celle du dossier, jamais un identifiant envoye par le navigateur", () => {
  const src = lire("app/admin/conformite/parcours/actions.ts");
  const corps = src.slice(src.indexOf("export async function enregistrerPrixAction"), src.indexOf("\n}\n", src.indexOf("export async function enregistrerPrixAction")));
  assert.ok(corps.includes("affaireId: t.cible.affaireId") && !corps.includes("input.affaireId"));
});

await test("piece : journal indisponible, ni la fiche ni le dossier ne sont ecrits", async () => {
  const b = fausseBase({}, { contact: ficheFictive(PIECE_FICTIVE), journalKo: true });
  assert.deepEqual(await repondre(b.svc, "a", { dossierId: DOSSIER_ID, question: "piece", valeur: "passeport", numero: "EX000003" }), { ok: false, erreur: "journal" });
  assert.equal(b.ecritures().length, 0);
});

await test("activite : ecrite sur la fiche seulement (le dossier n'a aucune colonne d'activite)", async () => {
  const b = fausseBase({}, { contact: ficheFictive(PIECE_FICTIVE) });
  assert.deepEqual(await repondre(b.svc, "a", { dossierId: DOSSIER_ID, question: "profession", valeur: "investisseur" }), { ok: true });
  assert.equal(ficheEcrite(b).secteur, "investisseur");
  assert.equal(copieDossier(b), null);
});

// ---------------------------------------------------------------------------
// 6 ter. Decision : meme effet sur la fiche contact que la fiche KYC
// ---------------------------------------------------------------------------
await test("decision : Accepter ou sous conditions sans personne qui valide le client, refus avant toute lecture", async () => {
  for (const decision of ["accepter", "sous_conditions"]) {
    const b = fausseBase();
    const r = await enregistrerDecisionParcours(b.svc, "a", { reference: "KYC-2026-0001", decision, validePar: "responsable", conditions: "Conditions exemple", par: "" });
    assert.deepEqual(r, { ok: false, erreur: "valide_par" });
    assert.equal(b.log.length, 0);
  }
  const b = fausseBase();
  assert.deepEqual(await enregistrerDecisionParcours(b.svc, "a", { reference: "KYC-2026-0001", decision: "refuser", validePar: "responsable", motif: "" }), { ok: false, erreur: "motif" });
  assert.equal(b.log.length, 0);
});

await test("decision : memes controles et meme validation que la fiche KYC (meme code), dans le bon ordre", () => {
  const src = lire("lib/conformite/parcours/serveur.ts");
  const debut = src.indexOf("export async function enregistrerDecisionParcours");
  const corps = src.slice(debut, src.indexOf("\n}\n", debut));
  const i = (x: string) => {
    const k = corps.indexOf(x);
    assert.ok(k > 0, `absent : ${x}`);
    return k;
  };
  // Accepter : controles et fiche au vert AVANT toute ecriture ; validation du client APRES la decision.
  assert.ok(i("verifierAvantAcceptation(") < i("journaliser(") && i("verifierAvantAcceptation(") < i("majDossier("));
  assert.ok(i("validerClient(") > i("majDossier("));
  // Refuser : meme ligne au journal du contact AVANT toute ecriture, puis validation retiree.
  assert.ok(i("detail: `kyc_refus:${motif}`") < i("majDossier("));
  assert.ok(i("retirerValidationApresRefus(") > i("majDossier("));
  // La fiche KYC passe par les memes fonctions.
  const k = lire("lib/crm/kyc4-serveur.ts");
  const acc = k.slice(k.indexOf("export async function accepter"), k.indexOf("\n}\n", k.indexOf("export async function accepter")));
  const ref = k.slice(k.indexOf("export async function refuser"), k.indexOf("\n}\n", k.indexOf("export async function refuser")));
  assert.ok(acc.includes("verifierAvantAcceptation(") && acc.includes("validerClient("));
  assert.ok(ref.includes("retirerValidationApresRefus(") && ref.includes("detail: `kyc_refus:${motif}`"));
  const verif = k.slice(k.indexOf("export async function verifierAvantAcceptation"), k.indexOf("\n}\n", k.indexOf("export async function verifierAvantAcceptation")));
  for (const x of ["lancerControles(", "chargerFicheKyc(", "decisionPossible", "pas_tout_vert"]) assert.ok(verif.includes(x), x);
});

await test("refus : un client valide perd sa validation (contact et registre), comme la fiche KYC ; non valide, rien n'est ecrit", async () => {
  const b = fausseBase();
  const maintenant = new Date("2026-12-23T10:00:00Z");
  await retirerValidationApresRefus(b.svc, { id: "c1", valide_le: "2026-12-01T09:00:00Z" }, maintenant);
  const [c, v] = b.ecritures();
  assert.equal(c.table, "crm_contacts");
  assert.deepEqual(c.valeur, { valide_le: null, valide_par: null, validation_retiree_le: maintenant.toISOString(), validation_retiree_motif: "controle" });
  assert.equal(v.table, "crm_validations");
  assert.deepEqual(v.valeur, { retire_le: maintenant.toISOString(), retire_motif: "controle" });
  assert.ok(v.filtres.includes("retire_le is null"));
  const n = fausseBase();
  await retirerValidationApresRefus(n.svc, { id: "c1", valide_le: null }, maintenant);
  assert.equal(n.log.length, 0);
});

await test("ecran de decision : choix de la personne qui valide le client pour Accepter (et sous conditions)", () => {
  const src = lire("app/admin/conformite/parcours/_components/QuestionView.tsx");
  assert.ok(src.includes("PERSONNES_MAPA.map(") && src.includes('t("q.decision.par")'));
  assert.ok(/\(accepte && !v\.par\)/.test(src), "bouton bloque sans personne");
  assert.ok(/par: string \}\)/.test(lire("app/admin/conformite/parcours/actions.ts")));
});

// ---------------------------------------------------------------------------
// 7. Textes et ecrans
// ---------------------------------------------------------------------------
const msgs = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<string, Record<string, Record<string, unknown>>>;
const plat = (o: unknown, p = ""): Record<string, string> =>
  Object.entries(o as Record<string, unknown>).reduce((acc, [k, v]) => (typeof v === "object" && v ? { ...acc, ...plat(v, `${p}${k}.`) } : { ...acc, [`${p}${k}`]: String(v) }), {} as Record<string, string>);
const FR = plat(msgs.fr.admin_parcours);

await test("textes admin_parcours : memes cles en francais, anglais et allemand", () => {
  for (const l of ["en", "de"]) {
    const X = plat(msgs[l].admin_parcours);
    assert.deepEqual(Object.keys(X).sort(), Object.keys(FR).sort(), l);
  }
  for (const l of ["fr", "en", "de"]) assert.ok(msgs[l].admin_dossier.parcours_bouton, `parcours_bouton ${l}`);
});

await test("textes : chaque question a titre, aide, libelle court et ses choix", () => {
  for (const q of QUESTIONS) {
    for (const k of ["titre", "aide", "court"]) assert.ok(FR[`q.${q.code}.${k}`], `q.${q.code}.${k}`);
    if (q.code === "role") continue;
    for (const c of q.choix) assert.ok(FR[`q.${q.code}.choix.${c}`], `q.${q.code}.choix.${c}`);
  }
  for (const l of "ABCDEFGH") assert.ok(FR[`segments.${l}`]);
  for (const m of MOTIFS_REFUS) assert.ok(plat(msgs.fr.admin_kyc)[`motifs.${m}`], `motif ${m}`);
});

const FICHIERS = [...walk("app/admin/conformite/parcours"), ...walk("app/admin/conformite/dossiers/[ref]/parcours")].filter((f) => /\.(tsx?|css)$/.test(f));

await test("ecrans : chaque cle litterale utilisee existe dans admin_parcours", () => {
  const manquantes: string[] = [];
  for (const f of FICHIERS.filter((x) => x.endsWith(".tsx"))) {
    for (const m of lire(f).matchAll(/\b(?:t|tp)\(\s*"([a-z_.A-Z0-9]+)"/g)) if (!(m[1] in FR) && !Object.keys(FR).some((k) => k.startsWith(`${m[1]}.`))) manquantes.push(`${f}: ${m[1]}`);
    for (const m of lire(f).matchAll(/"((?:q|recap|autres|nav|risque_manuel|etat|doc|refus|erreurs)\.[a-z_.A-Z0-9]+)"/g)) if (!(m[1] in FR)) manquantes.push(`${f}: ${m[1]}`);
  }
  assert.deepEqual(manquantes, []);
});

await test("ecrans : erreurs affichees toutes traduites", () => {
  const src = lire("app/admin/conformite/parcours/_components/commun.tsx");
  const m = src.match(/ERREURS_PARCOURS\s*=\s*new Set\(\[([^\]]*)\]/);
  assert.ok(m, "liste des erreurs");
  for (const c of m![1].match(/"([a-z_0-9]+)"/g)!.map((x) => x.slice(1, -1))) assert.ok(FR[`erreurs.${c}`], c);
});

await test("ecrans : aucune couleur en hexa, aucun tiret long, regles CSS limitees a l'admin", () => {
  for (const f of FICHIERS) {
    const src = lire(f);
    assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(src.replace(/&#\d+;/g, "")), `hexa ${f}`);
    assert.ok(!/[\u2013\u2014]/.test(src), `tiret ${f}`);
  }
  const css = lire("app/admin/conformite/parcours/_components/parcours.css").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const sel of css.match(/(^|})\s*([^{}@]+)\{/g) ?? []) {
    const s = sel.replace(/^}/, "").replace(/\{$/, "").trim();
    if (!s || /^(from|to|\d+%)$/.test(s)) continue;
    for (const part of s.split(",")) assert.ok(part.trim().startsWith("body[data-admin]"), `selecteur ${part.trim()}`);
  }
  for (const l of ["fr", "en", "de"]) assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(msgs[l].admin_parcours)), `tiret textes ${l}`);
});

await test("actions : « use server », chaque action verifie l'admin en premier", () => {
  const src = lire("app/admin/conformite/parcours/actions.ts");
  assert.ok(/^"use server";/.test(src));
  const fonctions = [...src.matchAll(/export async function (\w+)\s*\(/g)];
  assert.ok(fonctions.length >= 11, `${fonctions.length} actions`);
  for (const m of fonctions) {
    const corps = src.slice(m.index!, src.indexOf("\n}\n", m.index!));
    const garde = corps.indexOf("const admin = await requireAdmin();");
    assert.ok(garde > 0, `${m[1]} sans garde`);
    assert.ok(corps.indexOf("if (!admin.ok) return") > garde, `${m[1]} refus`);
    for (const x of ["supabaseService(", ".from("]) {
      const k = corps.indexOf(x);
      assert.ok(k === -1 || k > garde, `${m[1]} : ${x} avant la garde`);
    }
  }
  assert.ok(!/from\("crm_affaires"\)\.update\(/.test(src), "l'affaire s'ecrit par l'action existante");
});

await test("pages : garde administrateur avant le client de service", () => {
  for (const f of walk("app/admin/conformite/dossiers/[ref]/parcours").filter((x) => x.endsWith("page.tsx"))) {
    const src = lire(f);
    const g = src.indexOf("requireAdminPage()");
    const s = src.indexOf("supabaseService()");
    assert.ok(g > 0 && s > g, f);
  }
});

await test("composants du navigateur : aucun import serveur (base, chiffrement, ecrans)", () => {
  for (const f of walk("app/admin/conformite/parcours/_components").filter((x) => x.endsWith(".tsx"))) {
    const src = lire(f);
    // Imports de valeurs seulement : un « import type » disparait a la compilation.
    const valeurs = [...src.matchAll(/^import (?!type )[^;]*?from "([^"]+)";/gm)].map((m) => m[1]);
    for (const x of ["lib/conformite/parcours/serveur", "lib/conformite/ecrans/dossier", "chiffrement", "supabase", "lib/crm/contacts", "lib/conformite/journal"]) {
      assert.ok(!valeurs.some((v) => v.includes(x)), `${f} importe ${x}`);
    }
    assert.ok(!/\bfetch\(/.test(src), `${f} : fetch`);
  }
});

await test("ancien ecran du dossier : seul ajout, le bouton « Parcours en questions »", () => {
  const src = lire("app/admin/conformite/dossiers/_components/DossierView.tsx");
  assert.ok(/href=\{`\/admin\/conformite\/dossiers\/\$\{dos\.reference\}\/parcours`\}>\s*\{t\("parcours_bouton"\)\}/.test(src));
});

// ---------------------------------------------------------------------------
// 9. Passe du 24 dec. 2026 : pays de la piece, fiche KYC au vert, risque manuel, dates
// ---------------------------------------------------------------------------
await test("pays de la piece : juste apres la piece, personne seulement, sans « pas encore »", () => {
  assert.equal(CODES_QUESTIONS[CODES_QUESTIONS.indexOf("piece") + 1], "pays_piece");
  assert.ok(applicable("pays_piece", instant()));
  assert.ok(!applicable("pays_piece", instant({ societe: true })));
  assert.ok(!attentePossible("pays_piece"));
  assert.ok(!(CODES_ATTENTE as readonly string[]).includes("pays_piece"), "absent de la contrainte kyc_parcours_attentes_question");
  assert.equal(etatQuestion("pays_piece", acquereurComplet()), "faite");
  assert.notEqual(etatQuestion("pays_piece", instant()), "faite");
});

await test("pays de la piece : mise en attente refusee avant toute lecture ou ecriture", async () => {
  const b = fausseBase();
  assert.deepEqual(await mettreEnAttente(b.svc, "a", { dossierId: DOSSIER_ID, question: "pays_piece" }), { ok: false, erreur: "attente_impossible" });
  assert.equal(b.log.length, 0);
});

await test("pays de la piece : ecrit sur la fiche contact (liste de la fiche KYC), journal avant, aucune copie au dossier", async () => {
  const b = fausseBase({}, { contact: ficheFictive(PIECE_FICTIVE) });
  assert.deepEqual(await repondre(b.svc, "a", { dossierId: DOSSIER_ID, question: "pays_piece", valeur: "FR" }), { ok: true });
  assert.equal(ficheEcrite(b).piece_pays, "FR");
  assert.equal(ficheEcrite(b).piece_numero, "EX000001", "le reste de la fiche est garde");
  assert.equal(copieDossier(b), null);
  assert.equal(b.log[0].table, "journal_acces_conformite");
  assert.equal(String((b.log[0].valeur as Ligne).detail), "parcours:pays_piece=renseigne");
  for (const v of ["XX", "France", "", "fr "]) {
    const k = fausseBase({}, { contact: ficheFictive(PIECE_FICTIVE) });
    assert.deepEqual(await repondre(k.svc, "a", { dossierId: DOSSIER_ID, question: "pays_piece", valeur: v }), { ok: false, erreur: "saisie" }, v);
    assert.equal(k.ecritures().length, 0, v);
  }
  assert.ok(/estCodePays/.test(lire("lib/crm/fiche.ts")), "meme liste que la fiche KYC");
});

const ligneK = (cle: string, etat: "a_faire" | "fait" = "a_faire", actions: unknown[] = []) => ({ cle, etat, actions });
const etapesK = (client: unknown[], documents: unknown[] = [], decision: unknown[] = []) =>
  ([["client", client], ["controles", []], ["documents", documents], ["decision", decision]] as const).map(([etape, lignes]) => ({
    etape, sections: [{ lettre: "A", cle: "s", lignes, faits: 0, total: lignes.length }], aFaire: 0, bloquants: 0, faits: 0, total: 0,
  })) as unknown as EtapeVue[];

await test("fiche KYC : chaque point qui manque, avec la question ou l'ecran qui le regle ; l'etape decision ne compte pas", () => {
  const f = etatDeLaFiche(
    etapesK([ligneK("nom", "fait"), ligneK("piece"), ligneK("rcs")], [ligneK("questionnaire", "a_faire", [{ genre: "lien", href: "/admin/contacts/C-2026-0001/kyc/documents#q" }])], [ligneK("client_valide")]),
    { niveau_risque: "faible" }, acquereurComplet(), "C-2026-0001",
  );
  assert.equal(f.verte, false);
  assert.deepEqual(f.manques.map((m) => [m.cle, m.question, m.href]), [
    ["piece", "piece", null],
    ["rcs", null, "/admin/contacts/C-2026-0001/kyc/client"],
    ["questionnaire", null, "/admin/contacts/C-2026-0001/kyc/documents#q"],
  ]);
});

await test("fiche KYC : verte seulement sans aucun manque ET avec un niveau de risque", () => {
  const vert = etapesK([ligneK("nom", "fait")]);
  assert.equal(etatDeLaFiche(vert, { niveau_risque: "moyen" }, acquereurComplet(), "C-2026-0001").verte, true);
  assert.equal(etatDeLaFiche(vert, { niveau_risque: null }, acquereurComplet(), "C-2026-0001").verte, false);
});

await test("fiche KYC pas au vert : l'ecran de decision n'offre que le refus et liste les manques ; le recap ne propose pas de valider", () => {
  const q = lire("app/admin/conformite/parcours/_components/QuestionView.tsx");
  assert.ok(q.includes("const ficheRouge = !!fiche && !fiche.verte;"));
  assert.ok(q.includes('const choix = ficheRouge ? ["refuser"] : choixDe("decision");'), "seul le refus");
  assert.ok(q.includes("<ManquesFicheKyc"));
  const r = lire("app/admin/conformite/parcours/_components/RecapView.tsx");
  assert.ok(r.includes("ficheRouge") && r.includes("recap.voir_fiche"));
  const sv = lire("lib/conformite/parcours/serveur.ts");
  assert.ok(sv.includes("verifierAvantAcceptation"), "le serveur refuse aussi l'acceptation si la fiche n'est pas au vert");
  assert.ok(lire("lib/crm/kyc4.ts").includes("const toutVert = lignesBloquantes(avant, !!d).length === 0;"), "meme regle que la fiche KYC");
});

await test("risque : Moyen manuel, un Oui donne Eleve, puis 8 Non ramenent au Moyen manuel (jamais en dessous)", () => {
  const just = "Profil connu, operation coherente";
  const oui = { ...tousNon(), [COL[2]]: true };
  const c1 = calculRisque(oui, { niveau: "moyen", mode: "manuel", justification: just });
  assert.ok(c1.ecrire && c1.niveau === "eleve" && c1.mode === "auto");
  const c2 = calculRisque(tousNon(), { niveau: "eleve", mode: "auto", justification: c1.ecrire ? c1.justification : "" });
  assert.deepEqual(c2, { ecrire: true, niveau: "moyen", justification: just, mode: "manuel" });
  // Deux Oui successifs puis Non : toujours le Moyen d'origine.
  const c1b = calculRisque({ ...oui, [COL[5]]: true }, { niveau: "eleve", mode: "auto", justification: c1.ecrire ? c1.justification : "" });
  const c2b = calculRisque(tousNon(), { niveau: "eleve", mode: "auto", justification: c1b.ecrire ? c1b.justification : (c1.ecrire ? c1.justification : "") });
  assert.ok(c2b.ecrire && c2b.niveau === "moyen" && c2b.mode === "manuel");
  // Faible manuel : retour au Faible manuel. Sans choix a la main : Faible automatique.
  const f1 = calculRisque(oui, { niveau: "faible", mode: "manuel", justification: "Client connu de longue date" });
  const f2 = calculRisque(tousNon(), { niveau: "eleve", mode: "auto", justification: f1.ecrire ? f1.justification : "" });
  assert.ok(f2.ecrire && f2.niveau === "faible" && f2.mode === "manuel");
  const a1 = calculRisque(oui, { niveau: "faible", mode: "auto", justification: "Calcul automatique" });
  const a2 = calculRisque(tousNon(), { niveau: "eleve", mode: "auto", justification: a1.ecrire ? a1.justification : "" });
  assert.ok(a2.ecrire && a2.niveau === "faible" && a2.mode === "auto");
  // Eleve choisi a la main : jamais abaisse.
  assert.deepEqual(calculRisque(tousNon(), { niveau: "eleve", mode: "manuel", justification: "Choix du responsable" }), { ecrire: false });
});

await test("risque (serveur) : Moyen manuel -> Oui -> 8 Non, chaque fois UNE ecriture du dossier, journal avant, meme trace", async () => {
  const just = "Profil connu, operation coherente";
  const b1 = fausseBase({ niveau_risque: "moyen", niveau_risque_mode: "manuel", justification_risque: just });
  assert.deepEqual(await enregistrerSignaux(b1.svc, "a", { dossierId: DOSSIER_ID, signaux: { [COL[4]]: true } }), { ok: true });
  const majs1 = b1.log.filter((x) => x.table === "kyc_dossiers");
  assert.equal(majs1.length, 1);
  const v1 = majs1[0].valeur as Ligne;
  assert.equal(v1.niveau_risque, "eleve");
  assert.equal(v1.niveau_risque_mode, "auto");
  // Audit A16 : la justification est chiffree en base, jamais en clair.
  const enClair = (v: Ligne) => String((ouvrir("kyc_dossiers", v) as Ligne).justification_risque);
  assert.ok(String(v1.justification_risque).startsWith("f1:"), "justification en clair");
  assert.ok(enClair(v1).includes(just), "le choix a la main est garde");
  assert.equal(b1.log[0].table, "journal_acces_conformite");
  assert.ok(String((b1.log[0].valeur as Ligne).detail).includes("risque_auto:eleve"));
  const b2 = fausseBase({ ...Object.fromEntries(COL.map((c) => [c, c === COL[4]])), niveau_risque: "eleve", niveau_risque_mode: "auto", justification_risque: v1.justification_risque });
  assert.deepEqual(await enregistrerSignaux(b2.svc, "a", { dossierId: DOSSIER_ID, signaux: tousNon() }), { ok: true });
  const majs2 = b2.log.filter((x) => x.table === "kyc_dossiers");
  assert.equal(majs2.length, 1);
  const v2 = majs2[0].valeur as Ligne;
  assert.ok(String(v2.justification_risque).startsWith("f1:"), "justification en clair");
  assert.deepEqual([v2.niveau_risque, v2.niveau_risque_mode, enClair(v2)], ["moyen", "manuel", just]);
  assert.equal(b2.log[0].table, "journal_acces_conformite");
  assert.ok(String((b2.log[0].valeur as Ligne).detail).includes("risque_auto:moyen"));
  assert.ok(!String((b2.log[0].valeur as Ligne).detail).includes(just), "pas de justification au journal");
});

await test("dates : 31, 30 fevrier et 29 fevrier d'une annee non bissextile refuses ; 29/02/2028 accepte", () => {
  for (const d of ["2026-02-31", "2026-02-30", "2026-02-29", "2027-04-31", "2026-13-01", "2026-00-10", "2026-01-00"]) assert.ok(!dateExiste(d), d);
  for (const d of ["2028-02-29", "2026-02-28", "2026-12-31", "2000-02-29"]) assert.ok(dateExiste(d), d);
  assert.ok(!dateExiste("2100-02-29"), "2100 n'est pas bissextile");
});

await test("dates : le parcours refuse une expiration impossible, rien n'est ecrit", async () => {
  for (const d of ["2026-02-31", "2026-02-30", "2027-02-29"]) {
    const b = fausseBase({}, { contact: ficheFictive(PIECE_FICTIVE) });
    assert.deepEqual(await repondre(b.svc, "a", { dossierId: DOSSIER_ID, question: "expiration", valeur: d }), { ok: false, erreur: "date" }, d);
    assert.equal(b.log.length, 0, d);
  }
  const b = fausseBase({}, { contact: ficheFictive(PIECE_FICTIVE) });
  assert.deepEqual(await repondre(b.svc, "a", { dossierId: DOSSIER_ID, question: "expiration", valeur: "2028-02-29" }), { ok: true });
});

await test("dates : l'ecran du dossier de conformite refuse aussi une expiration impossible, rien n'est lu ni ecrit", async () => {
  for (const d of ["2026-02-31", "2026-02-30", "2027-02-29"]) {
    const b = fausseBase();
    assert.deepEqual(await modifierPieceIdentite(b.svc, "a", { dossierId: DOSSIER_ID, type: "passeport", numero: "EX000005", expiration: d }), { ok: false, erreur: "date_impossible" }, d);
    assert.equal(b.log.length, 0, d);
  }
  assert.ok(lire("app/admin/conformite/dossiers/_components/DossierFormulaires.tsx").includes('"date_impossible"'));
});

await test("dates : l'ancienne fiche KYC refuse une expiration impossible avec son propre message", () => {
  for (const d of ["2026-02-31", "2026-02-30", "2027-02-29"]) assert.equal(validerFiche({ piece_expiration: d }), "piece_expiration", d);
  assert.notEqual(validerFiche({ piece_expiration: "2028-02-29" }), "piece_expiration");
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    assert.ok(String(m.admin_contact_complet.erreurs.piece_expiration).length > 20, l);
    assert.ok(/31/.test(m.admin_parcours.erreurs.date), l);
  }
  assert.ok(lire("app/admin/contacts/_components/ContactForm.tsx").includes("tc.has(`erreurs.${r.erreur}`) ? tc(`erreurs.${r.erreur}`)"), "la fiche affiche le message de ce code");
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
