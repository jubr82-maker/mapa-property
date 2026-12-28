// Chantier 2B (dec. 2026) : tests de l'espace conformite (maquette 7), des
// registres manuels, des reglages et du journal des acces. Sans reseau.
//  - garde administrateur en tete de chaque action et de chaque page ;
//  - « Verifier un nom » : aucun fetch, aucun journal, aucun log du nom ;
//  - les 9 points de preparation AED calcules sur des donnees de test ;
//  - les 11 liens officiels exacts de la maquette ;
//  - seuil hors bornes refuse, adresses e-mail jamais modifiees par le site ;
//  - valeurs hors liste refusees dans les registres, contraintes du SQL ;
//  - pas de tiret long ou moyen ni d'hexadecimal dans les fichiers d'ecran ;
//  - traductions presentes en fr, en et de (rendu des vues compris).
// Lancement : node --import tsx scripts/test-chantier2b-conformite.mts
import { strict as assert } from "node:assert";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  bilanAED, calculerPointsAED, DOCUMENTS_REFERENCE, echeances, etatsRegistres, etatVeille, LIENS_OFFICIELS, LISTES_REGISTRES,
  nomAVerifier, ONGLETS_REGISTRES, POINTS_AED, REGISTRES, SLUGS_REGISTRES, validerLigneRegistre, validerReglages,
  type DossierResume, type EntreePoints, type EtatListe,
} from "../lib/conformite/ecrans/espace";
import { rechercherNom } from "../lib/conformite/sanctions/recherche";
import { variantesNom } from "../lib/conformite/noms";

const require = createRequire(import.meta.url);
// Meme exemplaire de next-intl et du contexte du routeur que les vues (CommonJS par tsx).
const { NextIntlClientProvider } = require("next-intl") as typeof import("next-intl");
const { AppRouterContext } = require("next/dist/shared/lib/app-router-context.shared-runtime") as { AppRouterContext: React.Context<unknown> };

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

const walk = (dir: string, re = /\.(ts|tsx|css)$/): string[] =>
  !existsSync(dir) ? [] : readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? walk(p, re) : re.test(e) ? [p] : [];
  });
const lire = (f: string) => readFileSync(f, "utf8");

const ACTIONS = "app/admin/conformite/espace-actions.ts";
const PAGES = ["app/admin/conformite/page.tsx", "app/admin/conformite/registres/[registre]/page.tsx", "app/admin/conformite/reglages/page.tsx", "app/admin/conformite/journal/page.tsx"];
const MES_FICHIERS = [ACTIONS, ...PAGES, ...walk("app/admin/conformite/_components"), "lib/conformite/ecrans/espace.ts", "scripts/captures-2b/ecrans-conformite.tsx"];

