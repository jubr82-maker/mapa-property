// Corrections n° 4 du 27 dec. 2026 : prix HT + TVA, accord toujours trace,
// envoi jamais rouvert tout seul, vente et facturee impossible, choix et
// journal inseparables, deux boutons partout, SQL 74 rejouable, copie dans
// « Elements envoyes ».
// En memoire : fausse session, fausse base, faux SMTP, faux IMAP. Aucun reseau,
// aucun fichier de cles, donnees fictives seulement.
// Lancement : node --import tsx scripts/test-corrections-4.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ClientImap } from "../lib/email/outlook";
import type { GenreEnvoi } from "../lib/estimation/envoi-unique";
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerSql74 } from "./test-helpers/sql74";
import { lignesTarifs, TARIFS } from "./test-helpers/tarifs";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ").replace(/&#x27;/g, "'");
const vrai = { log: console.log, info: console.info, warn: console.warn, error: console.error };
const muet = () => {};
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  Object.assign(console, { log: muet, info: muet, warn: muet, error: muet });
  try {
    await fn();
    ok++;
    vrai.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    vrai.log(`FAIL ${nom}\n  ${e instanceof Error ? (e.message || String(e.stack)).slice(0, 1500) : e}`);
  }
};

for (const k of ["TURNSTILE_SECRET_KEY", "OUTLOOK_BROUILLONS_ACTIF", "OUTLOOK_COPIE_ENVOYES_ACTIF", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"]) delete process.env[k];
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.EMAIL_RATE_LIMIT_PER_HOUR = "1000";
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
const db = installFakeSupabase({
  email_log: [], email_preferences: [], reglages_prix: [], reglages_prix_historique: [], prix_officiels_imports: [], prix_officiels_lignes: [], admin_taches: [], admin_taches_cochees: [], quiz: [], publications_semaine: [],
  crm_affaires: [], crm_contacts: [], kyc_dossiers: [], leads: [], reseaux_publications: [], properties: [], faqs: [], vendeurs_suivi: [], vendeurs_relances: [],
});
db.unique.estimation_avis = "estimation_id";
db.unique.vendeurs_relances = "estimation_id,palier";
db.unique.crm_vendeurs_relances = "contact_id,palier";
const sql74 = installerSql74(db);

const require_ = createRequire(import.meta.url);
type Envoi = { to: unknown; subject?: string; text?: string; html?: string; messageId?: string };
const envois: Envoi[] = [];
let essais = 0;
let panne: null | "perdue" | "refus" = null;
/** Envoi lent : le serveur d'e-mail ne repond que quand le controle le decide. */
let lent: Promise<void> | null = null;
(require_("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({
  sendMail: async (m: Envoi) => {
    essais++;
    if (lent) await lent;
    if (panne === "refus") throw Object.assign(new Error("refus fictif"), { code: "EAUTH" });
    envois.push(m);
    if (panne === "perdue") throw Object.assign(new Error("coupure fictive"), { code: "ETIMEDOUT" });
  },
});

const S = await import("../app/admin/estimations/avis-actions");
const V = await import("../app/admin/estimations/visite-actions");
const N = await import("../app/admin/estimations/envoi-actions");
const G = await import("../app/admin/estimations/actions");
const A = await import("../lib/estimation/avis");
const T = await import("../lib/estimation/tarifs-visite");
const { lireSuivi } = await import("../lib/estimation/visite-suivi");
const J = await import("../lib/pilotage/journee");
const C = await import("../lib/crm/vendeurs");
const D = await import("../lib/crm/vendeurs-crm");
const M = await import("../lib/email/smtp");
const O = await import("../lib/email/outlook");
const { honoraires } = await import("../lib/legal/honoraires");
const { loadElenaEntries } = await import("../lib/elena/qa");
const { POST } = await import("../app/api/estimate/route");
const { supabaseService } = await import("../lib/supabase-service");
const { resetRateLimitMemory } = await import("../lib/rate-limit");
const sb = supabaseService();
const { NextIntlClientProvider } = require_("next-intl") as typeof import("next-intl");
const messages = JSON.parse(lire("messages/fr.json"));
const rendu = (e: ReactElement) => plat(renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "fr", messages, timeZone: "Europe/Luxembourg" } as never, e)));

