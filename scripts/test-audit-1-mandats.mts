// Audit du 28 dec. 2026, lot 1, defauts A1 et A2 : les tables `mandats` et
// `property_search_private` gardaient en clair l'identite du client.
// Actions, pages et exports s'executent vraiment, sur la fausse base en
// memoire : aucun reseau, aucun fichier de cles, personnes inventees, cle
// creee ici. Les etats intermediaires sont joues : SQL 78 pas lance (colonnes
// d'empreinte absentes), lignes encore en clair, cle absente, reprise coupee.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-1-mandats.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";

const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 700) : e}`);
  }
};

type Ligne = Record<string, unknown>;
const CLE = randomBytes(32).toString("base64");
process.env.FIELD_ENCRYPTION_KEY = CLE;
const env = { NEXT_PUBLIC_SUPABASE_URL: FAKE_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: "fake-service", FIELD_ENCRYPTION_KEY: CLE };

const db = installFakeSupabase({ mandats: [], property_search_private: [], property_searches: [], leads: [], crm_contacts: [], crm_historique: [], estimation_requests: [], security_journal: [], bo_audit_log: [] });
const TABLES = ["mandats", "property_search_private"] as const;
// Un export sort seulement si le journal est ecrit : il marche ici.
db.rpc.security_journal_add = (a: Ligne) => void db.tables.security_journal.push({ action: a.p_action, target_type: a.p_target_type, detail: a.p_detail });

// Etats de la vraie base que la fausse base ne sait pas jouer seule.
let colonnesEmpreinte = true;
/** Nombre de modifications encore acceptees avant la coupure ; null : pas de coupure. */
let avantCoupure: number | null = null;
const fauxFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  const table = url.pathname.replace("/rest/v1/", "");
  if (url.origin === FAKE_SUPABASE_URL && (TABLES as readonly string[]).includes(table)) {
    const methode = (init?.method ?? "GET").toUpperCase();
    const refus = (code: string, message: string) => new Response(JSON.stringify({ code, message }), { status: 400, headers: { "content-type": "application/json" } });
    if (!colonnesEmpreinte && String(init?.body ?? "").includes('"empreinte_')) return refus("PGRST204", `Could not find the 'empreinte_email' column of '${table}' in the schema cache`);
    if (!colonnesEmpreinte && [...url.searchParams.keys()].some((k) => k.startsWith("empreinte_"))) return refus("42703", `column ${table}.empreinte_email does not exist`);
    if (methode === "PATCH" && avantCoupure !== null) {
      if (avantCoupure <= 0) throw new TypeError("fetch failed");
      avantCoupure--;
    }
  }
  return fauxFetch(input, init);
}) as typeof fetch;

const fc = await import("../lib/security/formulaires-crypto");
const leads = await import("../app/admin/leads/actions");
const mandats = await import("../app/admin/mandats/actions");
const recherches = await import("../app/admin/recherches/actions");
const { loadSearch, searchFromMandate } = await import("../app/admin/recherches/load");
const { chargerDemandes } = await import("../lib/crm/contacts");
const { supabaseService } = await import("../lib/supabase-service");
as("admin");

// Personne inventee.
const FAUX = { nom: "Personne Inventee", email: "exemple301@domaine-test.lu", tel: "+352 000 000 301", ville: "Villefictive", adresse: "99 rue Inventee", notes: "Texte invente du client", suivi: "Suivi invente", motif: "Motif invente" };
const VALEURS = Object.values(FAUX);
const M = "00000000-0000-4000-8000-000000000301";
const L = "00000000-0000-4000-8000-000000000302";
const S = "00000000-0000-4000-8000-000000000303";
const sansClair = (v: unknown, ou: string) => {
  const s = JSON.stringify(v);
  for (const x of VALEURS) assert.ok(!s.includes(x), `${ou} : « ${x} » en clair dans la base`);
};
const sansChiffre = (s: string, ou: string) => assert.ok(!/f1:|h1:/.test(s), `${ou} : texte chiffre ou empreinte montre`);

const mandatClair = (id = M, plus: Ligne = {}): Ligne => ({
  id, created_at: "2026-12-01T08:00:00Z", lead_id: null, client_name: FAUX.nom, client_email: FAUX.email, client_phone: FAUX.tel, client_country: "LU", client_city: FAUX.ville,
  property_type: "maison", type_transaction: "recherche", type_mandat: null, bien_adresse: FAUX.adresse, bien_type: null, prix_mise_en_vente: null, budget_min: 1, budget_max: 900000, zones: ["Mamer"],
  status: "actif", notes: FAUX.notes, workflow_status: "new", admin_notes: FAUX.suivi, next_follow_up: null, workflow_history: [{ at: "2026-12-02T08:00:00Z", from: "new", to: "on_hold", reason: FAUX.motif }, { at: "2026-12-03T08:00:00Z", note: FAUX.suivi }],
  ...plus,
});
const priveClair = (id = S, plus: Ligne = {}): Ligne => ({ search_id: id, client_name: FAUX.nom, client_email: FAUX.email, client_phone: FAUX.tel, budget_exact: 850000, current_address: FAUX.adresse, notes: FAUX.notes, source_mandate_id: null, ...plus });
const vide = { empreinte_email: null, empreinte_telephone: null };
const sceller = (t: (typeof TABLES)[number], l: Ligne): Ligne => {
  assert.ok(fc.estTableFormulaire(t), `${t} n'est pas dans CHAMPS_FORMULAIRES`);
  return fc.scellerFormulaire(t, l) as Ligne;
};
const remettre = () => {
  for (const t of [...TABLES, "property_searches", "leads", "crm_contacts"]) db.tables[t] = [];
  colonnesEmpreinte = true;
  avantCoupure = null;
  process.env.FIELD_ENCRYPTION_KEY = CLE;
};
/** Tous les textes d'un ecran (elements React non rendus : valeurs passees aux composants comprises). */
function textes(n: unknown, out: string[] = [], vus = new Set<object>()): string[] {
  if (typeof n === "string") out.push(n);
  else if (n && typeof n === "object" && !vus.has(n)) {
    vus.add(n);
    for (const [k, v] of Object.entries(n)) if (k !== "_owner" && k !== "_store") textes(v, out, vus);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 1. Ecriture
// ---------------------------------------------------------------------------
const leadClair: Ligne = { id: L, first_name: "Personne", last_name: "Inventee", email: FAUX.email, phone: FAUX.tel, country: "LU", city: FAUX.ville, type: "search_mandate", subject: null, message: FAUX.notes };
for (const etat of ["SQL 78 lance", "SQL 78 pas encore lance"]) {
  await test(`A1 : lead converti en mandat, rien en clair dans la base (${etat})`, async () => {
    remettre();
    colonnesEmpreinte = etat === "SQL 78 lance";
    db.tables.leads.push(fc.scellerFormulaire("leads", leadClair));
    const r = await leads.convertLeadToMandat(L);
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(db.tables.mandats.length, 1);
    const m = db.tables.mandats[0];
    sansClair(m, "mandats");
    assert.deepEqual([m.type_transaction, m.status, m.workflow_status, m.client_country], ["recherche", "actif", "new", "LU"], "colonnes de filtre lisibles");
    if (colonnesEmpreinte) assert.ok(/^h1:/.test(String(m.empreinte_email)) && /^h1:/.test(String(m.empreinte_telephone)));
    else assert.ok(!("empreinte_email" in m));
    const lu = fc.ouvrirFormulaire("mandats" as never, m) as Ligne;
    // IA59 : la ville du client n'est jamais recopiee comme adresse du bien.
    assert.deepEqual([lu.client_name, lu.client_email, lu.client_phone, lu.client_city, lu.bien_adresse, lu.notes], [FAUX.nom, FAUX.email, FAUX.tel, FAUX.ville, null, FAUX.notes]);
  });
  await test(`A2 : recherche creee puis modifiee, identite du client chiffree (${etat})`, async () => {
    remettre();
    colonnesEmpreinte = etat === "SQL 78 lance";
    const t3 = { fr: "", en: "", de: "" };
    const saisie = {
      transaction: "sale", property_type: "maison", communes: ["Mamer"], bedrooms_min: null, surface_min: null, land_min: null, delay: null, criteria: t3, titles: t3, descriptions: t3, auto: {}, consent: false,
      client: { name: FAUX.nom, email: FAUX.email, phone: FAUX.tel, budget_exact: 850000, current_address: FAUX.adresse, notes: FAUX.notes, source_mandate_id: null },
      version: null,
    };
    const r = await recherches.saveSearch(null, saisie);
    assert.ok(r.ok, JSON.stringify(r));
    const p = db.tables.property_search_private[0];
    sansClair(p, "property_search_private");
    assert.equal(p.budget_exact, 850000);
    assert.equal(/^h1:/.test(String(p.empreinte_email)), colonnesEmpreinte);
    db.tables.property_searches[0].id = S;
    p.search_id = S;
    // IA80 : une fiche existante ne s'enregistre qu'avec la preuve de sa lecture.
    assert.equal((await recherches.saveSearch(S, { ...saisie, client: { ...saisie.client, name: "Sans preuve" } })).ok, false);
    const r2 = await recherches.saveSearch(S, { ...saisie, version: r.version, client: { ...saisie.client, name: "Autre Inventee", email: "" } });
    assert.ok(r2.ok, JSON.stringify(r2));
    assert.equal(db.tables.property_search_private.length, 1);
    assert.equal(db.tables.property_search_private[0].client_email, null);
    if (colonnesEmpreinte) assert.equal(db.tables.property_search_private[0].empreinte_email, null, "e-mail vide : empreinte effacee");
    assert.ok(!JSON.stringify(db.tables.property_search_private).includes("Autre Inventee"));
    const lu = await loadSearch(S);
    assert.deepEqual([lu?.client.name, lu?.client.phone, lu?.client.current_address, lu?.client.notes], ["Autre Inventee", FAUX.tel, FAUX.adresse, FAUX.notes]);
  });
}
await test("A1 : suivi, note et modification du mandat chiffres, ancien historique garde (ligne en clair, puis ligne chiffree)", async () => {
  for (const chiffree of [false, true]) {
    remettre();
    db.tables.mandats.push(chiffree ? sceller("mandats", mandatClair()) : mandatClair());
    assert.deepEqual(await mandats.updateWorkflowStatus(M, "in_progress", "Raison inventee"), { ok: true });
    assert.deepEqual(await mandats.addAdminNote(M, "Note inventee"), { ok: true });
    assert.deepEqual(await mandats.updateMandat(M, { bien_adresse: "98 rue Inventee", notes: "Autre texte invente", type_mandat: "simple" }), { ok: true });
    const m = db.tables.mandats[0];
    const brut = JSON.stringify([m.workflow_history, m.admin_notes, m.bien_adresse, m.notes]);
    for (const v of ["Raison inventee", "Note inventee", "98 rue Inventee", "Autre texte invente", FAUX.suivi, FAUX.motif]) assert.ok(!brut.includes(v), `« ${v} » en clair`);
    assert.deepEqual([m.workflow_status, m.type_mandat], ["in_progress", "simple"]);
    const lu = fc.ouvrirFormulaire("mandats" as never, m) as { workflow_history: Ligne[]; admin_notes: string; bien_adresse: string };
    assert.deepEqual(lu.workflow_history.map((h) => h.note ?? h.reason), [FAUX.motif, FAUX.suivi, "Raison inventee", "Note inventee"]);
    assert.deepEqual([lu.admin_notes, lu.bien_adresse], ["Note inventee", "98 rue Inventee"]);
  }
});
await test("cle differente : le texte « illisible » n'est jamais enregistre a la place de la vraie valeur", async () => {
  remettre();
  db.tables.mandats.push(sceller("mandats", mandatClair()));
  db.tables.property_searches.push({ id: S, reference: "R-2026-001", status: "draft", communes: ["Mamer"], property_type: "maison", transaction: "sale", consent_anonymous: false });
  db.tables.property_search_private.push(sceller("property_search_private", priveClair()));
  db.tables.leads.push({ ...leadClair, email: (fc.scellerFormulaire("leads", leadClair) as Ligne).email });
  const avant = JSON.stringify([db.tables.mandats, db.tables.property_search_private]);
  process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const s = await loadSearch(S);
  assert.equal(s?.client.name, fc.DONNEE_ILLISIBLE);
  const r = await recherches.saveSearch(S, { ...s!, client: { ...s!.client } });
  assert.equal(r.ok, false);
  const depuis = await searchFromMandate(M);
  assert.equal((await recherches.saveSearch(null, { ...depuis.initial })).ok, false);
  assert.equal((await mandats.updateMandat(M, { bien_adresse: fc.DONNEE_ILLISIBLE, notes: "x" })).ok, false);
  // A15 : seul l'e-mail du lead est illisible ; avant, le mandat etait cree quand meme.
  assert.equal((await leads.convertLeadToMandat(L)).ok, false);
  assert.equal(JSON.stringify([db.tables.mandats, db.tables.property_search_private]), avant, "rien n'est modifie");
  assert.equal(db.tables.property_searches.length, 1);
});
await test("cle absente : meme regle que les autres formulaires (enregistre, jamais d'exception), puis repris", async () => {
  remettre();
  delete process.env.FIELD_ENCRYPTION_KEY;
  db.tables.leads.push({ ...leadClair });
  assert.ok((await leads.convertLeadToMandat(L)).ok);
  assert.equal(db.tables.mandats[0].client_name, FAUX.nom);
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  assert.equal(fc.ligneEnClair("mandats" as never, db.tables.mandats[0]), true);
});

// ---------------------------------------------------------------------------
// 2. Lecture : ecrans, recherche, exports, reprise CRM
// ---------------------------------------------------------------------------
const { default: PageMandats } = await import("../app/admin/mandats/page");
const { default: PageMandat } = await import("../app/admin/mandats/[id]/page");
const { default: PageRecherches } = await import("../app/admin/recherches/page");
const M2 = "00000000-0000-4000-8000-000000000304";
const semerDeux = () => {
  remettre();
  db.tables.mandats.push(sceller("mandats", mandatClair()));
  db.tables.mandats.push(mandatClair(M2, { client_name: "Seconde Inventee", client_email: "exemple302@domaine-test.lu", client_phone: "+352 000 000 302" }));
};
await test("ecrans : liste et fiche des mandats, liste des recherches, lisibles et sans texte chiffre", async () => {
  semerDeux();
  const liste = textes(await PageMandats({ searchParams: Promise.resolve({ section: "recherche" }) }));
  const recherche = textes(await PageRecherches());
  for (const [nom, t] of [["liste des mandats", liste], ["liste des recherches", recherche]] as const) {
    sansChiffre(t.join("\n"), nom);
    for (const v of [FAUX.nom, "Seconde Inventee"]) assert.ok(t.includes(v), `${nom} : ${v} absent`);
  }
  for (const id of [M, M2]) {
    const fiche = textes(await PageMandat({ params: Promise.resolve({ id }) }));
    sansChiffre(fiche.join("\n"), "fiche");
    for (const v of [FAUX.ville, FAUX.notes, FAUX.suivi, FAUX.motif, FAUX.adresse]) assert.ok(fiche.includes(v), `fiche : ${v} absent`);
  }
});
await test("recherche dans la liste et dans l'export Excel : nom, e-mail, telephone ecrit autrement, ville, SQL 78 lance ou non", async () => {
  const { GET } = await import("../app/api/admin/exports/mandats/route");
  const { Workbook } = (await import("exceljs")).default;
  for (const sql of [true, false]) {
    semerDeux();
    colonnesEmpreinte = sql;
    // Le numero ecrit autrement se retrouve par l'empreinte : seulement une fois le SQL 78 lance.
    for (const [q, attendu] of [["personne inv", 1], ["EXEMPLE301@domaine-test.lu", 1], ["000 000 301", 1], ["villefictive", 2], ["inconnu", 0], ...(sql ? [["00352000000301", 1] as const] : [])] as const) {
      const t = textes(await PageMandats({ searchParams: Promise.resolve({ section: "recherche", q }) }));
      assert.equal([FAUX.nom, "Seconde Inventee"].filter((n) => t.includes(n)).length, attendu, `liste, « ${q} », SQL 78 ${sql}`);
      const rep = await GET(new Request(`http://site.test/api/admin/exports/mandats?section=recherche&q=${encodeURIComponent(q)}`));
      assert.equal(rep.status, 200);
      const wb = new Workbook();
      await wb.xlsx.load(await rep.arrayBuffer());
      const cellules: string[] = [];
      wb.eachSheet((f) => f.eachRow((l) => l.eachCell((c) => void cellules.push(String(c.text)))));
      sansChiffre(cellules.join("\n"), "export Excel");
      assert.equal([FAUX.nom, "Seconde Inventee"].filter((n) => cellules.includes(n)).length, attendu, `export, « ${q} », SQL 78 ${sql}`);
    }
  }
});
await test("exports JSON (mandat, lead et son mandat) et PDF : ouverts, sans empreinte", async () => {
  remettre();
  db.tables.leads.push(fc.scellerFormulaire("leads", leadClair));
  db.tables.mandats.push(sceller("mandats", mandatClair(M, { lead_id: L })));
  // Journal en panne : aucun export ne sort.
  const marche = db.rpc.security_journal_add;
  delete db.rpc.security_journal_add;
  assert.deepEqual([(await mandats.exportMandat(M)).ok, (await leads.exportLead(L)).ok], [false, false]);
  db.rpc.security_journal_add = marche;
  db.tables.security_journal = [];
  const a = await mandats.exportMandat(M);
  const b = await leads.exportLead(L);
  assert.ok(a.ok && b.ok);
  assert.ok(db.tables.security_journal.length >= 2, "une ligne au journal par export");
  sansClair(db.tables.security_journal, "journal");
  for (const [nom, d] of [["mandat", a.data], ["lead", (b.data as Ligne).mandat_associe]] as const) {
    const s = JSON.stringify(d);
    sansChiffre(s, `export ${nom}`);
    for (const v of VALEURS) assert.ok(s.includes(v), `export ${nom} : ${v} absent`);
  }
  const { GET } = await import("../app/api/admin/exports/mandats/[id]/route");
  assert.equal((await GET(new Request("http://site.test/x"), { params: Promise.resolve({ id: M }) })).status, 200);
});
await test("recherche creee depuis un mandat : coordonnees recopiees lisibles, jamais « f1: »", async () => {
  semerDeux();
  for (const id of [M, M2]) {
    const r = await searchFromMandate(id);
    sansChiffre(JSON.stringify(r), "recherche pre-remplie");
    assert.equal(r.initial.client.current_address, `${FAUX.ville}, LU`);
    assert.equal(r.initial.client.notes, FAUX.notes);
  }
});
await test("reprise CRM : contacts avec le vrai nom ; mandat illisible : aucun nom invente", async () => {
  semerDeux();
  const d = await chargerDemandes(supabaseService());
  assert.ok(d.ok);
  sansChiffre(JSON.stringify(d), "reprise CRM");
  assert.deepEqual(d.valeur.map((x) => [x.prenom, x.nom, x.email]).sort(), [["Personne", "Inventee", FAUX.email], ["Seconde", "Inventee", "exemple302@domaine-test.lu"]]);
  process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const apres = await chargerDemandes(supabaseService());
  assert.ok(apres.ok);
  assert.equal(apres.valeur.length, 1, "le mandat illisible est laisse de cote");
});
await test("liste fermee : chaque fichier qui touche les deux tables ouvre et scelle, ou ne lit aucune colonne nominative", () => {
  const parcourir = (d: string): string[] => readdirSync(join(racine, d)).flatMap((e) => (statSync(join(racine, d, e)).isDirectory() ? parcourir(join(d, e)) : /\.tsx?$/.test(e) ? [join(d, e)] : []));
  const touche = /(?:from\(|lire\(|const \w+ = |head\()\s*["'`]mandats["'`]|["'`]property_search_private["'`]/;
  const code = ["app", "lib", "components"].flatMap(parcourir).filter((f) => touche.test(lire(f)));
  const ATTENDU: Record<string, RegExp[]> = {
    "app/admin/leads/actions.ts": [/insertScelle\(sb, "mandats"/, /ouvrirFormulaire\("mandats"/],
    "app/admin/mandats/[id]/page.tsx": [/ouvrirFormulaire\("mandats"/],
    "app/admin/mandats/actions.ts": [/scellerFormulaire\(TABLE/, /ouvrirFormulaire\(TABLE/],
    "app/admin/mandats/page.tsx": [/ouvrirFormulaires\("mandats"/],
    "app/admin/recherches/actions.ts": [/scellerFormulaire\("property_search_private"/],
    "app/admin/recherches/load.ts": [/ouvrirFormulaire\("mandats"/, /ouvrirFormulaire\("property_search_private"/],
    "app/admin/recherches/page.tsx": [/ouvrirFormulaires\("mandats"/],
    "app/api/admin/exports/mandats/[id]/route.ts": [/ouvrirFormulaire\("mandats"/],
    "app/api/admin/exports/mandats/route.ts": [/ouvrirFormulaires\("mandats"/],
    // Compte seulement (tete de reponse, aucune ligne lue).
    "lib/admin/pending-counts.ts": [/head\("mandats"\)/],
    "lib/crm/contacts.ts": [/ouvrirFormulaires\("mandats"/],
    // Regle de chiffrement elle-meme.
    "lib/security/formulaires-crypto.ts": [/mandats: \["client_name"/],
    // Noms de clients pour la barriere IA : ouverts en memoire, jamais « f1: ».
    "lib/ia/contacts-base.ts": [/decryptField\(v, \{ key, context: ctx \}\)/, /throw new NomIllisible\(\)/],
  };
  assert.deepEqual(code.sort(), Object.keys(ATTENDU).sort());
  assert.deepEqual(Object.entries(ATTENDU).flatMap(([f, res]) => res.filter((r) => !r.test(lire(f))).map((r) => `${f} : ${r}`)), []);
});

// ---------------------------------------------------------------------------
// 3. Reprise des lignes existantes
// ---------------------------------------------------------------------------
type Principal = (args: string[], env: Record<string, string | undefined>, sortie: { info: (l: string) => void; erreur: (l: string) => void }, opts?: { taillePage?: number }) => Promise<number>;
const { principal } = (await import(pathToFileURL(join(import.meta.dirname, "chiffrer-existant.mts")).href)) as { principal: Principal };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** En clair, chiffree, a moitie chiffree, chiffree sans empreinte ; reponse : attendu apres reprise. */
const semerReprise = (): Record<(typeof TABLES)[number], Ligne[]> => {
  remettre();
  const lignes = { mandats: [] as Ligne[], property_search_private: [] as Ligne[] };
  for (const t of TABLES) {
    const claire = (n: number) => (t === "mandats" ? mandatClair(id(n)) : priveClair(id(n)));
    const s2 = sceller(t, claire(2));
    const s3 = sceller(t, claire(3));
    const s4 = sceller(t, claire(4));
    lignes[t] = [{ ...claire(1), ...vide }, s2, { ...claire(3), client_name: s3.client_name, client_email: s3.client_email, ...vide }, { ...s4, ...vide }];
    db.tables[t] = structuredClone(lignes[t]);
  }
  return lignes;
};
const lancer = async (args: string[], taillePage = 3) => {
  const l: string[] = [];
  const sortie = { info: (x: string) => void l.push(x), erreur: (x: string) => void l.push(x) };
  const code = await principal(args, env, sortie, { taillePage });
  for (const v of VALEURS) assert.ok(!l.join("\n").includes(v), "valeur affichee par le script");
  sansChiffre(l.join("\n"), "sortie du script");
  return { code, l };
};
const verifierTout = () => {
  for (const t of TABLES) {
    const cle = t === "mandats" ? "id" : "search_id";
    assert.equal(db.tables[t].length, 4, "aucune ligne ajoutee ni perdue");
    for (const [i, l] of db.tables[t].entries()) {
      sansClair(l, `${t} ligne ${i + 1}`);
      assert.ok(/^h1:/.test(String(l.empreinte_email)) && /^h1:/.test(String(l.empreinte_telephone)), `${t} ligne ${i + 1} : empreintes`);
      assert.equal(l[cle], id(i + 1));
      assert.deepEqual(fc.ouvrirFormulaire(t as never, l), t === "mandats" ? mandatClair(id(i + 1)) : priveClair(id(i + 1)), `${t} ligne ${i + 1} : relue a l'identique`);
    }
  }
};
await test("reprise : essai par defaut, rien n'est ecrit, nombres justes pour les deux tables", async () => {
  semerReprise();
  const etat = () => JSON.stringify(TABLES.map((t) => db.tables[t]));
  const avant = etat();
  const appels = db.calls.length;
  const { code, l } = await lancer([]);
  assert.equal(code, 0, l.join("\n"));
  assert.equal(etat(), avant);
  assert.ok(db.calls.slice(appels).every((c) => /:GET$/.test(c)), "lectures seulement, toutes tables comprises");
  for (const t of TABLES) assert.ok(l.includes(`${t} : 4 lues, 2 a chiffrer, 3 empreintes a calculer, 1 deja faites, 0 illisibles`), l.join("\n"));
});
await test("reprise appliquee, puis seconde execution : tout est chiffre, puis plus rien ne change", async () => {
  semerReprise();
  const { code, l } = await lancer(["--appliquer"]);
  assert.equal(code, 0, l.join("\n"));
  verifierTout();
  const apres = JSON.stringify(TABLES.map((t) => db.tables[t]));
  const appels = db.calls.length;
  const second = await lancer(["--appliquer"]);
  assert.equal(second.code, 0);
  assert.equal(JSON.stringify(TABLES.map((t) => db.tables[t])), apres);
  assert.ok(!db.calls.slice(appels).some((c) => /:PATCH$/.test(c)), "aucune ecriture la seconde fois");
  for (const t of TABLES) assert.ok(second.l.some((x) => x.startsWith(`${t} : 4 lues, 0 a chiffrer, 0 empreintes a calculer, 4 deja faites, 0 illisibles`)), second.l.join("\n"));
});
await test("reprise coupee au milieu : sortie en echec, chaque ligne entiere (avant ou apres), relance complete", async () => {
  for (const coupe of [0, 1, 2, 4]) {
    const depart = semerReprise();
    avantCoupure = coupe;
    assert.equal((await lancer(["--appliquer"])).code, 1, `coupure apres ${coupe}`);
    avantCoupure = null;
    let changees = 0;
    for (const t of TABLES) for (const [i, l] of db.tables[t].entries()) {
      if (JSON.stringify(l) === JSON.stringify(depart[t][i])) continue;
      changees++;
      assert.equal(fc.ligneEnClair(t as never, l), false, "jamais une ligne laissee a moitie par le script");
    }
    assert.equal(changees, coupe);
    assert.equal((await lancer(["--appliquer"])).code, 0);
    verifierTout();
  }
});
await test("reprise : SQL 78 pas lance = refus clair, avec le bon numero, rien d'ecrit", async () => {
  remettre();
  db.tables.mandats.push(mandatClair());
  db.tables.property_search_private.push(priveClair());
  // Valeur deja chiffree par le site : sans elle, la reprise s'arrete avant (controle neutre N1).
  db.tables.leads.push(fc.scellerFormulaire("leads", { ...leadClair, workflow_history: [] }));
  const avant = JSON.stringify(db.tables);
  const { code, l } = await lancer(["--appliquer"]);
  assert.equal(code, 1);
  for (const t of TABLES) assert.ok(l.includes(`${t} : colonnes d'empreinte absentes. Executer le SQL 78 avant la reprise.`), l.join("\n"));
  assert.equal(JSON.stringify(db.tables), avant);
});

// ---------------------------------------------------------------------------
// 4. SQL prepares pour Julien (lecture du fichier : jamais executes ici)
// ---------------------------------------------------------------------------
const sansCommentaire = (s: string) => s.replace(/--[^\n]*/g, "");
await test("SQL 78 : copie protegee, colonnes d'empreinte, aucune ligne modifiee ni supprimee, relancable", () => {
  const s = sansCommentaire(lire("supabase/manual/78_chiffrement_mandats.sql"));
  for (const t of TABLES) assert.ok(s.includes(`'${t}'`), t);
  for (const r of [/BEGIN;[\s\S]*COMMIT;/, /to_regclass/, /ENABLE ROW LEVEL SECURITY/, /REVOKE ALL ON[^;]*FROM PUBLIC, anon, authenticated/, /GRANT SELECT ON[^;]*TO service_role/, /ADD COLUMN IF NOT EXISTS empreinte_email/, /ADD COLUMN IF NOT EXISTS empreinte_telephone/]) assert.match(s, r);
  assert.ok(!/\b(UPDATE|DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN)\b/.test(s));
});
await test("SQL 79 : une contrainte pour chaque champ chiffre par le site, historique compris, NOT VALID puis VALIDATE", () => {
  const s = sansCommentaire(lire("supabase/manual/79_contraintes_chiffrement_mandats.sql"));
  for (const t of TABLES) {
    const bloc = new RegExp(`\\('${t}', ARRAY\\[([^\\]]*)\\]`).exec(s)?.[1] ?? "";
    assert.deepEqual([...bloc.matchAll(/'(\w+)'/g)].map((x) => x[1]).sort(), [...(fc.CHAMPS_FORMULAIRES as unknown as Record<string, readonly string[]>)[t]].sort(), t);
  }
  assert.ok(s.indexOf("NOT VALID") > 0 && s.indexOf("VALIDATE CONSTRAINT") > s.indexOf("NOT VALID"));
  assert.match(s, /workflow_history/);
  assert.ok(!/\b(UPDATE|DELETE FROM|TRUNCATE|DROP TABLE|DROP COLUMN)\b/.test(s));
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
