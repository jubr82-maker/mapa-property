// Fiche client KYC en 4 etapes (15 dec. 2026) : tests. Sans reseau :
// instantanes inventes (references C-2026-..., aucune donnee reelle),
// fausse base en memoire (test-helpers/fake-supabase.ts), faux Next.
// Cas : acquereur, vendeur, locataire sous et au-dessus de 10 000 EUR,
// societe avec 2 beneficiaires dont un sans piece, personne exposee
// trouvee, pays a haut risque ; plus textes, liens, regles et SQL 58.
// Lancement : env -i PATH="$PATH" HOME="$HOME" TMPDIR="$TMPDIR" TESTS_SANS_RESEAU=1 node --import tsx scripts/test-fiche-kyc4.mts
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");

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
const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
const walk = (dir: string): string[] =>
  !existsSync(join(racine, dir)) ? [] : statSync(join(racine, dir)).isFile() ? [dir] : readdirSync(join(racine, dir)).flatMap((e) => walk(join(dir, e)));
const charger = <T,>(f: string) => import(pathToFileURL(join(racine, f)).href) as Promise<T>;

type Ligne = Record<string, unknown>;
const db = installFakeSupabase({
  crm_contacts: [],
  crm_historique: [],
  crm_controles: [],
  crm_controles_manuels: [],
  crm_parties: [],
  kyc_dossiers: [],
  crm_doublons_ecartes: [],
  conformite_documents_signes: [],
  conformite_reglages: [],
  sanctions_listes: [],
  crm_sanctions_revues: [],
  journal_acces_conformite: [],
  security_journal: [],
  properties: [],
});
let numero = 300;
let sql58 = true;
const fetchBase = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const methode = (init?.method ?? "GET").toUpperCase();
  // SQL 58 absent : la colonne kyc_refus_motif n'existe pas.
  if (!sql58 && /kyc_refus_motif|motif_refus/.test(decodeURIComponent(url.search + String(init?.body ?? "")))) {
    return new Response(JSON.stringify({ code: "42703", message: "colonne absente" }), { status: 400, headers: { "content-type": "application/json" } });
  }
  if (methode === "POST" && init?.body && /\/rest\/v1\/(crm_contacts|crm_controles|crm_historique)$/.test(url.pathname)) {
    const table = url.pathname.split("/").pop();
    const ajout = (r: Ligne): Ligne =>
      table === "crm_contacts"
        ? { id: randomUUID(), reference: `C-2026-${String(++numero).padStart(4, "0")}`, cree_le: new Date().toISOString(), modifie_le: new Date().toISOString(), roles: [], types_bien: [], communes: [], options_bien: [], fusionne_dans: null, consentement_offres: null, ...r }
        : { id: randomUUID(), le: new Date().toISOString(), ...r };
    const corps = JSON.parse(String(init.body));
    init = { ...init, body: JSON.stringify(Array.isArray(corps) ? corps.map(ajout) : ajout(corps)) };
  }
  return fetchBase(input, init);
}) as typeof fetch;
as("admin");

const K = await charger<typeof import("../lib/crm/kyc4")>("lib/crm/kyc4.ts");
const L = await charger<typeof import("../lib/crm/kyc4-listes")>("lib/crm/kyc4-listes.ts");
type Instant = import("../lib/crm/kyc4").InstantKyc;
type Dossier = import("../lib/crm/kyc4").DossierInstant;
type Fiche = import("../lib/crm/kyc4-listes").FicheKyc;

// ---------------------------------------------------------------------------
// Instantanes inventes
// ---------------------------------------------------------------------------

const OK = (code: string, raison = "aucune") => ({ code, etat: "ok", raison }) as const;
const CONTROLE_VERT = { fait_le: "2026-12-14T09:00:00.000Z", lignes: [OK("sanctions_ue"), OK("sanctions_onu"), OK("sanctions_lu", "couvert_ue_onu"), OK("pays_risque", "aucun"), OK("ppe", "non"), OK("piece", "valide"), OK("presse", "rien_trouve"), OK("fiche", "complete")] } as Instant["controle"];

const base = (o: Partial<Instant> = {}): Instant => ({
  reference: "C-2026-0001",
  societe: false,
  roles: ["acheteur"],
  aujourdhui: "2026-12-15",
  maintenantIso: "2026-12-15T10:00:00.000Z",
  manquants: [],
  fiche: { piece_type: "passeport", piece_numero: "EXEMPLE0001", piece_pays: "LU", piece_expiration: "2030-01-01", origine_fonds: "epargne", mode_paiement: "virement_compte_client", ppe_reponse: "non" },
  loyerRecherche: null,
  controle: CONTROLE_VERT,
  manuels: { presse: { resultat: "rien_trouve", le: "2026-12-14T09:00:00.000Z" }, vigilance_pays: false, vigilance_ppe: false, rbe: null },
  rbe_depose_le: null,
  valide_le: null,
  liees: [],
  affaire: { reference: "A-2026-0001", type_affaire: "vente", prix: 500000, statut: "en_cours" },
  dossier: null,
  pack_envoye_le: "2026-12-01T09:00:00.000Z",
  signatures: { nomination: "2026-11-01", politique: "2026-11-01", evaluation: "2026-11-01" },
  sql58: true,
  liens: { lbr: "https://www.lbr.lu", rbe: "https://www.lbr.lu" },
  ...o,
});