const ID = "00000000-0000-4000-8000-0000000000e1";
const bien = { type: "appartement", commune: "Steinfort", livingSurface: 85, condition: "good", lift: true, replyLang: "fr" };
const avis = A.preparerAvis(bien, A.REGLAGES_VIDES, { annee: 2026 })!;
const change = () => ({ prix: avis.prix, ajustement: 2, surface: 85, fourchettePct: 5, pcts: avis.lignes.map(() => 1), montants: avis.montants.map((m) => ({ montant: m.montant })), langue: "fr" });
const depart = (inputs: Record<string, unknown> = { delaiVente: "3_mois" }) => {
  as("admin");
  // Une seule adresse fictive : son plafond de 6 e-mails par heure repart a zero (controle dans test-audit-5-envoi).
  resetRateLimitMemory();
  [envois.length, essais, panne, lent,sql74.journalEnPanne] = [0, 0, null, null, false];
  db.missing.clear();
  for (const t of ["email_log", "estimation_avis", "estimation_envois", "estimation_envois_journal", "estimation_visite_journal", "estimation_raisons_journal", "crm_envois", "crm_envois_journal", "crm_contacts", "crm_vendeurs_partis", "admin_taches_cochees", "vendeurs_relances", "crm_vendeurs_relances"]) db.tables[t] = [];
  db.tables.reglages_prix = lignesTarifs();
  db.tables.estimation_requests = [{ id: ID, created_at: "2026-05-01T08:00:00.000Z", contact_name: "Client Exemple 1", contact_email: "exemple1@domaine-test.lu", consent: true, locale: "fr", refinement_sent_at: null, inputs: { ...bien, ...inputs }, client_output: {}, internal_output: null, status: "new" }];
};
const rapport = () => {
  const f = new FormData();
  f.set("rapport", new File(["%PDF-1.7 fictif"], "fictif.pdf", { type: "application/pdf" }));
  return f;
};
type Rep = { ok: boolean; erreur?: string };
const raison = () => String((db.tables.estimation_requests[0].inputs as Record<string, unknown>).delaiVente);
const facture = async () => (await lireSuivi(sb, ID)).facturation;
const PHRASE = "J'accepte le tarif de 350 € HT + TVA 17 % pour la visite et le rapport écrit. Une facture vous sera adressée.";
const accord = (ht: number, tva = 17, l: "fr" | "en" | "de" = "fr") => ({ ht, tva, texte: (JSON.parse(lire(`messages/${l}.json`)).estimate_questionnaire.tariff_accept as string).replace("{tarif}", T.prixHt({ ht, tva }, l)) });
const PAYANTE = { delaiVente: "succession", visiteDemandee: true, visiteTarif: { ht: 350, tva: 17 }, visiteTarifTexte: accord(350).texte, visiteTarifAccepteLe: "2026-12-27T08:00:00.000Z" };
let visiteur = 1;
const poster = async (c: Record<string, unknown>) => {
  db.tables.estimation_requests = [];
  envois.length = 0;
  const corps = { state: "good", country: "LU", locality: "Steinfort", energy: "D", bedrooms: 2, bathrooms: 1, floorType: "middle", adresseBien: "1 rue de l'Exemple", contactFirstName: "Client", contactLastName: "Exemple Un", contactEmail: "exemple1@domaine-test.lu", rgpdConsent: true, locale: "fr", ...bien, delaiVente: "succession", ...c };
  const r = await POST(new Request("http://local.test/api/estimate", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `198.51.101.${visiteur++}` }, body: JSON.stringify(corps) }));
  return { status: r.status, inputs: (db.tables.estimation_requests[0]?.inputs ?? null) as Record<string, unknown> | null };
};

// --- 1. HT + TVA -----------------------------------------------------------------

