// Audit du 28 dec. 2026, defauts B7 (et A25), B8, B9 (et I101) : noms des
// personnes de la base compares avant une IA.
//   B7  chaque table qui garde un nom est lue, chiffree ou non ;
//   B8  base non configuree ou illisible : rien ne part ;
//   B9  lecture par pages triee, aucune ligne sautee.
// Personnes inventees, fausse base en memoire, cle creee en memoire, sans
// reseau ni cle du site.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-contacts.mts
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";

const cle = randomBytes(32);
process.env.FIELD_ENCRYPTION_KEY = cle.toString("base64");
process.env.CRON_SECRET = "secret-de-test-sans-valeur";
const db = installFakeSupabase();
const panne = installerPanneLecture();
const { appelerIA, preparerEnvoi } = await import("../lib/ia/passerelle");
const { signerAccord } = await import("../lib/ia/accord");
const { indexDesContacts, viderIndexContacts } = await import("../lib/ia/contacts-base");
const { scellerFormulaire } = await import("../lib/security/formulaires-crypto");
const { sceller } = await import("../lib/conformite/chiffrement");
const { lireNomComplet } = await import("../lib/ia/contacts-base");

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
const warn = console.warn;
console.warn = () => {};
const vider = () => { for (const k of Object.keys(db.tables)) delete db.tables[k]; db.missing.clear(); panne.tables.clear(); viderIndexContacts(); };