const SIGNAUX_NON = Object.fromEntries(["signal_ppe", "signal_pays_haut_risque", "signal_information_defavorable", "signal_montage_complexe", "signal_jamais_rencontre", "signal_paiement_tiers", "signal_prix_anormal", "signal_financement_incoherent"].map((c) => [c, false])) as Dossier["signaux"];
const dossier = (o: Partial<Dossier> = {}): Dossier => ({
  id: randomUUID(),
  reference: "KYC-2026-0001",
  role: "acquereur",
  avec_pret: false,
  etats: { A: "a_faire", B: "a_faire", C: "a_faire", D: "a_faire", E: "a_faire", F: "a_faire", G: "a_faire", H: "a_faire" },
  mode_rencontre: "en_personne",
  objet: "residence",
  piece_vue_original_le: "2026-12-10",
  ppe_reponse: "non",
  ppe_controle_fait: true,
  signaux: SIGNAUX_NON,
  niveau_risque: "faible",
  vr: { origine: false, justificatifs: false, raison: false, accord: false, suivi: false },
  decision: null,
  valide_le: null,
  prochaine_revue: null,
  fin_conservation: null,
  compte_au_nom: true,
  pieces: { piece_identite: "recue", justificatif_domicile: "recue", questionnaire_client: "recue", preuve_fonds_propres: "recue" },
  documents: [
    { cle: "pieces", envoye_le: "2026-12-01T09:00:00.000Z", recue_le: null },
    { cle: "questionnaire", envoye_le: "2026-12-01T09:00:00.000Z", recue_le: "2026-12-05" },
    { cle: "notice", envoye_le: "2026-12-01T09:00:00.000Z", recue_le: "2026-12-05" },
  ],
  motif_refus: null,
  ...o,
});

const etape = (f: Fiche, e: string) => f.etapes.find((x) => x.etape === e)!;
const section = (f: Fiche, e: string, s: string) => etape(f, e).sections.find((x) => x.cle === s) ?? null;
const ligne = (f: Fiche, e: string, s: string, l: string) => section(f, e, s)?.lignes.find((x) => x.cle === l) ?? null;

// ---------------------------------------------------------------------------
// Cas du chantier
// ---------------------------------------------------------------------------

await test("acquereur tout au vert : 4 etapes, sections A, B, C..., « Accepter » propose, dossier rempli d'apres la fiche", () => {
  const f = K.construireFicheKyc(base({ dossier: dossier() }));
  assert.deepEqual(f.etapes.map((e) => e.etape), ["client", "controles", "documents", "decision"]);
  assert.deepEqual(etape(f, "client").sections.map((s) => `${s.lettre}:${s.cle}`), ["A:identite", "B:piece", "C:mandataire", "D:operation", "E:argent"]);
  for (const e of ["client", "controles", "documents"]) assert.equal(etape(f, e).aFaire, 0, `${e} : ${JSON.stringify(etape(f, e).sections.flatMap((s) => s.lignes).filter((l) => !L.estVert(l.etat)))}`);
  assert.ok(f.decisionPossible);
  const dec = ligne(f, "decision", "decision", "decision")!;
  assert.equal(dec.etat, "a_faire");
  assert.deepEqual(dec.actions.map((a) => a.cle), ["accepter", "refuser"]);
  // Lignes remplies toutes seules : « Auto ».
  assert.equal(ligne(f, "controles", "filtrage", "sanctions_ue")!.etat, "auto");
  assert.equal(ligne(f, "client", "operation", "affaire")!.etat, "auto");
  const etats = K.etatsDossierDepuisFiche(f);
  assert.deepEqual(etats, { A: "fait", B: "fait", C: "sans_objet", D: "fait", E: "fait", F: "fait", G: "sans_objet" });
  // Compteurs « 3 SUR 4 » : la section C (mandataire) n'a que du « Sans objet ».
  assert.equal(section(f, "client", "mandataire")!.total, 0);
  assert.equal(section(f, "client", "identite")!.faits, 6);
});

await test("acquereur incomplet : champs manquants a faire avec un lien direct vers le champ, « Accepter » absent", () => {
  const f = K.construireFicheKyc(base({ manquants: ["date_naissance", "nationalites", "banque"], fiche: { ...base().fiche, mode_paiement: null }, dossier: null }));
  const d = ligne(f, "client", "identite", "date_naissance")!;
  assert.equal(d.etat, "a_faire");
  assert.equal((d.actions[0] as { href: string }).href, "/admin/contacts/C-2026-0001/modifier#champ-date-naissance");
  assert.equal((ligne(f, "client", "argent", "mode_paiement")!.actions[0] as { href: string }).href, "/admin/contacts/C-2026-0001/modifier#champ-mode-paiement");
  assert.equal(ligne(f, "client", "piece", "rencontre")!.etat, "en_attente", "sans dossier : en attente");
  assert.ok(!f.decisionPossible);
  assert.ok(!ligne(f, "decision", "decision", "decision")!.actions.some((a) => a.cle === "accepter"));
  assert.equal(K.premiereEtapeAFaire(f), "client");
});

