// Corrections n° 2 du 27 dec. 2026 : raison obligatoire, envoi unique, visite
// jusqu'au choix de Julien, tarif a jour partout, page Honoraires, relance.
// En memoire : fausse session, fausse base, faux SMTP, faux Outlook. Aucun
// reseau, aucun fichier de cles, donnees fictives seulement.
// Lancement : node --import tsx scripts/test-corrections-2.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { as, session } from "./test-helpers/fake-next";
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
  estimation_requests: [], estimation_avis: [], estimation_envois: [], estimation_visite_journal: [], estimation_envois_journal: [], estimation_raisons_journal: [], email_log: [], email_preferences: [], reglages_prix: lignesTarifs(),reglages_prix_historique: [],
  prix_officiels_imports: [], prix_officiels_lignes: [], admin_taches: [], admin_taches_cochees: [], quiz: [], publications_semaine: [], crm_affaires: [], kyc_dossiers: [], leads: [], reseaux_publications: [], properties: [], faqs: [],
});
installerSql74(db);
db.unique.estimation_avis = "estimation_id";
db.defauts.estimation_visite_journal = () => ({ le: new Date().toISOString() });

const require_ = createRequire(import.meta.url);
// Vrai comportement du cache de Next : une valeur gardee le reste jusqu'a ce que son etiquette soit rafraichie.
const cache = new Map<string, { valeur: unknown; tags: string[] }>();
const faux = require_("./test-helpers/stubs/next-cache.cjs") as Record<string, unknown>;
faux.unstable_cache = (f: (...a: unknown[]) => Promise<unknown>, cles: string[], o: { tags?: string[] }) => async (...a: unknown[]) => {
  const c = JSON.stringify([cles, a]);
  if (!cache.has(c)) cache.set(c, { valeur: await f(...a), tags: o?.tags ?? [] });
  return cache.get(c)!.valeur;
};
faux.revalidateTag = (t: string) => {
  session.revalidated.push(`tag:${t}`);
  for (const [k, v] of cache) if (v.tags.includes(t)) cache.delete(k);
};

type Envoi = { to: unknown; attachments?: { filename: string }[] };
const envois: Envoi[] = [];
let attente = 0;
/** « perdue » : le serveur accepte l'e-mail puis la reponse se perd. « refus » : rien n'est parti. */
let panne: null | "perdue" | "refus" = null;
let essais = 0;
(require_("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({
  sendMail: async (m: Envoi) => {
    essais++;
    if (attente) await new Promise((r) => setTimeout(r, attente));
    if (panne === "refus") throw Object.assign(new Error("refus fictif"), { code: "EAUTH" });
    envois.push(m);
    if (panne === "perdue") throw Object.assign(new Error("coupure fictive"), { code: "ETIMEDOUT" });
  },
});

const S = await import("../app/admin/estimations/avis-actions");
const V = await import("../app/admin/estimations/visite-actions");
const { trancherEnvoiAction } = await import("../app/admin/estimations/envoi-actions");
const E = await import("../lib/estimation/envoi-unique");
const A = await import("../lib/estimation/avis");
const T = await import("../lib/estimation/tarifs-visite");
const R = await import("../app/admin/reglages-prix/actions");
const J = await import("../lib/pilotage/journee");
const { POST } = await import("../app/api/admin/estimations/route");
const { loadElenaEntries } = await import("../lib/elena/qa");
const { tarifsPublics } = await import("../lib/estimation/tarifs-visite-publics");
const { supabaseService } = await import("../lib/supabase-service");
const { resetRateLimitMemory } = await import("../lib/rate-limit");
const sb = supabaseService();

