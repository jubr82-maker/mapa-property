// Deux parcours de l'estimation, tarifs de la visite et textes visiteurs
// (corrections du matin, 27 dec. 2026).
// En memoire : fausse session, fausse base, faux SMTP. Aucun reseau, aucun
// .env.local, donnees fictives seulement.
// Lancement : node --import tsx scripts/test-parcours-tarifs.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerSql74 } from "./test-helpers/sql74";
import { lignesTarifs, TARIFS as D } from "./test-helpers/tarifs";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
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
    vrai.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 1500) : e}`);
  }
};

for (const k of ["TURNSTILE_SECRET_KEY", "OUTLOOK_BROUILLONS_ACTIF", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"]) delete process.env[k];
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
const db = installFakeSupabase({
  estimation_requests: [], estimation_avis: [], estimation_visite_journal: [], email_log: [], email_preferences: [], reglages_prix: lignesTarifs(),reglages_prix_historique: [],
  prix_officiels_imports: [], prix_officiels_lignes: [], admin_taches: [], admin_taches_cochees: [], quiz: [], publications_semaine: [], crm_affaires: [], kyc_dossiers: [], leads: [], reseaux_publications: [], properties: [],
});
installerSql74(db);
type Envoi = { to: unknown; subject?: string; text?: string; html?: string; attachments?: { filename: string; content: Buffer }[] };
const envois: Envoi[] = [];
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: Envoi) => void envois.push(m) });

const T = await import("../lib/estimation/tarifs-visite");
const V = await import("../lib/estimation/visite-suivi");
const A = await import("../app/admin/estimations/visite-actions");
const R = await import("../app/admin/reglages-prix/actions");
const { POST } = await import("../app/api/estimate/route");
const { lireTarifs, TARIFS_VISITE_TAG } = await import("../lib/estimation/tarifs-visite-publics");
const { chargerJournee } = await import("../lib/pilotage/journee");
const { supabaseService } = await import("../lib/supabase-service");
const { honoraires } = await import("../lib/legal/honoraires");

const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const ID = "00000000-0000-4000-8000-0000000000f1";

// --- Regles de calcul --------------------------------------------------------

await test("huit raisons : quatre VENTE, quatre CONVENANCE, dans l'ordre ; tout le reste n'a pas de parcours", () => {
  assert.deepEqual(T.RAISONS.map((r) => [r, T.parcoursDe(r)]), [
    ["3_mois", "vente"], ["6_mois", "vente"], ["annee", "vente"], ["achat_vente", "vente"],
    ["succession", "convenance"], ["separation", "convenance"], ["banque", "convenance"], ["valeur_seule", "convenance"],
  ]);
  for (const x of ["", null, undefined, "vente", "autre", 3, {}]) assert.equal(T.parcoursDe(x), null);
  const libelles = ["Vendre tout de suite", "Vendre dans les 6 mois", "Vendre dans l'année", "Acheter un autre bien et vendre celui-ci", "Succession", "Séparation", "Banque ou refinancement", "Évaluation à un motif précis (succession, séparation, dossier bancaire)"];
  const q = JSON.parse(lire("messages/fr.json")).estimate_questionnaire as Record<string, string>;
  assert.equal(plat(q.q_sale_title), "Pourquoi souhaitez-vous une estimation ?");
  assert.deepEqual(T.RAISONS.map((r) => plat(q[`sale_${r}`])), libelles);
});

await test("prix montre « 350 € HT + TVA 17 % » ; total pour la comptabilite seulement, jamais ecrit dans le code", () => {
  const total = (ht: number, tva = D.tva) => T.facturationDe(T.tarifDe(ht, tva)).total;
  assert.deepEqual([total(D.appartement), total(D.maison), total(D.grand)], [409.5, 585, 760.5]);
  assert.deepEqual([D.appartement, D.maison, D.grand, D.tva], [350, 500, 650, 17]);
  assert.deepEqual(["fr", "en", "de", "lb"].map((l) => plat(T.prixHt(T.tarifDe(350, 17), l))), ["350 € HT + TVA 17 %", "€350 excl. VAT + VAT 17%", "350 € netto + MwSt. 17 %", "350 € ouni TVA + TVA 17 %"]);
  assert.deepEqual(T.facturationDe(T.tarifDe(350, 17)), { ht: 350, montantTva: 59.5, total: 409.5 });
  assert.equal(total(350, 16), 406, "un autre taux change le total");
  assert.equal(total(333.33), 390, "arrondi au centime");
  const code = ["lib", "app", "components", "messages"].flatMap((d) => (readdirSync(join(root, d), { recursive: true }) as string[]).filter((f) => /\.(ts|tsx|json)$/.test(f)).map((f) => join(d, f)));
  // Les commentaires peuvent citer un exemple ; les textes et le code, jamais.
  const durs = code.filter((f) => /\b(409[.,]50?|760[.,]50?)\b/.test(lire(f).replace(/^\s*(\/\/|\*|\/\*).*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "")));
  assert.deepEqual(durs, [], "montant TTC ecrit en dur");
});

await test("seuils : 150 m² pour un appartement, 350 m² pour une maison, inclus", () => {
  const ht = (type: string, m2: number) => T.tarifVisite(type, m2, D)?.ht;
  assert.deepEqual([ht("appartement", 150), ht("appartement", 150.5), ht("appartement", 151)], [350, 650, 650]);
  assert.deepEqual([ht("maison", 350), ht("maison", 350.5), ht("maison", 351)], [500, 650, 650]);
});

await test("sur devis : immeuble, terrain, commerce ou bureau, et surface inconnue", () => {
  for (const type of ["immeuble", "terrain", "commerce", "autre", undefined]) assert.equal(T.tarifVisite(type, 100, D), null, String(type));
  assert.equal(T.tarifVisite("maison", "", D), null);
});

// --- Demande du visiteur -----------------------------------------------------

let visiteur = 1;
const corps = { type: "appartement", state: "good", country: "LU", commune: "Steinfort", locality: "Steinfort", livingSurface: 85, condition: "good", energy: "D", bedrooms: 2, bathrooms: 1, floorType: "middle", lift: true, adresseBien: "1 rue de l'Exemple", contactFirstName: "Client", contactLastName: "Exemple Un", contactEmail: "exemple1@domaine-test.lu", rgpdConsent: true, locale: "fr", replyLang: "fr", delaiVente: "succession" };
const poster = async (c: Record<string, unknown>) => {
  for (const t of ["estimation_requests", "estimation_avis"]) db.tables[t] = [];
  envois.length = 0;
  const r = await POST(new Request("http://local.test/api/estimate", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${visiteur++}` }, body: JSON.stringify({ ...corps, ...c }) }));
  return { status: r.status, json: (await r.json()) as Record<string, unknown>, inputs: (db.tables.estimation_requests[0]?.inputs ?? null) as Record<string, unknown> | null };
};

