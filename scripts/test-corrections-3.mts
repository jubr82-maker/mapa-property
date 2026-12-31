// Corrections n° 3 du 27 dec. 2026 : envoi non confirme tranche par Julien,
// raison modifiable, jamais d'ancien tarif, relances des vendeurs.
// En memoire : fausse session, fausse base, faux SMTP. Aucun reseau, aucun
// fichier de cles, donnees fictives seulement.
// Lancement : node --import tsx scripts/test-corrections-3.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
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

for (const k of ["TURNSTILE_SECRET_KEY", "OUTLOOK_BROUILLONS_ACTIF", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"]) delete process.env[k];
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
const db = installFakeSupabase({
  email_log: [], email_preferences: [], reglages_prix: [], reglages_prix_historique: [], prix_officiels_imports: [], prix_officiels_lignes: [], admin_taches: [], admin_taches_cochees: [], quiz: [], publications_semaine: [],
  crm_affaires: [], crm_contacts: [], kyc_dossiers: [], leads: [], reseaux_publications: [], properties: [], faqs: [], vendeurs_suivi: [], vendeurs_relances: [],
});
db.unique.estimation_avis = "estimation_id";
db.unique.vendeurs_relances = "estimation_id,palier";
db.unique.crm_vendeurs_relances = "contact_id,palier";
installerSql74(db);

const require_ = createRequire(import.meta.url);
// Cache de Next : garde une valeur, jamais une erreur.
const cache = new Map<string, unknown>();
(require_("./test-helpers/stubs/next-cache.cjs") as Record<string, unknown>).unstable_cache = (f: (...a: unknown[]) => Promise<unknown>, cles: string[]) => async (...a: unknown[]) => {
  const c = JSON.stringify([cles, a]);
  if (!cache.has(c)) cache.set(c, await f(...a));
  return cache.get(c);
};

type Envoi = { to: unknown; subject?: string; text?: string; html?: string };
const envois: Envoi[] = [];
let essais = 0;
let panne: null | "perdue" | "refus" = null;
(require_("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({
  sendMail: async (m: Envoi) => {
    essais++;
    await new Promise((r) => setTimeout(r, 20));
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
const { EVENEMENTS_VISITE, lireSuivi } = await import("../lib/estimation/visite-suivi");
const J = await import("../lib/pilotage/journee");
const C = await import("../lib/crm/vendeurs");
const D = await import("../lib/crm/vendeurs-crm");
const { nettoyerProjetVente } = await import("../lib/crm/vendeurs-projet");
const { lireTarifs, tarifsPublics } = await import("../lib/estimation/tarifs-visite-publics");
const { loadElenaEntries } = await import("../lib/elena/qa");
const { POST } = await import("../app/api/estimate/route");
const { supabaseService } = await import("../lib/supabase-service");
const { honoraires } = await import("../lib/legal/honoraires");
const { resetRateLimitMemory } = await import("../lib/rate-limit");
const sb = supabaseService();
const { NextIntlClientProvider } = require_("next-intl") as typeof import("next-intl");
const messages = JSON.parse(lire("messages/fr.json"));
const rendu = (e: ReactElement) => plat(renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "fr", messages, timeZone: "Europe/Luxembourg" } as never, e)));

const ID = "00000000-0000-4000-8000-0000000000d1";
const bien = { type: "appartement", commune: "Steinfort", livingSurface: 85, condition: "good", lift: true, replyLang: "fr" };
const avis = A.preparerAvis(bien, A.REGLAGES_VIDES, { annee: 2026 })!;
const change = () => ({ prix: avis.prix, ajustement: 2, surface: 85, fourchettePct: 5, pcts: avis.lignes.map(() => 1), montants: avis.montants.map((m) => ({ montant: m.montant })), langue: "fr" });
const depart = (inputs: Record<string, unknown> = { delaiVente: "3_mois" }) => {
  as("admin");
  // Une seule adresse fictive : son plafond de 6 e-mails par heure repart a zero (controle dans test-audit-5-envoi).
  resetRateLimitMemory();
  [envois.length, essais, panne] = [0, 0, null];
  db.missing.clear();
  cache.clear();
  for (const t of ["estimation_avis", "estimation_envois", "estimation_envois_journal", "estimation_visite_journal", "estimation_raisons_journal", "crm_envois", "crm_envois_journal", "admin_taches_cochees", "vendeurs_relances", "crm_vendeurs_relances"]) db.tables[t] = [];
  db.tables.reglages_prix = lignesTarifs();
  db.tables.estimation_requests = [{ id: ID, created_at: "2026-12-27T08:00:00Z", contact_name: "Client Exemple 1", contact_email: "exemple1@domaine-test.lu", consent: true, locale: "fr", refinement_sent_at: null, inputs: { ...bien, ...inputs }, client_output: {}, internal_output: null, status: "new" }];
};
const rapport = () => {
  const f = new FormData();
  f.set("rapport", new File(["%PDF-1.7 fictif"], "fictif.pdf", { type: "application/pdf" }));
  return f;
};
const ligne = (genre: string) => db.tables.estimation_envois.find((l) => l.genre === genre)!;
const vieillir = (genre: string) => void (ligne(genre).le = "2026-12-20T08:00:00.000Z");
type Rep = { ok: boolean; erreur?: string };

// --- 1. Envoi non confirme ----------------------------------------------------

for (const [genre, envoyer] of [["avis", () => S.envoyerAvisAction(ID, change())], ["rapport", () => V.envoyerRapportAction(ID, rapport())]] as ["avis" | "rapport", () => Promise<Rep>][]) {
  await test(`1. ${genre} non confirme, « Il est bien parti » : note envoye a la date de l'envoi, choix date au journal`, async () => {
    depart();
    panne = "perdue";
    assert.equal((await envoyer()).erreur, "non_confirme");
    panne = null;
    // Un envoi pas termine : aucun choix possible (corrections n° 4).
    ligne(genre).etat = "en_cours";
    for (const c of ["confirme_parti", "rouvert"] as const) assert.equal(((await N.trancherEnvoiAction(ID, genre, c)) as Rep).erreur, "envoi_en_cours");
    ligne(genre).etat = "non_confirme";
    vieillir(genre);
    assert.deepEqual(await N.trancherEnvoiAction(ID, genre, "confirme_parti"), { ok: true });
    assert.deepEqual([ligne(genre).etat, ligne(genre).le], ["envoye", "2026-12-20T08:00:00.000Z"]);
    assert.deepEqual(db.tables.estimation_envois_journal.map((l) => [l.estimation_id, l.genre, l.evenement, typeof l.le]), [[ID, genre, "confirme_parti", "string"]]);
    if (genre === "avis") assert.equal(db.tables.estimation_avis[0].statut, "envoye");
    assert.equal((await envoyer()).erreur, "deja_envoye");
    assert.equal(((await N.trancherEnvoiAction(ID, genre, "rouvert")) as Rep).erreur, "deja_envoye");
    assert.deepEqual([envois.length, db.tables.estimation_envois_journal.length], [1, 1]);
  });
  await test(`1. ${genre} non confirme, « Rien n'est parti » : un nouvel envoi, une seule fois, meme avec dix clics`, async () => {
    depart();
    panne = "perdue";
    await envoyer();
    vieillir(genre);
    const r = await Promise.all(Array.from({ length: 10 }, () => N.trancherEnvoiAction(ID, genre, "rouvert")));
    assert.equal(r.filter((x) => x.ok).length, 1);
    assert.deepEqual(db.tables.estimation_envois_journal.map((l) => l.evenement), ["rouvert"]);
    // Le nouvel envoi se perd aussi : plus de deuxieme reouverture.
    assert.equal((await envoyer()).erreur, "non_confirme");
    vieillir(genre);
    assert.equal(((await N.trancherEnvoiAction(ID, genre, "rouvert")) as Rep).erreur, "deja_rouvert");
    panne = null;
    assert.equal((await envoyer()).erreur, "non_confirme");
    assert.equal(essais, 2);
    assert.deepEqual(await N.trancherEnvoiAction(ID, genre, "confirme_parti"), { ok: true });
  });
}
await test("1. sans session complete, sans SQL 74 ou sur un envoi normal : refuse, rien au journal", async () => {
  depart();
  assert.equal(((await N.trancherEnvoiAction(ID, "avis", "rouvert")) as Rep).ok, false);
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    assert.deepEqual(await N.trancherEnvoiAction(ID, "avis", "rouvert"), { ok: false, erreur: "session" });
  }
  as("admin");
  db.missing.add("estimation_envois");
  assert.equal(((await N.trancherEnvoiAction(ID, "avis", "rouvert")) as Rep).erreur, "sql74");
  assert.equal(db.tables.estimation_envois_journal.length, 0);
});
await test("1. ecran : la phrase et les deux boutons de Julien, mot pour mot, l'avertissement, et un seul bouton apres une reouverture", async () => {
  const { EnvoiNonConfirme } = await import("../app/admin/estimations/[id]/EnvoiNonConfirme");
  const h = rendu(createElement(EnvoiNonConfirme, { id: ID, genre: "avis", rouvert: false, copieActive: false }));
  for (const x of ["Vérifiez vos Brouillons et vos Éléments envoyés dans Outlook.", "Il est bien parti", "Rien n'est parti, autoriser un nouvel envoi", "La copie dans Éléments envoyés n'est pas activée : en cas de doute, demandez au client."]) assert.ok(h.includes(x), x);
  const apres = rendu(createElement(EnvoiNonConfirme, { id: ID, genre: "avis", rouvert: true, copieActive: true }));
  assert.ok(apres.includes("Il est bien parti") && !apres.includes("autoriser un nouvel envoi<"));
  for (const f of ["AvisDeValeur", "VisiteEtRapport"]) assert.ok(/<EnvoiNonConfirme /.test(lire(`app/admin/estimations/[id]/${f}.tsx`)), f);
});

// --- 2. Raison modifiable --------------------------------------------------------

const PAYANTE = { delaiVente: "succession", visiteDemandee: true, visiteTarif: { ht: 350, tva: 17 }, visiteTarifAccepteLe: "2026-12-27T08:00:00Z" };
const raison = () => (db.tables.estimation_requests[0].inputs as { delaiVente: string }).delaiVente;
/** L'ecran envoie ce qu'il montrait : ici, toujours l'etat reel. */
const choisirRaison = (r: string) => V.choisirRaisonAction(ID, r, raison());
const facturer = async (e: "a_facturer" | "facturee" | "payee") => V.changerFacturationAction(ID, e, (await lireSuivi(sb, ID)).facturation, "2026-001");
const historique = () => db.tables.estimation_raisons_journal.map((l) => [l.ancienne, l.nouvelle, typeof l.le]);
await test("2. raison changee avant le rapport : historique date, badge, taches et facturation suivent", async () => {
  depart(PAYANTE);
  const visite = async () => (await J.chargerJournee(sb)).taches.find((t) => t.cle === `visite:${ID}`)?.detail as Record<string, unknown> | undefined;
  assert.equal((await visite())?.visite, "payante");
  assert.deepEqual(await choisirRaison("3_mois"), { ok: true });
  assert.equal((await visite())?.visite, "gratuite", "la tache suit la raison");
  const v = T.lireVisite(db.tables.estimation_requests[0].inputs as Record<string, unknown>);
  assert.deepEqual([v.parcours, v.demandee, v.tarif, v.surDevis, v.aConfirmer], ["vente", true, null, false, false], "plus rien a facturer");
  assert.equal(((await facturer("facturee")) as Rep).erreur, "facturation_vente", "une vente ne se facture pas");
  assert.deepEqual(await choisirRaison("banque"), { ok: true });
  assert.equal(((await V.envoyerRapportAction(ID, rapport())) as Rep).erreur, "non_paye", "convenance : de nouveau a payer");
  assert.deepEqual(historique(), [["succession", "3_mois", "string"], ["3_mois", "banque", "string"]]);
  assert.equal(((await choisirRaison("banque")) as Rep).erreur, "raison_identique");
  const page = lire("app/admin/estimations/[id]/page.tsx");
  assert.ok(/facturation=\{/.test(page) && /historique=\{/.test(page));
});
await test("2. facturee ou payee : passage en Vente refuse, une autre Convenance reste permise ; remise a facturer : permis", async () => {
  for (const etat of ["facturee", "payee"] as const) {
    depart(PAYANTE);
    // Corrections n° 5 : facturee d'abord, retour d'un seul cran a la fois.
    assert.deepEqual(await facturer("facturee"), { ok: true });
    if (etat === "payee") assert.deepEqual(await facturer("payee"), { ok: true });
    for (const r of T.RAISONS_VENTE) assert.deepEqual(await choisirRaison(r), { ok: false, erreur: "raison_facturee" });
    assert.deepEqual([raison(), historique()], ["succession", []]);
    assert.deepEqual(await choisirRaison("separation"), { ok: true });
    if (etat === "payee") assert.deepEqual(await facturer("facturee"), { ok: true });
    assert.deepEqual(await facturer("a_facturer"), { ok: true });
    assert.deepEqual(await choisirRaison("annee"), { ok: true });
  }
  assert.match(plat(messages.admin_visite.erreur_raison_facturee), /Passage en Vente impossible.*facturée ou payée/);
});
await test("2. rapport parti : raison verrouillee ; envoi non confirme : verrouillee aussi ; rouvert : de nouveau modifiable", async () => {
  depart();
  panne = "perdue";
  await V.envoyerRapportAction(ID, rapport());
  assert.equal(((await choisirRaison("annee")) as Rep).erreur, "raison_envoi");
  vieillir("rapport");
  assert.deepEqual(await N.trancherEnvoiAction(ID, "rapport", "rouvert"), { ok: true });
  assert.deepEqual(await choisirRaison("annee"), { ok: true });
  panne = null;
  assert.deepEqual(await V.envoyerRapportAction(ID, rapport()), { ok: true });
  for (const r of T.RAISONS.filter((x) => x !== "annee")) assert.equal(((await choisirRaison(r)) as Rep).erreur, "raison_verrouillee", r);
  assert.equal(raison(), "annee");
});
await test("2. sans session ou sans SQL 74 : aucun changement sans historique", async () => {
  for (const table of ["estimation_raisons_journal", "estimation_envois", "estimation_visite_journal"]) {
    depart(PAYANTE);
    db.missing.add(table);
    assert.equal(((await choisirRaison("banque")) as Rep).ok, false, table);
    assert.equal(raison(), "succession", table);
  }
  depart(PAYANTE);
  as("no_second_factor");
  assert.deepEqual(await choisirRaison("banque"), { ok: false, erreur: "session" });
});
await test("2. ecran : liste a choix des huit raisons ; verrouillee : liste fermee, raison ecrite", async () => {
  const { ChoisirRaison } = await import("../app/admin/estimations/[id]/ChoisirRaison");
  const raisons = T.RAISONS.map((r) => [r, r] as [string, string]);
  const base = { id: ID, raisons, parcours: "convenance" as const, vue: "succession", actuelle: "succession", verrou: null, historique: ["27/12/2026 : Succession, puis Banque"] };
  const libre = rendu(createElement(ChoisirRaison, base));
  assert.equal(libre.match(/<option/g)?.length, 9);
  assert.ok(!/<select[^>]*disabled/.test(libre) && libre.includes("Succession, puis Banque") && libre.includes("Convenance"));
  const texte = messages.admin_visite.erreur_raison_verrouillee as string;
  const ferme = rendu(createElement(ChoisirRaison, { ...base, verrou: texte }));
  assert.ok(/<select[^>]*disabled/.test(ferme) && ferme.includes(plat(texte)));
});

// --- 3. Jamais d'ancien tarif ---------------------------------------------------

const PRIX = /\d[\d.,\s]*(€|EUR)/;
const ILLISIBLE: [string, () => void][] = [
  ["base en panne", () => void db.missing.add("reglages_prix")],
  ["aucune ligne", () => void (db.tables.reglages_prix = [])],
  ["un tarif manque", () => void (db.tables.reglages_prix = lignesTarifs().slice(1))],
];
await test("3. plus aucun tarif de secours dans le code ; illisible ou incomplet : aucun tarif", async () => {
  const code = ["lib", "app", "components"].flatMap((d) => (readdirSync(join(root, d), { recursive: true }) as string[]).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => join(d, f)));
  assert.deepEqual(code.filter((f) => /\bTARIFS_(DEFAUT|HT|TAUX)\b|visite_(appartement|maison|grand)_ht["']?\s*[:,]\s*\d/.test(lire(f))), []);
  assert.ok(!/\b(350|500|650)\b/.test(lire("lib/estimation/tarifs-visite.ts").replace(/^\s*(\/\/|\*|\/\*).*$/gm, "").replace(/SEUILS_M2 = [^\n]*/, "")));
  for (const [nom, casser] of ILLISIBLE) {
    depart();
    casser();
    assert.deepEqual([await lireTarifs(), await tarifsPublics()], [null, null], nom);
  }
  // La panne n'est jamais gardee : des que la base repond, le bon tarif revient.
  depart();
  assert.deepEqual(await tarifsPublics(), TARIFS);
});
await test("3. pages, FAQ, honoraires, Elena et chatbot : « tarif communique sur demande », aucun montant de visite", async () => {
  const { TarifsVisite } = await import("../components/legal/TarifsVisite");
  const DIT = { fr: /tarif communiqué sur demande/i, en: /price given on request/i, de: /Preis auf Anfrage/i };
  for (const l of ["fr", "en", "de"] as const) {
    const bloc = plat(renderToStaticMarkup(createElement(TarifsVisite, { langue: l, tarifs: null })));
    assert.equal(bloc.match(new RegExp(DIT[l].source, "gi"))?.length, 3, l);
    assert.ok(!PRIX.test(bloc), l);
    const textes = [...honoraires[l].sections.flatMap((s) => s.paragraphs).filter((p) => p.includes("{tarif")).map((p) => T.remplirTarifs(p, null, l))];
    assert.ok(textes.length, l);
    for (const t of textes) assert.ok(DIT[l].test(plat(t)) && !/\{tarif|409|585|760/.test(t), `${l} : ${plat(t).slice(0, 200)}`);
  }
  assert.ok(!PRIX.test(plat(renderToStaticMarkup(createElement(TarifsVisite, { langue: "lb", tarifs: null })))));
  depart();
  db.missing.add("reglages_prix");
  const elena = plat(JSON.stringify((await loadElenaEntries()).entries.map((e) => e.answer)));
  assert.ok(DIT.fr.test(elena) && DIT.en.test(elena) && DIT.de.test(elena) && !/\{tarif|409[.,]50|585[.,]00|760[.,]50/.test(elena));
});
let visiteur = 1;
// La vraie base date chaque demande et la marque « nouvelle » (DEFAULT) : sans cela, « Aujourd'hui » ne la lit pas.
db.defauts.estimation_requests = () => ({ created_at: new Date().toISOString(), status: "new" });
const poster = async (c: Record<string, unknown>) => {
  db.tables.estimation_requests = [];
  envois.length = 0;
  const corps = { type: "appartement", state: "good", country: "LU", commune: "Steinfort", locality: "Steinfort", livingSurface: 85, condition: "good", energy: "D", bedrooms: 2, bathrooms: 1, floorType: "middle", lift: true, adresseBien: "1 rue de l'Exemple", contactFirstName: "Client", contactLastName: "Exemple Un", contactEmail: "exemple1@domaine-test.lu", rgpdConsent: true, locale: "fr", replyLang: "fr", delaiVente: "succession", ...c };
  const r = await POST(new Request("http://local.test/api/estimate", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${visiteur++}` }, body: JSON.stringify(corps) }));
  return { status: r.status, json: (await r.json()) as Record<string, unknown>, inputs: (db.tables.estimation_requests[0]?.inputs ?? null) as Record<string, unknown> | null };
};
await test("3. visite payante demandee sans tarif lisible : acceptee, sans montant, notee « tarif a confirmer »", async () => {
  depart();
  db.missing.add("reglages_prix");
  const r = await poster({ visiteDemandee: true });
  assert.deepEqual([r.status, r.json.tarifAConfirmer], [200, true], JSON.stringify(r.json));
  const v = T.lireVisite(r.inputs);
  assert.deepEqual([v.demandee, v.tarif, v.accepteLe, v.surDevis, v.aConfirmer], [true, null, null, false, true]);
  const client = envois.filter((e) => JSON.stringify(e.to).includes("domaine-test.lu"));
  for (const e of client) assert.ok(!/409|350,00/.test(e.text ?? ""));
  const t = (await J.chargerJournee(sb)).taches.find((x) => x.cle.startsWith("visite:"));
  assert.equal((t?.detail as { visite?: string })?.visite, "a_confirmer");
  assert.match(plat(messages.admin_journee.visite_a_confirmer), /tarif à confirmer/);
  const Q = await import("../lib/estimation/estimate-questionnaire-logic");
  assert.equal(Q.stepReady("visite", { ...Q.INITIAL_STATE, type: "appartement", livingSurface: "85", delaiVente: "succession", visite: "oui" }, 2026, null), true, "le formulaire ne bloque pas");
});
await test("3. aucun e-mail avec un prix de visite : avis et affinage en attente, rien de note ; une vente, sans prix, part", async () => {
  for (const [nom, casser] of ILLISIBLE) {
    depart({ delaiVente: "succession" });
    casser();
    assert.equal(((await S.envoyerAvisAction(ID, change())) as Rep).erreur, "tarifs", nom);
    assert.equal(((await S.emailAvisAction(ID, change())) as Rep).erreur, "tarifs", nom);
    const affinage = await G.sendRefinement(ID);
    assert.deepEqual([affinage.ok, "reason" in affinage && affinage.reason], [false, "tarifs"], nom);
    assert.equal(db.tables.estimation_requests[0].refinement_sent_at, null);
    assert.deepEqual([essais, db.tables.estimation_envois.filter((l) => l.etat !== "pret").length], [0, 0], nom);
  }
  // Base de nouveau lisible : le meme avis part, avec le tarif du jour.
  db.missing.clear();
  db.tables.reglages_prix = lignesTarifs({ ...TARIFS, appartement: 400 });
  assert.deepEqual(await S.envoyerAvisAction(ID, change()), { ok: true });
  assert.ok(plat(envois[0].text ?? "").includes("400 € HT + TVA 17 %"));
  depart({ delaiVente: "3_mois" });
  db.tables.reglages_prix = [];
  assert.deepEqual(await S.envoyerAvisAction(ID, change()), { ok: true });
  // Sans les liens : le code aleatoire du lien de preferences peut contenir « HT ».
  const sansLiens = (envois[0].text ?? "").replace(/https:\/\/\S+/g, "");
  assert.ok(sansLiens.length > 200 && !/TTC|HT/.test(sansLiens));
});
await test("3. Aujourd'hui : alerte « Tarifs illisibles : verifier Pilotage », absente quand les tarifs se lisent", async () => {
  for (const [nom, casser] of ILLISIBLE) {
    depart();
    casser();
    assert.equal((await J.chargerJournee(sb)).tarifsIllisibles, true, nom);
  }
  depart();
  assert.equal((await J.chargerJournee(sb)).tarifsIllisibles, false);
  assert.equal(plat(messages.admin_journee.tarifs_illisibles), "Tarifs illisibles : vérifier Pilotage");
  assert.ok(/donnees\.tarifsIllisibles \?/.test(lire("app/admin/_journee/Journee.tsx")));
});

// --- 4. Relances ------------------------------------------------------------------

const NOW = new Date("2026-12-27T08:00:00.000Z");
const vieux = "2026-05-01T08:00:00.000Z";
const TEXTE = { objet: "Votre projet immobilier", corps: "Ceci est un texte de relance de test assez long." };
const empreinte = (e: string) => `empreinte-${e}`;
const vendeur = (delai: string, accord: boolean) => {
  depart();
  Object.assign(db.tables.estimation_requests[0], { created_at: vieux, inputs: { commune: "Mamer", delaiVente: delai, optSixMois: true, ...(accord ? { relanceAccord: true, relanceAccordLe: vieux } : {}) } });
};
await test("4b. Convenance : relance a 6 mois seulement avec l'accord ; sans accord, aucune relance, dans les deux parcours", async () => {
  const v = (delai: string, accord_le: string | null) => C.paliersDe({ statut: "a_rappeler", statut_le: vieux, delai: delai as never, cree_le: vieux, accord_le });
  for (const r of T.RAISONS_CONVENANCE) assert.deepEqual(v(r, vieux), [{ palier: "valeur_6m", le: "2026-11-01T08:00:00.000Z" }], r);
  for (const r of [...T.RAISONS, "plus_tard"]) assert.deepEqual(v(r, null), [], r);
  assert.deepEqual(C.paliersDe({ statut: "parti_ailleurs", statut_le: vieux, delai: "3_mois", cree_le: vieux, accord_le: null }), []);
  // De bout en bout : la case « nouvelle estimation tous les 6 mois » ne vaut pas accord.
  for (const r of [...T.RAISONS_CONVENANCE, "annee", "6_mois"]) {
    vendeur(r, false);
    assert.equal((await C.chargerVendeurs(sb, NOW)).relances.length, 0, r);
    const palier = T.parcoursDe(r) === "vente" ? "annee_3m" as const : "valeur_6m" as const;
    assert.equal(await C.envoyerRelance(sb, { id: ID, palier, ...TEXTE, qui: "admin" }, NOW, undefined, empreinte), "introuvable");
    assert.equal(essais, 0);
    vendeur(r, true);
    assert.deepEqual((await C.chargerVendeurs(sb, NOW)).relances.map((x) => x.palier), [palier], r);
  }
});
await test("4b. l'accord est une case a part, jamais cochee d'avance, datee par le serveur ; la phrase exacte est dans le texte", async () => {
  const f = lire("components/forms/EstimateQuestionnaire.tsx");
  assert.ok(/<CheckLine checked=\{s\.relanceAccord\}[^\n]*>\s*\{t\("opt_followup"\)\}/.test(f) && /NOT_STORED[^\n]*"relanceAccord"/.test(f));
  const Q = await import("../lib/estimation/estimate-questionnaire-logic");
  assert.equal(Q.INITIAL_STATE.relanceAccord, false);
  const b: Record<string, unknown> = { delaiVente: "valeur_seule", relanceAccord: true, relanceAccordLe: "2001-01-01" };
  nettoyerProjetVente(b, NOW);
  assert.equal(b.relanceAccordLe, NOW.toISOString());
  assert.ok(plat(messages.vendeur_relances.projet_corps).includes("Si vous envisagez de vendre, la visite d'estimation est gratuite et sans engagement."), messages.vendeur_relances.projet_corps); // formule du 31 dec. 2026
});
for (const [nom, envoyer, table] of [
  ["estimateur", () => C.envoyerRelance(sb, { id: ID, palier: "valeur_6m", ...TEXTE, qui: "admin" }, NOW, undefined, empreinte), "vendeurs_relances"],
  ["CRM", () => D.envoyerRelanceCrm(sb, { contactId: ID, palier: "parti_6m", ...TEXTE, qui: "admin" }, NOW, undefined, empreinte, { contact: (async () => ({ id: ID, reference: "C-0000-0001", prenom: "Client", nom: "Exemple 1", email: "exemple1@domaine-test.lu", langue: "fr", roles: ["vendeur"], fusionne_dans: null })) as never }), "crm_vendeurs_relances"],
] as [string, () => Promise<string>, string][]) {
  const pret = () => {
    vendeur("succession", true);
    db.tables.crm_vendeurs_partis = [{ contact_id: ID, depuis_le: vieux }];
    db.tables.crm_contacts = [{ id: ID, consentement_offres: true, communes: ["Mamer"] }];
  };
  await test(`4a. relance ${nom} : cinq clics en meme temps, un seul e-mail ; reponse perdue : jamais un deuxieme ; refus net : nouvel essai possible`, async () => {
    pret();
    const r = await Promise.all(Array.from({ length: 5 }, envoyer));
    assert.deepEqual([envois.length, essais, r.filter((x) => x === "ok").length], [1, 1, 1], JSON.stringify(r));
    pret();
    panne = "perdue";
    assert.equal(await envoyer(), "non_confirme");
    panne = null;
    assert.notEqual(await envoyer(), "ok");
    // Corrections n° 4 : l'envoi est note « non confirme », la decision « envoyee » attend le choix de Julien.
    assert.deepEqual([essais, db.tables[table].length, db.tables[nom === "CRM" ? "crm_envois" : "estimation_envois"].map((l) => l.etat).join()], [1, 0, "non_confirme"]);
    pret();
    panne = "refus";
    assert.equal(await envoyer(), "echec");
    assert.equal(db.tables[table].length, 0, "place rendue");
    panne = null;
    assert.equal(await envoyer(), "ok");
    assert.equal(envois.length, 1);
  });
}

// --- Textes et SQL ------------------------------------------------------------------

await test("textes : memes cles en trois langues, aucun tiret long ni moyen, chaque erreur possible est ecrite", () => {
  const m = ["fr", "en", "de"].map((l) => JSON.parse(lire(`messages/${l}.json`)));
  for (const ns of ["admin_envoi", "admin_visite", "admin_avis", "admin_journee", "admin_prix", "admin_vendeurs", "estimate_questionnaire", "vendeur_relances"]) for (const x of m) {
    assert.deepEqual(Object.keys(x[ns]).sort(), Object.keys(m[0][ns]).sort(), ns);
    assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(x[ns])), ns);
  }
  for (const c of ["session", "introuvable", "valeurs", "deja_rouvert", "journal", "sql74", "enregistrement", "statut", "envoi_en_cours", "deja_envoye", "reponse"]) assert.ok(`erreur_${c}` in m[0].admin_envoi, c);
  for (const c of ["sql74", "raison_verrouillee", "raison_envoi", "raison_facturee", "raison_identique", "journal", "autre_onglet"]) assert.ok(`erreur_${c}` in m[0].admin_visite, c);
  // Journal de securite : chaque choix de Julien y a son libelle.
  for (const x of m) for (const d of [...["avis", "rapport"].flatMap((g) => [`${g}_confirme_parti`, `${g}_rouvert`]), ...EVENEMENTS_VISITE.map((e) => `visite_${e}`), "raison_choisie", "rapport_visite"]) assert.ok(x.admin_security_journal[`detail_${d}`], d);
  assert.ok("erreur_tarifs" in m[0].admin_avis && "erreur_tarifs" in m[0].admin_outlook && "erreur_non_confirme" in m[0].admin_vendeurs);
});
await test("SQL 74 : additif, rejouable, droits fermes, controle apres le COMMIT, aucune donnee personnelle", () => {
  const sql = lire("supabase/manual/74_suivi_des_visites_payantes.sql");
  const actif = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  assert.ok(!/\b(DROP TABLE|DROP COLUMN|DELETE FROM|TRUNCATE TABLE)\b/i.test(actif));
  for (const t of ["estimation_visite_journal", "estimation_envois", "estimation_envois_journal", "estimation_raisons_journal"]) {
    assert.ok(new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${t}\\b`).test(actif), t);
    assert.ok(new RegExp(`ALTER TABLE public\\.${t}\\s+ENABLE ROW LEVEL SECURITY`).test(actif), t);
  }
  assert.ok(/ON CONFLICT[^;]*DO NOTHING/.test(actif), "un tarif deja regle n'est jamais ecrase");
  assert.ok(actif.indexOf("COMMIT;") < actif.lastIndexOf("present"));
  assert.ok(!/\b(email|nom|telephone|adresse|ip)\s+(text|inet)/i.test(actif));
});
await test("aucun appel exterieur pendant ces controles", () => assert.deepEqual(db.blocked, []));

vrai.log(`\n${ok} OK, ${ko} ECHEC`);
if (ko) process.exit(1);
