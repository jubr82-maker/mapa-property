// Documents exacts (dec. 2026), etapes 5 a 8 : dossier KYC selon le role,
// ligne « Sanctions du Luxembourg », moteur de filtrage unique, details des
// listes de sanctions, pays a risque. Sans reseau, sans vraie base : fausse
// base en memoire (test-helpers/fake-supabase.ts), fonctions pures.
//   - origine des fonds « Sans objet » d'office pour vendeur et bailleur,
//     affichee pour acquereur, investisseur et locataire de 10 000 EUR ou plus ;
//   - ligne Luxembourg « Couvert », qui suit les lignes UE et ONU ;
//   - aucune adresse mfin anglaise dans le code ni dans messages/*.json ;
//   - filtrage du dossier par le meme moteur que la fiche contact ;
//   - details des listes completes sans changement de version ;
//   - dates des listes en francais ;
//   - listes de pays exactes (GAFI noire, GAFI grise, Union europeenne).
// Lancement : node --import tsx scripts/test-documents-exacts-kyc.mts
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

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
const charger = <T,>(f: string) => import(pathToFileURL(join(racine, f)).href) as Promise<T>;
const walk = (dir: string): string[] =>
  !existsSync(join(racine, dir)) ? [] : readdirSync(join(racine, dir)).flatMap((e) => {
    const p = join(dir, e);
    if (e === "node_modules" || e.startsWith(".")) return [];
    return statSync(join(racine, p)).isDirectory() ? walk(p) : [p];
  });

type Ligne = Record<string, unknown>;
const db = installFakeSupabase({
  crm_contacts: [],
  crm_historique: [],
  crm_controles: [],
  crm_sanctions_revues: [],
  crm_controles_manuels: [],
  crm_validations: [],
  crm_parties: [],
  crm_affaires: [],
  kyc_dossiers: [],
  kyc_filtrages: [],
  kyc_pieces: [],
  kyc_beneficiaires: [],
  conformite_reglages: [],
  journal_acces_conformite: [],
  sanctions_listes: [],
  sanctions_entrees: [],
});
// References C- attribuees comme la base (fausse base : pas de declencheur).
let numero = 500;
const fetchBase = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const methode = (init?.method ?? "GET").toUpperCase();
  if (methode === "POST" && init?.body && /\/rest\/v1\/crm_contacts$/.test(url.pathname)) {
    const ajout = (r: Ligne): Ligne => ({ id: randomUUID(), reference: `C-2026-${String(++numero).padStart(4, "0")}`, cree_le: new Date().toISOString(), roles: [], types_bien: [], communes: [], options_bien: [], vend_types_bien: [], fusionne_dans: null, ...r });
    const corps = JSON.parse(String(init.body));
    init = { ...init, body: JSON.stringify(Array.isArray(corps) ? corps.map(ajout) : ajout(corps)) };
  }
  return fetchBase(input, init);
}) as typeof fetch;

const D = await charger<typeof import("../lib/conformite/ecrans/dossier")>("lib/conformite/ecrans/dossier.ts");
const RG = await charger<typeof import("../lib/conformite/regles")>("lib/conformite/regles.ts");
const R = await charger<typeof import("../lib/crm/controles-regles")>("lib/crm/controles-regles.ts");
const C = await charger<typeof import("../lib/crm/contacts")>("lib/crm/contacts.ts");
const K = await charger<typeof import("../lib/crm/controles")>("lib/crm/controles.ts");
const F = await charger<typeof import("../lib/crm/fiche")>("lib/crm/fiche.ts");
const PR = await charger<typeof import("../lib/conformite/pays-risque")>("lib/conformite/pays-risque.ts");
const MAJ = await charger<typeof import("../lib/conformite/sanctions/mise-a-jour")>("lib/conformite/sanctions/mise-a-jour.ts");
const PL = await charger<typeof import("../lib/conformite/sanctions/planification")>("lib/conformite/sanctions/planification.ts");
const UE = await charger<typeof import("../lib/conformite/sanctions/ue")>("lib/conformite/sanctions/ue.ts");
const ONU = await charger<typeof import("../lib/conformite/sanctions/onu")>("lib/conformite/sanctions/onu.ts");
const CH = await charger<typeof import("../lib/conformite/chiffrement")>("lib/conformite/chiffrement.ts");
const { DossierView } = await charger<typeof import("../app/admin/conformite/dossiers/_components/DossierView")>("app/admin/conformite/dossiers/_components/DossierView.tsx");
const { ETAPES_KYC } = await charger<typeof import("../lib/crm/kyc4-listes")>("lib/crm/kyc4-listes.ts");
const { supabaseService } = await charger<typeof import("../lib/supabase-service")>("lib/supabase-service.ts");
const svc = supabaseService();
const QUI = "exemple154@domaine-test.lu";
const XML_UE = lire("scripts/exemples/exemple-liste-ue.xml");
const XML_ONU = lire("scripts/exemples/exemple-liste-onu.xml");
const messages = (l: string) => JSON.parse(lire(`messages/${l}.json`)) as Record<string, Record<string, unknown>>;
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
// Routeur inerte : les composants appellent useRouter() sans condition (IA104).
const { AppRouterContext } = createRequire(import.meta.url)("next/dist/shared/lib/app-router-context.shared-runtime") as typeof import("next/dist/shared/lib/app-router-context.shared-runtime");
const vide = () => {};
const routeur = { back: vide, forward: vide, refresh: vide, push: vide, replace: vide, prefetch: vide };
const rendre = (v: import("../lib/conformite/ecrans/dossier").DossierVue) =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider as unknown as (p: Record<string, unknown>) => null, { locale: "fr", messages: messages("fr"), timeZone: "Europe/Luxembourg", onError: () => {} },
      createElement(AppRouterContext.Provider as unknown as (p: Record<string, unknown>) => null, { value: routeur }, createElement(DossierView, v))),
  ).replace(/<span class="mot-entier-souple">([^<]*)<\/span>/g, "$1");