/** Accord comme le navigateur l'envoie : le texte exact de la case cochee. */
const accord = (ht: number, tva = 17) => ({ ht, tva, texte: (JSON.parse(lire("messages/fr.json")).estimate_questionnaire.tariff_accept as string).replace("{tarif}", T.prixHt({ ht, tva }, "fr")) });

await test("route : raison obligatoire et prise dans la liste ; sinon rien n'est enregistre", async () => {
  for (const delaiVente of [undefined, "", "autre"]) {
    const r = await poster({ delaiVente });
    assert.equal(r.status, 400, String(delaiVente));
    assert.equal(r.inputs, null);
  }
});

await test("route : parcours VENTE, visite gratuite, aucun tarif demande ni garde", async () => {
  const r = await poster({ delaiVente: "3_mois", visiteDemandee: true, tarifAccepte: accord(350), visiteTarif: { ht: 1, tva: 0 }, visiteTarifEcart: true });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const v = T.lireVisite(r.inputs);
  assert.deepEqual([v.parcours, v.demandee, v.surDevis, v.tarif, v.accepteLe], ["vente", true, false, null, null]);
  assert.ok(!/payant|350/.test(envois.find((e) => JSON.stringify(e.to).includes("domaine-test.lu"))?.text ?? ""));
});

await test("route : parcours CONVENANCE, visite payante refusee sans un accord valable (montant, taux et texte qui le dit)", async () => {
  for (const tarifAccepte of [undefined, true, "350", 350, { ht: 350, tva: 17 }, { ht: 350, tva: 17, texte: "J'accepte." }, { ...accord(350), ht: 1 }]) {
    const r = await poster({ visiteDemandee: true, tarifAccepte });
    assert.equal(r.status, 409, String(tarifAccepte));
    assert.equal(r.json.error, "tarif_change");
    assert.equal(r.inputs, null, "rien d'enregistre");
    assert.equal(envois.length, 0, "rien d'envoye");
  }
});