const ID = "00000000-0000-4000-8000-0000000000c1";
const bien = { type: "appartement", commune: "Steinfort", livingSurface: 85, condition: "good", lift: true, replyLang: "fr" };
const avis = A.preparerAvis(bien, A.REGLAGES_VIDES, { annee: 2026 })!;
const change = (x: Record<string, unknown> = {}) => ({ prix: avis.prix, ajustement: 2, surface: 85, fourchettePct: 5, pcts: avis.lignes.map(() => 1), montants: avis.montants.map((m) => ({ montant: m.montant })), langue: "fr", ...x });
const depart = (inputs: Record<string, unknown> = { delaiVente: "3_mois" }) => {
  as("admin");
  // Une seule adresse fictive : son plafond de 6 e-mails par heure repart a zero (controle dans test-audit-5-envoi).
  resetRateLimitMemory();
  [envois.length, attente, panne, essais] = [0, 0, null, 0];
  db.missing.clear();
  db.evalOr = true;
  for (const t of ["estimation_avis", "estimation_envois", "estimation_visite_journal", "estimation_envois_journal", "estimation_raisons_journal", "admin_taches_cochees"]) db.tables[t] = [];
  db.tables.estimation_requests = [{ id: ID, created_at: "2026-12-27T08:00:00Z", contact_name: "Client Exemple 1", contact_email: "exemple1@domaine-test.lu", consent: true, locale: "fr", inputs: { ...bien, ...inputs }, client_output: {}, internal_output: null, status: "new" }];
};
const rapport = () => {
  const f = new FormData();
  f.set("rapport", new File(["%PDF-1.7 fictif"], "fictif.pdf", { type: "application/pdf" }));
  return f;
};
const cles = async () => (await J.chargerJournee(sb)).taches.map((t) => t.cle);
const etat = (genre: string) => db.tables.estimation_envois.find((l) => l.genre === genre)?.etat;

// --- 1. Raison obligatoire -----------------------------------------------------