// ---------------------------------------------------------------------------
// Etape 5 : partie E selon le role
// ---------------------------------------------------------------------------
await test("origine des fonds : « Sans objet » d'office pour vendeur et bailleur (raison du role)", () => {
  assert.deepEqual(D.origineFonds("vendeur", "vente", 850000), { applicable: false, raison: "vendeur" });
  assert.deepEqual(D.origineFonds("bailleur", "location_10000_plus", 12000), { applicable: false, raison: "bailleur" });
  assert.deepEqual(D.origineFonds("mandataire", "vente", 850000), { applicable: false, raison: "mandataire" });
  assert.deepEqual(D.origineFonds("locataire", "location_inferieure", 2500), { applicable: false, raison: "loyer_inferieur" });
  for (const of of [D.origineFonds("vendeur", "vente", 1), D.origineFonds("bailleur", "location_10000_plus", 15000)]) assert.equal(D.etatEffectifE("a_faire", of), "sans_objet");
});

await test("origine des fonds : affichee pour acquereur, investisseur (et acheteur) et locataire de 10 000 EUR ou plus", () => {
  assert.deepEqual(D.origineFonds("acquereur", "vente", 850000), { applicable: true, paie: "prix" });
  assert.deepEqual(D.origineFonds("investisseur", "vente", 850000), { applicable: true, paie: "prix" });
  assert.deepEqual(D.origineFonds("acheteur", null, null), { applicable: true, paie: "prix" });
  assert.deepEqual(D.origineFonds("locataire", "location_10000_plus", 10000), { applicable: true, paie: "loyer" });
  assert.deepEqual(D.origineFonds("locataire", null, 12000), { applicable: true, paie: "loyer" });
  assert.equal(D.etatEffectifE("fait", D.origineFonds("acquereur", "vente", 1)), "fait");
  // Relecture : « Sans objet » ne survit pas quand la partie E s'applique de nouveau.
  assert.equal(D.etatEffectifE("sans_objet", D.origineFonds("locataire", "location_10000_plus", 12000)), "a_faire");
  // Fiche contact : la question n'est posee qu'a qui paie.
  assert.equal(F.paie(["vendeur"]), false);
  assert.equal(F.paie(["bailleur"]), false);
  assert.equal(F.paie(["vendeur", "bailleur"]), false);
  for (const r of ["acheteur", "investisseur", "locataire"]) assert.equal(F.paie([r]), true, r);
  assert.equal(F.paie([]), true, "aucun role encore choisi : visible");
});

await test("compte au nom du client : qui recoit le prix (vendeur), qui paie (acquereur, locataire) ; « Non » exige titulaire et raison", () => {
  assert.equal(D.champCompteDuRole("vendeur", D.origineFonds("vendeur")), "compte_recoit_au_nom");
  assert.equal(D.champCompteDuRole("acquereur", D.origineFonds("acquereur")), "e_compte_payeur_au_nom");
  assert.equal(D.champCompteDuRole("locataire", D.origineFonds("locataire", "location_10000_plus")), "e_compte_payeur_au_nom");
  assert.equal(D.champCompteDuRole("bailleur", D.origineFonds("bailleur")), null);
  assert.deepEqual(D.validerCompte({ valeur: false, titulaire: "", raison: "" }), { ok: false, erreur: "compte_incomplet" });
  assert.deepEqual(D.validerCompte({ valeur: true, titulaire: "X", raison: "Y" }), { ok: true, valeur: true, titulaire: null, raison: null });
  const v = D.validerCompte({ valeur: false, titulaire: "  Societe  Exemple ", raison: "Compte de la societe du client" });
  assert.ok(v.ok && v.titulaire === "Societe Exemple");
  assert.deepEqual(CH.CHAMPS_CHIFFRES.kyc_dossiers.filter((c) => c.startsWith("compte_")), ["compte_titulaire", "compte_raison"], "titulaire et raison chiffres");
});