/** Corps de chaque fonction exportee (jusqu'a la suivante). */
const fonctionsExportees = (src: string) => {
  const ms = [...src.matchAll(/export (?:default )?async function (\w+)\s*\(/g)];
  return ms.map((m, i) => ({ nom: m[1], corps: src.slice(m.index!, ms[i + 1]?.index ?? src.length) }));
};

// ---------------------------------------------------------------------------
// 1. Gardes
// ---------------------------------------------------------------------------

await test("actions : fichier « use server », garde requireAdmin() en tete de chaque action, avant toute lecture ou ecriture", () => {
  const src = lire(ACTIONS);
  assert.match(src.split("\n")[0], /^"use server";$/);
  const fs = fonctionsExportees(src);
  assert.deepEqual(fs.map((f) => f.nom).sort(), ["ajouterLigneRegistreAction", "enregistrerReglagesAction", "terminerLigneRegistreAction", "verifierNomAction"]);
  for (const f of fs) {
    assert.match(f.corps, /^export async function \w+\([^)]*\)[^{]*\{\s*const admin = await requireAdmin\(\);\s*if \(!admin\.ok\) return \{ ok: false, raison: "interdit" \};/, f.nom);
    const garde = f.corps.indexOf("requireAdmin()");
    for (const op of ["supabaseService()", ".from(", "journaliser(", "fetch(", "entreesActives("]) {
      const i = f.corps.indexOf(op);
      assert.ok(i < 0 || garde < i, `${f.nom} : ${op} avant la garde`);
    }
  }
});

await test("pages : garde requireAdminPage() en tete, dans la meme fonction que supabaseService()", () => {
  for (const p of PAGES) {
    const src = lire(p);
    const fs = fonctionsExportees(src);
    assert.equal(fs.length, 1, p);
    const c = fs[0].corps;
    assert.match(c, /\{\s*await requireAdminPage\(\);/, p);
    assert.ok(c.indexOf("requireAdminPage()") < c.indexOf("supabaseService()"), p);
    // Aucune autre fonction du fichier ne cree de client de service.
    assert.equal(src.split("supabaseService()").length, 2, p);
  }
  // Les lectures partagees recoivent le client deja cree, jamais elles-memes.
  assert.ok(!/supabaseService\(\)/.test(lire("app/admin/conformite/_components/lecture.ts")));
});

await test("aucun composant client n'importe la cle de service, le chiffrement ou une lecture serveur", () => {
  for (const f of walk("app/admin/conformite/_components")) {
    const src = lire(f);
    if (!/^"use client";/.test(src)) continue;
    assert.ok(!/supabase-service|chiffrement|field-crypto|\/lecture"|SERVICE_ROLE/.test(src), f);
  }
});

// ---------------------------------------------------------------------------
// 2. Verifier un nom : rien ne sort, rien n'est note
// ---------------------------------------------------------------------------

await test("« Verifier un nom » : aucun fetch, aucun journal, aucun log, aucune ecriture du nom", () => {
  const src = lire(ACTIONS);
  const corps = fonctionsExportees(src).find((f) => f.nom === "verifierNomAction")!.corps;
  const helper = src.slice(src.indexOf("async function entreesActives"), src.indexOf("export async function verifierNomAction"));
  for (const c of [corps, helper]) {
    assert.ok(!/fetch\(|journaliser\(|console\.|logSensitive|\.insert\(|\.update\(|\.upsert\(|sendMail|versIA|claude|mistral/i.test(c), "operation interdite");
  }
  assert.ok(!/fetch\(/.test(src), "fetch dans le fichier des actions");
  assert.ok(!/sanctions\/(telechargement|mise-a-jour)/.test(src), "telechargement des listes depuis l'action");
  // Le client ne place jamais le nom dans une adresse.
  const client = lire("app/admin/conformite/_components/VerifierNom.tsx");
  assert.ok(!/fetch\(|router\.push|searchParams|localStorage|console\./.test(client));
});

await test("« Verifier un nom » : recherche locale, sans aucun appel reseau (fetch remplace par une erreur)", () => {
  const fetchOrigine = globalThis.fetch;
  globalThis.fetch = (() => { throw new Error("reseau interdit"); }) as typeof fetch;
  try {
    const entree = (id: string, nom: string) => ({ identifiant_source: id, nom_principal: nom, noms_normalises: variantesNom(nom), dates_naissance: [], nationalites: [], type_entree: "personne" as const });
    const liste = [entree("EU.1", "Ivan Petrovich Sidorov"), entree("EU.2", "Ahmed Karim Haddad")];
    const nom = nomAVerifier("  ivan   sidorov ")!;
    assert.equal(nom, "ivan sidorov");
    const r = rechercherNom(nom, liste, { seuil: 0.85 });
    assert.equal(r.resultat, "a_examiner");
    assert.equal(r.correspondances[0].identifiant_source, "EU.1");
    assert.equal(rechercherNom(nomAVerifier("Client Exemple 1")!, liste, { seuil: 0.85 }).resultat, "aucune_correspondance");
  } finally {
    globalThis.fetch = fetchOrigine;
  }
  assert.equal(nomAVerifier(""), null);
  assert.equal(nomAVerifier("1"), null);
  assert.equal(nomAVerifier("12345"), null);
  assert.equal(nomAVerifier("x".repeat(201)), null);
  assert.equal(nomAVerifier(42), null);
});

// ---------------------------------------------------------------------------
// 3. Pret pour un controle de l'AED : 9 points
// ---------------------------------------------------------------------------

const maintenant = new Date("2026-12-10T10:00:00Z");
const listesFraiches: EtatListe[] = [
  { liste: "ue", version: "v", telecharge_le: "2026-12-10T05:00:00Z", nb_entrees: 5000, active: true },
  { liste: "onu", version: "v", telecharge_le: "2026-12-09T20:00:00Z", nb_entrees: 1000, active: true },
];
const complet = Array(8).fill("fait") as DossierResume["etats"];
const base: EntreePoints = {
  reglages: {
    responsable_nom: "R", responsable_fonction: "gérant", responsable_email: "exemple137@domaine-test.lu", suppleant_nom: "S", suppleant_email: "exemple138@domaine-test.lu",
    nomination_signee_le: "2026-01-10", goaml_acces_le: "2026-02-01", politique_version: "1.0", politique_approuvee_le: "2026-01-15", evaluation_risques_le: "2026-03-01",
    traduction_en_validee: true, traduction_de_validee: true, seuil_ressemblance: 0.85,
  },
  dossiers: [{ id: "d1", affaire_statut: "en_cours", etats: complet }, { id: "d2", affaire_statut: "acte_signe", etats: complet }],
  filtrages: ["d1", "d2"].flatMap((d) => [{ dossier_id: d, source: "sanctions_ue" }, { dossier_id: d, source: "sanctions_onu" }]),
  societes: ["s1"],
  beneficiaires: [{ societe_id: "s1", identite_verifiee: true, rbe_extrait_depose: true }],
  derniereFormation: "2026-06-01",
  dernierControle: "2026-09-01",
  listes: listesFraiches,
  maintenant,
};
const etat = (e: EntreePoints) => Object.fromEntries(calculerPointsAED(e).map((p) => [p.cle, `${p.etat}:${p.statut}${p.n !== undefined ? `:${p.n}` : ""}`]));

await test("9 points : tout est pret, bandeau vert 9 sur 9", () => {
  const pts = calculerPointsAED(base);
  assert.deepEqual(pts.map((p) => p.cle), [...POINTS_AED]);
  assert.ok(pts.every((p) => p.etat === "pret"));
  assert.deepEqual(bilanAED(pts), { prets: 9, total: 9, urgent: null });
});

await test("9 points : base vide (aucun reglage) donne 3 points sur 9, le plus urgent est la nomination", () => {
  const pts = calculerPointsAED({ ...base, reglages: null, dossiers: [], filtrages: [], societes: [], beneficiaires: [], derniereFormation: null, dernierControle: null, listes: [] });
  const e = Object.fromEntries(pts.map((p) => [p.cle, p.statut]));
  assert.deepEqual(e, { nomination: "a_signer", politique: "a_approuver", evaluation: "a_completer", dossiers: "pret", societes: "pret", filtrage: "pret", goaml: "manque", registres: "formations_vides", listes: "listes_absentes" });
  assert.deepEqual(bilanAED(pts), { prets: 3, total: 9, urgent: "nomination" });
});

await test("9 points : chaque manque est detecte separement", () => {
  assert.equal(etat({ ...base, reglages: { ...base.reglages!, evaluation_risques_le: "2025-11-01" } }).evaluation, "a_verifier:a_revoir");
  assert.equal(etat({ ...base, dossiers: [...base.dossiers, { id: "d3", affaire_statut: "en_cours", etats: ["fait", "a_faire", "fait", "fait", "fait", "fait", "fait", "fait"] }] }).dossiers, "a_verifier:incomplets:1");
  // Un dossier d'affaire abandonnee ne compte pas.
  assert.equal(etat({ ...base, dossiers: [...base.dossiers, { id: "d3", affaire_statut: "abandonnee", etats: ["a_faire", "a_faire", "a_faire", "a_faire", "a_faire", "a_faire", "a_faire", "a_faire"] }] }).dossiers, "pret:pret");
  assert.equal(etat({ ...base, beneficiaires: [{ societe_id: "s1", identite_verifiee: true, rbe_extrait_depose: false }] }).societes, "a_verifier:societes_incompletes:1");
  assert.equal(etat({ ...base, societes: ["s1", "s2"] }).societes, "a_verifier:societes_incompletes:1");
  assert.equal(etat({ ...base, filtrages: base.filtrages.filter((f) => !(f.dossier_id === "d2" && f.source === "sanctions_onu")) }).filtrage, "a_verifier:sans_filtrage:1");
  assert.equal(etat({ ...base, reglages: { ...base.reglages!, suppleant_email: null } }).goaml, "a_faire:manque");
  assert.equal(etat({ ...base, reglages: { ...base.reglages!, goaml_acces_le: null } }).goaml, "a_faire:manque");
  assert.equal(etat({ ...base, derniereFormation: "2025-11-30" }).registres, "a_verifier:formation_ancienne");
  assert.equal(etat({ ...base, dernierControle: null }).registres, "a_verifier:controles_vides");
  assert.equal(etat({ ...base, listes: [listesFraiches[0], { ...listesFraiches[1], telecharge_le: "2026-12-08T09:00:00Z" }] }).listes, "a_faire:listes_anciennes");
  assert.equal(etat({ ...base, listes: [listesFraiches[0], { ...listesFraiches[1], active: false }] }).listes, "a_faire:listes_absentes");
  assert.equal(etat({ ...base, reglages: { ...base.reglages!, nomination_signee_le: null } }).nomination, "a_faire:a_signer");
  assert.equal(etat({ ...base, reglages: { ...base.reglages!, politique_approuvee_le: null } }).politique, "a_faire:a_approuver");
  const pts = calculerPointsAED({ ...base, reglages: { ...base.reglages!, politique_approuvee_le: null }, derniereFormation: null });
  assert.deepEqual(bilanAED(pts), { prets: 7, total: 9, urgent: "politique" });
});

await test("registres : etats colores comme la maquette (formations vides orange, controles jaune, demandes et incidents gris)", () => {
  const r = Object.fromEntries(etatsRegistres({}, 0).map((x) => [x.cle, `${x.etat}:${x.statut}`]));
  assert.equal(r.formations, "todo:vide");
  assert.equal(r.controles, "warn:vide");
  assert.equal(r.demandes, "na:aucune");
  assert.equal(r.incidents, "na:aucun");
  assert.deepEqual(etatsRegistres({}, 0).map((x) => x.cle), [...ONGLETS_REGISTRES]);
  assert.equal(etatsRegistres({ reprise: 12 }, 12).find((x) => x.cle === "reprise")!.statut, "a_regulariser");
  assert.equal(etatsRegistres({ veille: 3 }, 0).find((x) => x.cle === "veille")!.etat, "ok");
  // Memes onglets, dans le meme ordre, que l'export AED.
  const exportSrc = lire("lib/conformite/export-aed.ts");
  const cles = [...exportSrc.matchAll(/^\s{4}cle: "(\w+)",$/gm)].map((m) => m[1]);
  assert.deepEqual(cles, [...ONGLETS_REGISTRES]);
});

await test("echeances : formation a planifier, revues du mois, pieces sous 60 jours, fin de conservation", () => {
  const d = (x: Partial<DossierResume>): DossierResume => ({ id: "x", contact_id: "c", affaire_id: "a", affaire_statut: "en_cours", etats: complet, mode_rencontre: null, prochaine_revue: null, fin_relation: null, fin_conservation: null, expiration: null, ...x });
  const e = Object.fromEntries(echeances({ derniereFormation: null, maintenant, dossiers: [d({ prochaine_revue: "2026-12-20" }), d({ expiration: "2027-01-15" }), d({ expiration: "2028-01-01" }), d({ fin_conservation: "2026-12-01" })] }).map((x) => [x.cle, x]));
  assert.equal(e.formation.statut, "a_planifier");
  assert.equal(e.revues.n, 1);
  assert.equal(e.revues.date, "2026-12-31");
  assert.equal(e.pieces.n, 1);
  assert.equal(e.pieces.date, "2027-01-15");
  assert.equal(e.conservation.n, 1);
  assert.equal(echeances({ derniereFormation: "2026-06-01", maintenant, dossiers: [] })[0].etat, "ok");
  assert.equal(echeances({ derniereFormation: null, maintenant, dossiers: [], cleAbsente: true })[2].statut, "cle_absente");
});

await test("veille : faite le => Integrees, sinon A integrer ou A relire (action prevue)", () => {
  assert.deepEqual(etatVeille({ faite_le: "2026-12-01", action_prevue: "À relire" }), { etat: "ok", statut: "integrees" });
  assert.deepEqual(etatVeille({ faite_le: null, action_prevue: "Intégrées" }), { etat: "ok", statut: "integrees" });
  assert.deepEqual(etatVeille({ faite_le: null, action_prevue: "À relire" }), { etat: "warn", statut: "a_relire" });
  assert.deepEqual(etatVeille({ faite_le: null, action_prevue: "À intégrer" }), { etat: "warn", statut: "a_integrer" });
});

// ---------------------------------------------------------------------------
// 4. Liens officiels
// ---------------------------------------------------------------------------

await test("les 11 liens officiels sont exactement ceux de la maquette validee", () => {
  const maquette = lire("docs/chantier2b/maquettes/7-espace-conformite.html");
  // Documents exacts (11/12/2026) : adresses verifiees qui remplacent celles de
  // la maquette (ancienne page du ministere des Finances en 404, listes du GAFI
  // et page de la Commission en anglais).
  const REMPLACEES: Record<string, string> = {
    "https://mfin.gouvernement.lu/en/dossiers/2018/sanctions-financiaires-internationales.html": "https://pfi.public.lu/fr/blanchiment/sanctions-financieres-internationale.html",
    "https://www.fatf-gafi.org/en/publications/High-risk-and-other-monitored-jurisdictions/call-for-action-october-2026.html": "https://www.fatf-gafi.org/en/countries/black-and-grey-lists.html",
    "https://finance.ec.europa.eu/financial-crime/anti-money-laundering-and-countering-financing-terrorism-international-level_fr": "https://finance.ec.europa.eu/financial-crime/anti-money-laundering-and-countering-financing-terrorism-international-level_en",
  };
  const urls = [...maquette.slice(maquette.indexOf("links: [")).matchAll(/u: '([^']+)'/g)].map((m) => REMPLACEES[m[1]] ?? m[1]);
  assert.equal(urls.length, 11);
  assert.deepEqual(LIENS_OFFICIELS.map((l) => l.url), urls);
  const vue = lire("app/admin/conformite/_components/EspaceView.tsx");
  assert.match(vue, /LIENS_OFFICIELS\.map/);
  assert.match(vue, /className="k-lk" href=\{l\.url\}/);
});

// ---------------------------------------------------------------------------
// 5. Reglages
// ---------------------------------------------------------------------------

await test("seuil de ressemblance : hors de 0,5 a 1 refuse, bornes acceptees", () => {
  for (const s of [0.49, 1.01, -1, 2, "abc", "", Number.NaN]) assert.equal(validerReglages({ seuil_ressemblance: s }, maintenant).ok, false, String(s));
  for (const s of [0.5, 1, 0.85, "0,9"]) assert.equal(validerReglages({ seuil_ressemblance: s }, maintenant).ok, true, String(s));
});

await test("e-mails du responsable et du suppleant : jamais modifies par le site", () => {
  for (const k of ["responsable_email", "suppleant_email", "RESPONSABLE_EMAIL"]) {
    const r = validerReglages({ seuil_ressemblance: 0.9, [k]: "exemple139@domaine-test.lu" }, maintenant);
    assert.deepEqual(r, { ok: false, erreur: "adresses_sql", champ: k });
  }
  assert.equal(validerReglages({ responsable_nom: "X" }, maintenant).ok, false);
  const r = validerReglages({ seuil_ressemblance: 0.9, nomination_signee_le: "2026-12-01", traduction_en_validee: true }, maintenant);
  assert.ok(r.ok && !Object.keys(r.maj).some((k) => /email/.test(k)));
  // L'action n'ecrit que le resultat valide ; le formulaire n'envoie aucune adresse.
  const src = lire(ACTIONS);
  assert.match(src, /\.from\("conformite_reglages"\)\.update\(v\.maj\)/);
  const formulaires = walk("app/admin/conformite/_components", /\.tsx$/).filter((f) => lire(f).includes("enregistrerReglagesAction("));
  assert.ok(formulaires.length >= 2 && formulaires.some((f) => f.endsWith("ReglagesForm.tsx")), formulaires.join());
  for (const f of formulaires) assert.ok(!/email/i.test(lire(f)), f);
});

await test("reglages : dates invalides ou futures refusees, version bornee", () => {
  assert.equal(validerReglages({ nomination_signee_le: "2026-02-30" }, maintenant).ok, false);
  assert.equal(validerReglages({ nomination_signee_le: "10/12/2026" }, maintenant).ok, false);
  assert.deepEqual(validerReglages({ goaml_acces_le: "2027-01-01" }, maintenant), { ok: false, erreur: "date_future", champ: "goaml_acces_le" });
  assert.equal(validerReglages({ politique_version: "x".repeat(41) }, maintenant).ok, false);
  assert.equal(validerReglages({}, maintenant).ok, false);
  assert.deepEqual(validerReglages({ goaml_acces_le: "" }, maintenant), { ok: true, maj: { goaml_acces_le: null } });
});

// ---------------------------------------------------------------------------
// 6. Registres manuels
// ---------------------------------------------------------------------------

await test("registres : valeurs hors liste refusees pour chaque liste fermee", () => {
  const exemples: Record<string, Record<string, unknown>> = {
    formations: { date_formation: "2026-12-01", personne: "Equipe", type_formation: "annuelle", theme: "Rappel" },
    "controles-internes": { date_controle: "2026-12-01", controle_par: "R", perimetre: "Dossiers 2026", resultat: "conforme" },
    "demandes-autorites": { recue_le: "2026-12-01", autorite: "aed", objet: "Demande de pieces" },
    "incidents-donnees": { decouvert_le: "2026-12-01", description: "Courriel mal adresse", gravite: "faible" },
    veille: { date_veille: "2026-12-01", source: "AED", texte_reference: "Circulaire" },
    "reprise-dossiers": { annee: 2024, etat: "a_reprendre" },
  };
  for (const slug of SLUGS_REGISTRES) {
    assert.equal(validerLigneRegistre(slug, exemples[slug]).ok, true, slug);
    for (const c of REGISTRES[slug].champs.filter((x) => x.type === "liste")) {
      const r = validerLigneRegistre(slug, { ...exemples[slug], [c.nom]: "valeur_libre" });
      assert.deepEqual(r, { ok: false, erreur: "liste", champ: c.nom }, `${slug}.${c.nom}`);
    }
  }
  assert.deepEqual(Object.keys(LISTES_REGISTRES).sort(), ["autorites", "etats_reprise", "gravites_incident", "resultats_controle", "types_formation"]);
  assert.equal(validerLigneRegistre("inconnu", {}).ok, false);
  assert.deepEqual(validerLigneRegistre("formations", { ...exemples.formations, pirate: 1 }), { ok: false, erreur: "champ_inconnu", champ: "pirate" });
});

await test("registres : demandes des autorites, references A- et KYC- seulement (jamais un nom)", () => {
  const b = { recue_le: "2026-12-01", autorite: "crf", objet: "Demande" };
  const r = validerLigneRegistre("demandes-autorites", { ...b, references_concernees: "a-2026-0001, KYC-2026-0002" });
  assert.ok(r.ok && JSON.stringify(r.valeur.ligne.references_concernees) === JSON.stringify(["A-2026-0001", "KYC-2026-0002"]));
  for (const v of ["Jean Dupont", "C-2026-0142", "A-2026-0001 Dupont"]) assert.equal(validerLigneRegistre("demandes-autorites", { ...b, references_concernees: v }).ok, false, v);
});

await test("registres : contraintes du SQL (CNPD notifiee => date, reprise impossible => motif, annee >= 2024)", () => {
  const i = { decouvert_le: "2026-12-01", description: "Perte", gravite: "grave", notifie_cnpd: true };
  assert.deepEqual(validerLigneRegistre("incidents-donnees", i), { ok: false, erreur: "cnpd_date", champ: "notifie_cnpd_le" });
  assert.equal(validerLigneRegistre("incidents-donnees", { ...i, notifie_cnpd_le: "2026-12-02" }).ok, true);
  assert.deepEqual(validerLigneRegistre("reprise-dossiers", { annee: 2024, etat: "impossible" }), { ok: false, erreur: "motif_requis", champ: "motif_impossible" });
  assert.equal(validerLigneRegistre("reprise-dossiers", { annee: 2024, etat: "impossible", motif_impossible: "Client injoignable" }).ok, true);
  assert.equal(validerLigneRegistre("reprise-dossiers", { annee: 2023, etat: "complet" }).ok, false);
  assert.equal(validerLigneRegistre("reprise-dossiers", { annee: 2024, etat: "complet", affaire_reference: "Dupont" }).ok, false);
  assert.equal(validerLigneRegistre("formations", { date_formation: "2026-13-01", personne: "E", type_formation: "annuelle", theme: "T" }).ok, false);
  assert.equal(validerLigneRegistre("formations", { personne: "E", type_formation: "annuelle", theme: "T" }).ok, false);
});

await test("registres : l'action journalise (objet registre, action creation) avant d'ecrire, sans nom", () => {
  const src = lire(ACTIONS);
  const c = fonctionsExportees(src).find((f) => f.nom === "ajouterLigneRegistreAction")!.corps;
  assert.match(c, /objet: "registre",\s*action: "creation"/);
  assert.ok(c.indexOf("journaliser(") < c.indexOf(".insert("));
  assert.match(c, /if \(!trace\) return \{ ok: false, raison: "journal" \}/);
  const r = fonctionsExportees(src).find((f) => f.nom === "enregistrerReglagesAction")!.corps;
  assert.match(r, /objet: "registre", action: "modification"/);
});

// ---------------------------------------------------------------------------
// 7. Textes d'ecran
// ---------------------------------------------------------------------------

await test("aucun tiret long ou moyen, aucun hexadecimal, aucun emoji dans mes fichiers d'ecran", () => {
  for (const f of MES_FICHIERS) {
    const src = lire(f);
    assert.ok(!/[–—]/.test(src), `${f} : tiret long ou moyen`);
    assert.ok(!/#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?\b/.test(src), `${f} : hexadecimal`);
    assert.ok(!/\p{Extended_Pictographic}/u.test(src), `${f} : emoji`);
    assert.ok(!/\b(truncate|text-ellipsis|whitespace-nowrap)\b/.test(src), `${f} : texte coupe`);
  }
  const msgs = ["fr", "en", "de"].map((l) => JSON.stringify((JSON.parse(lire(`messages/${l}.json`)) as Record<string, unknown>).admin_conformite ?? {}));
  for (const m of msgs) assert.ok(!/[–—]/.test(m), "tiret dans les traductions");
});

const messages = Object.fromEntries(["fr", "en", "de"].map((l) => [l, JSON.parse(lire(`messages/${l}.json`)) as Record<string, Record<string, unknown>>]));
const cleExiste = (l: string, ns: string, cle: string) => {
  let o: unknown = messages[l][ns];
  for (const p of cle.split(".")) o = o && typeof o === "object" ? (o as Record<string, unknown>)[p] : undefined;
  return typeof o === "string";
};

await test("traductions : chaque cle fixe t(\"...\") de mes fichiers existe en fr, en et de", () => {
  const manquantes: string[] = [];
  for (const f of MES_FICHIERS.filter((x) => x.endsWith(".tsx"))) {
    for (const m of lire(f).matchAll(/\bt\("([a-z_0-9.]+)"/g)) for (const l of ["fr", "en", "de"]) if (!cleExiste(l, "admin_conformite", m[1])) manquantes.push(`${l}:${m[1]}`);
  }
  assert.deepEqual(manquantes, []);
});

await test("traductions : chaque cle calculee (points, statuts, documents, registres, erreurs, liens) existe en fr, en et de", () => {
  const cles = [
    ...POINTS_AED.flatMap((p) => [`aed.points.${p}`, `aed.urgent.${p}`]),
    ...["pret", "a_signer", "a_approuver", "a_completer", "a_revoir", "incomplets", "societes_incompletes", "sans_filtrage", "manque", "formations_vides", "formation_ancienne", "controles_vides", "listes_absentes", "listes_anciennes"].map((s) => `aed.statuts.${s}`),
    ...DOCUMENTS_REFERENCE.flatMap((d) => [`docs.${d}.titre`, `docs.${d}.note`]),
    ...["approuvee_version", "approuvee", "non_approuvee", "a_completer", "a_revoir", "en_service", "a_corriger"].map((s) => `docs.statuts.${s}`),
    ...ONGLETS_REGISTRES.map((o) => `registres.onglets.${o}`),
    ...["lignes", "vide", "aucune", "aucun", "a_regulariser"].map((s) => `registres.statuts.${s}`),
    ...["formation", "revues", "pieces", "conservation"].map((s) => `echeances.${s}`),
    ...["a_planifier", "avant_le", "aucune", "aucun", "le", "dossiers", "cle_absente"].map((s) => `echeances.statuts.${s}`),
    ...["integrees", "a_integrer", "a_relire"].map((s) => `veille.${s}`),
    ...LIENS_OFFICIELS.map((l) => `liens.${l.cle}`),
    "listes.ue", "listes.onu", "verifier.ue", "verifier.onu",
    ...["interdit", "saisie", "indisponible"].map((s) => `verifier.erreurs.${s}`),
    ...["interdit", "code", "aucun_code", "echec"].map((s) => `export.code_erreurs.${s}`),
    ...["session", "code_absent", "code_ancien", "passkey_absente", "journal", "inconnu"].map((s) => `export.refus.${s}`),
    ...["interdit", "adresses_sql", "champ_inconnu", "date", "date_future", "seuil", "version", "vide", "journal", "sql", "echec"].map((s) => `reglages.erreurs.${s}`),
    ...["nomination_signee_le", "goaml_acces_le", "politique_approuvee_le", "evaluation_risques_le", "politique_version", "traduction_en_validee", "traduction_de_validee", "seuil_ressemblance"].map((s) => `reglages.champs.${s}`),
    ...["interdit", "registre", "requis", "liste", "date", "nombre", "longueur", "reference", "cnpd_date", "motif_requis", "champ_inconnu", "affaire_introuvable", "journal", "sql", "echec"].map((s) => `registres.erreurs.${s}`),
    ...SLUGS_REGISTRES.flatMap((s) => REGISTRES[s].champs.map((c) => `registres.champs.${c.nom}`)),
    ...SLUGS_REGISTRES.flatMap((s) => ["titre", "sous", "aide", "consigne"].map((k) => `registres.pages.${s.replace(/-/g, "_")}.${k}`)),
  ];
  const manquantes = cles.flatMap((c) => ["fr", "en", "de"].filter((l) => !cleExiste(l, "admin_conformite", c)).map((l) => `${l}:${c}`));
  assert.deepEqual(manquantes, []);
});

await test("rendu des cinq ecrans en fr, en et de sans cle manquante (admin_listes signale a part)", async () => {
  const { ecrans } = (await import("./captures-2b/ecrans-conformite" + ".tsx")) as { ecrans: { nom: string; rendu: () => ReactElement }[] };
  assert.deepEqual(ecrans.map((e) => e.nom), ["conformite-espace", "conformite-espace-tout-signe", "conformite-registre-formations", "conformite-reglages", "conformite-journal"]);
  const routeur = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };
  const manquantes = new Set<string>();
  const listes = new Set<string>();
  for (const l of ["fr", "en", "de"]) {
    for (const e of ecrans) {
      const html = renderToStaticMarkup(
        createElement(AppRouterContext.Provider, { value: routeur as never },
          createElement(NextIntlClientProvider as unknown as (p: Record<string, unknown>) => ReactElement, {
            locale: l,
            messages: messages[l] as never,
            timeZone: "Europe/Luxembourg",
            onError: (err: { code?: string; message: string }) => {
              const cle = /admin_listes/.test(err.message) ? listes : manquantes;
              cle.add(`${l}:${e.nom}:${err.message.slice(0, 120)}`);
            },
            getMessageFallback: ({ namespace, key }: { namespace?: string; key: string }) => `${namespace}.${key}`,
          }, e.rendu())),
      );
      assert.ok(html.length > 500, e.nom);
      if (l === "fr" && e.nom === "conformite-espace") {
        // Espaces insecables (regle des textes) ramenees a une espace simple
        // avant de comparer ; les chiffres et les mots restent exacts.
        const simple = html.replace(/[\u00a0\u202f]|&nbsp;/g, " ");
        assert.match(simple, /Prêt pour un contrôle de l&#x27;AED : 1 point sur 9\./);
        assert.match(simple, /Le plus urgent : faire signer la nomination par le gérant\./);
        const phrase = html.slice(html.indexOf("Prêt pour un contr"), html.indexOf("Le plus urgent"));
        assert.match(phrase, /AED[\u00a0\u202f]: 1 /, `espace insecable avant le deux-points : ${JSON.stringify(phrase.slice(0, 90)).replace(/[\u00a0\u202f]/g, "~")}`);
        assert.equal((html.match(/class="k-lk" href="https:/g) ?? []).length, 11);
      }
      if (l === "fr" && e.nom === "conformite-espace-tout-signe") {
        assert.match(html.replace(/[\u00a0\u202f]|&nbsp;/g, " "), /9 points sur 9/);
        assert.match(html, /par /);
        assert.ok(!/data-alerte-listes/.test(html), "alerte listes alors qu'elles sont a jour");
      }
      if (l === "fr" && e.nom === "conformite-espace") assert.match(html, /data-alerte-listes/);
    }
  }
  if (listes.size) console.log(`     (info) ${listes.size} libelle(s) admin_listes absents pour l'instant (fusion par un autre agent)`);
  assert.deepEqual([...manquantes], []);
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