await test("vendeur : pas de financement (mode de paiement, origine des fonds « Sans objet »), compte qui recoit le prix", () => {
  const f = K.construireFicheKyc(base({ roles: ["vendeur"], dossier: dossier({ role: "vendeur", pieces: { piece_identite: "recue" } }) }));
  assert.equal(ligne(f, "client", "argent", "mode_paiement")!.etat, "sans_objet");
  assert.equal(ligne(f, "client", "argent", "mode_paiement")!.detail?.code, "vendeur");
  assert.ok(ligne(f, "client", "argent", "compte_recoit"));
  assert.ok(!ligne(f, "client", "argent", "banque"), "pas de banque de financement");
  assert.equal(ligne(f, "controles", "origine", "origine_fonds")!.etat, "sans_objet");
  assert.ok(!ligne(f, "controles", "origine", "justificatifs"));
  assert.equal(K.etatsDossierDepuisFiche(f).E, "sans_objet");
});

await test("vendeur qui achete aussi, sans dossier : l'origine des fonds reste demandee (role qui paie d'abord)", () => {
  const f = K.construireFicheKyc(base({ roles: ["vendeur", "acheteur"], affaire: null, dossier: null }));
  assert.notEqual(ligne(f, "controles", "origine", "origine_fonds")!.etat, "sans_objet");
  assert.notEqual(ligne(f, "client", "argent", "mode_paiement")!.etat, "sans_objet");
});

await test("locataire sous 10 000 EUR par mois : pas d'origine des fonds", () => {
  const f = K.construireFicheKyc(base({ roles: ["locataire"], affaire: null, loyerRecherche: 3000, dossier: null }));
  assert.equal(ligne(f, "controles", "origine", "origine_fonds")!.etat, "sans_objet");
  assert.equal(ligne(f, "controles", "origine", "origine_fonds")!.detail?.code, "loyer_inferieur");
  assert.equal(ligne(f, "client", "argent", "mode_paiement")!.etat, "sans_objet");
  const avecAffaire = K.construireFicheKyc(base({ roles: ["locataire"], affaire: { reference: "A-2026-0002", type_affaire: "location_inferieure", prix: 2500, statut: "en_cours" } }));
  assert.equal(ligne(avecAffaire, "controles", "origine", "origine_fonds")!.etat, "sans_objet");
});

await test("locataire au-dessus de 10 000 EUR par mois : origine des fonds demandee", () => {
  const f = K.construireFicheKyc(base({ roles: ["locataire"], affaire: { reference: "A-2026-0003", type_affaire: "location_10000_plus", prix: 12000, statut: "en_cours" }, fiche: { ...base().fiche, origine_fonds: null }, manquants: ["origine_fonds"] }));
  const o = ligne(f, "controles", "origine", "origine_fonds")!;
  assert.equal(o.etat, "a_faire");
  assert.equal((o.actions[0] as { href: string }).href, "/admin/contacts/C-2026-0001/modifier#champ-origine-fonds");
  const sansAffaire = K.construireFicheKyc(base({ roles: ["locataire"], affaire: null, loyerRecherche: 15000 }));
  assert.notEqual(ligne(sansAffaire, "controles", "origine", "origine_fonds")!.etat, "sans_objet");
});

await test("societe avec 2 beneficiaires dont un sans piece : une ligne par beneficiaire, comparaison au registre, ecart a signaler au LBR sous 30 jours", () => {
  const liees = [
    { reference: "C-2026-0011", representant: true, beneficiaire: true, pourcentage: 60, vert: true, piece_manquante: false },
    { reference: "C-2026-0012", representant: false, beneficiaire: true, pourcentage: 40, vert: false, piece_manquante: true },
  ];
  const s = base({ societe: true, roles: ["acheteur"], liees, rbe_depose_le: "2026-12-10T09:00:00.000Z" });
  const f = K.construireFicheKyc(s);
  assert.deepEqual(etape(f, "client").sections.map((x) => x.cle), ["societe", "representants", "beneficiaires", "operation", "argent"]);
  const bes = section(f, "client", "beneficiaires")!.lignes.filter((l) => l.cle === "beneficiaire");
  assert.equal(bes.length, 2);
  assert.equal(bes[0].etat, "fait");
  assert.equal(bes[1].etat, "a_faire");
  assert.equal(bes[1].detail?.code, "piece_manquante");
  assert.equal((bes[1].actions[0] as { href: string }).href, "/admin/contacts/C-2026-0012/kyc/client");
  assert.ok(ligne(f, "client", "societe", "rcs")!.actions.some((a) => a.genre === "externe" && a.cle === "ouvrir_lbr"));
  const cmp = ligne(f, "client", "beneficiaires", "comparaison_rbe")!;
  assert.equal(cmp.etat, "a_faire");
  assert.deepEqual(cmp.actions.filter((a) => a.genre === "action").map((a) => (a as { code: string }).code), ["rbe_identique", "rbe_different"]);
  const diff = K.construireFicheKyc({ ...s, manuels: { ...s.manuels, rbe: { resultat: "a_signaler", le: "2026-12-12T09:00:00.000Z" } } });
  const l = ligne(diff, "client", "beneficiaires", "comparaison_rbe")!;
  assert.equal(l.etat, "bloquant");
  assert.equal(l.detail?.code, "signaler_lbr");
  assert.equal(l.detail?.date, "2027-01-11", "30 jours apres la constatation");
  assert.equal(ligne(f, "controles", "ppe", "ppe")!.etat, "sans_objet");
  assert.ok(ligne(f, "client", "argent", "comptes_annuels"));
  const sans58 = K.construireFicheKyc({ ...s, sql58: false });
  assert.equal(ligne(sans58, "client", "beneficiaires", "comparaison_rbe")!.detail?.code, "sql58");
  assert.ok(!f.decisionPossible);
});