await test("regle de blocage : la partie E « Sans objet » ne bloque ni un vendeur ni un bailleur (pieces de l'origine des fonds ignorees)", () => {
  const partie = (role: "vendeur" | "acquereur" | "bailleur" | "locataire") => ({
    role, contact_reference: "C-2026-0001",
    dossier: { reference: "KYC-2026-0001", decision: "accepter" as const, valide_le: "2026-12-01", niveau_risque: "faible" as const, ppe_controle_fait: true },
    pieces: [
      { type_piece: "preuve_fonds_propres" as const, statut: "manque" as const, bloquante: true },
      { type_piece: "questionnaire_client" as const, statut: "manque" as const, bloquante: true },
    ],
    filtrages: [
      { source: "sanctions_ue" as const, fait_le: "2026-12-10T10:00:00Z", resultat: "aucune_correspondance" as const },
      { source: "sanctions_onu" as const, fait_le: "2026-12-10T10:00:00Z", resultat: "aucune_correspondance" as const },
    ],
  });
  const vente = { reference: "A-2026-0001", type_affaire: "vente" as const, prix: 900000 };
  const m = new Date("2026-12-11T10:00:00Z");
  const vendeur = RG.raisonsBlocageDetail({ affaire: vente, parties: [partie("vendeur")], signature: "compromis", maintenant: m }).filter((r) => r.cle === "piece_manquante");
  assert.deepEqual(vendeur, []);
  const location = { reference: "A-2026-0002", type_affaire: "location_10000_plus" as const, prix: 12000 };
  assert.deepEqual(RG.raisonsBlocageDetail({ affaire: location, parties: [partie("bailleur")], signature: "bail", maintenant: m }).filter((r) => r.cle === "piece_manquante"), []);
  // L'acquereur, lui, reste bloque par ses pieces manquantes.
  assert.equal(RG.raisonsBlocageDetail({ affaire: vente, parties: [partie("acquereur")], signature: "compromis", maintenant: m }).filter((r) => r.cle === "piece_manquante").length, 2);
});

// Donnees de l'ecran : un dossier vendeur et un dossier acquereur.
const DOSSIER_V = randomUUID();
const DOSSIER_A = randomUUID();
const contactScelle = (id: string, reference: string, nom: string, prenom: string) => CH.sceller("crm_contacts", { id, reference, type_contact: "personne_physique", nom, prenom, langue: "fr" });
db.tables.crm_contacts.push(contactScelle("cv", "C-2026-0401", "Exemple 21", "Client"), contactScelle("ca", "C-2026-0402", "Exemple 22", "Client"));
db.tables.crm_affaires.push({ id: "aff1", reference: "A-2026-0040", type_affaire: "vente", prix: 900000, statut: "en_cours", date_compromis_prevue: null, notaire: null });
db.tables.crm_parties.push(
  { id: "pv", role: "vendeur", avec_pret: null, affaire_id: "aff1", contact_id: "cv", societe_representee_id: null },
  { id: "pa", role: "acquereur", avec_pret: true, affaire_id: "aff1", contact_id: "ca", societe_representee_id: null },
);
db.tables.kyc_dossiers.push(
  { id: DOSSIER_V, reference: "KYC-2026-0401", partie_id: "pv", cree_le: "2026-12-10T09:00:00Z", etat_e_origine_fonds: "a_faire", ppe_reponse: "non" },
  { id: DOSSIER_A, reference: "KYC-2026-0402", partie_id: "pa", cree_le: "2026-12-10T09:00:00Z", etat_e_origine_fonds: "a_faire", ppe_reponse: "non" },
);

await test("ecran du dossier vendeur : partie E classee « Sans objet » (enregistree, journal d'abord), ligne « Compte qui recoit le prix »", async () => {
  const r = await D.chargerEcranDossier(svc, QUI, "KYC-2026-0401");
  assert.ok(r.ok, JSON.stringify(r));
  assert.deepEqual(r.vue.origineFonds, { applicable: false, raison: "vendeur" });
  assert.equal(r.vue.dossier.etats.E, "sans_objet");
  assert.equal((db.tables.kyc_dossiers as Ligne[]).find((d) => d.id === DOSSIER_V)!.etat_e_origine_fonds, "sans_objet");
  assert.ok((db.tables.journal_acces_conformite as Ligne[]).some((j) => String(j.detail ?? "").includes("sans_objet auto vendeur")));
  const fr = messages("fr").admin_dossier as Record<string, Record<string, unknown>>;
  const html = rendre(r.vue);
  assert.ok(html.includes(String((fr.e.sans_objet as Record<string, string>).vendeur)), "raison « role vendeur »");
  assert.ok(html.includes(String(fr.compte.recoit)), "compte qui recoit le prix");
  for (const masque of [fr.compte.paie_prix, fr.e.epargne, fr.e.pret, fr.e.questionnaire, fr.e.coherence]) assert.ok(!html.includes(`>${String(masque)}<`), `masque : ${masque}`);
  // La partie E ne se rouvre pas pour un vendeur.
  assert.deepEqual(await D.modifierEtatPartie(svc, QUI, { dossierId: DOSSIER_V, lettre: "E", etat: "a_faire" }), { ok: false, erreur: "role" });
  assert.deepEqual(await D.modifierCompte(svc, QUI, { dossierId: DOSSIER_V, champ: "e_compte_payeur_au_nom", valeur: true }), { ok: false, erreur: "role" });
});

