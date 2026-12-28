// Vendeurs de l'estimateur (25 dec. 2026) : reponses bornees, vendeur presse
// en tete, relances validees seulement et avec accord, parcours anonyme,
// import des prix annonces, moteur inchange. Fausse base, aucun reseau.
// Lancement : node --import tsx scripts/test-vendeurs.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"]) delete process.env[k];
// Sans cle, le refus d'une adresse ne se lit pas et rien ne part (G1).
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");

const db = installFakeSupabase();
const V = await import("@/lib/crm/vendeurs");
const P = await import("@/lib/crm/vendeurs-projet");
const E = await import("@/lib/pilotage/parcours-estimation");
const X = await import("@/lib/pilotage/prix-annonces");
const A = await import("@/app/admin/vendeurs/actions");
const I = await import("@/app/admin/estimations/prix-annonces/actions");
const { supabaseService } = await import("@/lib/supabase-service");

const NOW = new Date("2026-12-25T08:00:00.000Z");
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const est = (n: number, delai: string, cree: string, accord = true) => ({
  id: ID(n), status: "new", locale: "fr", created_at: cree, contact_name: `Client Exemple ${n}`, contact_email: `exemple${n}@domaine-test.lu`, contact_phone: "+352 000 000 001",
  inputs: { commune: "Mamer", delaiVente: delai, ...(accord ? { relanceAccord: true, relanceAccordLe: cree } : {}) },
});
const vider = () => { for (const k of Object.keys(db.tables)) delete db.tables[k]; db.missing.clear(); db.calls.length = 0; };
const envois: { to?: unknown; subject?: string; kind?: string }[] = [];
const envoyeur = (async (m: { to: string; subject: string }) => { envois.push(m); return { ok: true }; }) as never;
const empreinte = (e: string) => `empreinte-${e}`;
const TEXTE = { objet: "Votre projet immobilier", corps: "Ceci est un texte de relance de test assez long." };

await test("reponses du projet : bornees, date de l'accord fixee par le serveur", () => {
  const b: Record<string, unknown> = { delaiVente: "demain", prixAchat: -5, anneeAchat: 2090, adresseBien: "1", relanceAccord: "oui", relanceAccordLe: "2001-01-01" };
  P.nettoyerProjetVente(b, NOW);
  assert.deepEqual(b, {});
  const c: Record<string, unknown> = { delaiVente: "annee", prixAchat: 450000, anneeAchat: 2022, adresseBien: " 1  Rue Exemple ", relanceAccord: true, relanceAccordLe: "2001-01-01" };
  P.nettoyerProjetVente(c, NOW);
  assert.deepEqual(c, { delaiVente: "annee", prixAchat: 450000, anneeAchat: 2022, adresseBien: "1 Rue Exemple", relanceAccord: true, relanceAccordLe: NOW.toISOString() });
});

await test("adresse du bien chiffree avant l'enregistrement, relue par l'admin", async () => {
  const { scellerFormulaire, ouvrirFormulaire } = await import("@/lib/security/formulaires-crypto");
  const key = randomBytes(32);
  const s = scellerFormulaire("estimation_requests", { inputs: { commune: "Mamer", adresseBien: "1 Rue Exemple" } }, { key });
  assert.ok(!JSON.stringify(s).includes("Rue Exemple"));
  assert.ok(JSON.stringify(ouvrirFormulaire("estimation_requests", s, { key })).includes("1 Rue Exemple"));
});

await test("« Dans les 3 mois » en tete ; rappele : retire de la liste ; ancienne estimation sans reponse ignoree", async () => {
  vider();
  db.tables.estimation_requests = [est(1, "3_mois", "2026-12-24T10:00:00.000Z"), est(2, "annee", "2026-12-20T10:00:00.000Z"), { ...est(3, "x", "2026-12-20T10:00:00.000Z"), inputs: { commune: "Mamer" } }];
  let r = await V.chargerVendeurs(supabaseService(), NOW);
  assert.deepEqual(r.aRappeler.map((v) => v.id), [ID(1)]);
  assert.equal(r.vendeurs.length, 2);
  assert.equal(await V.changerStatut(supabaseService(), ID(1), "rappele", "admin", NOW), "ok");
  r = await V.chargerVendeurs(supabaseService(), NOW);
  assert.equal(r.aRappeler.length, 0);
});