await test("personne exposee trouvee : un seul controle (fiche et dossier reunis), recherche Google, « Ajouter le PDF », vigilance renforcee", () => {
  const s = base({ fiche: { ...base().fiche, ppe_reponse: "oui_lui_meme" }, dossier: dossier({ ppe_reponse: "non", ppe_controle_fait: false }) });
  const f = K.construireFicheKyc(s);
  const p = section(f, "controles", "ppe")!.lignes;
  assert.equal(p.length, 1, "une seule ligne");
  assert.equal(p[0].etat, "a_faire");
  assert.equal(p[0].detail?.code, "oui_preuve", "le « oui » de la fiche l'emporte sur le « non » du dossier");
  assert.equal(p[0].detail?.valeur, "fiche_et_dossier");
  assert.ok(p[0].actions.some((a) => a.genre === "recherche" && a.quoi === "ppe"));
  assert.ok(p[0].actions.some((a) => a.genre === "lien" && a.href === "/admin/conformite/dossiers/KYC-2026-0001#kyc-D"));
  assert.notEqual(ligne(f, "controles", "vigilance", "vigilance")!.etat, "sans_objet");
  const fait = K.construireFicheKyc({ ...s, dossier: dossier({ ppe_controle_fait: true }), manuels: { ...s.manuels, vigilance_ppe: true } });
  assert.equal(ligne(fait, "controles", "ppe", "ppe")!.etat, "fait");
});

await test("pays a haut risque : vigilance a faire (action « Vigilance renforcee faite »), appel a l'action du GAFI bloquant", () => {
  const vig = { ...CONTROLE_VERT!, lignes: CONTROLE_VERT!.lignes.map((l) => (l.code === "pays_risque" ? { ...l, etat: "a_faire" as const, raison: "vigilance" } : l)) };
  const f = K.construireFicheKyc(base({ controle: vig }));
  const p = ligne(f, "controles", "filtrage", "pays_risque")!;
  assert.equal(p.etat, "a_faire");
  assert.ok(p.actions.some((a) => a.genre === "action" && a.code === "vigilance_pays_fait"));
  assert.notEqual(ligne(f, "controles", "vigilance", "vigilance")!.etat, "sans_objet");
  const gafi = { ...CONTROLE_VERT!, lignes: CONTROLE_VERT!.lignes.map((l) => (l.code === "pays_risque" ? { ...l, etat: "bloquant" as const, raison: "appel_action" } : l)) };
  const g = K.construireFicheKyc(base({ controle: gafi, dossier: dossier() }));
  assert.equal(ligne(g, "controles", "filtrage", "pays_risque")!.etat, "bloquant");
  assert.equal(etape(g, "controles").bloquants, 1);
  assert.ok(!g.decisionPossible);
  assert.equal(ligne(g, "decision", "resume", "resume_controles")!.etat, "bloquant");
});

await test("piece : alerte 60 jours avant l'expiration, expiree bloquante ; rencontre a distance : copie certifiee", () => {
  const bientot = K.construireFicheKyc(base({ fiche: { ...base().fiche, piece_expiration: "2027-01-20" } }));
  assert.equal(ligne(bientot, "client", "piece", "piece")!.etat, "en_attente");
  const expiree = K.construireFicheKyc(base({ fiche: { ...base().fiche, piece_expiration: "2026-12-01" } }));
  assert.equal(ligne(expiree, "client", "piece", "piece")!.etat, "bloquant");
  const distance = K.construireFicheKyc(base({ dossier: dossier({ mode_rencontre: "a_distance", pieces: { piece_identite: "manque" } }) }));
  assert.equal(ligne(distance, "client", "piece", "copie_certifiee")!.etat, "a_faire");
  assert.equal(ligne(distance, "client", "piece", "original_vu")!.etat, "sans_objet");
});

await test("documents : pack choisi par role, relance apres 7 jours, pieces avec « Ajouter », conservation 5 ans", () => {
  const f = K.construireFicheKyc(base({ pack_envoye_le: null, dossier: dossier({ documents: [{ cle: "questionnaire", envoye_le: "2026-12-01T09:00:00.000Z", recue_le: null }, { cle: "notice", envoye_le: "2026-12-12T09:00:00.000Z", recue_le: null }], pieces: { piece_identite: "manque" }, fin_conservation: "2032-01-01" }) }));
  const pack = ligne(f, "documents", "pack", "pack")!;
  assert.equal(pack.etat, "a_faire");
  assert.equal(pack.detail?.valeur, "acquereur");
  assert.equal((pack.actions[0] as { href: string }).href, "/admin/contacts/C-2026-0001#pack");
  assert.equal(ligne(f, "documents", "retours", "questionnaire")!.detail?.code, "relancer");
  assert.equal(ligne(f, "documents", "retours", "notice")!.etat, "en_attente");
  const piece = ligne(f, "documents", "pieces", "piece_recue")!;
  assert.equal(piece.etat, "a_faire");
  assert.equal(piece.actions[0].cle, "ajouter");
  assert.equal(ligne(f, "documents", "conservation", "conservation")!.etat, "auto");
});