await test("ecran du dossier acquereur : partie E affichee, « Compte qui paie le prix » ; « Non » enregistre titulaire et raison chiffres", async () => {
  const r = await D.chargerEcranDossier(svc, QUI, "KYC-2026-0402");
  assert.ok(r.ok);
  assert.deepEqual(r.vue.origineFonds, { applicable: true, paie: "prix" });
  assert.equal(r.vue.dossier.etats.E, "a_faire");
  const fr = messages("fr").admin_dossier as Record<string, Record<string, unknown>>;
  const html = rendre(r.vue);
  assert.ok(html.includes(String(fr.compte.paie_prix)) && !html.includes(String(fr.compte.recoit)));
  assert.ok(html.includes(String(fr.e.epargne)) && html.includes(String(fr.e.pret)));
  const w = await D.modifierCompte(svc, QUI, { dossierId: DOSSIER_A, champ: "e_compte_payeur_au_nom", valeur: false, titulaire: "Parent Exemple", raison: "Donation familiale" });
  assert.deepEqual(w, { ok: true });
  const row = (db.tables.kyc_dossiers as Ligne[]).find((d) => d.id === DOSSIER_A)!;
  assert.equal(row.e_compte_payeur_au_nom, false);
  assert.ok(String(row.compte_titulaire).startsWith("f1:") && String(row.compte_raison).startsWith("f1:"), "jamais en clair");
  assert.ok(!JSON.stringify(db.tables.journal_acces_conformite).includes("Parent Exemple"));
  // Relecture : « Sans objet » refuse pour qui paie ; un « Sans objet » ancien repasse a « A faire » a l'ouverture.
  assert.deepEqual(await D.modifierEtatPartie(svc, QUI, { dossierId: DOSSIER_A, lettre: "E", etat: "sans_objet" }), { ok: false, erreur: "role" });
  row.etat_e_origine_fonds = "sans_objet";
  const r2 = await D.chargerEcranDossier(svc, QUI, "KYC-2026-0402");
  assert.ok(r2.ok);
  assert.equal(r2.vue.dossier.etats.E, "a_faire");
  assert.equal(row.etat_e_origine_fonds, "a_faire");
});

// ---------------------------------------------------------------------------
// Etape 6 : ligne Luxembourg, liens, moteur unique, dates
// ---------------------------------------------------------------------------
await test("ligne Luxembourg du dossier : « Couvert » si UE et ONU sans correspondance, sinon elle les suit", () => {
  assert.equal(D.etatLigneLux("aucune_correspondance", "aucune_correspondance"), "couvert");
  assert.equal(D.etatLigneLux("a_examiner", "aucune_correspondance"), "a_examiner");
  assert.equal(D.etatLigneLux("aucune_correspondance", "a_examiner"), "a_examiner");
  assert.equal(D.etatLigneLux("confirmee", "a_examiner"), "confirme");
  assert.equal(D.etatLigneLux(null, "aucune_correspondance"), "pas_fait");
  const fr = messages("fr").admin_dossier as Record<string, Record<string, unknown>>;
  // Espaces insecables dans les dates (regle des textes) : comparees en espaces simples.
  const simple = (x: unknown) => String(x).replace(/[\u00a0\u202f]/g, " ");
  assert.equal(simple(fr.d.lux_detail), "Couvert par les listes de l'Union européenne et des Nations unies (loi du 19 décembre 2020)");
  assert.equal(fr.d.couvert, "Couvert");
  const vue = lire("app/admin/conformite/dossiers/_components/DossierView.tsx");
  assert.ok(!/t\("d\.manuel"\)/.test(vue.slice(vue.indexOf('t("d.lux")') - 200, vue.indexOf('t("d.lux")') + 800)), "plus de pastille « Manuel »");
});