await test("sans le SQL 65 : la liste marche, aucune relance proposee, statut refuse clairement", async () => {
  vider();
  db.tables.estimation_requests = [est(1, "3_mois", "2026-12-24T10:00:00.000Z"), est(2, "annee", "2026-01-20T10:00:00.000Z")];
  db.missing.add("vendeurs_suivi"); db.missing.add("vendeurs_relances");
  const r = await V.chargerVendeurs(supabaseService(), NOW);
  assert.equal(r.sql65, false);
  assert.equal(r.aRappeler.length, 1);
  assert.equal(r.relances.length, 0);
  assert.equal(await V.changerStatut(supabaseService(), ID(1), "rappele", "admin"), "sql65");
});

await test("relances : a l'echeance, uniquement avec accord ; parti ailleurs a 3 puis 6 mois", () => {
  const v = (d: string, statut = "a_rappeler", accord: string | null = "2026-01-31T00:00:00.000Z") => ({ delai: d, statut, statut_le: "2026-01-31T00:00:00.000Z", cree_le: "2026-01-31T00:00:00.000Z", accord_le: accord }) as never;
  assert.deepEqual(V.paliersDe(v("annee")), [{ palier: "annee_3m", le: "2026-04-30T00:00:00.000Z" }]);
  assert.deepEqual(V.paliersDe(v("annee", "a_rappeler", null)), []);
  assert.deepEqual(V.paliersDe(v("3_mois", "parti_ailleurs")).map((p) => [p.palier, p.le.slice(0, 10)]), [["parti_3m", "2026-04-30"], ["parti_6m", "2026-07-31"]]);
  assert.deepEqual(V.paliersDe(v("3_mois", "parti_ailleurs", null)), []);
  assert.deepEqual(V.paliersDe(v("annee", "clos")), []);
});

await test("envoi : une seule fois, apres validation ; refus enregistre = rien ne part ; panne de lecture = rien ne part", async () => {
  const preparer = () => { vider(); envois.length = 0; db.tables.estimation_requests = [est(2, "annee", "2026-06-20T10:00:00.000Z"), est(4, "annee", "2026-06-20T10:00:00.000Z", false)]; };
  preparer();
  const r = await V.chargerVendeurs(supabaseService(), NOW);
  assert.deepEqual(r.relances.map((x) => x.vendeur.id), [ID(2)], "sans accord : jamais propose");
  assert.equal(envois.length, 0, "lire la liste n'envoie rien");
  const a = { id: ID(2), palier: "annee_3m" as const, ...TEXTE, qui: "admin" };
  assert.equal(await V.envoyerRelance(supabaseService(), a, NOW, envoyeur, empreinte), "ok");
  assert.equal(await V.envoyerRelance(supabaseService(), a, NOW, envoyeur, empreinte), "introuvable");
  assert.equal(envois.length, 1);
  assert.equal(envois[0].kind, "relance_vendeur", "type propre au journal des e-mails (I179)");
  assert.equal(await V.envoyerRelance(supabaseService(), { ...a, id: ID(4) }, NOW, envoyeur, empreinte), "introuvable", "sans accord");
  preparer(); db.tables.email_preferences = [{ email: "exemple2@domaine-test.lu", unsubscribed_all: true }];
  assert.equal(await V.envoyerRelance(supabaseService(), a, NOW, envoyeur, empreinte), "refus");
  preparer(); db.missing.add("email_preferences");
  assert.equal(await V.envoyerRelance(supabaseService(), a, NOW, envoyeur, empreinte), "echec");
  preparer(); db.tables.crm_contacts = [{ empreinte_email: `empreinte-${"exemple2@domaine-test.lu"}`, consentement_offres: false }];
  assert.equal(await V.envoyerRelance(supabaseService(), a, NOW, envoyeur, empreinte), "refus", "refus note sur la fiche");
  preparer(); db.tables.crm_contacts = [];
  const panne = (async () => ({ ok: false })) as never;
  assert.equal(await V.envoyerRelance(supabaseService(), a, NOW, panne, empreinte), "echec");
  assert.equal(db.tables.vendeurs_relances.length, 0, "echec d'envoi : a refaire");
  assert.equal(envois.length, 0);
});