const TOTAL = /409[.,]50?|409\b|585[.,]00|760[.,]50?|\bTTC\b|incl\. VAT|including VAT|inkl\. MwSt|TVA comprise|mat TVA\b/i;
const chaines = (v: unknown): string[] => (typeof v === "string" ? [plat(v)] : v && typeof v === "object" ? Object.values(v).flatMap(chaines) : []);
await test("1. case d'accord : phrase exacte demandee ; meme sens en trois langues, aucun total", () => {
  assert.equal(plat(accord(350).texte), PHRASE);
  assert.ok(plat(accord(350, 17, "en").texte).includes("€350 excl. VAT + VAT 17%") && plat(accord(350, 17, "de").texte).includes("350 € netto + MwSt. 17 %"));
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    for (const ns of ["estimate_questionnaire", "vendeur_relances"]) for (const t of chaines(m[ns])) assert.ok(!TOTAL.test(t), `${l} ${ns} : ${t}`);
  }
  for (const l of ["fr", "en", "de", "lb"]) for (const t of chaines(JSON.parse(lire(`messages/estimation/${l}.json`)))) assert.ok(!TOTAL.test(t), `${l} : ${t}`);
});
await test("1. e-mails, Elena, honoraires et bloc des tarifs : « a partir de 350 € HT + TVA 17 % », jamais de total", async () => {
  depart(PAYANTE);
  for (const l of ["fr", "en", "de", "lb"]) {
    envois.length = 0;
    db.tables.estimation_envois = [];
    db.tables.estimation_avis = [];
    assert.deepEqual(await S.envoyerAvisAction(ID, { ...change(), langue: l }), { ok: true }, l);
    const t = plat(`${envois[0].text}\n${envois[0].html}`);
    assert.ok(t.includes(plat(T.prixHt({ ht: 350, tva: 17 }, l))) && !TOTAL.test(plat(envois[0].text ?? "")), l);
  }
  const elena = (await loadElenaEntries()).entries.flatMap((e) => chaines(e.answer)).filter((t) => /350/.test(t));
  assert.ok(elena.length > 0 && elena.every((t) => !TOTAL.test(t)) && elena.some((t) => t.includes("à partir de 350 € HT + TVA 17 %")));
  const { TarifsVisite } = await import("../components/legal/TarifsVisite");
  for (const l of ["fr", "en", "de", "lb"] as const) {
    const bloc = plat(renderToStaticMarkup(createElement(TarifsVisite, { langue: l, tarifs: TARIFS })));
    for (const ht of [350, 500, 650]) assert.ok(bloc.includes(plat(T.prixHt({ ht, tva: 17 }, l))), `${l} ${ht}`);
    assert.ok(!TOTAL.test(bloc), l);
  }
  for (const l of ["fr", "en", "de"] as const) for (const p of honoraires[l].sections.flatMap((s) => s.paragraphs).filter((x) => x.includes("{tarif"))) assert.ok(!TOTAL.test(plat(T.remplirTarifs(p, TARIFS, l))), l);
});
await test("1. admin : le total n'existe que dans « Copier les donnees de facturation »", async () => {
  const { VisiteEtRapport } = await import("../app/admin/estimations/[id]/VisiteEtRapport");
  const props = { id: ID, parcours: "convenance" as const, fiche: [["Accepté par le client", "350 € HT + TVA 17 %"]] as [string, string][], facturation: { etat: "a_facturer" as const, note: "", numero: null, journal: [] }, visite: { etat: "a_planifier" as const, note: "" }, devis: null, envoi: { etat: "pret" as const, quand: null }, journal: [], copieActive: false, confirmerTarif: false, bloque: null, disponible: true, email: "exemple1@domaine-test.lu" };
  const sans = rendu(createElement(VisiteEtRapport, { ...props, donneesFacture: null }));
  assert.ok(sans.includes("350 € HT + TVA 17 %") && !TOTAL.test(sans) && !sans.includes("Copier les données de facturation"));
  const avec = rendu(createElement(VisiteEtRapport, { ...props, donneesFacture: [["Montant HT", "350,00 €"], ["TVA 17 %", "59,50 €"], ["Total", "409,50 €"]] }));
  assert.ok(avec.includes("Copier les données de facturation") && avec.includes("59,50 €") && avec.includes("409,50 €"));
  const aConfirmer = rendu(createElement(VisiteEtRapport, { ...props, confirmerTarif: true, donneesFacture: null }));
  assert.ok(aConfirmer.includes("Confirmer le tarif accepté") && !sans.includes("Confirmer le tarif accepté"));
  const page = lire("app/admin/estimations/[id]/page.tsx");
  assert.equal(page.match(/facturationDe\(/g)?.length, 1, "un seul calcul du total");
  assert.ok(/donneesFacture/.test(page));
  assert.deepEqual(T.facturationDe({ ht: 350, tva: 17 }), { ht: 350, montantTva: 59.5, total: 409.5 });
});

// --- 2. Accord toujours trace ---------------------------------------------------

await test("2. accord garde avec montant, taux, texte exact et date du serveur : tarifs lus, illisibles, perimes", async () => {
  const cas: [string, () => void, boolean][] = [
    ["tarifs lus", () => {}, false],
    ["base en panne", () => void db.missing.add("reglages_prix"), true],
    ["une ligne manque", () => void (db.tables.reglages_prix = lignesTarifs().slice(1)), true],
    ["cache du client perime", () => void (db.tables.reglages_prix = lignesTarifs({ ...TARIFS, appartement: 400 })), true],
    ["taux change", () => void (db.tables.reglages_prix = lignesTarifs({ ...TARIFS, tva: 16 })), true],
  ];
  for (const [nom, casser, ecart] of cas) for (const l of ["fr", "en", "de"] as const) {
    depart();
    casser();
    const avant = Date.now();
    const r = await poster({ visiteDemandee: true, tarifAccepte: accord(350, 17, l), visiteTarifEcart: !ecart, visiteTarifAccepteLe: "2001-01-01" });
    assert.equal(r.status, 200, nom);
    const v = T.lireVisite(r.inputs);
    assert.deepEqual([v.tarif, v.texte, v.ecart, v.aConfirmer], [{ ht: 350, tva: 17 }, accord(350, 17, l).texte, ecart, ecart], `${nom} ${l}`);
    assert.ok(Date.parse(v.accepteLe ?? "") >= avant, nom);
  }
});
await test("2. une autre espace que celle du serveur (vieux navigateur) : accord garde, texte exact ; un autre montant ou un texte sans prix reste refuse", async () => {
  for (const l of ["fr", "en", "de"] as const) for (const espace of [" ", "\u00a0", "\u202f", "\u2009"]) for (const lisible of [true, false]) {
    depart();
    if (!lisible) db.missing.add("reglages_prix");
    const a = accord(1350, 17, l);
    const texte = a.texte.replace(/[\u00a0\u202f]/g, espace);
    const r = await poster({ visiteDemandee: true, tarifAccepte: { ...a, texte } });
    const v = T.lireVisite(r.inputs);
    assert.deepEqual([r.status, v.tarif, v.texte, v.aConfirmer], [200, { ht: 1350, tva: 17 }, texte, true], `${l} ${JSON.stringify(espace)}`);
  }
  depart();
  for (const x of [{ ...accord(350), ht: 500 }, { ...accord(350), tva: 16 }, { ht: 350, tva: 17, texte: "J'accepte." }]) assert.equal((await poster({ visiteDemandee: true, tarifAccepte: x })).status, 409);
});
await test("2. « Confirmer le tarif accepte » : une seule fois, au journal ; Aujourd'hui passe de « a confirmer » a la facturation", async () => {
  depart({ ...PAYANTE, visiteTarifEcart: true });
  const etat = async () => ((await J.chargerJournee(sb)).taches.find((x) => x.cle.startsWith("visite:"))?.detail as { visite?: string } | undefined)?.visite;
  assert.equal(await etat(), "a_confirmer");
  sql74.journalEnPanne = true;
  assert.equal(((await V.confirmerTarifAction(ID)) as Rep).erreur, "journal");
  assert.equal(await etat(), "a_confirmer", "journal en panne : rien n'est confirme");
  sql74.journalEnPanne = false;
  const r = (await Promise.all([V.confirmerTarifAction(ID), V.confirmerTarifAction(ID)])) as Rep[];
  assert.deepEqual(r.map((x) => x.erreur ?? "ok").sort(), ["autre_onglet", "ok"]);
  assert.notEqual(await etat(), "a_confirmer");
  assert.deepEqual(db.tables.estimation_visite_journal.map((l) => l.evenement), ["tarif_confirme"]);
  // Rien a confirmer : refuse.
  depart(PAYANTE);
  assert.equal(((await V.confirmerTarifAction(ID)) as Rep).erreur, "valeurs");
  assert.ok(plat(JSON.stringify(messages.admin_visite)).includes("Confirmer le tarif accepté"));
});
await test("2. cache des tarifs : 5 minutes au plus, vide a chaque enregistrement dans Pilotage", () => {
  const c = lire("lib/estimation/tarifs-visite-publics.ts");
  assert.ok(/const DUREE_S = 300;/.test(c) && c.match(/revalidate: DUREE_S, tags: \[TARIFS_VISITE_TAG\]/g)?.length === 2);
  assert.ok(/revalidateTag\(TARIFS_VISITE_TAG, \{ expire: 0 \}\)/.test(lire("app/admin/reglages-prix/actions.ts")));
});

// --- 3 et 6. Envoi lent, deux boutons pour tous les e-mails -------------------------

const NOW = new Date("2026-12-27T08:00:00.000Z");
const vieux = "2026-05-01T08:00:00.000Z";
const TEXTE = { objet: "Votre projet immobilier", corps: "Ceci est un texte de relance de test assez long." };
const empreinte = (e: string) => `empreinte-${e}`;
const contactCrm = { contact: (async () => ({ id: ID, reference: "C-0000-0001", prenom: "Client", nom: "Exemple 1", email: "exemple1@domaine-test.lu", langue: "fr", roles: ["vendeur"], fusionne_dans: null })) as never };
const VOIES: { genre: GenreEnvoi; pret: () => void; envoyer: () => Promise<string> }[] = [
  { genre: "avis", pret: () => depart(), envoyer: async () => code((await S.envoyerAvisAction(ID, change())) as Rep) },
  { genre: "rapport", pret: () => depart(), envoyer: async () => code((await V.envoyerRapportAction(ID, rapport())) as Rep) },
  { genre: "affinage", pret: () => depart(), envoyer: async () => { const r = await G.sendRefinement(ID); return r.ok ? "ok" : r.reason; } },
  { genre: "relance_valeur_6m", pret: () => depart({ delaiVente: "succession", relanceAccord: true, relanceAccordLe: vieux }), envoyer: () => C.envoyerRelance(sb, { id: ID, palier: "valeur_6m", ...TEXTE, qui: "admin" }, NOW, undefined, empreinte) },
  { genre: "crm_parti_6m", pret: () => { depart(); db.tables.crm_vendeurs_partis = [{ contact_id: ID, depuis_le: vieux }]; db.tables.crm_contacts = [{ id: ID, consentement_offres: true, communes: ["Mamer"] }]; }, envoyer: () => D.envoyerRelanceCrm(sb, { contactId: ID, palier: "parti_6m", ...TEXTE, qui: "admin" }, NOW, undefined, empreinte, contactCrm) },
];
function code(r: Rep) { return r.ok ? "ok" : (r.erreur ?? "?"); }
const ligne = (g: GenreEnvoi) => db.tables[g.startsWith("crm_") ? "crm_envois" : "estimation_envois"].find((l) => l.genre === g)!;
const journalDe = (g: GenreEnvoi) => db.tables[g.startsWith("crm_") ? "crm_envois_journal" : "estimation_envois_journal"].map((l) => `${l.genre} ${l.evenement}`);
const attendre = async (vrai_: () => boolean) => { for (let i = 0; i < 200 && !vrai_(); i++) await new Promise((r) => setTimeout(r, 5)); assert.ok(vrai_(), "l'envoi a commence"); };

for (const { genre, pret, envoyer } of VOIES) {
  await test(`3. ${genre} : envoi lent de 10 minutes, d'une heure, d'un jour : aucun deuxieme e-mail, jamais rouvert`, async () => {
    pret();
    let finir = () => {};
    lent = new Promise<void>((r) => (finir = r));
    const premier = envoyer();
    await attendre(() => essais === 1);
    for (const minutes of [10, 60, 24 * 60]) {
      ligne(genre).le = new Date(Date.now() - minutes * 60_000).toISOString();
      assert.notEqual(await envoyer(), "ok", `${minutes} minutes`);
      assert.equal(((await N.trancherEnvoiAction(ID, genre, "rouvert")) as Rep).erreur, "envoi_en_cours", "jamais rouvert avant la fin");
      assert.deepEqual([essais, ligne(genre).etat], [1, "en_cours"]);
    }
    finir();
    lent = null;
    assert.equal(await premier, "ok");
    assert.notEqual(await envoyer(), "ok");
    assert.deepEqual([essais, envois.length, ligne(genre).etat], [1, 1, "envoye"]);
  });
  await test(`6. ${genre} non confirme : « Il est bien parti » le note ; « Rien n'est parti » le rouvre une seule fois ; journal en panne : rien ne change`, async () => {
    pret();
    panne = "perdue";
    await envoyer();
    panne = null;
    assert.deepEqual([essais, ligne(genre).etat], [1, "non_confirme"]);
    sql74.journalEnPanne = true;
    for (const c of ["confirme_parti", "rouvert"] as const) {
      assert.equal(((await N.trancherEnvoiAction(ID, genre, c)) as Rep).erreur, "journal");
      assert.deepEqual([ligne(genre).etat, ligne(genre).rouvert_le ?? null, journalDe(genre).length], ["non_confirme", null, 0]);
    }
    sql74.journalEnPanne = false;
    // Deux onglets : un seul choix gagne.
    const deux = (await Promise.all([N.trancherEnvoiAction(ID, genre, "rouvert"), N.trancherEnvoiAction(ID, genre, "confirme_parti")])) as Rep[];
    assert.deepEqual([deux.filter((x) => x.ok).length, journalDe(genre)], [1, [`${genre} rouvert`]], JSON.stringify(deux));
    panne = "perdue";
    await envoyer();
    panne = null;
    assert.deepEqual([essais, ligne(genre).etat], [2, "non_confirme"], "le nouvel essai autorise");
    assert.equal(((await N.trancherEnvoiAction(ID, genre, "rouvert")) as Rep).erreur, "deja_rouvert");
    assert.notEqual(await envoyer(), "ok");
    assert.equal(essais, 2, "jamais un troisieme e-mail");
    // Sans contenu d'avis garde, « statut » est ecrit ; l'envoi reste bien note parti.
    assert.equal(((await N.trancherEnvoiAction(ID, genre, "confirme_parti")) as Rep).ok, true);
    assert.deepEqual([ligne(genre).etat, journalDe(genre)], ["envoye", [`${genre} rouvert`, `${genre} confirme_parti`]]);
    if (genre === "affinage") assert.ok(db.tables.estimation_requests[0].refinement_sent_at);
  });
}
await test("3. plus aucun delai ne rouvre un envoi dans le code ; seules la fin de l'envoi et la base changent « en_cours »", () => {
  const c = lire("lib/estimation/envoi-unique.ts");
  assert.ok(!/setTimeout\([^)]*passerEnvoi|3 \* 60_000/.test(c));
  assert.equal(c.match(/"pret"\)\)\) return|\["en_cours"\], "pret"/g)?.length, 1);
});
await test("6. ecrans : une relance non confirmee, estimateur ou CRM, est dans la liste a verifier", async () => {
  for (const { genre, pret, envoyer } of VOIES.slice(3)) {
    pret();
    panne = "perdue";
    assert.equal(await envoyer(), "non_confirme");
    const l = genre.startsWith("crm_") ? (await D.chargerPartisCrm(sb, NOW)).aTrancher : (await C.chargerVendeurs(sb, NOW)).aTrancher;
    assert.deepEqual(l.map((x) => [x.id, x.genre]), [[ID, genre]]);
  }
  for (const f of ["app/admin/vendeurs/page.tsx", "app/admin/estimations/[id]/EstimationDetailClient.tsx", "app/admin/estimations/[id]/AvisDeValeur.tsx", "app/admin/estimations/[id]/VisiteEtRapport.tsx"]) assert.ok(/<EnvoiNonConfirme/.test(lire(f)), f);
});