await test("route : accord donne, tarif et date poses par le serveur", async () => {
  const r = await poster({ visiteDemandee: true, tarifAccepte: accord(350), visiteTarifAccepteLe: "2001-01-01T00:00:00.000Z" });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const v = T.lireVisite(r.inputs);
  assert.deepEqual([v.parcours, v.demandee, v.surDevis, v.tarif, v.texte, v.aConfirmer], ["convenance", true, false, { ht: 350, tva: 17 }, accord(350).texte, false]);
  assert.ok(Math.abs(Date.parse(v.accepteLe!) - Date.now()) < 60_000);
});

await test("route : sans visite, l'avis en ligne reste gratuit ; type sur devis : demande sans montant", async () => {
  const sans = await poster({ visiteDemandee: false });
  assert.deepEqual([sans.status, sans.inputs?.visiteTarif, sans.inputs?.visiteSurDevis], [200, undefined, undefined]);
  const devis = await poster({ type: "commerce", livingSurface: 90, visiteDemandee: true });
  assert.equal(devis.status, 200, JSON.stringify(devis.json));
  assert.deepEqual([devis.inputs?.visiteSurDevis, devis.inputs?.visiteTarif, devis.inputs?.visiteTarifAccepteLe], [true, undefined, undefined]);
});

await test("ecran : tarif HT + TVA avant l'envoi, case jamais cochee d'avance, oubliee au rechargement", async () => {
  const c = lire("components/forms/EstimateQuestionnaire.tsx");
  const Q = await import("../lib/estimation/estimate-questionnaire-logic");
  assert.equal(Q.INITIAL_STATE.tarifAccepte, null);
  assert.ok(/NOT_STORED[^\n]*"tarifAccepte"/.test(c));
  const s = { ...Q.INITIAL_STATE, type: "appartement" as const, livingSurface: "85", delaiVente: "succession" as const };
  assert.equal(Q.stepReady("visite", { ...s, visite: "oui" }, 2026, D), false, "visite payante sans accord : bloquee");
  assert.equal(Q.stepReady("visite", { ...s, visite: "oui", tarifAccepte: accord(350) }, 2026, D), true);
  assert.equal(Q.stepReady("visite", { ...s, visite: "oui", tarifAccepte: accord(350) }, 2026, { ...D, appartement: 400 }), false, "tarif change : accord a redonner");
  assert.equal(Q.stepReady("visite", { ...s, visite: "non" }, 2026, D), true);
  assert.ok(Q.stepsFor("appartement").indexOf("visite") < Q.stepsFor("appartement").indexOf("coordonnees"), "tarif montre avant l'envoi");
  for (const l of ["fr", "en", "de"]) {
    const q = JSON.parse(lire(`messages/${l}.json`)).estimate_questionnaire as Record<string, string>;
    assert.ok(Object.values(q).some((x) => /J'accepte le tarif de \{|I accept the price of \{|Ich akzeptiere den Preis von \{/.test(x)), `${l} : phrase d'accord`);
  }
});

// --- Admin : paiement et rapport ---------------------------------------------

const demande = (inputs: Record<string, unknown>) => {
  as("admin");
  envois.length = 0;
  db.missing.clear();
  db.tables.estimation_visite_journal = [];
  db.tables.estimation_envois = [];
  db.tables.estimation_avis = [];
  db.tables.estimation_requests = [{ id: ID, created_at: "2026-12-27T08:00:00Z", contact_name: "Client Exemple 1", contact_email: "exemple1@domaine-test.lu", consent: true, locale: "fr", inputs: { type: "appartement", commune: "Steinfort", livingSurface: 85, replyLang: "fr", ...inputs }, client_output: {}, internal_output: null, status: "new" }];
};
const PAYANTE = { delaiVente: "succession", visiteDemandee: true, visiteTarif: { ht: 350, tva: 17 }, visiteTarifAccepteLe: "2026-12-27T08:00:00Z" };
/** L'ecran envoie l'etat qu'il montrait : ici, toujours l'etat reel. */
const facturer = async (e: "a_facturer" | "facturee" | "payee") => A.changerFacturationAction(ID, e, (await V.lireSuivi(supabaseService(), ID)).facturation, "2026-001");
const rapport = (contenu = "%PDF-1.7 fictif", nom = "Client Exemple 1.pdf") => {
  const f = new FormData();
  f.set("rapport", new File([contenu], nom, { type: "application/pdf" }));
  return f;
};

await test("admin : sans session complete, aucune action de visite", async () => {
  demande(PAYANTE);
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    for (const r of [await facturer("payee"), await A.devisEnvoyeAction(ID), await A.envoyerRapportAction(ID, rapport())]) assert.equal(r.ok, false, qui);
  }
  assert.equal(envois.length + db.tables.estimation_visite_journal.length, 0);
});

await test("rapport d'une convenance bloque par le serveur tant que ce n'est pas paye, puis envoye", async () => {
  demande(PAYANTE);
  assert.deepEqual(await A.envoyerRapportAction(ID, rapport()), { ok: false, erreur: "non_paye" });
  assert.equal(envois.length, 0);
  assert.deepEqual(await facturer("facturee"), { ok: true });
  assert.deepEqual(await A.envoyerRapportAction(ID, rapport()), { ok: false, erreur: "non_paye" }, "facturee ne veut pas dire payee");
  assert.deepEqual(await facturer("payee"), { ok: true });
  // Corrections n° 5 : retour d'un seul cran.
  assert.deepEqual(await facturer("a_facturer"), { ok: false, erreur: "facturation_ordre" });
  assert.deepEqual(await facturer("facturee"), { ok: true });
  assert.deepEqual(await A.envoyerRapportAction(ID, rapport()), { ok: false, erreur: "non_paye" }, "paiement retire : de nouveau bloque");
  assert.deepEqual(await facturer("payee"), { ok: true });
  assert.deepEqual(await A.envoyerRapportAction(ID, rapport()), { ok: true });
  assert.equal(envois.length, 1);
  assert.ok(envois[0].text!.includes("Julien Brebion, directeur immobilier chez MAPA Property"));
  assert.ok(!envois[0].attachments![0].filename.includes("Client"), "nom du fichier sans le nom du client");
  assert.deepEqual(db.tables.estimation_visite_journal.map((l) => l.evenement), ["facturee", "paye", "facturee", "paye"], "chaque changement est une ligne datee");
  assert.deepEqual(db.tables.estimation_envois.map((l) => [l.genre, l.etat]), [["rapport", "envoye"]]);
  assert.ok(/\ble\s+timestamptz NOT NULL DEFAULT now\(\)/i.test(lire("supabase/manual/74_suivi_des_visites_payantes.sql")), "date posee par la base");
});

await test("convenance sans visite demandee, base du suivi absente ou illisible : rapport bloque aussi", async () => {
  demande({ delaiVente: "banque" });
  assert.deepEqual(await A.envoyerRapportAction(ID, rapport()), { ok: false, erreur: "non_paye" });
  demande(PAYANTE);
  db.missing.add("estimation_visite_journal");
  assert.deepEqual(await A.envoyerRapportAction(ID, rapport()), { ok: false, erreur: "non_paye" });
  assert.deepEqual(await facturer("payee"), { ok: false, erreur: "sql74" });
  db.missing.clear();
  assert.equal(envois.length, 0);
  assert.equal(V.rapportBloque("convenance", { paye: false }), "non_paye");
  assert.equal(V.rapportBloque("vente", { paye: false }), null);
  assert.equal(V.rapportBloque(null, { paye: true }), "raison");
});

await test("vente : rapport libre, aucun paiement a noter ; fichier qui n'est pas un PDF refuse", async () => {
  demande({ delaiVente: "annee", visiteDemandee: true });
  assert.deepEqual(await facturer("payee"), { ok: false, erreur: "facturation_vente" });
  assert.deepEqual(await A.envoyerRapportAction(ID, rapport("<html>")), { ok: false, erreur: "fichier" });
  assert.deepEqual(await A.envoyerRapportAction(ID, rapport()), { ok: true });
});

await test("ecran admin : bouton du rapport desactive avec la raison ecrite, badges Vente et Convenance, aucune facture", () => {
  const c = lire("app/admin/estimations/[id]/VisiteEtRapport.tsx");
  assert.ok(/data-envoyer-rapport[^>]*disabled=\{|disabled=\{[^>]*data-envoyer-rapport/.test(c.replace(/\n/g, " ")) && /data-raison/.test(c));
  const m = JSON.parse(lire("messages/fr.json"));
  assert.ok(/pay/i.test(m.admin_visite.bloque_paiement) && /comptabilit/i.test(m.admin_visite.facture));
  assert.deepEqual([m.admin_estimations.list.parcours_vente, m.admin_estimations.list.parcours_convenance], ["Vente", "Convenance"]);
  assert.ok(!/creerFacture|genererFacture|facture-pdf/.test(c + lire("app/admin/estimations/visite-actions.ts")));
});

await test("Aujourd'hui : l'avis dit Vente ou Convenance, le devis a envoyer est une tache jusqu'au clic", async () => {
  demande(PAYANTE);
  const autre = "00000000-0000-4000-8000-0000000000f2";
  db.tables.estimation_requests.push({ ...db.tables.estimation_requests[0], id: autre, inputs: { type: "terrain", commune: "Mamer", delaiVente: "banque", visiteDemandee: true, visiteSurDevis: true } });
  const demain = new Date(Date.now() + 3 * 3_600_000).toISOString();
  db.tables.estimation_avis = [{ estimation_id: ID, avis: { type: "appartement", commune: "Steinfort" }, langue: "fr", statut: "a_faire", recu_le: new Date().toISOString(), echeance: demain }];
  const taches = async () => (await chargerJournee(supabaseService())).taches.map((t) => t.detail as Record<string, unknown>);
  const avant = await taches();
  assert.ok(avant.some((d) => d.genre === "avis" && d.parcours === "convenance" && d.visite === "payante"), JSON.stringify(avant));
  assert.ok(avant.some((d) => d.genre === "devis" && d.type === "terrain"), JSON.stringify(avant));
  assert.deepEqual(await A.devisEnvoyeAction(ID), { ok: false, erreur: "valeurs" }, "pas de devis pour un tarif fixe");
  assert.deepEqual(await A.devisEnvoyeAction(autre), { ok: true });
  assert.ok(!(await taches()).some((d) => d.genre === "devis"));
});

await test("reglages : tarif et taux changes par Julien, historique date, site rafraichi, valeurs absurdes refusees", async () => {
  as("admin");
  db.tables.reglages_prix = lignesTarifs();
  db.tables.reglages_prix_historique = [];
  session.revalidated.length = 0;
  for (const valeur of [0, -1, Number.NaN, 350.001, 30_000]) assert.equal((await R.changerReglagesAction([{ genre: "montant", cle: "visite_appartement_ht", valeur }], "")).ok, false, String(valeur));
  assert.equal((await R.changerReglagesAction([{ genre: "divers", cle: "visite_tva", valeur: 45 }], "")).ok, false);
  assert.deepEqual(await R.changerReglagesAction([{ genre: "montant", cle: "visite_appartement_ht", valeur: 400 }, { genre: "divers", cle: "visite_tva", valeur: 16 }], "Motif fictif"), { ok: true, n: 2 });
  const t = (await lireTarifs())!;
  assert.deepEqual([t.appartement, t.tva, T.facturationDe(T.tarifVisite("appartement", 85, t)!).total], [400, 16, 464]);
  assert.deepEqual(db.tables.reglages_prix_historique.map((h) => [h.cle, h.ancienne, h.nouvelle]), [["visite_appartement_ht", 350, 400], ["visite_tva", 17, 16]]);
  assert.ok(session.revalidated.includes(`tag:${TARIFS_VISITE_TAG}`));
  // Corrections n° 4 : l'accord sur l'ancien montant est garde tel quel, et Julien le confirme.
  const r = await poster({ visiteDemandee: true, tarifAccepte: accord(350) });
  const v = T.lireVisite(r.inputs);
  assert.deepEqual([r.status, v.tarif, v.ecart, v.aConfirmer], [200, { ht: 350, tva: 17 }, true, true]);
  db.tables.reglages_prix = lignesTarifs();
});

// --- Textes lus par les visiteurs --------------------------------------------

type Texte = { ou: string; texte: string };
const textes: Texte[] = [];
const plonger = (o: unknown, ou: string) => {
  if (typeof o === "string") textes.push({ ou, texte: plat(o) });
  else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) plonger(v, `${ou}.${k}`);
};
for (const l of ["fr", "en", "de"]) for (const [ns, v] of Object.entries(JSON.parse(lire(`messages/${l}.json`)))) if (!/^(admin|security)/.test(ns)) plonger(v, `${l}.${ns}`);
for (const d of ["quiz", "reseaux", "estimation"]) for (const f of readdirSync(join(root, "messages", d))) plonger(JSON.parse(lire(`messages/${d}/${f}`)), `${d}/${f}`);
const elena = JSON.parse(lire("lib/elena/elena-qa.json"));
plonger(elena, "elena");
plonger(honoraires, "honoraires");
plonger(JSON.parse(lire("lib/email/modeles-emails.json")), "modeles-emails");
plonger(lire("public/llms.txt").split("\n"), "llms.txt");
// Le reste de ce qu'Elena peut dire : ses reponses figees et la consigne donnee
// a l'IA, calculees par le vrai code (l'ancien chatbot-knowledge.ts est retire).
const { reponsesVerrouillees } = await import("./test-helpers/elena-verrouillee");
const { elenaSystem } = await import("../lib/elena/claude-answer");
const { FILE_ENTRIES } = await import("../lib/elena/qa");
const avantElena = textes.length;
for (const r of reponsesVerrouillees()) plonger(r.texte, `elena-verrouillee.${r.langue}.${r.sujet}`);
for (const l of ["fr", "en", "de"] as const) plonger(elenaSystem({ entries: FILE_ENTRIES, faqs: [], properties: [] }, l).split("\n"), `elena-consigne.${l}`);
const ditesParElena = textes.slice(avantElena);

// « Expertise » au sens d'une evaluation, dans les quatre langues.
const EXPERTISE = /expertis|gutachten|appraisal/i;
// Promesse d'un chiffre ou d'une fourchette tout de suite, en ligne.
const PROMESSE = [
  /(simulateur|en ligne|estimation|gratuit|minutes)[^.]{0,70}\bfourchette/i, /\bfourchette[^.]{0,70}(en ligne|gratuit|minutes|simulateur|la visite)/i, /estimation (instantan|imm[ée]diate)/i,
  /(simulator|online|valuation|free)[^.]{0,60}\b(price|indicative|free) range/i, /\b(price|indicative|first) range[^.]{0,60}(online|free|minutes|visit)/i, /instant (valuation|estimate)/i,
  /(rechner|simulator|online|kostenlos)[^.]{0,60}(richt|preis|wert|indikative )spanne/i, /(richt|preis|wert|indikative )spanne[^.]{0,60}(online|kostenlos|minuten|besichtigung)/i, /sofort(ige )?(schätzung|bewertung)/i,
  /präisspan[^.]{0,40}online/i,
];
// Ancienne regle : visite gratuite « dans le cadre d'un mandat », sur devis sinon.
const MANDAT = /(estimation|visite)[^.]{0,80}mandat (de vente potentiel|exclusif)|mandat de vente potentiel|sur devis (en dehors|hors mandat)|potential sale mandate|prospective sale mandate|möglichen Verkaufs(auftrags|mandats)/i;
// Fourchettes legitimes : prix publies du marche, budget d'une recherche, avis de valeur fait par Julien.
const PERMIS = /\.(seo_long\.city_|searches_page\.|value_opinion\.)/;

await test("les controles de textes reconnaissent bien les anciennes phrases", () => {
  const promet = (x: string) => PROMESSE.some((r) => r.test(x));
  for (const x of ["Le simulateur du site vous donne gratuitement une fourchette indicative.", "Obtenez une première fourchette en ligne", "The website's simulator gives you a free indicative range.", "Get a first price range online", "Der Rechner der Website gibt Ihnen kostenlos eine Richtspanne.", "Kritt eng éischt Präisspan online"]) assert.ok(promet(x), x);
  for (const x of ["L'estimation avec visite est gratuite dans le cadre d'un mandat de vente potentiel", "free as part of a potential sale mandate", "im Rahmen eines möglichen Verkaufsauftrags kostenlos"]) assert.ok(MANDAT.test(x), x);
  assert.ok(textes.length > 3000, `${textes.length} textes lus`);
});

await test("aucun « expertise » dans les textes visiteurs, quatre langues", () => {
  assert.deepEqual(textes.filter((x) => EXPERTISE.test(x.texte)).map((x) => `${x.ou} : ${x.texte.slice(0, 120)}`), []);
});

await test("aucune promesse de fourchette ou d'estimation instantanee, aucune visite gratuite « dans le cadre d'un mandat »", () => {
  const fautes = textes.filter((x) => !PERMIS.test(x.ou) && (PROMESSE.some((r) => r.test(x.texte)) || MANDAT.test(x.texte)));
  assert.deepEqual(fautes.map((x) => `${x.ou} : ${x.texte.slice(0, 160)}`), []);
  assert.ok(ditesParElena.length > 300, `${ditesParElena.length} textes d'Elena lus`);
  assert.deepEqual(ditesParElena.filter((x) => /simulateur vous donne une fourchette|simulator gives you an indicative range|Simulator gibt Ihnen eine indikative Spanne/.test(x.texte)).map((x) => x.ou), []);
});

await test("Elena et honoraires : les deux parcours, tarif rempli par les reglages, aucun {tarif} visible", () => {
  for (const id of ["E042", "E043", "E047"]) {
    const e = (elena.entries ?? elena).find((x: { id: string }) => x.id === id);
    for (const l of ["fr", "en", "de"] as const) {
      const r = plat(T.remplirTarifs(e.answer[l], D, l));
      assert.ok(r.includes(plat(T.aPartirDe(D, l))) && !/\{tarif|TTC|incl\. VAT|inkl\. MwSt|409/.test(r), `${id} ${l} : ${r}`);
      assert.ok(/gratuit|free|kostenlos/.test(r), `${id} ${l}`);
    }
  }
  for (const l of ["fr", "en", "de"]) {
    const r = plat(T.remplirTarifs(JSON.stringify((honoraires as Record<string, unknown>)[l] ?? honoraires), D, l));
    for (const ht of [350, 500, 650]) assert.ok(r.includes(plat(T.prixHt(T.tarifDe(ht, 17), l))), `${l} ${ht}`);
    assert.ok(!/\{tarif|409|585|760/.test(r), l);
  }
  // Partout ou {tarif} est ecrit, la page qui l'affiche passe par remplirTarifs ou par next-intl avec la valeur.
  for (const f of ["lib/faq/data.ts", "lib/elena/qa.ts", "components/seo/LongContent.tsx", "app/[locale]/legal/honoraires/page.tsx"]) assert.ok(/remplirTarifs\(|avecTarifs\(/.test(lire(f)), f);
  assert.ok(/tarif/.test(lire("components/seo/IntentSections.tsx")) && /tarif/.test(lire("app/api/chatbot/route.ts")));
});

await test("SQL 74a : lecture seule, contenu public seulement", () => {
  const sql = lire("supabase/manual/74a_lecture_textes_fourchette.sql").replace(/--.*$/gm, "");
  assert.ok(!/\b(UPDATE|INSERT|DELETE|ALTER|DROP|CREATE|GRANT|REVOKE|TRUNCATE)\b/i.test(sql));
  assert.equal(sql.split(";").filter((x) => x.trim()).length, 1, "une seule requete");
  assert.deepEqual([...sql.matchAll(/FROM public\.(\w+)/g)].map((m) => m[1]).sort(), ["blog_posts", "blog_standard_ending", "city_experiences", "city_photos", "faqs", "listing_templates", "properties", "properties_offmarket_public", "property_searches", "site_content"]);
});

Object.assign(console, vrai);
console.log(`${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