await test("actions : refusees sans admin complet, valeurs hors liste refusees", async () => {
  vider();
  for (const k of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(k); db.calls.length = 0;
    for (const p of [() => A.statutAction(ID(1), "clos"), () => A.envoyerRelanceAction({ id: ID(1), palier: "annee_3m", ...TEXTE }), () => A.ecarterRelanceAction(ID(1), "annee_3m"), () => I.importerPrixAction(new FormData())]) {
      const r = await p().catch(() => ({ ok: false }));
      assert.equal(r.ok, false, k);
    }
    assert.ok(!db.calls.some((c) => /vendeurs|observatoire|estimation/.test(c)), k);
  }
  as("admin");
  assert.deepEqual(await A.statutAction(ID(1), "supprime"), { ok: false, erreur: "invalide" });
  assert.deepEqual(await A.statutAction("1 or 1=1", "clos"), { ok: false, erreur: "invalide" });
  assert.deepEqual(await A.statutAction(ID(1), "parti_ailleurs"), { ok: true });
});

await test("parcours : verdict et question ou l'on abandonne", () => {
  const evts: { session_id: string; etape: string; le: string }[] = [];
  const passer = (s: string, etapes: string[]) => etapes.forEach((etape, i) => evts.push({ session_id: s, etape, le: `2026-12-01T10:00:${String(i).padStart(2, "0")}.000Z` }));
  for (let i = 0; i < 10; i++) passer(`r${i}`, ["arrivee", "type", "lieu", "coordonnees", "resultat"]);
  assert.equal(E.calculerParcours(evts, 3).verdict, "trop_peu");
  for (let i = 0; i < 25; i++) passer(`c${i}`, ["arrivee", "type", "lieu", "coordonnees"]);
  for (let i = 0; i < 5; i++) passer(`t${i}`, ["arrivee", "type"]);
  const p = E.calculerParcours(evts, 3);
  assert.equal(p.arrivees, 40); assert.equal(p.debuts, 35); assert.equal(p.resultats, 10);
  assert.equal(p.verdict, "abandon"); assert.equal(p.pire, "coordonnees");
  assert.equal(p.etapes.find((e) => e.etape === "coordonnees")!.arrets, 25);
  assert.deepEqual(E.calculerParcours([], 0).pire, null);
});