const poster = (corps: Record<string, unknown>) => POST(new Request("http://localhost/api/admin/estimations", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost", host: "localhost" }, body: JSON.stringify({ type: "appartement", commune: "Steinfort", price_mid: 500000, ...corps }) }));
await test("1a. creation a la main : refusee sans raison ou hors liste, acceptee avec chacune des 8", async () => {
  depart();
  db.tables.estimation_requests = [];
  for (const delaiVente of [undefined, "", "plus_tard", "autre"]) {
    const r = await poster({ delaiVente });
    assert.deepEqual([r.status, ((await r.json()) as { error: string }).error], [400, "raison"], String(delaiVente));
  }
  assert.equal(db.tables.estimation_requests.length, 0);
  assert.equal(T.RAISONS.length, 8);
  for (const r of T.RAISONS) assert.equal((await poster({ delaiVente: r })).status, 200, r);
  assert.deepEqual(db.tables.estimation_requests.map((d) => (d.inputs as { delaiVente: string }).delaiVente), [...T.RAISONS]);
  const f = lire("app/admin/estimations/new/NewEstimationForm.tsx");
  assert.ok(/<select[^\n]*value=\{f\.delaiVente\} required/.test(f) && f.includes('<option value="">{t("new.choisir")}</option>'));
});

await test("1b et 1c. demande sans raison : avis, rapport, brouillon, copie et « envoye » refuses par le serveur", async () => {
  for (const delaiVente of [undefined, "", "inconnue"]) {
    depart({ delaiVente });
    const refus = { ok: false, erreur: "raison" };
    assert.deepEqual(await S.envoyerAvisAction(ID, change()), refus);
    assert.deepEqual(await S.brouillonAvisAction(ID, change()), refus);
    assert.deepEqual(await S.emailAvisAction(ID, change()), refus);
    assert.deepEqual(await S.marquerEnvoyeAction(ID, change()), refus);
    assert.deepEqual(await V.envoyerRapportAction(ID, rapport()), refus);
    assert.equal(essais + db.tables.estimation_envois.length, 0);
    assert.ok((await cles()).includes(`raison:${ID}`));
  }
});

await test("1b. raison choisie dans la liste : la tache part, les envois s'ouvrent", async () => {
  depart({ delaiVente: undefined, adresseBien: "chiffre:fictif" });
  assert.deepEqual(await V.choisirRaisonAction(ID, "autre", ""), { ok: false, erreur: "valeurs" });
  assert.deepEqual(await V.choisirRaisonAction(ID, "succession", ""), { ok: true });
  const i = db.tables.estimation_requests[0].inputs as Record<string, unknown>;
  assert.deepEqual([i.delaiVente, i.adresseBien, i.commune], ["succession", "chiffre:fictif", "Steinfort"], "le reste de la demande est intact");
  assert.ok(!(await cles()).some((c) => c.startsWith("raison:")));
  assert.deepEqual(await V.envoyerRapportAction(ID, rapport()), { ok: false, erreur: "non_paye" }, "succession : le paiement reste exige");
  assert.equal((await S.envoyerAvisAction(ID, change())).ok, true);
});

await test("1b. plus de 10 demandes sans raison : aucune n'est oubliee, une tache regroupe les autres ; supprimee : absente", async () => {
  depart();
  db.tables.estimation_requests = Array.from({ length: 1203 }, (_, n) => ({ id: `d${n}`, created_at: new Date(Date.UTC(2026, 0, 1) + n * 60_000).toISOString(), status: n === 0 ? "deleted" : "new", inputs: { ...bien, delaiVente: n === 1 ? "banque" : undefined } }));
  const t = (await J.chargerJournee(sb)).taches.filter((x) => x.cle.startsWith("raison:"));
  assert.equal(t.length, 11);
  assert.deepEqual(t.find((x) => x.cle === "raison:autres")!.detail, { genre: "raisons", n: 1191 });
});

await test("sans session admin complete : les nouvelles actions sont refusees", async () => {
  depart({ delaiVente: undefined, visiteDemandee: true });
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    for (const r of [await V.choisirRaisonAction(ID, "3_mois", ""), await V.changerVisiteAction(ID, "planifiee", "a_planifier"), await S.abandonnerBrouillonAction(ID)]) assert.deepEqual(r, { ok: false, erreur: "session" }, qui);
    assert.ok((await poster({ delaiVente: "3_mois" })).status >= 400);
  }
  assert.equal(db.tables.estimation_visite_journal.length, 0);
});

// --- 2. Aucun double envoi -----------------------------------------------------

type Rep = { ok: boolean; erreur?: string; quand?: { date: string; heure: string } };
for (const [nom, genre, envoyer] of [["avis", "avis", () => S.envoyerAvisAction(ID, change())], ["rapport", "rapport", () => V.envoyerRapportAction(ID, rapport())]] as [string, "avis" | "rapport", () => Promise<Rep>][]) {
  await test(`2. ${nom} : trois envois en meme temps, un seul part ; les autres recoivent la date et l'heure`, async () => {
    depart();
    attente = 300;
    const r = await Promise.all([envoyer(), envoyer(), envoyer()]);
    assert.deepEqual([envois.length, essais, r.filter((x) => x.ok).length], [1, 1, 1], JSON.stringify(r));
    const fr = JSON.parse(lire("messages/fr.json"));
    for (const x of [...r.filter((y) => !y.ok), await envoyer()]) {
      assert.equal(x.erreur, "deja_envoye", JSON.stringify(x));
      for (const ns of ["admin_avis", "admin_visite"]) {
        const m = plat((fr[ns].erreur_deja_envoye as string).replace("{date}", x.quand!.date).replace("{heure}", x.quand!.heure));
        assert.match(m, /^Déjà envoyé le \d{1,2}[ /][\p{L}\d.]+[ /]\d{4} à \d{2}[:h]\d{2}\.$/u, m);
      }
    }
    assert.equal(envois.length, 1);
    assert.equal(etat(genre), "envoye");
  });
  await test(`2. ${nom}, cas rare 1 : e-mail accepte mais reponse perdue, aucun deuxieme essai, rien ne repart`, async () => {
    depart();
    panne = "perdue";
    const r = await envoyer();
    assert.deepEqual([r.ok, r.erreur, envois.length, essais], [false, "non_confirme", 1, 1]);
    panne = null;
    // Corrections n° 4 : l'envoi est termine, donc note « non confirme » tout de suite, sans delai.
    assert.equal(etat(genre), "non_confirme");
    assert.equal((await envoyer()).erreur, "non_confirme");
    if (genre === "avis") for (const f of [S.emailAvisAction, S.marquerEnvoyeAction, S.enregistrerAvisAction]) assert.equal(((await f(ID, change())) as Rep).erreur, "non_confirme");
    assert.equal(envois.length, 1);
    // La ligne vieillit : elle ne redevient jamais « prete » toute seule.
    db.tables.estimation_envois[0].le = "2026-12-20T08:00:00Z";
    for (let i = 0; i < 3; i++) assert.equal((await envoyer()).erreur, "non_confirme");
    assert.equal(envois.length, 1);
    // Corrections n° 3 : seul le choix de Julien (envoi-actions.ts) tranche.
    assert.deepEqual(await trancherEnvoiAction(ID, genre, "confirme_parti"), { ok: true });
    assert.equal((await envoyer()).erreur, "deja_envoye");
    assert.equal(envois.length, 1);
  });
  await test(`2. ${nom} : refus net du serveur d'e-mail, rien n'est parti, un nouvel essai reste possible`, async () => {
    depart();
    panne = "refus";
    assert.equal((await envoyer()).erreur, "envoi");
    assert.equal(etat(genre), "pret");
    panne = null;
    assert.equal((await envoyer()).ok, true);
    assert.equal(envois.length, 1);
  });
  await test(`2. ${nom} : preversion, rien n'est parti, donc jamais note « envoye »`, async () => {
    depart();
    process.env.VERCEL_ENV = "preview";
    try {
      assert.equal((await envoyer()).erreur, "envoi");
      assert.deepEqual([essais, etat(genre)], [0, "pret"]);
    } finally {
      delete process.env.VERCEL_ENV;
    }
  });
  await test(`2. ${nom} : SQL 74 pas lance, rien ne part`, async () => {
    depart();
    db.missing.add("estimation_envois");
    assert.equal((await envoyer()).erreur, "sql74");
    assert.equal(essais, 0);
  });
}
await test("2. reservation : 20 demandes en meme temps, une seule gagne, mise a jour conditionnelle sur « pret »", async () => {
  depart();
  const r = await Promise.all(Array.from({ length: 20 }, async () => {
    const x = await E.reserverEnvoi(sb, ID, "avis");
    if (x.ok) await E.passerEnvoi(sb, ID, "avis", ["en_cours"], "envoye");
    return x;
  }));
  assert.equal(r.filter((x) => x.ok).length, 1);
  assert.match(lire("lib/estimation/envoi-unique.ts"), /update\(\{ etat: "en_cours"[^\n]*\.eq\("etat", "pret"\)\.select/);
  // Aucun autre chemin n'envoie ces deux documents.
  for (const f of ["app/admin/estimations/avis-actions.ts", "app/admin/estimations/visite-actions.ts"]) {
    const c = lire(f);
    assert.equal(c.match(/await sendMail\(/g)?.length, 1, f);
    assert.ok(c.indexOf("await reserverEnvoi(") < c.indexOf("await sendMail(") && /unique: true/.test(c), f);
  }
});

const { ImapFlow } = (await import("imapflow")) as unknown as { ImapFlow: { prototype: Record<string, unknown> } };
let depots = 0;
let depotPerdu = false;
Object.assign(ImapFlow.prototype, {
  connect: async () => undefined,
  list: async () => [{ path: "Drafts", name: "Drafts", specialUse: "\\Drafts" }],
  append: async () => {
    depots++;
    if (depotPerdu) throw Object.assign(new Error("coupure fictive"), { code: "NoConnection" });
    return { destination: "Drafts" };
  },
  logout: async () => undefined,
  close: () => undefined,
});
const OUTLOOK = { OUTLOOK_BROUILLONS_ACTIF: "1", IONOS_IMAP_HOST: "imap.fictif.invalid", IONOS_IMAP_USER: "fictif", IONOS_IMAP_PASSWORD: "fictif" };
await test("2. avis, cas rare 2 : deja en brouillon dans Outlook, le site ne l'envoie plus et n'en fait pas un deuxieme", async () => {
  Object.assign(process.env, OUTLOOK);
  try {
    for (const perdu of [false, true]) {
      depart();
      [depots, depotPerdu] = [0, perdu];
      attente = 100;
      const r = await Promise.all([S.brouillonAvisAction(ID, change()), S.brouillonAvisAction(ID, change()), S.envoyerAvisAction(ID, change())]);
      assert.equal(depots + envois.length, 1, JSON.stringify(r));
      depart();
      depots = 0;
      const b = await S.brouillonAvisAction(ID, change());
      assert.deepEqual(b, perdu ? { ok: false, erreur: "incertain" } : { ok: true });
      assert.equal(etat("avis"), "brouillon");
      for (const f of [S.envoyerAvisAction, S.brouillonAvisAction, S.enregistrerAvisAction, S.emailAvisAction]) assert.equal(((await f(ID, change())) as Rep).erreur, "brouillon_existe");
      assert.deepEqual([depots, envois.length], [1, 0]);
      // Brouillon supprime par Julien : seul son clic rouvre l'envoi.
      assert.deepEqual(await S.abandonnerBrouillonAction(ID), { ok: true });
      assert.deepEqual(await S.envoyerAvisAction(ID, change()), { ok: true });
      assert.equal((await S.abandonnerBrouillonAction(ID)).ok, false, "un avis envoye ne se rouvre pas");
      assert.equal(envois.length, 1);
    }
  } finally {
    for (const k of Object.keys(OUTLOOK)) delete process.env[k];
  }
});

await test("2. brouillon depose avant le SQL 74 : l'envoi par le site est refuse aussi, jusqu'au clic de Julien", async () => {
  depart();
  assert.deepEqual(await S.enregistrerAvisAction(ID, change()), { ok: true });
  Object.assign(db.tables.estimation_avis[0], { statut: "brouillon_outlook", valide_le: "2026-12-27T09:00:00Z" });
  assert.equal(((await S.envoyerAvisAction(ID, change())) as Rep).erreur, "brouillon_existe");
  assert.equal(envois.length, 0);
  assert.deepEqual(await S.abandonnerBrouillonAction(ID), { ok: true });
  assert.deepEqual(await S.envoyerAvisAction(ID, change()), { ok: true });
});

await test("2. avis parti dont le statut n'a pas pu etre note : sa tache se ferme, puis disparait le lendemain", async () => {
  depart();
  assert.deepEqual(await S.envoyerAvisAction(ID, change()), { ok: true });
  Object.assign(db.tables.estimation_avis[0], { statut: "a_faire", valide_le: null });
  const tache = async () => (await J.chargerJournee(sb)).taches.find((t) => t.cle === `avis:${ID}`);
  assert.equal((await tache())?.fermee, true);
  assert.equal((await J.chargerJournee(sb)).chiffres.avis, 0);
  db.tables.estimation_envois[0].le = "2026-12-01T08:00:00Z";
  assert.equal(await tache(), undefined);
});

// --- 3. Visite jusqu'au choix de Julien ------------------------------------------

await test("3. visite demandee : tache presente avant et apres l'avis, fermee seulement par planifiee ou refusee", async () => {
  for (const choix of ["planifiee", "refusee"] as const) {
    depart({ delaiVente: "3_mois", visiteDemandee: true });
    const cle = `visite:${ID}`;
    assert.ok((await cles()).includes(cle), "avant l'avis");
    assert.deepEqual(await S.envoyerAvisAction(ID, change()), { ok: true });
    db.tables.estimation_avis[0].valide_le = "2026-12-01T08:00:00Z"; // avis envoye il y a longtemps
    assert.ok((await cles()).includes(cle), "apres l'avis");
    db.tables.estimation_requests[0].status = "closed";
    assert.ok((await cles()).includes(cle), "demande close : la visite reste a traiter");
    assert.equal((await J.cocherAutomatique(sb, cle, true)).ok, false, "pas de simple coche");
    assert.deepEqual(await V.changerVisiteAction(ID, choix, "a_planifier"), { ok: true });
    assert.ok(!(await cles()).includes(cle), choix);
    assert.deepEqual(await V.changerVisiteAction(ID, "a_planifier", choix), { ok: true });
    assert.ok((await cles()).includes(cle), "remise a planifier");
  }
  depart({ delaiVente: "3_mois", visiteDemandee: false });
  assert.deepEqual(await V.changerVisiteAction(ID, "planifiee", "a_planifier"), { ok: false, erreur: "valeurs" });
  assert.ok(!(await cles()).some((c) => c.startsWith("visite:")));
  depart({ delaiVente: "3_mois", visiteDemandee: true });
  db.missing.add("estimation_visite_journal");
  assert.ok((await cles()).includes(`visite:${ID}`), "SQL 74 absent : la tache reste");
});

// --- 4. Tarif a jour partout -------------------------------------------------------

await test("4. tarif change dans Pilotage : Elena, FAQ, pages et e-mails lisent la nouvelle valeur, le cache est vide", async () => {
  depart();
  cache.clear();
  db.tables.reglages_prix = lignesTarifs();
  const elena = async () => plat(JSON.stringify((await loadElenaEntries()).entries.map((e) => e.answer)));
  const ancien = plat(T.aPartirDe(TARIFS, "fr"));
  assert.ok((await elena()).includes(ancien), "tarif de depart");
  // Le cache garde vraiment : un changement direct en base ne se voit pas.
  db.tables.reglages_prix = lignesTarifs({ ...TARIFS, appartement: 300 });
  assert.ok((await elena()).includes(ancien), "le faux cache garde l'ancienne valeur");
  assert.deepEqual(await R.changerReglagesAction([{ genre: "montant", cle: "visite_appartement_ht", valeur: 200 }], "Motif fictif"), { ok: true, n: 1 });
  const e = await elena();
  assert.ok(e.includes("200 € HT + TVA 17 %") && !e.includes(ancien), "Elena : 200 € HT + TVA 17 %");
  assert.equal((await tarifsPublics())?.appartement, 200);
  // Chaque lecteur passe par la meme source, aucun tarif par defaut cache.
  for (const f of ["app/api/chatbot/route.ts", "lib/elena/qa.ts", "lib/faq/data.ts", "app/[locale]/services/estimer/page.tsx", "app/[locale]/legal/honoraires/page.tsx", "components/seo/IntentSections.tsx", "components/seo/LongContent.tsx", "app/api/estimate/route.ts"]) {
    const c = lire(f);
    assert.ok(/(tarifsPublics|lireTarifs)\(\)/.test(c), f);
  }
  const { chargerDossier, corpsAvis } = await import("../lib/estimation/avis-serveur");
  depart({ delaiVente: "succession" });
  assert.ok(plat(corpsAvis((await chargerDossier(sb, ID))!)).includes("200 € HT + TVA 17 %"), "e-mail de l'avis");
  db.tables.reglages_prix = lignesTarifs();
  cache.clear();
});

// --- 5. Page Honoraires --------------------------------------------------------------

/** Contenu d'un composant serveur, sans le mettre en page. */
const rendu = async (e: ReactNode) => plat(renderToStaticMarkup(e as ReactElement));
await test("5. bloc « Évaluation à un motif précis » (30 dec. 2026) : HT + TVA, jamais de TTC, sur devis, 4 langues", async () => {
  const { TarifsVisite } = await import("../components/legal/TarifsVisite");
  const ATTENDU = { fr: "Évaluation à un motif précis", en: "Valuation for a specific purpose", de: "Bewertung für einen bestimmten Zweck", lb: "Wäertaschätzung fir e bestëmmten Zweck" } as const;
  for (const l of ["fr", "en", "de", "lb"] as const) {
    const h = await rendu(createElement(TarifsVisite, { langue: l, tarifs: { ...TARIFS, appartement: 200 } }));
    assert.ok(h.includes(ATTENDU[l]), l);
    assert.ok(!/\{|undefined|[\u2013\u2014]/.test(h), l);
    for (const ht of [200, 500, 650]) assert.ok(h.includes(plat(T.prixHt(T.tarifDe(ht, 17), l))), `${l} ${ht} : HT + TVA`);
    assert.ok(!/TTC|incl\. VAT|inkl\. MwSt|234|585|760/.test(h), `${l} : aucun TTC`);
  }
  const page = lire("app/[locale]/legal/honoraires/page.tsx");
  assert.ok(/suite: s\.paragraphs\.some\(parle\) \? <TarifsVisite langue=\{langue\} tarifs=\{tarifs\} \/>/.test(page));
  const { honoraires } = await import("../lib/legal/honoraires");
  for (const l of ["fr", "en", "de"] as const) assert.equal(honoraires[l].sections.filter((s) => s.paragraphs.some((p) => p.includes("{tarif_appartement}"))).length, 1, l);
  assert.match(plat(honoraires.fr.updatedAt), /^Mise à jour : \d{1,2}(er)? \p{L}+ \d{4}$/u);
  assert.deepEqual([plat(honoraires.fr.sections[0].paragraphs[0])], ["Mandat Exclusif : 3 % HT du prix net vendeur. Pack Vidéo en option."]);
  assert.ok(honoraires.fr.intro![0].includes("indiqués HT"));
});

// --- 6. Points faibles et relance --------------------------------------------------------

await test("6. plus aucun « Gutachten », 48 h le week-end dans le carrousel, surface totale signalee", () => {
  assert.ok(!/gutachten/i.test(lire("messages/de.json")));
  for (const l of ["fr", "en", "de"]) assert.match(JSON.parse(lire(`messages/quiz/${l}.json`)).fin_carrousel, /48/);
  assert.ok(/tarifVisite\(lu\.inputs\?\.type, lu\.inputs\?\.surfaceTotal/.test(lire("app/admin/estimations/[id]/page.tsx")));
});
// Succession, separation, banque : regle changee par Julien (corrections n° 3, point 4), controlee dans test-corrections-3.
await test("6. relance vendeurs : visite gratuite toujours liee a la vente", async () => {
  // Formule du 31 dec. 2026 : « si vous envisagez de vendre », dans la meme phrase que « gratuite ».
  const COND = { fr: /si vous envisagez de vendre,[^.]*gratuite|gratuite[^.]*si vous envisagez de vendre/i, en: /if you are considering selling,[^.]*free|free[^.]*if you are considering selling/i, de: /wenn Sie einen Verkauf in Betracht ziehen,[^.]*kostenlos|kostenlos[^.]*wenn Sie einen Verkauf in Betracht ziehen/i };
  for (const l of ["fr", "en", "de"] as const) {
    const m = JSON.parse(lire(`messages/${l}.json`)).vendeur_relances as Record<string, string>;
    assert.match(plat(m.projet_corps), COND[l], `${l} : ${plat(m.projet_corps)}`);
    assert.ok(!/gratuit|free of charge|kostenlos/i.test(m.parti_corps), `${l} : ${m.parti_corps}`);
  }
});

// --- Ecrans et textes -------------------------------------------------------------------

await test("ecrans : boutons desactives avec la raison ecrite, badge « A qualifier », date de l'envoi", async () => {
  // Meme exemplaire de next-intl que celui des composants (charges par require).
  const { NextIntlClientProvider } = require_("next-intl") as typeof import("next-intl");
  const { AvisDeValeur } = await import("../app/admin/estimations/[id]/AvisDeValeur");
  const { VisiteEtRapport } = await import("../app/admin/estimations/[id]/VisiteEtRapport");
  const { EstimationsTableau } = await import("../app/admin/estimations/EstimationsTableau");
  const messages = JSON.parse(lire("messages/fr.json"));
  const page = (e: ReactElement) => rendu(createElement(NextIntlClientProvider, { locale: "fr", messages, timeZone: "Europe/Luxembourg" } as never, e));
  const quand = { date: "27/12/2026", heure: "14:05" };
  const base = { id: ID, avis, fiche: [], libellesLignes: avis.lignes.map(() => "Ligne"), libellesMontants: avis.montants.map(() => "Montant"), source: "", lieu: "Steinfort", notes: [], langue: "fr", statut: "a_faire" as const, echeance: new Date().toISOString(), maintenant: new Date().toISOString(), achat: {}, divers: {}, disponible: true, outlook: false, aEmail: true, aQualifier: false, journal: [], copieActive: false, attendTarifs: false, envoi: { etat: "pret" as const, quand: null } };
  const bouton = (h: string, marque: string) => (h.match(new RegExp(`<button[^>]*${marque}[^>]*>`)) ?? [""])[0];
  const libre = await page(createElement(AvisDeValeur, base));
  assert.ok(bouton(libre, "data-envoyer-avis") && !/disabled/.test(bouton(libre, "data-envoyer-avis")), `avis libre : ${bouton(libre, "data-envoyer-avis")}`);
  const aQualifier = await page(createElement(AvisDeValeur, { ...base, aQualifier: true }));
  assert.ok(/disabled/.test(bouton(aQualifier, "data-envoyer-avis")) && aQualifier.includes("Choisissez d'abord la raison"), "avis a qualifier");
  const parti = await page(createElement(AvisDeValeur, { ...base, envoi: { etat: "envoye", quand } }));
  assert.ok(/disabled/.test(bouton(parti, "data-envoyer-avis")) && parti.includes("Déjà envoyé le 27/12/2026 à 14:05."), "avis parti");
  const v = { id: ID, parcours: null, fiche: [], facturation: null, journal: [], copieActive: false, confirmerTarif: false, donneesFacture: null, devis: null, visite: { etat: "a_planifier" as const, note: "" }, envoi: { etat: "pret" as const, quand: null }, bloque: "raison" as const, disponible: true, email: "exemple1@domaine-test.lu" };
  const r = await page(createElement(VisiteEtRapport, v));
  assert.ok(/disabled/.test(bouton(r, "data-envoyer-rapport")) && r.includes("Choisissez d'abord la raison") && r.includes("À qualifier") && r.includes("Marquer planifiée") && r.includes("Marquer refusée"), `rapport : ${bouton(r, "data-envoyer-rapport")}`);
  const l = messages.admin_estimations;
  const t = ((c: string) => c.split(".").reduce((o: unknown, k) => (o as Record<string, unknown>)?.[k], l) ?? c) as never;
  const liste = await rendu(createElement(EstimationsTableau, { rows: [{ id: ID, inputs: bien, client_output: null, contact_email: null, contact_phone: null, engine: "manual_admin", status: "new", created_at: "", updated_at: null }], t, tDate: t, unknown: "", dateCell: () => "" }));
  assert.ok(/data-parcours="a_qualifier">À qualifier</.test(liste), "liste");
});
await test("textes : memes cles en trois langues, aucun tiret long ni moyen, toutes les erreurs ecrites ; SQL 74 additif", () => {
  const m = ["fr", "en", "de"].map((l) => JSON.parse(lire(`messages/${l}.json`)));
  for (const ns of ["admin_visite", "admin_avis", "admin_outlook", "admin_journee"]) for (const x of m) {
    assert.deepEqual(Object.keys(x[ns]).sort(), Object.keys(m[0][ns]).sort(), ns);
    assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(x[ns])), ns);
  }
  for (const c of ["session", "introuvable", "raison", "non_paye", "sql74", "deja_envoye", "non_confirme", "envoi_en_cours", "envoi", "enregistrement", "parti_non_note", "reponse", "valeurs", "fichier", "poids"]) assert.ok(`erreur_${c}` in m[0].admin_visite, c);
  for (const c of ["raison", "sql74", "deja_envoye", "brouillon_existe", "non_confirme", "envoi_en_cours", "envoi", "incertain"]) assert.ok(`erreur_${c}` in m[0].admin_avis && `erreur_${c}` in m[0].admin_outlook, c);
  const cles4 = ["fr", "en", "de", "lb"].map((l) => Object.keys(JSON.parse(lire(`messages/estimation/${l}.json`)).tarifs_visite).join());
  assert.equal(new Set(cles4).size, 1);
  const sql = lire("supabase/manual/74_suivi_des_visites_payantes.sql");
  const actif = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  // Corrections n° 4 : contraintes et declencheurs sont retires puis remis (rejouable) ; aucune table, colonne ni donnee ne disparait.
  // Corrections n° 5 : l'ancienne version de estimation_changer (quatre valeurs) est retiree, elle permettait un saut d'etat.
  assert.ok(!/\b(DROP (?!CONSTRAINT IF EXISTS|TRIGGER IF EXISTS|FUNCTION IF EXISTS public\.estimation_changer\(uuid, text, text, text\);)|DELETE FROM|TRUNCATE TABLE|ALTER COLUMN)/i.test(actif));
  assert.equal(actif.match(/CREATE TABLE IF NOT EXISTS/g)?.length, 6);
  assert.ok(actif.indexOf("COMMIT;") < actif.indexOf("'present'") || actif.indexOf("COMMIT;") < actif.indexOf("present"));
});
await test("aucun appel exterieur pendant ces controles", () => assert.deepEqual(db.blocked, []));

vrai.log(`\n${ok} OK, ${ko} ECHEC`);
if (ko) process.exit(1);