await test("decision : refus avec motif (liste fermee), consigne sanctions@fi.etat.lu, alerte interne et goAML", () => {
  assert.deepEqual([...L.MOTIFS_REFUS], ["sanctions_confirmee", "identite_non_verifiee", "origine_fonds_non_justifiee", "documents_non_fournis", "pays_appel_action", "soupcon"]);
  const f = K.construireFicheKyc(base({ dossier: dossier({ decision: "refuser", motif_refus: "sanctions_confirmee", valide_le: "2026-12-15T09:00:00.000Z" }) }));
  const d = ligne(f, "decision", "decision", "decision")!;
  assert.equal(d.etat, "bloquant");
  assert.ok(d.actions.some((a) => a.genre === "externe" && a.href.startsWith("mailto:sanctions@fi.etat.lu?subject=")));
  const doute = ligne(f, "decision", "doute", "doute")!;
  assert.ok(doute.actions.some((a) => a.genre === "lien" && a.href === "/admin/conformite/alertes/nouvelle?dossier=KYC-2026-0001"));
  assert.ok(doute.actions.some((a) => a.genre === "externe" && a.cle === "goaml"));
  const sig = K.construireFicheKyc(base({ signatures: {} }));
  assert.ok(ligne(sig, "decision", "signatures", "signature_politique")!.actions.some((a) => a.genre === "signer"));
});