let envois = 0;
const fetcher = async () => { envois++; return new Response(JSON.stringify({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 }); };
const composer = (p: Readonly<Record<string, string>>) => ({ consigne: "Consigne de test.", messages: [{ role: "user" as const, content: Object.values(p).join("\n") }] });
const opts = { apiKey: "cle-de-test-sans-valeur", fetcher };
async function envoyer(description: string) {
  envois = 0;
  const p = await preparerEnvoi({ fonction: "traduction", champs: { description } });
  await appelerIA({ fonction: "traduction", champs: { description }, composer, maxTokens: 10, accord: p.ok ? signerAccord(p.empreinte) : null }, opts);
  return { p, envois };
}

const SEUL = "Visite possible avec Zed Kronsteg";
const NOM = "Jardin et garage. Kronsteg garde la cave.";
const SOURCES: [string, () => void][] = [
  ["crm_contacts", () => { db.tables.crm_contacts = [sceller("crm_contacts", { id: "1", prenom: "Zed", nom: "Kronsteg" }, { key: cle })]; }],
  ["leads (prenom, nom)", () => { db.tables.leads = [scellerFormulaire("leads", { id: "1", first_name: "Zed", last_name: "Kronsteg" }, { key: cle })]; }],
  ["leads (name)", () => { db.tables.leads = [scellerFormulaire("leads", { id: "1", name: "Zed Kronsteg" }, { key: cle })]; }],
  ["leads en clair", () => { db.tables.leads = [{ id: "1", name: "Zed Kronsteg" }]; }],
  ["estimation_requests (contact_name)", () => { db.tables.estimation_requests = [scellerFormulaire("estimation_requests", { id: "1", contact_name: "Zed Kronsteg" }, { key: cle })]; }],
  ["estimation_requests (prenom, nom)", () => { db.tables.estimation_requests = [scellerFormulaire("estimation_requests", { id: "1", first_name: "Zed", last_name: "Kronsteg" }, { key: cle })]; }],
  ["estimation_requests (inputs)", () => { db.tables.estimation_requests = [scellerFormulaire("estimation_requests", { id: "1", inputs: { contactName: "Zed Kronsteg" } }, { key: cle })]; }],
  ["estimation_requests (inputs, prenom et nom)", () => { db.tables.estimation_requests = [scellerFormulaire("estimation_requests", { id: "1", inputs: { contactFirstName: "Zed", contactLastName: "Kronsteg" } }, { key: cle })]; }],
  ["offmarket_requests", () => { db.tables.offmarket_requests = [scellerFormulaire("offmarket_requests", { id: "1", prenom: "Zed", nom: "Kronsteg" }, { key: cle })]; }],
  ["nda_requests", () => { db.tables.nda_requests = [scellerFormulaire("nda_requests", { id: "1", full_name: "Zed Kronsteg" }, { key: cle })]; }],
  ["arcova_waitlist (full_name)", () => { db.tables.arcova_waitlist = [scellerFormulaire("arcova_waitlist", { id: "1", full_name: "Zed Kronsteg" }, { key: cle })]; }],
  ["arcova_waitlist (prenom, nom)", () => { db.tables.arcova_waitlist = [scellerFormulaire("arcova_waitlist", { id: "1", first_name: "Zed", last_name: "Kronsteg" }, { key: cle })]; }],
  ["mandats (chiffre)", () => { db.tables.mandats = [scellerFormulaire("mandats", { id: "1", client_name: "Zed Kronsteg" }, { key: cle })]; }],
  ["mandats (en clair, avant la reprise)", () => { db.tables.mandats = [{ id: "1", client_name: "M. et Mme KRONSTEG Zed" }]; }],
  ["property_search_private", () => { db.tables.property_search_private = [scellerFormulaire("property_search_private", { search_id: "1", client_name: "Zed Kronsteg" }, { key: cle })]; }],
  ["kyc_dossiers (titulaire du compte)", () => { db.tables.kyc_dossiers = [sceller("kyc_dossiers", { id: "1", compte_titulaire: "Zed Kronsteg" }, { key: cle })]; }],
];

await test("sans personne en base, ces textes partent (le mot inconnu est seulement masque)", async () => {
  vider();
  for (const t of [NOM, "Maison de 4 chambres à Steinfort"]) assert.equal((await envoyer(t)).envois, 1, t);
});
await test(`B7 et A25 : une personne presente dans une seule table, ${SOURCES.length} cas, est reconnue ; zero envoi`, async () => {
  const fuites: string[] = [];
  for (const [nom, poser] of SOURCES) for (const t of [SEUL, NOM]) {
    vider();
    poser();
    const { p, envois: n } = await envoyer(t);
    if (p.ok || p.raison !== "barriere_contact" || n) fuites.push(`${nom} : « ${t} » -> ${p.ok ? "part" : p.raison}`);
    const libre = await envoyer("Maison de 4 chambres à Steinfort");
    assert.equal(libre.envois, 1, `${nom} : une annonce sans nom part toujours (${JSON.stringify(libre.p.ok ? "" : libre.p.raison)})`);
  }
  assert.equal(fuites.length, 0, `${fuites.length} fuites :\n       ${fuites.join("\n       ")}`);
});
await test("noms complets : civilites, couples, societes, ordre inverse, virgule", async () => {
  const lu = (s: string) => lireNomComplet(s).map((x) => `${x.prenom ?? "-"}|${x.nom}`);
  assert.deepEqual(lu("M. et Mme Kronsteg"), ["-|Kronsteg"]);
  assert.deepEqual(lu("Zed et Ana Kronsteg"), ["Ana|Kronsteg", "Zed|Kronsteg"]);
  assert.deepEqual(lu("KRONSTEG Zed"), ["Zed|KRONSTEG"]);
  assert.deepEqual(lu("Kronsteg, Zed"), ["Zed|Kronsteg"]);
  assert.deepEqual(lu("Kronsteg Sàrl"), ["-|Kronsteg"]);
  assert.deepEqual(lu("Zed Kronsteg & Ana Pravolsk"), ["Zed|Kronsteg", "Ana|Pravolsk"]);
  assert.deepEqual(lu(""), []);
});
await test("B8 : adresse ou cle de la base absente : rien ne part, et rien ne plante", async () => {
  for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]) {
    vider();
    const garde = process.env[k];
    delete process.env[k];
    try {
      assert.deepEqual(await indexDesContacts(), { ok: false }, k);
      const r = await appelerIA({ fonction: "recherche", champs: { phrase: "maison avec jardin" }, composer, maxTokens: 10 }, opts);
      assert.equal(r.ok, false);
      const { p, envois: n } = await envoyer("Maison avec jardin");
      assert.ok(!p.ok && p.raison === "contacts_illisibles" && n === 0, JSON.stringify(p));
    } finally { process.env[k] = garde; }
  }
});
await test("B8 : une seule table en panne, ou un nom que la cle n'ouvre pas : rien ne part ; table absente : les autres suffisent", async () => {
  for (const t of ["crm_contacts", "leads", "estimation_requests", "offmarket_requests", "nda_requests", "arcova_waitlist", "mandats", "property_search_private", "kyc_dossiers"]) {
    vider();
    panne.tables.add(t);
    assert.deepEqual(await indexDesContacts(), { ok: false }, t);
  }
  for (const t of ["crm_contacts", "leads"]) { vider(); db.missing.add(t); assert.deepEqual(await indexDesContacts(), { ok: false }, `${t} absente`); }
  vider();
  db.tables.mandats = [scellerFormulaire("mandats", { id: "1", client_name: "Zed Kronsteg" }, { key: randomBytes(32) })];
  assert.deepEqual(await indexDesContacts(), { ok: false }, "autre cle");
  vider();
  db.missing.add("arcova_waitlist");
  assert.equal((await indexDesContacts()).ok, true, "table secondaire absente");
  vider();
  db.tables.leads = [{ id: "1", name: "f1: bonjour" }];
  assert.equal((await indexDesContacts()).ok, true, "« f1: » tape par un visiteur");
});
await test("N3 : une colonne de nom absente ne vide plus la liste de sa table ; aucune colonne lisible : rien ne part ; toujours une alerte", async () => {
  const vrai = globalThis.fetch;
  const absentes = new Map<string, string[]>();
  let code = "42703";
  // Comme PostgREST : une seule colonne inconnue fait refuser toute la lecture.
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => {
    const url = new URL(typeof u === "string" ? u : u instanceof URL ? u.href : u.url);
    const manque = absentes.get(url.pathname.replace("/rest/v1/", "")) ?? [];
    const demandees = `${url.searchParams.get("select") ?? ""},${(url.searchParams.get("order") ?? "").replace(/\.\w+/g, "")}`.split(",");
    if (manque.some((c) => demandees.includes(c))) return new Response(JSON.stringify({ code, message: "column does not exist" }), { status: 400, headers: { "content-type": "application/json" } });
    return vrai(u, i);
  }) as typeof fetch;
  const erreur = console.error;
  const alertes: string[] = [];
  console.error = (...a: unknown[]) => { alertes.push(JSON.stringify(a)); };
  const NOMS: Record<string, () => void> = Object.fromEntries(SOURCES);
  const cas: [string, string, string[]][] = [
    ["arcova_waitlist (full_name)", "arcova_waitlist", ["first_name", "last_name"]], ["arcova_waitlist (prenom, nom)", "arcova_waitlist", ["full_name"]],
    ["estimation_requests (contact_name)", "estimation_requests", ["first_name", "last_name"]], ["estimation_requests (contact_name)", "estimation_requests", ["inputs"]], ["estimation_requests (inputs)", "estimation_requests", ["contact_name", "first_name"]], ["leads (prenom, nom)", "leads", ["name"]],
  ];
  try {
    for (code of ["42703", "PGRST204"]) {
      for (const [source, table, manque] of cas) {
        vider(); absentes.clear(); alertes.length = 0;
        NOMS[source]();
        absentes.set(table, manque);
        const { p, envois: n } = await envoyer(NOM);
        assert.ok(!p.ok && p.raison === "barriere_contact" && n === 0, `${source} sans ${manque.join(", ")} : ${p.ok ? "part" : p.raison}`);
        assert.ok(alertes.some((a) => a.includes(table) && manque.every((c) => a.includes(c))), `${table} : alerte avec les colonnes`);
        assert.ok(!alertes.some((a) => /kronsteg/i.test(a)), "aucun nom dans l'alerte");
      }
      for (const [table, manque] of [["arcova_waitlist", ["full_name", "first_name", "last_name"]], ["mandats", ["client_name"]], ["nda_requests", ["full_name"]], ["mandats", ["id"]], ["crm_contacts", ["nom"]], ["leads", ["last_name"]]] as [string, string[]][]) {
        vider(); absentes.clear(); alertes.length = 0;
        absentes.set(table, manque);
        const { p, envois: n } = await envoyer(NOM);
        assert.ok(!p.ok && p.raison === "contacts_illisibles" && n === 0, `${table} sans ${manque.join(", ")} : ${p.ok ? "part" : p.raison}`);
        assert.ok(alertes.some((a) => a.includes(table)), `${table} : alerte`);
      }
    }
  } finally { globalThis.fetch = vrai; console.error = erreur; }
});
await test("B9 et I101 : pages triees : 2 500 personnes rendues dans un ordre different a chaque page, aucune perdue", async () => {
  vider();
  const lettres = (n: number) => String(n).replace(/\d/g, (c) => "bcdfghjklm"[Number(c)]);
  db.tables.mandats = Array.from({ length: 2500 }, (_, i) => ({ id: String(i).padStart(5, "0"), client_name: `Zed Kro${lettres(10_000 + i)}` }));
  const vrai = globalThis.fetch;
  // Sans tri demande, une vraie base peut rendre les lignes dans un autre ordre a chaque page.
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => {
    if (String(u).includes("/mandats") && !String(u).includes("order=")) db.tables.mandats.push(...db.tables.mandats.splice(0, 700));
    return vrai(u, i);
  }) as typeof fetch;
  try {
    const r = await indexDesContacts();
    assert.ok(r.ok);
    const { barrieres } = await import("../lib/ia/barrieres");
    const perdus = db.tables.mandats.filter((m) => barrieres(`Jardin. ${String(m.client_name)} garde la cave.`, { index: r.index })?.barriere !== "contact");
    assert.equal(perdus.length, 0, `${perdus.length} noms perdus`);
  } finally { globalThis.fetch = vrai; }
});

console.warn = warn;
console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