await test("mesure : nom de l'ecran seulement, rien sans accord aux statistiques", () => {
  const s = lire("lib/tracking/estimation.ts");
  assert.match(s, /if \(!hasStatsConsent\(\)\) return;/);
  assert.equal((s.match(/track\("form_step_complete", \{ form: FORMULAIRE_ESTIMATION, etape(: "arrivee")? \}\)/g) ?? []).length, 2);
  assert.equal((s.match(/track\(/g) ?? []).length, 2);
});

await test("prix annonces : colonnes, nombres, communes inconnues, valeurs non publiees", () => {
  assert.equal(X.lireNombre("8 540,12"), 8540.12); assert.equal(X.lireNombre("8.540"), 8540); assert.equal(X.lireNombre("8,540.5"), 8540.5); assert.equal(X.lireNombre("*"), null); assert.equal(X.lireNombre("8540.123456"), 8540.123456);
  const r = X.lirePrixAnnonces([["Titre du fichier"], ["Commune", "Nombre d'offres", "Prix moyen annoncé au m² (€)"], ["Mamer", "291", "7 702"], ["Steinfort", "12", "*"], ["Atlantide", "3", "5000"]], "maison");
  assert.ok(r.ok);
  assert.deepEqual(r.lignes.map((l) => [l.commune, l.nb, l.prix_m2]), [["Mamer", 291, 7702], ["Steinfort", 12, null]]);
  assert.deepEqual(r.inconnues, ["Atlantide"]);
  assert.deepEqual(X.lirePrixAnnonces([["a", "b"]], "maison"), { ok: false, erreur: "colonnes" });
});

await test("import : rien n'est enregistre a la verification ; enregistrement ; ancien .xls refuse", async () => {
  vider(); as("admin");
  const f = (contenu: BlobPart, plus: Record<string, string> = {}) => { const d = new FormData(); d.set("fichier", new File([contenu], "exemple.csv")); for (const [k, v] of Object.entries({ type: "maison", periode: "2026", publie_le: "2027-03-26", ...plus })) d.set(k, v); return d; };
  const csv = "Commune;Nombre d'offres;Prix moyen annoncé au m²\nMamer;291;7702\n";
  const a = await I.importerPrixAction(f(csv));
  assert.ok(a.ok && !a.enregistre); assert.equal((db.tables.observatoire_prix_annonces ?? []).length, 0);
  const b = await I.importerPrixAction(f(csv, { enregistrer: "oui" }));
  assert.ok(b.ok && b.enregistre); assert.equal(db.tables.observatoire_prix_annonces.length, 1);
  assert.deepEqual(await I.importerPrixAction(f(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))), { ok: false, erreur: "xls" });
  db.missing.add("observatoire_prix_annonces");
  assert.deepEqual(await I.importerPrixAction(f(csv, { enregistrer: "oui" })), { ok: false, erreur: "sql65" });
});

