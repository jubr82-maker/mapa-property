// Audit du 28 dec. 2026, lot 4 : mesure d'audience. Ni nom, ni numero, ni revenu
// dans les statistiques ; une vue comptee seulement pour un bien publie. Vraies
// routes, fausse base, aucun reseau, aucun fichier de cles, donnees inventees.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-4-mesure.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

let ok = 0;
let ko = 0;
const erreurs: string[] = [];
console.error = (...a: unknown[]) => void erreurs.push(JSON.stringify(a));
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 600) : e}`);
  }
};

process.env.TRACKING_IP_SALT = randomBytes(16).toString("hex");
const BIEN = "00000000-0000-4000-8000-000000000101";
const RETIRE = "00000000-0000-4000-8000-000000000102";
const HORS_MARCHE = "00000000-0000-4000-8000-000000000103";
const db = installFakeSupabase({
  properties: [
    { id: BIEN, slug: "maison-exemple", property_type: "maison", transaction: "sale", city: "Mamer", price: 1, is_published: true },
    { id: RETIRE, slug: "maison-retiree", property_type: "maison", transaction: "sale", city: "Mamer", price: 1, is_published: false },
  ],
  properties_offmarket_public: [{ id: HORS_MARCHE }],
});
db.unique.property_views = "property_id,visitor_hash";
const suivi = await import("../app/api/track/route");
const vue = await import("../app/api/track-view/route");
const { resetRateLimitMemory } = await import("../lib/rate-limit");

const SID = "00000000-0000-4000-8000-000000000001";
const UA = "Mozilla/5.0 (essai)";
type Options = { ip?: string; ua?: string; cookie?: string | null; origin?: string; referer?: string };
const entetes = ({ ip = "198.51.100.1", ua = UA, cookie = `autre=1; mp_sess=${SID}`, origin, referer }: Options) => ({
  "content-type": "application/json", "x-forwarded-for": ip, "user-agent": ua, ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}), ...(referer ? { referer } : {}),
});
const raz = () => {
  db.tables.tracking_events = [];
  db.tables.property_views = [];
  erreurs.length = 0;
  resetRateLimitMemory();
};
const envoyer = async (corps: Record<string, unknown>, o: Options = {}) => {
  const r = await suivi.POST(new Request("https://mapaproperty.lu/api/track", { method: "POST", headers: entetes(o), body: JSON.stringify({ session_id: SID, locale: "fr", ...corps }) }));
  assert.equal(r.status, 200);
  return db.tables.tracking_events.at(-1) as Record<string, unknown> | undefined;
};
const voir = (id: string, o: Options = {}) => envoyer({ event_type: "property_view", event_data: { property_id: id } }, o);

await test("F16, B14 : le texte tape dans la recherche n'est jamais enregistre, les filtres connus le sont", async () => {
  raz();
  const l = await envoyer(
    { event_type: "page_view", page: "/fr/biens?q=Client+Exemple+621+000+001&city=rue+Fictive&budget_max=900000", referrer: "https://mapaproperty.lu/fr/biens?q=Client+Exemple", event_data: { pathname: "/fr/biens", search: "?q=Client+Exemple&near=1" } },
    { referer: "https://mapaproperty.lu/fr/biens?q=Client+Exemple" },
  );
  assert.equal(l?.page, "/fr/biens?budget_max=900000");
  assert.equal(l?.referrer, "https://mapaproperty.lu/fr/biens");
  assert.deepEqual(l?.event_data, { pathname: "/fr/biens", search: "?near=1" });
  await voir(BIEN, { referer: "https://mapaproperty.lu/fr/biens?q=Client+Exemple" });
  assert.equal(db.tables.property_views[0]?.referer, "https://mapaproperty.lu/fr/biens");
  // Le numero entier, sous toutes ses ecritures : « 621 » seul peut sortir par
  // hasard dans une empreinte tiree au sort.
  assert.doesNotMatch(JSON.stringify(db.tables), /Client|Exemple|Fictive|621.{0,3}000/);
});

await test("A17 : dans une recherche, seuls les lieux connus sont gardes ; tout autre texte est masque", async () => {
  raz();
  const chercher = async (city: string) => ((await envoyer({ event_type: "search_query", event_data: { city, types: ["house"], budget_max: 900000 } }))?.event_data ?? {}) as Record<string, unknown>;
  assert.deepEqual(await chercher("mamer"), { city: "Mamer", types: ["house"], budget_max: 900000 });
  assert.deepEqual(await chercher("Zed Kronstegvor 621 000 001"), { types: ["house"], budget_max: 900000 });
  const l = await envoyer({ event_type: "cta_click", event_data: { label: "Rappelez exemple1@domaine-test.lu au 621 000 001", property_id: "87712345", property_ref: BIEN } });
  assert.doesNotMatch(JSON.stringify(l), /domaine-test|621 000 001/);
  assert.equal((l?.event_data as Record<string, unknown>).property_id, "87712345", "reference d'un bien : gardee");
  assert.equal((l?.event_data as Record<string, unknown>).property_ref, BIEN);
});

await test("J30 : revenus, charges, apport et capacite refuses ; la duree reste", async () => {
  raz();
  const l = await envoyer({ event_type: "emprunt_simulate", event_data: { income_monthly: 5000, charges_monthly: 300, down_payment: 90000, rate_pct: 3, capacity_estimated: 400000, debt_ratio_pct: 35, duration_years: 25 } });
  assert.deepEqual(l?.event_data, { duration_years: 25 });
});

await test("F29 : une vue seulement pour un bien publie, une fois par visiteur, par les deux adresses", async () => {
  raz();
  await voir(BIEN);
  await voir(BIEN);
  assert.equal(db.tables.property_views.length, 1);
  for (const faux of [RETIRE, "00000000-0000-4000-8000-000000000999", "nimporte"]) await voir(faux);
  assert.equal(db.tables.property_views.length, 1, "bien non publie ou inconnu");
  assert.equal(db.tables.tracking_events.length, 2, "aucun evenement pour un bien inconnu");
  await voir(HORS_MARCHE);
  assert.equal(db.tables.tracking_events.length, 3);
  assert.equal(db.tables.property_views.length, 2, "bien off-market publie : compte");
  raz();
  const direct = (propertyId: string, o: Options = {}) => vue.POST(new Request("https://mapaproperty.lu/api/track-view", { method: "POST", headers: entetes(o), body: JSON.stringify({ propertyId, locale: "fr" }) }));
  assert.equal((await direct(BIEN)).status, 200);
  await direct(RETIRE);
  await direct(BIEN, { ip: "198.51.100.2", cookie: null });
  assert.equal(db.tables.property_views.length, 1);
});

await test("F29 : changer de navigateur ne gonfle pas les vues", async () => {
  raz();
  for (let i = 0; i < 30; i++) await voir(BIEN, { ua: `${UA} ${i}` });
  assert.ok(db.tables.property_views.length <= 5, String(db.tables.property_views.length));
  await voir(BIEN, { ip: "198.51.100.9" });
  assert.ok(db.tables.property_views.length <= 6 && db.tables.property_views.length >= 2, "un autre visiteur compte");
});

await test("F29, F31 : sans le cookie pose par l'accord, avec un autre identifiant, ou depuis un autre site : rien", async () => {
  raz();
  for (const o of [{ cookie: null }, { cookie: "mp_sess=autre" }, { origin: "https://pirate.invalid" }] as Options[]) await voir(BIEN, o);
  assert.deepEqual([db.tables.tracking_events.length, db.tables.property_views.length], [0, 0]);
  await envoyer({ event_type: "page_view", page: "/fr/espace-vendeur/jeton-fictif" });
  assert.equal(db.tables.tracking_events.length, 0, "page a jeton personnel");
  await voir(BIEN, { origin: "https://mapaproperty.lu" });
  assert.deepEqual([db.tables.tracking_events.length, db.tables.property_views.length], [1, 1]);
});

await test("F29 : un enregistrement refuse par la base laisse une trace, sans donnee", async () => {
  raz();
  db.missing.add("tracking_events");
  await envoyer({ event_type: "page_view", page: "/fr" });
  db.missing.delete("tracking_events");
  assert.ok(erreurs.some((e) => e.includes("PGRST205")), "erreur lue");
  assert.ok(!erreurs.some((e) => e.includes(SID)));
});

await test("I194 : sans x-forwarded-for, la limite suit x-real-ip et n'est pas commune a tous", async () => {
  raz();
  const { rateLimit } = await import("../lib/rate-limit");
  const essai = (ip: string) => rateLimit(new Request("https://mapaproperty.lu", { headers: { "x-real-ip": ip } }), { windowMs: 60_000, max: 1, namespace: "essai", shared: false });
  assert.deepEqual([(await essai("198.51.100.1")).ok, (await essai("198.51.100.1")).ok, (await essai("198.51.100.2")).ok], [true, false, true]);
});

await test("C12 : un visiteur ne gonfle pas les clics d'un lien court, et reste toujours redirige", async () => {
  raz();
  const clics: string[] = [];
  db.rpc.lien_clic = (a) => void clics.push(String(a.p_code));
  const { GET } = await import("../app/l/[code]/route");
  const cliquer = async (code: string, ip: string) => {
    const r = await GET(new Request(`https://mapaproperty.lu/l/${code}`, { headers: entetes({ ip }) }), { params: Promise.resolve({ code }) });
    assert.equal(r.status, 302);
    assert.match(r.headers.get("location")!, new RegExp(`utm_campaign=pub-${code}$`));
  };
  for (let i = 0; i < 30; i++) await cliquer("prix_question-mamer-fr", "198.51.100.1");
  assert.ok(clics.length >= 1 && clics.length <= 5, String(clics.length));
  const avant = clics.length;
  await cliquer("prix_question-mamer-en", "198.51.100.1");
  await cliquer("prix_question-mamer-fr", "198.51.100.2");
  assert.equal(clics.length, avant + 2, "un autre lien et un autre visiteur comptent");
});

await test("navigateur : l'adresse envoyee est deja nettoyee", async () => {
  const stockage = new Map<string, string>();
  const envois: Record<string, unknown>[] = [];
  const avant = globalThis.fetch;
  Object.assign(globalThis, {
    document: { cookie: "", referrer: "https://mapaproperty.lu/fr/biens?q=Client+Exemple", documentElement: { lang: "fr" } },
    window: { localStorage: { getItem: (k: string) => stockage.get(k) ?? null, setItem: (k: string, v: string) => void stockage.set(k, v) }, dispatchEvent: () => true, location: { hostname: "mapaproperty.lu", pathname: "/fr/biens", search: "?q=Client+Exemple&near=1" } },
    fetch: async (_u: string, o: { body: string }) => { envois.push(JSON.parse(o.body)); return new Response(null, { status: 204 }); },
  });
  try {
    (await import("../lib/consent/store")).acceptAll();
    (await import("../lib/tracking/track")).track("page_view");
    assert.deepEqual([envois[0]?.page, envois[0]?.referrer], ["/fr/biens?near=1", "https://mapaproperty.lu/fr/biens"]);
  } finally {
    globalThis.fetch = avant;
  }
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
