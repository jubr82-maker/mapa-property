// Controles de la phase A (nuit du 27 dec. 2026) : demande d'estimation,
// repere de la commune, avis de valeur, reglages, apprentissage.
// En memoire : fausse base, faux SMTP, aucun reseau, aucun .env.local.
// Donnees fictives seulement (Client Exemple, domaine-test.lu).
// Lancement : node --import tsx scripts/test-avis-de-valeur.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import type { Avis } from "../lib/estimation/avis";
import type { TraceEvent } from "../lib/estimation/value-opinion-pdf";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`);
  }
};
for (const k of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "NEXT_PUBLIC_SITE_URL", "TURNSTILE_SECRET_KEY", "VERCEL_ENV"]) delete process.env[k];
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({ estimation_requests: [], estimation_avis: [], email_log: [], email_preferences: [], reglages_prix: [], reglages_prix_historique: [], prix_officiels_imports: [], prix_officiels_lignes: [] });

const A = await import("../lib/estimation/avis");
const R = await import("../lib/estimation/prix-reference");
const D = await import("../lib/estimation/avis-donnees");
const TX = await import("../lib/estimation/avis-textes");
const Q = await import("../components/forms/estimate-questionnaire-logic");
const V = A.REGLAGES_VIDES;
const LANGUES = ["fr", "en", "de", "lb"] as const;
const TIRETS = /[\u2013\u2014]/;

const appartement = { type: "appartement", commune: "Steinfort", livingSurface: 85, floorType: "middle", lift: true, vefa: false, atypicalType: "standard", bedrooms: 2, bathrooms: 1, year: 2005, condition: "good", energy: "C", balconyArea: 8, terraceArea: 0, gardenArea: 0, parkingIndoor: 1, parkingOutdoor: 0, caveArea: 6, works: [{ category: "cuisine", year: 2020, amount: 0 }] };
const prep = (i: Record<string, unknown> = appartement, r = V) => A.preparerAvis(i, r, { annee: 2026 })!;

await test("calcul de l'avis : prix x ajustement x surface x ponderations + annexes, chaque ligne comptee", () => {
  const a: Avis = { ...prep(), prix: 5000, ajustement: 10, surface: 100, fourchettePct: 5, lignes: [{ critere: "etat", option: "good", pct: 4, defaut: 0 }, { critere: "ascenseur", option: "oui", pct: -1, defaut: 0 }], montants: [{ cle: "cave", quantite: 6, montant: 10_000 }, { cle: "balcon", quantite: 8, m2: 4, montant: 0 }] };
  const r = A.calculerAvis(a);
  assert.equal(r.prixAjuste, 5500);
  assert.equal(r.base, 550_000);
  assert.equal(r.totalPct, 3);
  assert.equal(r.apresPonderations, 566_500);
  assert.equal(r.annexes, 32_000, "cave 10 000 + balcon 4 m2 x 5 500");
  assert.equal(r.valeur, 600_000, "598 500 arrondi aux 5 000");
});
await test("fourchette : plus ou moins 5 % par defaut, reglable, bornes arrondies", () => {
  assert.equal(prep().fourchettePct, 5);
  const r = A.calculerAvis({ ...prep(), prix: 6000, ajustement: 0, surface: 100, lignes: [], montants: [], fourchettePct: 5 });
  assert.deepEqual([r.bas, r.valeur, r.haut], [570_000, 600_000, 630_000]);
  assert.equal(prep(appartement, { ...V, divers: { fourchette: 8 } }).fourchettePct, 8);
});
await test("avis prepare : prix officiel de la commune, reglages de Julien appliques, une ligne par critere repondu", () => {
  const a = prep(appartement, { ...V, communes: { Steinfort: -3 }, ponderations: { "ascenseur.oui": 2 } });
  assert.equal(a.ajustement, -3);
  assert.equal(a.lignes.find((l) => l.critere === "ascenseur")!.pct, 2);
  assert.equal(new Set(a.lignes.map((l) => l.critere)).size, a.lignes.length, "un critere = une ligne");
  assert.ok(a.lignes.some((l) => l.critere === "renov_cuisine" && l.option === "recent"));
  assert.ok(a.montants.some((m) => m.cle === "place_interieure" && m.quantite === 1));
  assert.ok(a.prix > 1000 && a.prixSource.source.includes("Observatoire"));
});
await test("chaque type de bien a un avis prepare, avec une donnee toujours nommee", () => {
  const cas: Record<string, unknown>[] = [
    appartement,
    { type: "maison", commune: "Mamer", livingSurface: 160, landSurface: 550, houseKind: "jumelee", levels: 2, basementKind: "amenage", bedrooms: 4, bathrooms: 2, condition: "good" },
    { type: "terrain", commune: "Kehlen", landSurface: 600, constructible: "oui", viabilise: "nsp", papApprouve: "non" },
    { type: "immeuble", commune: "Differdange", livingSurface: 400, unitsCount: 5, shopsCount: 1, annualRent: 96_000, occupancyPct: 90 },
    { type: "commerce", commune: "Dudelange", livingSurface: 120, condition: "good" },
  ];
  for (const i of cas) {
    const a = prep(i);
    const r = A.calculerAvis(a);
    assert.ok(a && r.valeur > 0 && r.bas < r.haut, String(i.type));
    if (i.type !== "appartement") assert.ok(a.notes.length > 0, `${i.type} : la limite de la donnee est dite`);
  }
});
await test("aucune commune du pays sans repere, pour aucun type", async () => {
  const { LUXEMBOURG_COMMUNES_PRICES } = await import("../lib/data/luxembourg-prices");
  for (const c of LUXEMBOURG_COMMUNES_PRICES) for (const t of Q.PROPERTY_TYPES) {
    const r = R.reperePrix(t, c.commune);
    assert.ok(r.principal.prix > 0 && r.principal.prixCalcul > 0 && r.principal.source, `${c.commune} ${t}`);
    if (t === "maison") assert.ok(r.notes.includes("maison_annonces") || r.notes.includes("sans_prix_commune"), `${c.commune} : maison, limite dite`);
  }
});
await test("fichier importe : remplace la donnee du projet, avec sa source et sa periode", () => {
  const imports = [{ commune: "Steinfort", genre: "appartement" as const, prix: 7777, periode: "2026 T3", source: "Fichier fictif" }];
  const a = A.preparerAvis(appartement, V, { annee: 2026, imports })!;
  assert.equal(a.prix, 7777);
  assert.equal(a.prixSource.periode, "2026 T3");
});
await test("changements de l'ecran : bornes respectees, structure de la base conservee", () => {
  const a = prep();
  const bon = { prix: 6000, ajustement: 2, surface: 85, fourchettePct: 4, pcts: a.lignes.map(() => 1), montants: a.montants.map((m) => ({ montant: m.montant })) };
  const n = A.appliquerChangements(a, bon)!;
  assert.equal(n.prix, 6000);
  assert.deepEqual(n.lignes.map((l) => [l.critere, l.defaut]), a.lignes.map((l) => [l.critere, l.defaut]));
  for (const faux of [{ ...bon, prix: 0 }, { ...bon, ajustement: 80 }, { ...bon, fourchettePct: 90 }, { ...bon, pcts: [1] }, { ...bon, surface: Number.NaN }, null]) assert.equal(A.appliquerChangements(a, faux), null);
});
await test("delai : 24 h en semaine, 48 h le samedi et le dimanche, heure de Luxembourg", () => {
  const h = (iso: string) => (A.echeanceAvis(iso).getTime() - Date.parse(iso)) / 3_600_000;
  assert.equal(h("2027-01-06T10:00:00Z"), 24, "mercredi");
  assert.equal(h("2027-01-08T22:30:00Z"), 24, "vendredi 23 h 30");
  assert.equal(h("2027-01-08T23:30:00Z"), 48, "samedi 0 h 30 a Luxembourg");
  assert.equal(h("2027-01-10T12:00:00Z"), 48, "dimanche");
  assert.equal(h("2027-01-10T23:30:00Z"), 24, "lundi 0 h 30 a Luxembourg");
  assert.equal(A.minutesRestantes("2027-01-06T10:00:00Z", new Date("2027-01-06T11:00:00Z")), -60);
});
await test("coherence avec l'achat : sans indice officiel, aucun chiffre invente ; avec indice, alerte au-dela du seuil", () => {
  const i = { prixAchat: 400_000, anneeAchat: 2015 };
  assert.equal(A.coherenceAchat({}, 600_000, V).etat, "sans_achat");
  assert.equal(A.coherenceAchat(i, 600_000, V, {}).etat, "sans_indice");
  const indice = { 2015: 100, 2026: 150 };
  assert.equal(A.coherenceAchat(i, 620_000, V, indice).etat, "ok");
  assert.equal(A.coherenceAchat(i, 800_000, V, indice).etat, "alerte");
  assert.equal(A.coherenceAchat(i, 800_000, { ...V, divers: { seuil_coherence: 50 } }, indice).etat, "ok");
});

const avec = (...v: number[]) => v.map((pct) => ({ lignes: [{ critere: "ascenseur", option: "oui", pct, defaut: 0 }] }));
await test("apprentissage : meme sens sur 3 des 5 derniers avis, sinon rien ; jamais applique seul", async () => {
  assert.equal(A.propositionsApprentissage(avec(2, 3), V).length, 0, "2 avis");
  assert.equal(A.propositionsApprentissage(avec(2, -3, 2, 0, -1), V).length, 0, "sens differents");
  assert.equal(A.propositionsApprentissage(avec(0, 0, 0, 2, 2, 2), V).length, 0, "le 6e avis ne compte pas");
  const p = A.propositionsApprentissage(avec(2, 0, 4, 0, 3), V);
  assert.deepEqual(p.map((x) => [x.critere, x.option, x.actuel, x.propose, x.changements, x.sur]), [["ascenseur", "oui", 0, 3, 3, 5]]);
  assert.equal(A.propositionsApprentissage(avec(-2, -4, -3), V)[0].propose, -3, "baisse");
  assert.equal(A.propositionsApprentissage(avec(2, 4, 3), { ...V, refus: { "ascenseur.oui": 3 } }).length, 0, "deja refusee");
  assert.equal(A.propositionsApprentissage(avec(3, 3, 3), { ...V, ponderations: { "ascenseur.oui": 3 } }).length, 0, "deja par defaut");
  // Le seul endroit qui ecrit un reglage est l'action declenchee par un bouton.
  assert.ok(!/ecrireReglage/.test(lire("lib/estimation/avis.ts")) && !/ecrireReglage/.test(lire("app/api/estimate/route.ts")));
});

// ---------------------------------------------------------------------------
// Route publique
// ---------------------------------------------------------------------------
// Les modules de lib/ chargent nodemailer par require : meme instance ici.
const nodemailer = createRequire(import.meta.url)("nodemailer") as object;
type Envoi = { to: unknown; subject?: string; text?: string; html?: string; attachments?: { filename: string; content: Buffer }[] };
const envois: Envoi[] = [];
(nodemailer as unknown as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: Envoi) => void envois.push(m) });
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });
const { POST } = await import("../app/api/estimate/route");
let visiteur = 1;
const corps = { ...appartement, state: "good", country: "LU", locality: "Steinfort", delaiVente: "valeur_seule", adresseBien: "1 rue de l'Exemple", contactFirstName: "Client", contactLastName: "Exemple Un", contactEmail: "exemple1@domaine-test.lu", rgpdConsent: true, locale: "fr", replyLang: "fr" };
const poster = async (c: Record<string, unknown>) => {
  const r = await POST(new Request("http://local.test/api/estimate", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${visiteur++}` }, body: JSON.stringify(c) }));
  return { status: r.status, json: (await r.json()) as Record<string, unknown> };
};
const journal = { log: console.log, warn: console.warn, error: console.error, info: console.info };
const muet = () => Object.assign(console, { log: () => {}, warn: () => {}, error: () => {}, info: () => {} });
const parle = () => Object.assign(console, journal);
const vide = () => {
  db.tables.estimation_requests = [];
  db.tables.estimation_avis = [];
  envois.length = 0;
};