await test("moteur et coefficients inchanges depuis la production 8d34d3a : memes prix, au euro pres ; import jamais lu par le moteur", async () => {
  // 28 dec. 2026 : le controle comparait des fichiers entiers a un ancien
  // commit et echouait des qu'un document voisin changeait. Il compare
  // maintenant les PRIX : chaque commune, chaque quartier, chaque etat, chaque
  // classe et chaque etage, calcules puis compares a l'empreinte fixee le
  // 28 dec. 2026 (ce jour-la, `git diff 8d34d3a` etait vide sur engine.ts et
  // sur tous les fichiers qu'il lit). Un seul coefficient change : il echoue.
  const { estimate } = await import("@/lib/estimation/engine");
  const { LUXEMBOURG_COMMUNES_PRICES, VDL_QUARTIERS_PRICES } = await import("@/lib/data/luxembourg-prices");
  type Entree = Parameters<typeof estimate>[0];
  const prix = (i: Partial<Entree>) => {
    const r = estimate({ country: "LU", state: "good", energy: "D", asOfYear: 2026, commune: "Steinfort", type: "appartement", surfaceLiving: 95, ...i } as Entree) as { error?: string; client_output?: { price_low: number; price_mid: number; price_high: number; confidence: string } };
    return r.error ?? Object.values(r.client_output ?? {}).join("/");
  };
  const maison: Partial<Entree> = { type: "maison", surfaceLiving: 160, surfaceLand: 600, yearBuilt: 1985, parkingInterior: 2 };
  const cas: string[] = [];
  const noter = (nom: string, i: Partial<Entree>) => cas.push(`${nom} : ${prix(i)}`);
  const lieux = [...LUXEMBOURG_COMMUNES_PRICES.map((c) => ({ commune: c.commune, quartier: undefined as string | undefined })), ...VDL_QUARTIERS_PRICES.map((q) => ({ commune: "Luxembourg", quartier: q.quartier }))];
  assert.ok(lieux.length >= 120, `${lieux.length} lieux`);
  for (const l of lieux) {
    noter(`${l.commune} ${l.quartier ?? ""} appartement`, { ...l, yearBuilt: 2000, parkingIndoor: 1 });
    noter(`${l.commune} ${l.quartier ?? ""} vefa`, { ...l, yearBuilt: 2026, vefa: true, energy: "A" });
    noter(`${l.commune} ${l.quartier ?? ""} maison`, { ...l, ...maison });
  }
  for (const state of ["new", "excellent", "renovated", "good", "fair", "to_renovate", "major_works"] as const) for (const b of [{}, maison]) noter(`etat ${state}`, { ...b, state });
  for (const energy of ["A++", "A+", "A", "B", "C", "D", "E", "F", "G", "H", "I"] as const) for (const b of [{}, maison]) noter(`classe ${energy}`, { ...b, energy });
  for (const floorType of ["basement", "ground", "first", "middle", "high", "top", "penthouse"] as const) noter(`etage ${floorType}`, { floorType });
  for (const type of ["penthouse", "duplex", "villa"] as const) noter(type, { type, surfaceLand: type === "villa" ? 600 : undefined });
  for (const atypicalType of ["studio", "duplex", "triplex", "loft"] as const) noter(`forme ${atypicalType}`, { atypicalType });
  for (const surfaceLiving of [28, 40, 55, 72, 101, 137, 190]) noter(`surface ${surfaceLiving}`, { surfaceLiving });
  noter("annexes", { parkingIndoor: 2, parkingOutdoor: 1, cellar: true, terraceArea: 32, balconyArea: 6, gardenArea: 40 });
  noter("travaux faits", { ...maison, works: [{ category: "toiture", year: 2018, amount: 0 }, { category: "menuiseries", year: 2022, amount: 0 }, { category: "piscine", year: 2020, amount: 0 }] });
  noter("travaux a prevoir", { ...maison, state: "to_renovate", futureWorks: { amount: 80000 } });
  noter("ventes comparables", { comparablesPpsqm: [6100, 6400, 6900, 14000] });
  noter("hors du Luxembourg", { country: "FR", commune: "Paris" });
  const chiffres = cas.filter((c) => /\d{5,}\/\d{5,}\/\d{5,}/.test(c)).length;
  assert.ok(chiffres > 300, `${chiffres} prix calcules`);
  assert.equal(createHash("sha256").update(cas.join("\n")).digest("hex"), "fea9f84aee232e117c444cab2002c273f663221d8501c24b6e9eac00a3901b01", `un prix de l'estimateur a change (${cas.length} cas)`);
  // Quatre prix en clair, pour situer un ecart.
  for (const attendu of ["Mamer  appartement : 709037/766527/824017/HIGH", "Steinfort  maison : 797757/911722/1025687/LOW", "Wiltz  vefa : 491000/545556/600112/MEDIUM", "annexes : 843844/912264/980684/HIGH"]) assert.ok(cas.includes(attendu), attendu);
  assert.ok(!lire("lib/estimation/engine.ts").includes("observatoire_prix_annonces"));
  assert.ok(!lire("app/api/estimate/route.ts").includes("observatoire_prix_annonces"));
});

await test("textes : jamais de promesse de plus-value ni de critique d'une autre agence", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    assert.doesNotMatch(JSON.stringify([m.estimate_questionnaire, m.vendeur_relances]), /plus-value|capital gain|wertzuwachs|gewinn/i, l);
  }
});

await test("e-mails de relance : une espace apres chaque point, trois langues", () => {
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).vendeur_relances as Record<string, string>;
    assert.ok(m.projet_corps && m.parti_corps, l);
    for (const [cle, texte] of Object.entries(m)) assert.doesNotMatch(texte, /[.!?]\p{Lu}/u, `${l} ${cle}`);
  }
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
if (ko) process.exit(1);