await test("ligne Luxembourg de la fiche contact : « Couvert » et suit les lignes UE et ONU", () => {
  const ok = { etat: "ok" as const, raison: "aucune" };
  assert.deepEqual(R.ligneSanctionsLu(ok, ok), { code: "sanctions_lu", etat: "ok", raison: "couvert_ue_onu" });
  assert.equal(R.ligneSanctionsLu({ etat: "a_faire", raison: "a_examiner" }, ok).etat, "a_faire");
  assert.equal(R.ligneSanctionsLu(ok, { etat: "a_faire", raison: "a_examiner" }).raison, "a_examiner");
  assert.equal(R.ligneSanctionsLu({ etat: "bloquant", raison: "confirmee" }, ok).etat, "bloquant");
  assert.equal(R.ligneSanctionsLu({ etat: "a_faire", raison: "liste_absente" }, ok).raison, "liste_absente");
  for (const l of ["fr", "en", "de"]) {
    const cc = messages(l).admin_contact_complet as Record<string, Record<string, Record<string, string>>>;
    for (const k of ["couvert_ue_onu", "a_examiner", "confirmee", "liste_absente"]) assert.ok(cc.raisons.sanctions_lu[k], `${l} ${k}`);
    assert.ok((cc.etats as unknown as Record<string, string>).couvert, `${l} etats.couvert`);
  }
  assert.match(lire("app/admin/contacts/_components/ControlesPanel.tsx"), /l\.code === "sanctions_lu" && l\.etat === "ok" \? tc\("etats\.couvert"\)/);
});

await test("aucune adresse mfin anglaise (page morte) dans le code ni dans messages/*.json", () => {
  const MORTE = /mfin\.gouvernement\.lu\/en\//;
  const fichiers = [...walk("app"), ...walk("lib"), ...walk("components"), "messages/fr.json", "messages/en.json", "messages/de.json"].filter((f) => /\.(ts|tsx|mts|json)$/.test(f));
  assert.ok(fichiers.length > 50);
  const fautifs = fichiers.filter((f) => MORTE.test(lire(f)));
  assert.deepEqual(fautifs, []);
  const AED = "https://pfi.public.lu/fr/blanchiment/sanctions-financieres-internationale.html";
  for (const f of ["lib/conformite/ecrans/espace.ts", "app/admin/conformite/alertes/_components/regles.ts", "app/admin/conformite/dossiers/_components/DossierView.tsx"]) assert.ok(lire(f).includes(AED), f);
  for (const l of ["fr", "en", "de"]) assert.ok(String((messages(l).admin_conformite as Record<string, Record<string, string>>).liens.mfin).startsWith("AED"), l);
  assert.equal((messages("fr").admin_conformite as Record<string, Record<string, string>>).liens.mfin, "AED : sanctions financières internationales");
});