await test("rapport du jour : chaque dossier mene a l'etape exacte de la fiche", () => {
  assert.equal(L.lienRappelKyc("a_finir", "KYC-2026-0001 : D E H"), "/admin/conformite/dossiers/KYC-2026-0001/kyc?etape=controles");
  assert.equal(L.lienRappelKyc("a_finir", "KYC-2026-0001 : B"), "/admin/conformite/dossiers/KYC-2026-0001/kyc?etape=client");
  assert.equal(L.lienRappelKyc("a_finir", "KYC-2026-0001 : H"), "/admin/conformite/dossiers/KYC-2026-0001/kyc?etape=decision");
  assert.equal(L.lienRappelKyc("expirations", "KYC-2026-0001 : 01/01/2027"), "/admin/conformite/dossiers/KYC-2026-0001/kyc?etape=client");
  assert.equal(L.lienRappelKyc("revues", "KYC-2026-0001 : 01/01/2027"), "/admin/conformite/dossiers/KYC-2026-0001/kyc?etape=controles");
  assert.equal(L.lienRappelKyc("alertes_internes", "AL-2026-0001"), null);
  assert.match(lire("components/admin/rapport/RapportVue.tsx"), /lienRappelKyc/);
  assert.match(lire("app/admin/conformite/dossiers/[ref]/kyc/page.tsx"), /requireAdminPage\(\)/);
  assert.match(lire("app/admin/conformite/dossiers/_components/DossierView.tsx"), /\/kyc\/client/);
  assert.match(lire("app/admin/conformite/alertes/_components/FicheAlerteForm.tsx"), /\/kyc\/decision#section-doute/);
  assert.match(lire("app/admin/contacts/_components/FicheView.tsx"), /\/kyc`/);
});

// ---------------------------------------------------------------------------
// Textes et liens : tout ce que le moteur produit existe en fr, en, de
// ---------------------------------------------------------------------------

const VARIANTES: Fiche[] = [];
{
  const liees = [{ reference: "C-2026-0011", representant: true, beneficiaire: true, pourcentage: 50, vert: false, piece_manquante: true }];
  const essais: Instant[] = [
    base(), base({ dossier: dossier() }), base({ controle: null, manuels: { presse: null, vigilance_pays: false, vigilance_ppe: false, rbe: null }, pack_envoye_le: null, signatures: {}, affaire: null }),
    base({ roles: ["vendeur"], dossier: dossier({ role: "vendeur", compte_au_nom: false }) }), base({ roles: ["bailleur"] }), base({ roles: ["locataire"], affaire: null, loyerRecherche: 2000 }),
    base({ roles: [], manquants: ["nom_naissance", "prenoms", "date_naissance", "lieu_naissance", "nationalites", "adresse", "profession", "piece", "origine_fonds", "banque"], fiche: {} }),
    base({ societe: true, liees, manquants: ["forme_juridique", "rcs", "activite", "adresse"] }), base({ societe: true, liees: [], rbe_depose_le: "2026-12-01T00:00:00.000Z", manuels: { presse: null, vigilance_pays: false, vigilance_ppe: false, rbe: { resultat: "rien_trouve", le: "2026-12-02T00:00:00.000Z" } } }),
    base({ fiche: { ...base().fiche, ppe_reponse: null, mode_paiement: "especes" } }), base({ fiche: { ...base().fiche, ppe_reponse: "oui_famille" }, manuels: { presse: { resultat: "a_signaler", le: "2026-12-02T00:00:00.000Z" }, vigilance_pays: false, vigilance_ppe: true, rbe: null } }),
    base({ dossier: dossier({ niveau_risque: null, signaux: { ...SIGNAUX_NON, signal_ppe: null }, mode_rencontre: null, objet: null, piece_vue_original_le: null, prochaine_revue: "2026-01-01", decision: "suspendre", pieces: {} }) }),
    base({ dossier: dossier({ niveau_risque: "eleve", decision: "accepter", valide_le: "2026-12-15T00:00:00.000Z", prochaine_revue: "2027-06-15", etats: { A: "fait", B: "fait", C: "sans_objet", D: "fait", E: "fait", F: "fait", G: "fait", H: "fait" } }), valide_le: "2026-12-15T00:00:00.000Z" }),
    base({ dossier: dossier({ niveau_risque: "moyen", decision: "sous_conditions" }) }), base({ valide_le: "2026-12-15T00:00:00.000Z" }),
    base({ controle: { ...CONTROLE_VERT!, fait_le: "2026-10-01T00:00:00.000Z", lignes: [{ code: "sanctions_ue", etat: "a_faire", raison: "liste_absente" }, { code: "sanctions_onu", etat: "a_faire", raison: "date_manquante" }, { code: "sanctions_lu", etat: "bloquant", raison: "confirmee" }, { code: "pays_risque", etat: "a_faire", raison: "nationalite_manquante" }] } }),
    base({ dossier: dossier({ decision: "refuser", motif_refus: "soupcon" }) }),
  ];
  for (const e of essais) VARIANTES.push(K.construireFicheKyc(e));
}

await test("textes : chaque ligne, detail, action et section produits par le moteur existent en fr, en et de, sans tiret long ni « cliquez »", () => {
  const msgs = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(lire(`messages/${l}.json`)).admin_kyc]));
  const get = (o: unknown, cle: string) => cle.split(".").reduce<unknown>((x, k) => (x && typeof x === "object" ? (x as Record<string, unknown>)[k] : undefined), o);
  const cles = new Set<string>();
  for (const f of VARIANTES)
    for (const e of f.etapes) {
      cles.add(`etapes.${e.etape}`);
      for (const s of e.sections) {
        cles.add(`sections.${e.etape}.${s.cle}`);
        for (const l of s.lignes) {
          cles.add(`lignes.${l.cle}`);
          cles.add(`etats.${l.etat}`);
          if (l.detail) cles.add(`details.${l.detail.code}`);
          for (const a of l.actions) cles.add(`actions.${a.cle}`);
          if (l.detail?.valeur && ["non", "non_preuve", "oui_preuve", "oui_vigilance", "oui_vigilance_faite"].includes(l.detail.code)) cles.add(`sources_ppe.${l.detail.valeur}`);
        }
      }
    }
  for (const m of L.MOTIFS_REFUS) cles.add(`motifs.${m}`).add(`consignes.${m}`);
  for (const a of L.ACTIONS_KYC) cles.add(`reussi.${a}`);
  for (const e of L.ETATS_KYC) cles.add(`etats.${e}`);
  // Cles ecrites en toutes lettres dans l'ecran.
  for (const m of lire("app/admin/contacts/_components/KycView.tsx").matchAll(/\bt\("([a-z_0-9.]+)"/g)) cles.add(m[1]);
  // Codes d'erreur renvoyes par les actions de l'ecran.
  for (const f of ["lib/crm/kyc4-serveur.ts", "app/admin/contacts/[ref]/kyc/actions.ts"]) for (const m of lire(f).matchAll(/erreur: "([a-z_0-9]+)"/g)) cles.add(`erreurs.${m[1]}`);
  assert.ok(cles.size > 200, String(cles.size));
  for (const l of ["fr", "en", "de"]) {
    const manque = [...cles].filter((k) => typeof get(msgs[l], k) !== "string");
    assert.deepEqual(manque, [], l);
    const s = JSON.stringify(msgs[l]);
    assert.ok(!/[–—]/.test(s), `tiret dans ${l}`);
    assert.ok(!/cliqu|click|klick/i.test(s), `« cliquez » dans ${l}`);
  }
  const fr = JSON.parse(lire("messages/fr.json"));
  for (const m of ["virement_compte_client", "pret_bancaire", "virement_tiers", "pret_particulier", "especes", "crypto_actifs"]) assert.ok(fr.admin_contact_complet.listes.modes_paiement[m], m);
});

await test("liens : chaque lien interne mene a un endroit qui existe (champ, partie du dossier, ancre de la fiche, etape)", () => {
  const form = lire("app/admin/contacts/_components/ContactForm.tsx");
  const fiche = lire("app/admin/contacts/_components/ControlesPanel.tsx") + lire("app/admin/contacts/_components/FicheView.tsx");
  const hrefs = new Set<string>();
  for (const f of VARIANTES) for (const l of f.etapes.flatMap((e) => e.sections.flatMap((s) => s.lignes))) for (const a of l.actions) if (a.genre === "lien") hrefs.add(a.href);
  assert.ok(hrefs.size > 10);
  for (const h of hrefs) {
    const [chemin, ancre] = h.split("#");
    if (/^\/admin\/contacts\/C-\d{4}-\d{4}\/modifier$/.test(chemin)) assert.ok(form.includes(`"${ancre}"`), `champ ${ancre} absent du formulaire`);
    else if (/^\/admin\/contacts\/C-\d{4}-\d{4}$/.test(chemin)) assert.ok(fiche.includes(`id="${ancre}"`), `ancre ${ancre} absente de la fiche`);
    else if (/^\/admin\/contacts\/C-\d{4}-\d{4}\/kyc\/(client|controles|documents|decision)$/.test(chemin)) assert.equal(ancre, undefined);
    else if (/^\/admin\/conformite\/dossiers\/KYC-\d{4}-\d{4}$/.test(chemin)) assert.ok(!ancre || /^kyc-[A-H]$/.test(ancre), h);
    else if (chemin === "/admin/conformite") assert.ok(["listes-sanctions", "registres"].includes(ancre), h);
    else assert.ok(/^\/admin\/(affaires\/nouvelle(\?contact=C-\d{4}-\d{4,})?|affaires\/A-\d{4}-\d{4}|conformite\/alertes\/nouvelle(\?(dossier|affaire)=[A-Z]+-\d{4}-\d{4})?)$/.test(h), `lien inattendu ${h}`);
  }
  // « Creer l'affaire » depuis la fiche : l'affaire s'ouvre deja reliee a ce contact.
  const creer = [...hrefs].filter((h) => h.startsWith("/admin/affaires/nouvelle"));
  assert.ok(creer.length && creer.every((h) => /^\/admin\/affaires\/nouvelle\?contact=C-\d{4}-\d{4,}$/.test(h)), "creer l'affaire relie au contact");
  const page = lire("app/admin/affaires/nouvelle/page.tsx");
  assert.ok(page.indexOf("await requireAdminPage()") < page.indexOf("supabaseService()"), "garde admin en tete");
  assert.match(page, /searchParams: Promise</, "parametres asynchrones (Next.js 16)");
  assert.match(lire("app/admin/affaires/actions.ts"), /ajouterPartie\(svc, \{ affaire_id: r\.valeur\.id, contact_id: contactId, role \}\)/, "contact ajoute comme partie a la creation");
  assert.match(lire("app/admin/conformite/_components/EspaceView.tsx"), /id="registres"/);
  assert.ok(existsSync(join(racine, "app/admin/affaires/nouvelle")) && existsSync(join(racine, "app/admin/affaires/[ref]")));
});

// ---------------------------------------------------------------------------
// Regles du chantier
// ---------------------------------------------------------------------------

const FICHIERS = ["lib/crm/kyc4.ts", "lib/crm/kyc4-listes.ts", "lib/crm/kyc4-serveur.ts", ...walk("app/admin/contacts/[ref]/kyc"), "app/admin/contacts/_components/KycView.tsx", "app/admin/conformite/dossiers/[ref]/kyc/page.tsx"];

await test("aucune donnee de client vers une IA : jamais lib/claude/client.ts ni lib/conformite/versia.ts", () => {
  for (const f of FICHIERS) {
    const s = lire(f).replace(/^\s*\/\/.*$/gm, "");
    assert.ok(!/lib\/claude\/client|conformite\/versia|@anthropic-ai|mistral/i.test(s), f);
  }
});

await test("garde administrateur en premier, pages et action", () => {
  const act = lire("app/admin/contacts/[ref]/kyc/actions.ts");
  assert.match(act, /^"use server";/);
  const corps = act.slice(act.indexOf("export async function kycAction"));
  assert.ok(corps.indexOf("requireAdmin()") > 0 && corps.indexOf("requireAdmin()") < corps.indexOf("supabaseService()"));
  for (const p of ["app/admin/contacts/[ref]/kyc/page.tsx", "app/admin/contacts/[ref]/kyc/[etape]/page.tsx"]) {
    const s = lire(p);
    assert.ok(s.indexOf("requireAdminPage()") > 0 && s.indexOf("requireAdminPage()") < s.indexOf("chargerFicheKyc("), p);
  }
});

await test("ecran : textes via next-intl, aucun code couleur, aucun tiret long, boutons de 44 px", () => {
  const v = lire("app/admin/contacts/_components/KycView.tsx");
  assert.ok(!/[–—]/.test(v));
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(v.replace(/#section-|#kyc-/g, "")), "code couleur dans l'ecran");
  const css = lire("app/admin/contacts/_components/contacts.css");
  const kq = css.slice(css.lastIndexOf("/*", css.indexOf("Fiche client KYC en 4 etapes"))).replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(kq), "code couleur dans le CSS");
  assert.match(kq, /\.kq-btn \{[^}]*min-height: 44px/);
  assert.match(kq, /\.kq-retour \{[^}]*min-height: 44px/);
  const theme = lire("app/admin/admin-theme.css");
  for (const [k, v2] of Object.entries({ "--kq-page": "#F1F1EF", "--kq-fait-fond": "#DDEFE3", "--kq-fait-texte": "#1E5A37", "--kq-afaire-fond": "#FCE3D6", "--kq-afaire-texte": "#9A3412", "--kq-attente-fond": "#ECECE8", "--kq-attente-texte": "#3A3A38", "--kq-sansobjet-fond": "#F4F4F1", "--kq-sansobjet-texte": "#5A5A57", "--kq-bloquant-fond": "#F9D6D6", "--kq-bloquant-texte": "#8F1D1D", "--kq-principal": "#1F221A", "--kq-contour": "#C9C9C4", "--kq-externe-fond": "#F3EDE4", "--kq-externe-texte": "#5E3B1C", "--kq-ok": "#2F7D4F", "--kq-probleme-contour": "#E8B39A" })) assert.ok(theme.includes(`${k}: ${v2};`), k);
  for (const r of kq.split("}").map((x) => x.trim()).filter((x) => x && !x.startsWith("@media") && !x.startsWith("/*"))) {
    const sel = r.split("{")[0].replace(/\/\*[\s\S]*?\*\//g, "").trim();
    if (sel && !sel.startsWith("@")) assert.ok(sel.split(",").every((x) => x.trim().startsWith("body[data-admin]")), sel);
  }
});

await test("SQL 58 : rejouable, rien efface, listes fermees, controle final en 7 lignes OK", () => {
  const sql = lire("supabase/sql/58_fiche_kyc_4_etapes.sql");
  const code = sql.replace(/^\s*--.*$/gm, "");
  assert.ok(!/\bDROP\s+(TABLE|COLUMN|SEQUENCE|DOMAIN|TYPE)\b/i.test(code));
  assert.ok(!/\bDELETE\s+FROM\b|\bTRUNCATE\b|\bUPDATE\s+public\./i.test(code));
  assert.ok(/ADD COLUMN IF NOT EXISTS motif_refus/.test(code) && /ADD COLUMN IF NOT EXISTS kyc_refus_motif/.test(code));
  for (const m of L.MOTIFS_REFUS) assert.ok((code.match(new RegExp(`'${m}'`, "g")) ?? []).length >= 2, m);
  const points = code.slice(code.indexOf("WITH points"));
  assert.equal((points.match(/SELECT \d+, '/g) ?? []).length, 7);
  assert.match(sql, /7 lignes OK attendues/);
  assert.match(code, /BEGIN;[\s\S]*COMMIT;/);
  assert.ok(lire("package.json").includes('"test:fiche-kyc4"'));
});

// ---------------------------------------------------------------------------
// Serveur sur la fausse base : journal d'abord, refus sans SQL 58, « Accepter » refuse si tout n'est pas vert
// ---------------------------------------------------------------------------

const C = await charger<typeof import("../lib/crm/contacts")>("lib/crm/contacts.ts");
const S = await charger<typeof import("../lib/crm/kyc4-serveur")>("lib/crm/kyc4-serveur.ts");
const A = await charger<typeof import("../app/admin/contacts/[ref]/kyc/actions")>("app/admin/contacts/[ref]/kyc/actions.ts");
const { supabaseService } = await charger<typeof import("../lib/supabase-service")>("lib/supabase-service.ts");

await test("serveur : ouverture journalisee (detail fiche_kyc), fiche construite, aucun nom dans le journal", async () => {
  const svc = supabaseService();
  const r = await C.enregistrerContact(svc, "admin@mapagroup.org", {
    type_contact: "personne_physique", nom: "Exemple 1", prenom: "Client", telephone: "+352 000 000 001", email: "exemple1@domaine-test.lu", adresse: null, langue: "fr", source: "autre",
    roles: ["acheteur"], communes: [], adresse4: { rue: "1, rue de l'Exemple", code_postal: "L-3450", ville: "Dudelange", pays: "LU" },
  } as Parameters<typeof C.enregistrerContact>[2]);
  assert.ok(r.ok, JSON.stringify(r));
  const ref = r.ok ? r.valeur.reference : "";
  const avant = db.tables.journal_acces_conformite.length;
  const k = await S.chargerFicheKyc(svc, "admin@mapagroup.org", ref);
  assert.ok(k.ok, JSON.stringify(k));
  const j = db.tables.journal_acces_conformite.slice(avant);
  assert.ok(j.some((x) => x.action === "ouverture" && x.detail === "fiche_kyc" && x.cible_reference === ref));
  assert.ok(!JSON.stringify(j).includes("Exemple 1"));
  if (k.ok) {
    assert.equal(k.vue.fiche.etapes.length, 4);
    assert.equal(ligne(k.vue.fiche, "controles", "filtrage", "sanctions_ue")!.detail?.code, "jamais_lance");
    assert.ok(!k.vue.fiche.decisionPossible);
  }
  // « Accepter » refuse tant que tout n'est pas au vert ; refus impossible sans SQL 58.
  const acc = await A.kycAction({ reference: ref, code: "accepter", par: "julien_brebion" });
  assert.equal(acc.ok, false);
  sql58 = false;
  const ref2 = await A.kycAction({ reference: ref, code: "refuser", motif: "soupcon" });
  sql58 = true;
  assert.deepEqual(ref2, { ok: false, erreur: "sql58" });
  const mauvais = await A.kycAction({ reference: ref, code: "refuser", motif: "texte libre" });
  assert.deepEqual(mauvais, { ok: false, erreur: "motif" });
  const inconnu = await A.kycAction({ reference: ref, code: "supprimer" });
  assert.deepEqual(inconnu, { ok: false, erreur: "saisie" });
  // Client sans affaire : refus enregistre sur le contact (motif de la liste fermee et date).
  const ok = await A.kycAction({ reference: ref, code: "refuser", motif: "documents_non_fournis" });
  assert.deepEqual(ok, { ok: true });
  const ligneContact = db.tables.crm_contacts.find((x) => x.reference === ref)!;
  assert.equal(ligneContact.kyc_refus_motif, "documents_non_fournis");
  const apres = await S.chargerFicheKyc(svc, "admin@mapagroup.org", ref);
  assert.ok(apres.ok && ligne(apres.vue.fiche, "decision", "decision", "decision")!.detail?.code === "refuse");
  as("stranger");
  const refuse = await A.kycAction({ reference: ref, code: "lancer_controles" });
  as("admin");
  assert.deepEqual(refuse, { ok: false, erreur: "interdit" });
});

await test("serveur : fiche piege jamais ouverte", async () => {
  const k = await S.chargerFicheKyc(supabaseService(), "admin@mapagroup.org", "C-1999-9999");
  assert.deepEqual(k, { ok: false, erreur: "introuvable" });
});

await test("aucun appel reseau", () => {
  assert.deepEqual(db.externalCalls, []);
});

console.log(`\n${reussis} reussis, ${echecs} echecs`);
process.exit(echecs ? 1 : 0);