// --- 4 et 5. Vente et facturee, deux onglets, journal --------------------------------

await test("4. deux onglets en meme temps : raison « vente » contre « facturee » : une seule gagne, l'autre recoit un message ecrit", async () => {
  for (const ordre of [0, 1]) for (const etat of ["facturee", "payee"] as const) {
    depart(PAYANTE);
    // Corrections n° 5 : payee vient toujours de facturee, avec un numero.
    if (etat === "payee") assert.deepEqual(await V.changerFacturationAction(ID, "facturee", "a_facturer", "2026-001"), { ok: true });
    const lignes = db.tables.estimation_visite_journal.length;
    const actions = [() => V.choisirRaisonAction(ID, "3_mois", "succession"), () => V.changerFacturationAction(ID, etat, etat === "payee" ? "facturee" : "a_facturer", "2026-001")];
    if (ordre) actions.reverse();
    const r = (await Promise.all(actions.map((f) => f()))) as Rep[];
    assert.equal(r.filter((x) => x.ok).length, 1, JSON.stringify(r));
    const refus = r.find((x) => !x.ok)!.erreur!;
    assert.ok(messages.admin_visite[`erreur_${refus}`], refus);
    assert.ok(!(T.parcoursDe(raison()) === "vente" && (await facture()) !== "a_facturer"), "vente et facturee");
    assert.equal(db.tables.estimation_raisons_journal.length + db.tables.estimation_visite_journal.length - lignes, 1);
  }
});
await test("4. deux onglets sur le meme choix, ou un ecran perime : une seule modification, « autre onglet »", async () => {
  depart(PAYANTE);
  const r = (await Promise.all([V.choisirRaisonAction(ID, "banque", "succession"), V.choisirRaisonAction(ID, "separation", "succession")])) as Rep[];
  assert.deepEqual(r.map(code).sort(), ["autre_onglet", "ok"]);
  const f = (await Promise.all([V.changerFacturationAction(ID, "facturee", "a_facturer", "2026-001"), V.changerFacturationAction(ID, "facturee", "a_facturer", "2026-002")])) as Rep[];
  assert.deepEqual(f.map(code).sort(), ["autre_onglet", "ok"]);
  assert.equal(((await V.choisirRaisonAction(ID, "annee", raison())) as Rep).erreur, "raison_facturee");
  for (const e of ["autre_onglet", "raison_facturee", "facturation_vente", "journal"]) assert.ok(messages.admin_visite[`erreur_${e}`], e);
});
await test("4. aucun autre chemin n'ecrit la raison ni la facturation : tout passe par la fonction de la base", () => {
  for (const f of ["app/admin/estimations/visite-actions.ts", "app/admin/estimations/actions.ts", "app/admin/estimations/avis-actions.ts", "lib/estimation/visite-suivi.ts", "lib/estimation/avis-serveur.ts"]) {
    const c = lire(f);
    assert.ok(!/from\("estimation_(visite|raisons|envois)_journal"\)\s*\.(insert|upsert|update)/.test(c), f);
    assert.ok(!/update\(\{[^}]*inputs/.test(c), f);
  }
});
await test("5. journal en panne : raison, facturation, visite, devis et tarif ne changent pas, et un message le dit", async () => {
  const choix: [string, Record<string, unknown>, () => Promise<unknown>][] = [
    ["raison", PAYANTE, () => V.choisirRaisonAction(ID, "banque", "succession")],
    ["facturation", PAYANTE, () => V.changerFacturationAction(ID, "facturee", "a_facturer", "2026-001")],
    ["visite", PAYANTE, () => V.changerVisiteAction(ID, "planifiee", "a_planifier")],
    ["devis", { delaiVente: "banque", type: "terrain", visiteDemandee: true, visiteSurDevis: true }, () => V.devisEnvoyeAction(ID)],
    ["tarif", { ...PAYANTE, visiteTarifEcart: true }, () => V.confirmerTarifAction(ID)],
  ];
  for (const [nom, inputs, agir] of choix) {
    depart(inputs);
    const avant = JSON.stringify([db.tables.estimation_requests, await lireSuivi(sb, ID)]);
    sql74.journalEnPanne = true;
    assert.deepEqual(await agir(), { ok: false, erreur: "journal" }, nom);
    sql74.journalEnPanne = false;
    assert.equal(JSON.stringify([db.tables.estimation_requests, await lireSuivi(sb, ID)]), avant, nom);
    assert.deepEqual(await agir(), { ok: true }, nom);
  }
  assert.ok(/pas/.test(messages.admin_visite.erreur_journal) && /pas/.test(messages.admin_envoi.erreur_journal));
});

// --- 7. SQL 74 --------------------------------------------------------------------

const sql = lire("supabase/manual/74_suivi_des_visites_payantes.sql");
const actif = sql.split("\n").filter((l) => !/^\s*--/.test(l)).join("\n");
await test("7. SQL 74 rejouable : colonnes une par une, contraintes, declencheurs et fonctions remis a neuf, BEGIN et COMMIT", () => {
  assert.equal(actif.match(/^BEGIN;$/gm)?.length, 1);
  assert.equal(actif.match(/^COMMIT;$/gm)?.length, 1);
  assert.ok(!/CREATE TABLE (?!IF NOT EXISTS)|CREATE FUNCTION|ADD COLUMN (?!IF NOT EXISTS)|CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)|DROP (TABLE|COLUMN)|DELETE FROM|TRUNCATE TABLE/i.test(actif));
  for (const m of actif.matchAll(/CREATE TRIGGER (\w+)/g)) assert.ok(actif.indexOf(`DROP TRIGGER IF EXISTS ${m[1]}`) >= 0 && actif.indexOf(`DROP TRIGGER IF EXISTS ${m[1]}`) < m.index, m[1]);
  // Chaque colonne lue par le controle final est aussi completee une par une.
  for (const m of actif.matchAll(/CREATE TABLE IF NOT EXISTS public\.(\w+)/g)) {
    assert.ok(new RegExp(`ALTER TABLE public\\.${m[1]}\\b[^;]*ADD COLUMN IF NOT EXISTS`).test(actif), m[1]);
    assert.ok(new RegExp(`ALTER TABLE public\\.${m[1]} ENABLE ROW LEVEL SECURITY`).test(actif) || /ENABLE ROW LEVEL SECURITY/.test(actif), m[1]);
  }
  assert.ok(!/\b(email|nom|prenom|telephone|contact_name|contact_email)\s+(text|varchar)/i.test(actif), "aucune donnee personnelle");
  assert.ok(/FOR UPDATE/.test(actif) && /SET search_path = ''/.test(actif));
  assert.ok(!/GRANT[^;]*TO[^;]*(anon|authenticated|PUBLIC)/i.test(actif));
});
await test("7. la doublure en memoire (sql74.ts) suit le vrai SQL : memes listes, memes refus dans le meme ordre, meme format de facture, meme delai", () => {
  // Les controles ne lancent jamais PostgreSQL (H23). Sans cette comparaison, un
  // changement du SQL 74 laisserait la doublure repondre comme avant.
  const doublure = lire("scripts/test-helpers/sql74.ts");
  const corps = (nom: string) => {
    const debut = actif.indexOf(`CREATE OR REPLACE FUNCTION public.${nom}(`);
    assert.ok(debut >= 0, nom);
    const [, dedans] = actif.slice(debut).split("$$");
    return dedans;
  };
  const enTs = (nom: string, suivant: string) => doublure.slice(doublure.indexOf(nom), doublure.indexOf(suivant));
  const mots = (s: string) => [...s.matchAll(/["']([a-z0-9_]+)["']/g)].map((m) => m[1]);
  // Deux « ok » de suite (CRM, puis estimation) n'en font qu'un dans la doublure.
  const suite = (s: string, re: RegExp) => [...s.matchAll(re)].map((m) => m[1]).filter((x, i, t) => !(x === "ok" && t[i - 1] === "ok"));
  const RETOUR = /RETURN '(\w+)'/g;
  const RENVOI = /return "(\w+)"/g;
  const changer = corps("estimation_changer");
  const trancher = corps("envoi_trancher");
  assert.deepEqual(suite(enTs("db.rpc.estimation_changer", "db.rpc.envoi_trancher"), RENVOI), suite(changer, RETOUR));
  assert.deepEqual(suite(enTs("db.rpc.envoi_trancher", "return etat;"), RENVOI), suite(trancher, RETOUR));
  assert.ok(suite(changer, RETOUR).length > 15 && suite(trancher, RETOUR).length > 10, "refus bien lus dans le SQL");
  const listeTs = (nom: string) => mots(new RegExp(`const ${nom} = \\[([^\\]]*)\\]`).exec(doublure)?.[1] ?? "");
  const listeSql = (nom: string) => mots(new RegExp(`${nom} constant text\\[\\] := ARRAY\\[([^\\]]*)\\]`).exec(changer)?.[1] ?? "");
  assert.ok(listeSql("c_ventes").length > 0 && listeSql("c_convenances").length > 0);
  assert.deepEqual([listeTs("VENTES"), listeTs("CONVENANCES")], [listeSql("c_ventes"), listeSql("c_convenances")]);
  assert.deepEqual(listeTs("CRM"), mots(/IN \(([^)]*)\)/.exec(trancher)?.[1] ?? ""));
  for (const f of ["estimation_facture_sans_vente", "estimation_vente_sans_facture"]) {
    assert.deepEqual(mots(/IN \(([^)]*'plus_tard')\)/.exec(corps(f))?.[1] ?? ""), listeTs("VENTES"), f);
  }
  // Refus des deux declencheurs, dans l'ordre.
  assert.deepEqual([...actif.matchAll(/RAISE EXCEPTION '(\w+)'/g)].map((m) => m[1]), ["vente_facturee", "facturation_ordre", "facture_numero", "vente_facturee"]);
  assert.deepEqual([...enTs("const journal = (", "etat.ajouterAuJournal").matchAll(/refus(Vente\(\)|\("(\w+)"\))/g)].map((m) => m[2] ?? "vente_facturee"), ["vente_facturee", "facturation_ordre", "facture_numero"]);
  // Numero de facture et delai de 15 minutes.
  const formats = [...changer.matchAll(/!~ '([^']+)'/g)].map((m) => m[1]);
  assert.equal(formats.length, 2);
  for (const f of formats) assert.ok(doublure.includes(`!/${f}/.test(num)`), f);
  assert.ok(/interval '15 minutes'/.test(trancher) && doublure.includes("15 * 60_000"));
});
await test("7. controle final : apres COMMIT, lecture seule, to_regclass et information_schema, « absent » au lieu d'une erreur", () => {
  const fin = actif.slice(actif.indexOf("COMMIT;") + 7);
  assert.ok(/to_regclass/.test(fin) && /information_schema\.columns/.test(fin) && /'absent'/.test(fin));
  assert.ok(!/::regclass|\b(INSERT INTO|UPDATE public|ALTER|CREATE|DROP)\b/.test(fin));
  // La seule table lue l'est dans un texte execute apres to_regclass : absente, elle n'arrete pas la requete.
  const lues = fin.split("\n").filter((l) => /FROM public\./.test(l));
  assert.ok(lues.length === 1 && /query_to_xml\('SELECT/.test(lues[0]) && /WHEN to_regclass\('public\.reglages_prix'\) IS NULL THEN false ELSE\s*$/.test(fin.slice(0, fin.indexOf(lues[0]))), "aucune table lue directement");
  assert.ok(/^--.*(RETOUR|Retour)/m.test(sql));
});

// --- 8. Copie dans « Elements envoyes » -------------------------------------------------

const ALLUME = { OUTLOOK_COPIE_ENVOYES_ACTIF: "1", IONOS_IMAP_HOST: "imap.fictif.invalid", IONOS_IMAP_USER: "fictif", IONOS_IMAP_PASSWORD: "fictif" };
type Depot = { dossier: string; contenu: string; drapeaux?: string[] };
const faux = (x: { dossiers?: Awaited<ReturnType<ClientImap["list"]>>; casse?: "connexion" | "depot" | "refus" | "muet" } = {}) => {
  const etat = { connexions: 0, depots: [] as Depot[], ferme: 0 };
  const creerClient = (): ClientImap => ({
    connect: async () => { etat.connexions++; if (x.casse === "connexion") throw Object.assign(new Error("panne fictive"), { code: "ECONNREFUSED" }); },
    list: async () => x.dossiers ?? [{ path: "INBOX", name: "INBOX" }, { path: "Boite/Xyz", name: "Xyz", specialUse: "\\Sent", specialUseSource: "extension" }, { path: "Sent", name: "Sent" }],
    append: async (dossier, contenu, drapeaux) => {
      if (x.casse === "depot") throw Object.assign(new Error("coupure fictive"), { code: "ETIMEDOUT" });
      if (x.casse === "refus") return false;
      if (x.casse === "muet") return new Promise(() => {});
      etat.depots.push({ dossier, contenu: contenu.toString("utf8"), drapeaux });
      return { uid: 1 };
    },
    logout: async () => {},
    close: () => void etat.ferme++,
  });
  return { etat, creerClient };
};
const mail = { to: "exemple1@domaine-test.lu", subject: "Sujet fictif", text: "Texte fictif", kind: "estimation_client" as const, unique: true };
await test("8a. copie : meme message, meme numero, dossier marque \\Sent quel que soit son nom, note « lu » et au journal", async () => {
  depart();
  const f = faux();
  assert.deepEqual(await M.sendMail(mail, { env: ALLUME, creerClient: f.creerClient }), { ok: true });
  assert.deepEqual([f.etat.connexions, f.etat.depots.length, f.etat.depots[0].dossier, f.etat.depots[0].drapeaux], [1, 1, "Boite/Xyz", ["\\Seen"]]);
  assert.ok(f.etat.depots[0].contenu.includes(envois[0].messageId!) && f.etat.depots[0].contenu.includes("Sujet fictif"));
  assert.ok(f.etat.ferme >= 1);
  assert.deepEqual(db.tables.email_log.map((l) => [l.success, l.copie_envoyes]), [[true, true]]);
});
await test("8a. eteint par defaut : aucune connexion ; e-mail refuse : aucune copie", async () => {
  for (const env of [{}, { ...ALLUME, OUTLOOK_COPIE_ENVOYES_ACTIF: "" }, { ...ALLUME, OUTLOOK_COPIE_ENVOYES_ACTIF: "true" }, { ...ALLUME, OUTLOOK_COPIE_ENVOYES_ACTIF: "0" }]) {
    depart();
    const f = faux();
    assert.deepEqual(await M.sendMail(mail, { env, creerClient: f.creerClient }), { ok: true });
    assert.equal(f.etat.connexions, 0);
    assert.ok(!("copie_envoyes" in db.tables.email_log[0]));
  }
  depart();
  panne = "perdue";
  const f = faux();
  assert.equal((await M.sendMail(mail, { env: ALLUME, creerClient: f.creerClient })).ok, false);
  assert.equal(f.etat.connexions, 0);
  assert.ok(/^OUTLOOK_COPIE_ENVOYES_ACTIF=\s*$/m.test(lire(".env.example")));
});
await test("8a. copie ratee : l'e-mail reste envoye, un seul essai, note au journal et signalee dans l'admin", async () => {
  const cas: [string, ReturnType<typeof faux>, Record<string, string>][] = [
    ["connexion", faux({ casse: "connexion" }), ALLUME], ["depot", faux({ casse: "depot" }), ALLUME], ["refus", faux({ casse: "refus" }), ALLUME],
    ["aucun dossier marque", faux({ dossiers: [{ path: "Sent", name: "Sent" }, { path: "Éléments envoyés", name: "Éléments envoyés", specialUse: "\\Sent", specialUseSource: "name" }] }), ALLUME],
    ["secrets absents", faux(), { OUTLOOK_COPIE_ENVOYES_ACTIF: "1" }],
  ];
  for (const [nom, f, env] of cas) {
    depart();
    assert.deepEqual(await M.sendMail(mail, { env, creerClient: f.creerClient }), { ok: true }, nom);
    assert.deepEqual([essais, f.etat.depots.length, db.tables.email_log.map((l) => l.copie_envoyes)], [1, 0, [false]], nom);
    db.tables.email_log[0].sent_at = db.tables.email_log[0].created_at = new Date().toISOString();
    assert.equal((await J.chargerJournee(sb)).copiesRatees, 1, nom);
  }
  // Serveur muet : la copie s'arrete, l'e-mail n'attend pas.
  assert.equal(await O.copierEnvoye(async () => Buffer.from("fictif"), new Date(), { env: ALLUME, creerClient: faux({ casse: "muet" }).creerClient, delaiMs: 30 }), false);
  for (const c of ["copies_ratees"]) assert.ok(messages.admin_journee[c]);
});
await test("8b. avant de rouvrir : « Verifiez vos Brouillons et vos Elements envoyes », et l'avertissement si la copie est eteinte", async () => {
  const { EnvoiNonConfirme } = await import("../app/admin/estimations/[id]/EnvoiNonConfirme");
  const ecran = (genre: GenreEnvoi, copieActive: boolean) => rendu(createElement(EnvoiNonConfirme, { id: ID, genre, rouvert: false, copieActive }));
  for (const { genre } of VOIES) {
    const h = ecran(genre, false);
    const [verif, bouton] = [h.indexOf("Vérifiez vos Brouillons et vos Éléments envoyés dans Outlook."), h.indexOf("Rien n'est parti, autoriser un nouvel envoi")];
    assert.ok(verif >= 0 && verif < bouton && h.includes("Il est bien parti"), genre);
    assert.ok(h.includes("La copie dans Éléments envoyés n'est pas activée : en cas de doute, demandez au client."), genre);
    assert.ok(!ecran(genre, true).includes("n'est pas activée"), genre);
  }
});
await test("textes : aucun tiret long ni moyen, memes cles en trois langues", () => {
  const m = ["fr", "en", "de"].map((l) => JSON.parse(lire(`messages/${l}.json`)));
  for (const ns of ["admin_envoi", "admin_visite", "admin_avis", "admin_journee", "admin_prix", "admin_vendeurs", "admin_pilotage", "admin_security_journal", "estimate_questionnaire"]) for (const x of m) {
    assert.deepEqual(Object.keys(x[ns]).sort(), Object.keys(m[0][ns]).sort(), ns);
    if (ns !== "admin_security_journal" && ns !== "admin_pilotage") assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(x[ns])), ns);
  }
});

vrai.log(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