await test("dossier : les lignes UE et ONU ne menent plus a sanctionsmap.eu ni au moteur ONU (correspondance dans la fiche du contact)", async () => {
  const vue = lire("app/admin/conformite/dossiers/_components/DossierView.tsx");
  assert.ok(!/sanctionsmap\.eu|scsanctions\.un\.org/.test(vue));
  // Fiche KYC en 4 etapes : le lien mene a l'etape des controles, section du
  // filtrage. Ecran rendu avec une correspondance a examiner sur chaque liste.
  const r = await D.chargerEcranDossier(svc, QUI, "KYC-2026-0402");
  assert.ok(r.ok);
  const ligne = (source: string, resultat: string) => ({ id: `f-${source}`, source, resultat, fait_le: "2026-12-10T10:00:00Z", version_liste: null, revue: null, revue_le: null, personne: "Client Exemple 22", contact_reference: "C-2026-0402" });
  const avec = (resultat: string) => rendre({ ...r.vue, filtrages: ["sanctions_ue", "sanctions_onu"].map((s) => ligne(s, resultat)) } as unknown as typeof r.vue);
  assert.equal((avec("a_examiner").match(/href="\/admin\/contacts\/C-2026-0402\/kyc\/controles#section-filtrage"/g) ?? []).length, 2, "un lien par liste");
  assert.ok(!avec("aucune_correspondance").includes("#section-filtrage"), "aucun lien sans correspondance");
  // La page d'arrivee porte bien cette etape et cette ancre.
  assert.ok(ETAPES_KYC.includes("controles"));
  assert.match(lire("lib/crm/kyc4.ts"), /etape\("controles", sections\(\[\["filtrage", filtrage\]/);
  assert.match(lire("app/admin/contacts/_components/KycView.tsx"), /<section key=\{s\.cle\}[^>]* id=\{`section-\$\{s\.cle\}`\}>/);
  const espace = lire("lib/conformite/ecrans/espace.ts");
  assert.ok(espace.includes("https://sanctionsmap.eu/#/main") && espace.includes("https://scsanctions.un.org/search"), "restent dans les liens officiels");
});

await test("dates des listes en francais, heure de Luxembourg (jamais le format technique)", () => {
  assert.equal(D.versionListe("2026-12-10T15:54:36.135+01:00"), "10/12/2026 à 15 h 54");
  assert.equal(D.versionListe("2026-07-01T08:05:00Z"), "01/07/2026 à 10 h 05", "heure d'ete");
  assert.equal(D.versionListe("2026-12-05"), "05/12/2026");
  assert.equal(D.versionListe(null), "");
  const vue = lire("app/admin/conformite/dossiers/_components/DossierView.tsx");
  assert.match(vue, /version: versionListe\(f\.version_liste\)/);
  assert.ok(!/version: f\.version_liste/.test(vue));
});

// Listes de sanctions d'exemple (fichiers fabriques), version active.
const ue = UE.lireListeUE(XML_UE);
const onu = ONU.lireListeONU(XML_ONU);
db.tables.sanctions_listes.push({ id: "l-ue", liste: "ue", version: ue.version, active: true }, { id: "l-onu", liste: "onu", version: onu.version, active: true });
let idEntree = 1;
for (const [l, liste] of [["l-ue", ue], ["l-onu", onu]] as const) {
  for (const e of liste.entrees) db.tables.sanctions_entrees.push({ id: String(idEntree++), liste_id: l, ...e });
}

await test("filtrage du dossier : meme fonction que « Lancer les controles » (sanctionsDe), aucun moteur a part", () => {
  const src = lire("lib/conformite/ecrans/dossier.ts");
  const corps = src.slice(src.indexOf("export async function lancerFiltrage"), src.indexOf("/** Revue d'une correspondance"));
  assert.match(corps, /await sanctionsDe\(svc, lu\.contact, qui, maintenant\)/);
  assert.ok(!/filtrerPersonne|rechercherNom|scoreSanction/.test(src), "aucun autre moteur dans le dossier");
  assert.match(lire("lib/crm/controles.ts"), /export async function sanctionsDe\(/);
  assert.match(lire("lib/crm/controles.ts"), /rechercherNom\(nom, l\.entrees, \{ seuil, type \}\)/);
});

await test("filtrage du dossier : homonyme a la date de naissance differente classe automatiquement (motif enregistre), resultat identique a la fiche contact", async () => {
  const c = await C.enregistrerContact(svc, QUI, {
    type_contact: "personne_physique", nom: "Fiktivov", prenom: "Ivan", telephone: "+352621000026", email: null, langue: "fr", roles: ["acheteur"],
    fiche: { prenoms: ["Ivan"], nom_naissance: "Fiktivov", date_naissance: "1980-05-12", nationalites: ["LU"] },
  });
  assert.ok(c.ok, c.ok ? "" : c.erreur);
  const ref = c.ok ? c.valeur.reference : "";
  const contactId = String((db.tables.crm_contacts as Ligne[]).find((x) => x.reference === ref)!.id);
  db.tables.crm_parties.push({ id: "pf", role: "acquereur", avec_pret: null, affaire_id: "aff1", contact_id: contactId, societe_representee_id: null });
  const dossierId = randomUUID();
  db.tables.kyc_dossiers.push({ id: dossierId, reference: "KYC-2026-0403", partie_id: "pf", cree_le: "2026-12-10T09:00:00Z" });
  const r = await D.lancerFiltrage(svc, QUI, { dossierId }, new Date("2026-12-11T10:00:00Z"));
  assert.ok(r.ok, JSON.stringify(r));
  const f = (db.tables.kyc_filtrages as Ligne[]).filter((x) => x.dossier_id === dossierId);
  const fue = f.find((x) => x.source === "sanctions_ue")!;
  assert.equal(fue.resultat, "aucune_correspondance", "homonyme ecarte automatiquement");
  assert.equal(fue.version_liste, ue.version);
  assert.equal(fue.sanctions_liste_id, "l-ue");
  const revue = (db.tables.crm_sanctions_revues as Ligne[]).find((x) => x.contact_id === contactId && x.liste === "ue")!;
  assert.equal(revue.automatique, true);
  assert.equal(revue.motif, "date_naissance_differente");
  // Meme resultat que « Lancer les controles » de la fiche contact.
  const k = await K.lancerControles(svc, QUI, ref, "bouton", { maintenant: new Date("2026-12-11T10:05:00Z") });
  assert.ok(k.ok);
  const lue = k.ok ? k.valeur.lignes.find((l) => l.code === "sanctions_ue")! : null;
  assert.equal(lue?.etat, "ok");
  assert.equal(lue?.auto, 1);
  assert.ok(!JSON.stringify(db.tables.journal_acces_conformite).includes("Fiktivov"), "aucun nom au journal");
});

await test("filtrage du dossier : date de naissance inconnue -> a examiner (comme la fiche) ; societe comparee aux entites seulement", async () => {
  const p = await C.enregistrerContact(svc, QUI, { type_contact: "personne_physique", nom: "Modèle", prenom: "José", telephone: "+352621000027", email: null, langue: "fr", roles: ["acheteur"] });
  const s = await C.enregistrerContact(svc, QUI, { type_contact: "societe", nom: "Exempla Trading", prenom: null, telephone: "+352621000028", email: null, langue: "fr", roles: ["acheteur"] });
  assert.ok(p.ok && s.ok);
  for (const [ref, pid] of [[p.ok ? p.valeur.reference : "", "pj"], [s.ok ? s.valeur.reference : "", "ps"]] as const) {
    const id = String((db.tables.crm_contacts as Ligne[]).find((x) => x.reference === ref)!.id);
    db.tables.crm_parties.push({ id: pid, role: "acquereur", avec_pret: null, affaire_id: "aff1", contact_id: id, societe_representee_id: null });
    db.tables.kyc_dossiers.push({ id: randomUUID(), reference: `KYC-2026-04${pid === "pj" ? "10" : "11"}`, partie_id: pid, cree_le: "2026-12-10T09:00:00Z" });
  }
  const dj = (db.tables.kyc_dossiers as Ligne[]).find((d) => d.partie_id === "pj")!;
  const ds = (db.tables.kyc_dossiers as Ligne[]).find((d) => d.partie_id === "ps")!;
  const rj = await D.lancerFiltrage(svc, QUI, { dossierId: dj.id });
  assert.ok(rj.ok && rj.info?.a_examiner === 1, JSON.stringify(rj));
  assert.equal((db.tables.kyc_filtrages as Ligne[]).find((x) => x.dossier_id === dj.id && x.source === "sanctions_onu")!.resultat, "a_examiner");
  const rs = await D.lancerFiltrage(svc, QUI, { dossierId: ds.id });
  assert.ok(rs.ok);
  const fs = (db.tables.kyc_filtrages as Ligne[]).filter((x) => x.dossier_id === ds.id);
  assert.equal(fs.find((x) => x.source === "sanctions_ue")!.resultat, "a_examiner", "entite EXEMPLA TRADING");
  assert.equal(fs.find((x) => x.source === "sanctions_onu")!.resultat, "aucune_correspondance");
  // Correspondance d'une personne : seulement les personnes (jamais une entite).
  assert.deepEqual(R.resultatFiltrageSanctions("sanctions_ue", { disponible: false }), null);
});

// ---------------------------------------------------------------------------
// Etape 7 : details des listes completes sans changement de version
// ---------------------------------------------------------------------------
await test("listes : meme fichier, details vides -> completes sur les entrees existantes, sans nouvelle version ni bascule", async () => {
  const { createHash } = await import("node:crypto");
  const empreinte = createHash("sha256").update(Buffer.from(XML_UE, "utf8")).digest("hex");
  // Version active enregistree avant le SQL 54 : details vides.
  db.tables.sanctions_listes = [{ id: "l-ue", liste: "ue", version: ue.version, active: true, empreinte_sha256: empreinte, nb_entrees: ue.entrees.length }];
  db.tables.sanctions_entrees = ue.entrees.map((e, i) => ({
    id: String(9000 + i), liste_id: "l-ue", identifiant_source: e.identifiant_source, type_entree: e.type_entree, nom_principal: e.nom_principal,
    noms_normalises: e.noms_normalises, dates_naissance: e.dates_naissance, nationalites: e.nationalites, programme: e.programme, noms: [], lieux_naissance: [], pieces: [], motifs: null,
  }));
  const avant = db.tables.sanctions_entrees.map((e) => e.id);
  const fetcher = async () => new Response(XML_UE, { status: 200 });
  const b = await MAJ.mettreAJourListe(svc, "ue", { fetcher, minEntrees: 1, maintenant: new Date("2026-12-11T06:00:00Z") });
  assert.equal(b.etat, "a_jour");
  assert.equal(b.detailsCompletes, ue.entrees.length);
  assert.equal(db.tables.sanctions_listes.length, 1, "aucune nouvelle version");
  assert.equal(db.tables.sanctions_listes[0].version, ue.version);
  assert.equal(db.tables.sanctions_listes[0].active, true, "aucune bascule");
  assert.deepEqual(db.tables.sanctions_entrees.map((e) => e.id), avant, "memes entrees");
  const ivan = db.tables.sanctions_entrees.find((e) => e.identifiant_source === "EU.9001.01")!;
  assert.ok(Array.isArray(ivan.noms) && (ivan.noms as string[]).includes("Iwan Fiktiwow"), JSON.stringify(ivan.noms));
  assert.equal(ivan.liste_id, "l-ue");
  const ecran = PL.resultatEcran(b);
  assert.ok(ecran.ok && ecran.detailsCompletes === true);
  // Deuxieme passage : details deja la, rien a completer.
  const b2 = await MAJ.mettreAJourListe(svc, "ue", { fetcher, minEntrees: 1 });
  assert.equal(b2.etat, "a_jour");
  assert.equal(b2.detailsCompletes, undefined);
  const bouton = lire("app/admin/conformite/_components/BoutonListes.tsx");
  assert.match(bouton, /listes_action\.details_completes/);
  for (const l of ["fr", "en", "de"]) assert.ok((messages(l).admin_conformite as Record<string, Record<string, string>>).listes_action.details_completes, l);
  assert.equal((messages("fr").admin_conformite as Record<string, Record<string, string>>).listes_action.details_completes, "détails complétés");
});

// ---------------------------------------------------------------------------
// Etape 8 : pays a risque
// ---------------------------------------------------------------------------
await test("pays : les trois listes sont exactement celles verifiees le 11/12/2026", () => {
  const tri = (l: readonly string[]) => [...l].sort();
  assert.deepEqual(tri(PR.GAFI_APPEL_ACTION), tri(["KP", "IR", "MM"]));
  assert.deepEqual(tri(PR.GAFI_SURVEILLANCE), tri(["AO", "BO", "BA", "CM", "HT", "IQ", "KE", "KW", "LA", "LB", "NP", "PG", "SS", "SY", "VE", "VN", "VG", "YE"]));
  assert.deepEqual(tri(PR.UE_PAYS_TIERS_HAUT_RISQUE), tri([
    "AF", "DZ", "AO", "BO", "VG", "CM", "CI", "KP", "CD", "HT", "IR", "KE", "LA", "LB", "MC", "MM", "NA", "NP", "RU", "SS", "SY", "TT", "VU", "VE", "VN", "YE",
  ]));
  assert.equal(PR.GAFI_SURVEILLANCE.length, 18);
  assert.equal(PR.UE_PAYS_TIERS_HAUT_RISQUE.length, 26);
  for (const l of [PR.GAFI_APPEL_ACTION, PR.GAFI_SURVEILLANCE, PR.UE_PAYS_TIERS_HAUT_RISQUE]) assert.equal(new Set(l).size, l.length, "sans doublon");
  // Sortis de la liste grise le 30/10/2026.
  for (const c of ["BG", "CI", "CD", "MC"]) assert.ok(!PR.GAFI_SURVEILLANCE.includes(c), c);
  assert.deepEqual(PR.listesDuPays("MC"), ["ue_haut_risque"]);
  const src = lire("lib/conformite/pays-risque.ts");
  for (const u of ["https://www.fatf-gafi.org/en/countries/black-and-grey-lists.html", "https://www.fatf-gafi.org/en/publications/High-risk-and-other-monitored-jurisdictions/increased-monitoring-october-2026.html", "https://finance.ec.europa.eu/financial-crime/anti-money-laundering-and-countering-financing-terrorism-international-level_en"]) assert.ok(src.includes(u), u);
});

await test("liens des pays : GAFI « (30 octobre 2026) », Commission europeenne avec son adresse", async () => {
  const E = await charger<typeof import("../lib/conformite/ecrans/espace")>("lib/conformite/ecrans/espace.ts");
  const url = (cle: string) => E.LIENS_OFFICIELS.find((l) => l.cle === cle)?.url;
  assert.equal(url("ce_pays_tiers"), "https://finance.ec.europa.eu/financial-crime/anti-money-laundering-and-countering-financing-terrorism-international-level_en");
  assert.equal(url("gafi_surveillance"), "https://www.fatf-gafi.org/en/publications/High-risk-and-other-monitored-jurisdictions/increased-monitoring-october-2026.html");
  const liens = (messages("fr").admin_conformite as Record<string, Record<string, string>>).liens;
  const simple = (x: string) => x.replace(/[\u00a0\u202f]/g, " ");
  assert.ok(simple(liens.gafi_haut_risque).includes("(30 octobre 2026)") && simple(liens.gafi_surveillance).includes("(30 octobre 2026)"));
});

await test("aucun tiret long ni moyen dans les fichiers de ce chantier", () => {
  const fichiers = [
    "lib/conformite/pays-risque.ts", "lib/conformite/ecrans/dossier.ts", "lib/conformite/sanctions/mise-a-jour.ts", "lib/crm/controles-regles.ts",
    "app/admin/conformite/dossiers/_components/DossierView.tsx", "app/admin/conformite/dossiers/_components/DossierFormulaires.tsx", "scripts/test-documents-exacts-kyc.mts", "lib/crm/controles.ts", "lib/crm/fiche.ts", "lib/conformite/regles.ts",
    "app/admin/contacts/_components/ControlesPanel.tsx", "app/admin/contacts/_components/ContactForm.tsx", "app/admin/contacts/_components/FicheView.tsx", "app/admin/conformite/dossiers/actions.ts",
  ];
  for (const f of fichiers) assert.ok(!/[\u2013\u2014]/.test(lire(f)), f);
});

console.log(`\n${reussis} reussi(s), ${echecs} echec(s)`);
process.exit(echecs ? 1 : 0);