await test("demande sans accord de traitement : refusee, rien d'enregistre, rien d'envoye", async () => {
  vide();
  muet();
  const r = await poster({ ...corps, rgpdConsent: false });
  const r2 = await poster({ ...corps, rgpdConsent: "true" });
  parle();
  assert.equal(r.status, 400);
  assert.equal(r2.status, 400, "seul un vrai « oui » compte");
  assert.equal(r.json.error, "consent_required");
  assert.equal(db.tables.estimation_requests.length + envois.length, 0);
});
await test("champ piege rempli : reponse normale au robot, rien d'enregistre, rien d'envoye", async () => {
  vide();
  const r = await poster({ ...corps, [Q.HONEYPOT]: "robot" });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.equal(db.tables.estimation_requests.length + db.tables.estimation_avis.length + envois.length, 0);
});
await test("demande complete : aucun prix dans la reponse, avis rattache, un seul e-mail au client avec son PDF", async () => {
  vide();
  muet();
  const r = await poster({ ...corps, optSixMois: true, optBarometre: false, optSixMoisLe: "2001-01-01T00:00:00.000Z" });
  parle();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(Object.keys(r.json).sort(), ["delaiHeures", "ok"], "aucune fourchette publique");
  const ligne = db.tables.estimation_requests[0];
  const i = ligne.inputs as Record<string, unknown>;
  assert.equal(db.tables.estimation_requests.length, 1);
  assert.equal(db.tables.estimation_avis.length, 1);
  assert.equal(String(db.tables.estimation_avis[0].estimation_id), String(ligne.id));
  assert.equal(ligne.ip_hash ?? null, null, "aucune adresse IP, meme en empreinte");
  const brut = JSON.stringify(db.tables.estimation_requests) + JSON.stringify(db.tables.estimation_avis);
  for (const clair of ["Exemple Un", "exemple1@domaine-test.lu", "rue de l'Exemple", "198.51.100"]) assert.ok(!brut.includes(clair), `en clair : ${clair}`);
  assert.ok(String(i.adresseBien).startsWith("f1:") && String(ligne.contact_email).startsWith("f1:"));
  assert.ok(Math.abs(Date.parse(String(i.optSixMoisLe)) - Date.now()) < 60_000, "date de l'accord posee par le serveur");
  assert.equal(i.optBarometre, undefined);
  assert.ok(ligne.rgpd_consent_at);
  const client = envois.filter((e) => JSON.stringify(e.to).includes("domaine-test.lu"));
  assert.equal(client.length, 1, `un seul e-mail au client ; journal : ${JSON.stringify(db.tables.email_log)}`);
  assert.equal(client[0].subject, "Votre demande d'estimation : les prix de votre commune");
  assert.equal(client[0].attachments?.length, 1);
  assert.equal(client[0].attachments![0].content.subarray(0, 4).toString(), "%PDF");
  assert.ok(!/€/.test(client[0].text ?? ""), "aucun prix dans l'e-mail");
  assert.ok(client[0].text!.includes("Julien Brebion, directeur immobilier chez MAPA Property"));
});
await test("telephone facultatif, nom et e-mail obligatoires ; tous les types acceptes ; valeurs hors liste retirees", async () => {
  vide();
  muet();
  const faux = await poster({ ...corps, contactPhone: "12", contactPhoneCountry: "LU" });
  const sansMail = await poster({ ...corps, contactEmail: "" });
  const immeuble = await poster({ ...corps, type: "immeuble", livingSurface: 400, unitsCount: 5, shopsCount: 0, occupancyPct: 100, houseKind: "chateau" });
  const commerce = await poster({ ...corps, type: "commerce", livingSurface: 90 });
  const terrain = await poster({ ...corps, type: "terrain", landSurface: 600, constructible: "oui", viabilise: "oui", papApprouve: "nsp", adresseBien: "rue des Champs Exemple" });
  const inconnu = await poster({ ...corps, type: "chateau" });
  parle();
  assert.deepEqual([faux.status, sansMail.status, inconnu.status], [400, 400, 400]);
  assert.deepEqual([immeuble.status, commerce.status, terrain.status], [200, 200, 200]);
  assert.equal(db.tables.estimation_requests.length, 3);
  assert.equal(db.tables.estimation_avis.length, 3);
  assert.ok(!JSON.stringify(db.tables.estimation_requests).includes("chateau"));
});
await test("SQL 70 pas encore lance : la demande passe quand meme", async () => {
  vide();
  for (const t of ["estimation_avis", "reglages_prix", "prix_officiels_imports"]) db.missing.add(t);
  muet();
  const r = await poster(corps);
  parle();
  assert.equal(r.status, 200);
  assert.equal(db.tables.estimation_requests.length, 1);
  db.missing.clear();
});
await test("aucune fourchette publique dans le formulaire, la page et la route", () => {
  const route = lire("app/api/estimate/route.ts");
  const reponses = [...route.matchAll(/NextResponse\.json\(\s*\{[^}]*\}/g)].map((m) => m[0]).join("\n");
  assert.ok(!/price|range|confidence|calcul/.test(reponses), "la route ne renvoie aucun prix");
  const form = lire("components/forms/EstimateQuestionnaire.tsx");
  // formatPrice n'y sert qu'aux montants tapes par le visiteur (loyers, devis, achat).
  assert.ok(!/price_low|price_high|range\.|displayPrices/.test(form));
  assert.equal((form.match(/formatPrice\(num\(s\.(rents|futureAmount|prixAchat)\)/g) ?? []).length, (form.match(/formatPrice\(/g) ?? []).length);
});
await test("noms composes acceptes, faux noms refuses", async () => {
  const { validateLastName } = await import("../lib/validators/contact");
  for (const n of ["Exemple Un", "da Silva Exemple", "Van der Exemple", "L’Exemple", "Kovač-Exemple"]) assert.equal(validateLastName(n).valid, true, n);
  for (const n of ["E", "Exemple 1", "<b>", "http://exemple", "  "]) assert.equal(validateLastName(n).valid, false, n);
});

// ---------------------------------------------------------------------------
// Reglages en base
// ---------------------------------------------------------------------------
await test("reglages : chaque changement laisse une trace datee, avec l'ancienne valeur et le motif", async () => {
  const { supabaseService } = await import("../lib/supabase-service");
  const sb = supabaseService();
  assert.equal((await D.ecrireReglage(sb, "commune", "Steinfort", 4, "Motif fictif", 0)).ok, true);
  const h = await D.chargerHistorique(sb);
  assert.ok(h, "historique illisible");
  assert.equal(h.length, 1);
  assert.deepEqual([h[0].cle, h[0].ancienne, h[0].nouvelle, h[0].motif], ["Steinfort", 0, 4, "Motif fictif"]);
  assert.equal((await D.chargerReglages(sb)).reglages.communes.Steinfort, 4);
});

// ---------------------------------------------------------------------------
// PDF et textes
// ---------------------------------------------------------------------------
const { genererRepere } = await import("../lib/estimation/repere-pdf");
const { generateValueOpinionPdf } = await import("../lib/estimation/value-opinion-generate");
await test("PDF « Le repere de votre commune » : quatre langues, source, periode, « pas l'estimation », rien hors de la page", async () => {
  for (const l of LANGUES) {
    const t = TX.tEstimation(l);
    for (const type of Q.PROPERTY_TYPES) {
      const trace: TraceEvent[] = [];
      const b = await genererRepere({ type, commune: "Steinfort", langue: l, maintenant: new Date("2027-01-06T10:00:00Z") }, trace);
      assert.equal(b.subarray(0, 4).toString(), "%PDF");
      const tout = trace.map((e) => e.text).join("\n");
      assert.ok(tout.includes(t("repere.not_estimate")) && tout.includes("Observatoire de l'Habitat"), `${l} ${type}`);
      assert.ok(!/(repere|avis|critere|opt|fiche)\.[a-z_]+/.test(tout), `${l} ${type} : cle non traduite`);
      assert.ok(!TIRETS.test(tout), `${l} ${type} : tiret long`);
      assert.ok(trace.filter((e) => e.kind !== "footer").every((e) => e.bottom <= 841.89 - 54 + 1), `${l} ${type} : texte dans la marge`);
    }
  }
});
await test("PDF de l'avis de valeur : quatre langues, toutes les lignes, resultat, signataire, rien de coupe", async () => {
  const a = prep();
  const r = A.calculerAvis(a);
  for (const l of LANGUES) {
    const trace: TraceEvent[] = [];
    const b = await generateValueOpinionPdf({ id: "00000000-0000-4000-8000-000000000001", created_at: "2027-01-06T10:00:00Z", contact_name: "Client Exemple 1", inputs: appartement, client_output: null, internal_output: null }, l, { trace, avis: a, now: new Date("2027-01-06T10:00:00Z") });
    assert.equal(b.subarray(0, 4).toString(), "%PDF");
    const tout = trace.map((e) => e.text).join("\n");
    const { voPrice } = await import("../lib/estimation/value-opinion-pdf");
    for (const x of [voPrice(r.valeur, l), voPrice(r.bas, l), voPrice(r.haut, l), "Julien Brebion", TX.tEstimation(l)("avis.signer_title")]) assert.ok(tout.includes(x), `${l} : ${x}`);
    for (const ligne of a.lignes) assert.ok(tout.includes(TX.libelleLigne(TX.tEstimation(l), ligne)), `${l} ${ligne.critere}`);
    assert.ok(!/(repere|avis|critere|opt|fiche|value_opinion|admin_estimations)\.[a-z_]+/.test(tout), `${l} : cle non traduite`);
    assert.ok(!TIRETS.test(tout), `${l} : tiret long : ${tout.split("\n").find((x) => TIRETS.test(x))}`);
    const bas = trace.filter((e) => e.kind !== "footer" && e.bottom > 841.89 - 54 + 1);
    assert.deepEqual(bas.map((e) => [e.page, Math.round(e.bottom), e.text]), [], `${l} : texte dans la marge`);
  }
});
await test("PDF de l'avis : une demande passee par le moteur garde surface, adresse, terrain et annee", async () => {
  const reponses = { ...appartement, type: "maison", commune: "Mamer", livingSurface: 163, landSurface: 550, year: 1987, bathrooms: 2, houseKind: "jumelee", adresseBien: "1 rue Fictive" };
  // Copie du moteur telle qu'elle est en base : autres noms de champs, pas d'adresse.
  const internal_output = { inputs_snapshot: { type: "maison", commune: "Mamer", surfaceLiving: 163, surfaceLand: 550, yearBuilt: 1987 }, methods: {}, weights_used: {} };
  for (const l of LANGUES) {
    const trace: TraceEvent[] = [];
    await generateValueOpinionPdf({ id: "00000000-0000-4000-8000-000000000001", created_at: "2027-01-06T10:00:00Z", contact_name: "Client Exemple 1", inputs: reponses, client_output: null, internal_output: internal_output as never }, l, { trace, avis: prep(reponses), now: new Date("2027-01-06T10:00:00Z") });
    const tout = trace.map((e) => e.text).join("\n");
    const t = TX.tEstimation(l);
    for (const x of ["163", "1987", "1 rue Fictive", t("fiche.terrain"), t("critere.salles_de_bain"), t("opt.jumelee")]) assert.ok(tout.includes(x), `${l} : ${x}`);
  }
});
await test("appartement neuf sans prix du neuf : le prix de l'existant est donne, et c'est dit", async () => {
  const { LUXEMBOURG_COMMUNES_PRICES } = await import("../lib/data/luxembourg-prices");
  let vus = 0;
  for (const { commune } of LUXEMBOURG_COMMUNES_PRICES) {
    const r = R.reperePrix("appartement", commune, undefined, { vefa: true });
    if (r.principal.genre === "appartement" && r.principal.nature !== "national") {
      vus++;
      assert.ok(r.notes.includes("neuf_sans_prix"), commune);
    } else assert.ok(!r.notes.includes("neuf_sans_prix"), commune);
    assert.ok(!R.reperePrix("appartement", commune).notes.includes("neuf_sans_prix"), commune);
  }
  assert.ok(vus > 0);
  for (const l of LANGUES) assert.ok(TX.tEstimation(l)("repere.note_neuf_sans_prix").length > 40, l);
});
await test("textes : memes cles dans les quatre langues,aucun tiret long ni moyen, jamais « Julien » seul", () => {
  const cles = (o: unknown, p = ""): string[] => (o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => cles(v, p ? `${p}.${k}` : k)) : [p]);
  const ref = cles(JSON.parse(lire("messages/estimation/fr.json"))).filter((k) => !k.startsWith("value_opinion")).sort();
  for (const l of LANGUES) {
    const brut = lire(`messages/estimation/${l}.json`);
    assert.deepEqual(cles(JSON.parse(brut)).filter((k) => !k.startsWith("value_opinion")).sort(), ref, l);
    assert.ok(!TIRETS.test(brut), l);
    assert.ok(!/Julien(?! Brebion)/.test(brut), l);
  }
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`));
    for (const ns of ["estimate_questionnaire", "estimate_page"]) assert.ok(!TIRETS.test(JSON.stringify(m[ns])), `${l} ${ns}`);
  }
  // Toutes les options et tous les criteres du calcul ont un libelle.
  const t = JSON.parse(lire("messages/estimation/fr.json"));
  for (const [c, options] of Object.entries(A.CRITERES)) {
    assert.ok(t.critere[c], `critere ${c}`);
    for (const o of Object.keys(options)) if (c !== "energie" || o === "inconnue") assert.ok(/^\d+$/.test(o) || t.opt[o], `option ${c}.${o}`);
  }
});
await test("periodes ecrites dans les textes : toujours celles des donnees du projet", async () => {
  const { OBSERVATOIRE_AFFINES_PERIODE } = await import("../lib/data/observatoire-appartements-affines");
  const { LUXEMBOURG_DATA_AS_OF } = await import("../lib/data/luxembourg-prices");
  assert.equal(OBSERVATOIRE_AFFINES_PERIODE, "2025-07-01/2026-06-30", "changer repere.periode_affine dans les 4 langues");
  assert.equal(LUXEMBOURG_DATA_AS_OF, "2025 (publication mars 2026)", "changer repere.periode_annonces dans les 4 langues");
});
await test("aucun appel exterieur ni IA pendant ces controles", () => {
  assert.deepEqual(db.blocked, []);
  for (const f of ["lib/estimation/avis.ts", "lib/estimation/avis-donnees.ts", "lib/estimation/avis-textes.ts", "lib/estimation/prix-reference.ts", "lib/estimation/repere-pdf.ts", "app/api/estimate/route.ts"]) assert.ok(!/mistral|openai|anthropic|groq/i.test(lire(f)), f);
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
if (ko) process.exit(1);
