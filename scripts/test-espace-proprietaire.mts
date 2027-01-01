// Espace proprietaire (janv. 2027) : lien prive, page sans nom d'acquereur,
// comparaison officielle, SQL 95. Vraies fonctions et vraies pages, fausse
// base, aucun reseau, donnees inventees.
// Lancement : pnpm test:espace-proprietaire
import { strict as assert } from "node:assert";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { as, session } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { compteur } from "./test-helpers/compteur";

const { test, fin } = compteur();
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");
const db = installFakeSupabase({});
const panne = installerPanneLecture();
db.rpc.security_journal_add = () => null;
const { rendre, LANGUES, textes } = await import("./test-helpers/rendu-page");
const E = await import("../lib/proprietaire/espace");
const G = await import("../lib/proprietaire/gestion");
const C = await import("../lib/proprietaire/comparaison");
const A = await import("../app/admin/properties/[id]/suivi/actions");
const P = await import("../app/[locale]/espace-proprietaire/[jeton]/page");
const { BlocProprietaire } = await import("../components/admin/a27/BlocProprietaire");
const { COOKIE_ACTIF } = await import("../lib/admin2027/themes");
const { resetRateLimitMemory } = await import("../lib/rate-limit");
const { supabaseService } = await import("../lib/supabase-service");
const Suivi = (await import("../app/admin/properties/[id]/suivi/page")).default;

const svc = supabaseService();
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const B1 = ID(1);
const B2 = ID(2);
let suite = 900;
db.defauts.liens_proprietaires = () => ({ revoque_le: null, derniere_ouverture_le: null });
const bien = (id: string, n: string, x: object = {}) => ({
  id, slug: `bien-${n}`, title_fr: `Appartement exemple ${n}`, title_en: `Example flat ${n}`, title_de: null, transaction: "sale", property_type: "appartement", country: "LU", city: "Mamer", city_commune: "Mamer",
  price: 800000, price_on_demand: false, surface: 100, living_surface: 100, usable_surface: null, land_surface: null, is_published: true, archived_at: null, status_banner: null, created_at: "2027-01-01T08:00:00Z", property_images: [], ...x,
});
const SECRET = { first_name: "FictifSECRETprenom", last_name: "FictifSECRETnom", email: "exemple9@domaine-test.lu", phone: "+352 000 000 009", message: "SECRETMESSAGE" };
const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const rdv = (n: number, property_id: string, type: string, etat: string, debut: string) => ({ id: ID(n), property_id, type, etat, debut, note: "SECRETNOTE", lieu: "SECRETLIEU" });
const poser = () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  for (const k of ["liens_proprietaires", "avis_prix_proprietaires", "crm_demandes", "crm_contacts", "tracking_events"]) db.tables[k] = [];
  db.missing.clear();
  panne.tables.clear();
  db.calls.length = 0;
  resetRateLimitMemory();
  session.cookies.clear();
  as("admin");
  db.tables.properties = [bien(B1, "un"), bien(B2, "deux", { city: "Steinfort", city_commune: "Steinfort" })];
  db.tables.property_views = [jour(-2), jour(-3), jour(-90)].map((viewed_at) => ({ property_id: B1, viewed_at }));
  db.tables.leads = [{ id: ID(50), property_ref: "bien-un", ...SECRET }, { id: ID(51), property_ref: "bien-deux" }, { id: ID(52), property_ref: "bien-deux" }];
  db.tables.rendez_vous = [rdv(60, B1, "visite_acquereur", "fait", jour(-5)), rdv(61, B1, "visite_acquereur", "prevu", jour(4)), rdv(62, B1, "visite_acquereur", "annule", jour(5)), rdv(63, B1, "signature_mandat", "prevu", jour(5)), rdv(64, B1, "visite_acquereur", "prevu", jour(-1)), rdv(65, B2, "visite_acquereur", "fait", jour(-5))];
};
const creer = async (id = B1, mois: unknown = 3, langue: unknown = "fr", now = new Date()) => {
  const r = await G.creerLienProprietaire(svc, id, mois, langue, now);
  assert.ok(r.ok, JSON.stringify(r));
  // La fausse base numerote « 1000, 1001 » : la vraie pose un uuid.
  db.tables.liens_proprietaires.at(-1)!.id = ID(++suite);
  return r.adresse.split("/").at(-1)!;
};
let ip = 0;
const ouvrir = (j: unknown, o: { ip?: string; langue?: "fr" | "en" | "de"; now?: Date } = {}) => E.ouvrirEspaceProprietaire(svc, j, o.ip ?? `198.51.100.${++ip}`, o.langue ?? "fr", o.now);
const page = (l: "fr" | "en" | "de", jeton: string) => rendre(createElement(P.default as never, { params: Promise.resolve({ locale: l, jeton }) } as never), l);
const texteDe = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/[\u00a0\u202f]/g, " ").replace(/\s+/g, " ");

// -------------------------------------------------------------------- SQL 95
await test("SQL 95 : RLS, regles reservees a l'admin, rien pour le public, empreinte seule, rejouable", () => {
  const sql = lire("supabase/manual/95_liens_proprietaires.sql");
  assert.match(sql.split("\n").slice(0, 4).join("\n"), /À exécuter par Julien après test local par Claude/);
  assert.ok(!sql.includes("!"));
  for (const t of ["liens_proprietaires", "avis_prix_proprietaires"]) {
    for (const x of [`CREATE TABLE IF NOT EXISTS public.${t} (`, `ALTER TABLE public.${t} ENABLE ROW LEVEL SECURITY;`, `REVOKE ALL ON TABLE public.${t} FROM PUBLIC, anon, authenticated;`]) assert.ok(sql.includes(x), x);
    assert.match(sql, new RegExp(`CREATE POLICY \\w+ ON public\\.${t} FOR ALL TO authenticated\\s+USING \\(\\(SELECT public\\.is_mapa_admin\\(\\)\\)\\) WITH CHECK \\(\\(SELECT public\\.is_mapa_admin\\(\\)\\)\\)`));
  }
  assert.equal(sql.match(/CREATE POLICY/g)?.length, 2);
  assert.equal(sql.match(/DROP POLICY IF EXISTS/g)?.length, 2);
  assert.doesNotMatch(sql, /GRANT[^;]*\banon\b/);
  const table = sql.split("public.liens_proprietaires (")[1].split("\n);")[0];
  assert.deepEqual([...table.matchAll(/^ {2}([a-z_]+) /gm)].map((m) => m[1]), ["id", "property_id", "empreinte", "cree_le", "expire_le", "revoque_le", "derniere_ouverture_le"]);
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS \w+ ON public\.liens_proprietaires \(property_id\) WHERE revoque_le IS NULL/);
  assert.match(sql, /AS controle[\s\S]+ORDER BY n;/);
});

// ---------------------------------------------------------------------- lien
await test("jeton de 32 octets, empreinte seule en base, durees et langues en liste fermee", async () => {
  poser();
  const now = new Date("2027-01-02T10:00:00.000Z");
  const r = await G.creerLienProprietaire(svc, B1, 6, "de", now);
  assert.ok(r.ok);
  const jeton = r.adresse.split("/").at(-1)!;
  assert.match(r.adresse, /^https?:\/\/[^/]+\/de\/espace-proprietaire\/[\w-]+$/);
  assert.ok(Buffer.from(jeton, "base64url").length >= 32);
  const [l] = db.tables.liens_proprietaires;
  assert.equal(l.empreinte, createHash("sha256").update(jeton).digest("hex"));
  assert.equal(l.expire_le, "2027-07-02T10:00:00.000Z");
  assert.ok(!JSON.stringify(db.tables).includes(jeton));
  for (const m of [0, 2, 12, "3", null]) assert.deepEqual(await G.creerLienProprietaire(svc, B1, m, "fr"), { ok: false, erreur: "duree" });
  assert.deepEqual(await G.creerLienProprietaire(svc, B1, 3, "it"), { ok: false, erreur: "langue" });
  for (const b of ["x", ID(99)]) assert.deepEqual(await G.creerLienProprietaire(svc, b, 3, "fr"), { ok: false, erreur: "introuvable" });
  assert.equal(db.tables.liens_proprietaires.length, 1);
});
await test("lien expire, revoque, remplace, inconnu ou mal forme : meme refus, rien du bien n'est lu", async () => {
  poser();
  const j = await creer();
  assert.equal((await ouvrir(j)).etat, "ok");
  const ancien = await creer(B2);
  const nouveau = await creer(B2);
  assert.equal(db.tables.liens_proprietaires.filter((l) => l.property_id === B2 && !l.revoque_le).length, 1);
  db.calls.length = 0;
  const finDuLien = new Date(Date.parse(String(db.tables.liens_proprietaires[0].expire_le)));
  assert.deepEqual(await ouvrir(j, { now: finDuLien }), { etat: "invalide" });
  for (const x of [ancien, `${j.slice(0, -2)}xx`, "", "x", null, { eq: j }, [j], `${j}?bien=${B2}`, "%"]) assert.deepEqual(await ouvrir(x), { etat: "invalide" }, String(x));
  assert.ok(!db.calls.some((c) => c.startsWith("properties")));
  assert.equal((await ouvrir(nouveau)).etat, "ok");
  const id = String(db.tables.liens_proprietaires[0].id);
  assert.deepEqual(await G.revoquerLienProprietaire(svc, B2, id), { ok: false, erreur: "introuvable" }, "un lien ne se coupe que depuis son bien");
  assert.deepEqual(await G.revoquerLienProprietaire(svc, B1, id), { ok: true });
  assert.deepEqual(await ouvrir(j), { etat: "invalide" });
});
await test("ouvertures limitees par visiteur et par lien ; derniere ouverture notee", async () => {
  poser();
  const j = await creer();
  const now = new Date();
  for (let i = 0; i < E.OUVERTURES_VISITEUR; i++) assert.equal((await ouvrir(j, { ip: "203.0.113.1", now })).etat, "ok");
  assert.equal(db.tables.liens_proprietaires[0].derniere_ouverture_le, now.toISOString());
  db.calls.length = 0;
  assert.deepEqual(await ouvrir(j, { ip: "203.0.113.1" }), { etat: "limite" });
  assert.ok(!db.calls.some((c) => c.startsWith("liens_proprietaires")), "refuse avant toute lecture");
  for (let i = E.OUVERTURES_VISITEUR; i < E.OUVERTURES_LIEN; i++) assert.equal((await ouvrir(j)).etat, "ok");
  assert.deepEqual(await ouvrir(j), { etat: "limite" });
});
await test("nouveau lien refuse par la base : Julien sait que l'ancien est coupe", async () => {
  poser();
  const j = await creer();
  db.unique.liens_proprietaires = "property_id";
  assert.deepEqual(await G.creerLienProprietaire(svc, B1, 3, "fr"), { ok: false, erreur: "remplacement" });
  delete db.unique.liens_proprietaires;
  assert.equal((await ouvrir(j)).etat, "invalide");
});

// ------------------------------------------------------------------- contenu
await test("contenu : ce bien seulement, des nombres seulement, jamais une donnee d'acquereur", async () => {
  poser();
  const r = await ouvrir(await creer());
  assert.ok(r.etat === "ok");
  const e = r.espace;
  assert.deepEqual([e.titre, e.vues, e.demandes, e.visites], ["Appartement exemple un", { mois: 2, total: 3 }, 1, { faites: 1, prevues: 1 }]);
  assert.doesNotMatch(JSON.stringify(r), /SECRET|domaine-test|352|deux|Steinfort|[0-9a-f]{8}-/);
  const html = await page("fr", await creer());
  assert.doesNotMatch(html, /SECRET|domaine-test|\+352 000|Steinfort/);
  const src = lire("lib/proprietaire/espace.ts");
  assert.deepEqual([...src.matchAll(/from\("(\w+)"\)\.select\("(\w+)", \{ count: "exact", head: true \}\)/g)].map((m) => `${m[1]}.${m[2]}`), ["property_views.property_id", "rendez_vous.id", "leads.id"]);
});
await test("panne jamais montree comme un zero, table absente : pas de bloc", async () => {
  poser();
  const t = textes("fr").espace_proprietaire;
  const j = await creer();
  for (const x of ["leads", "avis_prix_proprietaires"]) panne.tables.add(x);
  const r = await ouvrir(j);
  assert.ok(r.etat === "ok");
  assert.deepEqual([r.espace.demandes, r.espace.avis], ["panne", "panne"]);
  const txt = texteDe(await page("fr", j));
  assert.ok(txt.includes("demandes reçues : indisponible pour le moment.") && txt.includes(t.avis_panne) && !txt.includes(t.demandes_zero));
  panne.tables.clear();
  // La vraie base repond 404 sans texte a une lecture sans contenu : ni erreur, ni nombre.
  const vrai = globalThis.fetch;
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => (String(u instanceof Request ? u.url : u).includes("/rendez_vous") ? new Response(null, { status: 404 }) : vrai(u, i))) as typeof fetch;
  try {
    const s = await ouvrir(j);
    assert.ok(s.etat === "ok");
    assert.deepEqual(s.espace.visites, { faites: "absent", prevues: "absent" });
    assert.doesNotMatch(await page("fr", j), /data-chiffre="visites/);
  } finally {
    globalThis.fetch = vrai;
  }
  panne.tables.add("properties");
  assert.deepEqual(await ouvrir(j), { etat: "panne" });
  assert.ok(texteDe(await page("fr", j)).includes(t.panne));
  panne.tables.clear();
  db.missing.add("liens_proprietaires");
  assert.deepEqual(await ouvrir(j), { etat: "invalide" });
});
await test("avis sur le prix : langue du lien, sinon le francais ; coordonnees et texte trop long refuses ; vide = efface", async () => {
  poser();
  const j = await creer();
  const avis = (l: "fr" | "en" | "de") => ouvrir(j, { langue: l }).then((r) => (r.etat === "ok" && r.espace.avis && r.espace.avis !== "panne" ? r.espace.avis.texte : null));
  assert.equal(await avis("fr"), null);
  assert.deepEqual(await G.enregistrerAvisPrix(svc, B1, { fr: " Prix juste, +5 % possible. Entre 1 250 000 € et 1 300 000 €. ", en: "Fair price.", de: "" }), { ok: true });
  assert.deepEqual([await avis("fr"), await avis("en"), await avis("de")], ["Prix juste, +5 % possible. Entre 1 250 000 € et 1 300 000 €.", "Fair price.", "Prix juste, +5 % possible. Entre 1 250 000 € et 1 300 000 €."]);
  for (const x of ["exemple1@domaine-test.lu", "+352 000 000 001", "www.exemple.test"]) assert.deepEqual(await G.enregistrerAvisPrix(svc, B1, { fr: x, en: "", de: "" }), { ok: false, erreur: "avis_coordonnees" }, x);
  assert.deepEqual(await G.enregistrerAvisPrix(svc, B1, { fr: "a".repeat(2001) }), { ok: false, erreur: "avis_long" });
  assert.equal(await avis("en"), "Fair price.");
  assert.deepEqual(await G.enregistrerAvisPrix(svc, B1, { fr: " ", en: "", de: "" }), { ok: true });
  assert.equal(db.tables.avis_prix_proprietaires.length, 0);
});
await test("comparaison : nombres officiels du site, source et periode ; rien quand il n'y a pas de donnee", () => {
  const b = { transaction: "sale", property_type: "appartement", country: "LU", city: "Mamer", commune: "Mamer", price: 800000, price_on_demand: false, surface: 100, living_surface: 100, usable_surface: null, land_surface: null };
  const a = C.comparer(b)!;
  assert.deepEqual(a.lignes.map((l) => [l.genre, l.prix, l.n]), [["appart_existant", 8522, 28], ["appart_neuf", 9470, 17]]);
  assert.deepEqual([a.commune, a.bienM2, a.du, a.au, a.publieLe], ["Mamer", 8000, "2025-07-01", "2026-06-30", "2026-09-24"]);
  assert.deepEqual(C.comparer({ ...b, property_type: "maison" })!.lignes.map((l) => [l.genre, l.prix, l.n]), [["maison_annonce", 7702, 291]]);
  assert.equal(C.comparer({ ...b, price_on_demand: true })!.bienM2, null);
  for (const x of [{ transaction: "rent" }, { country: "FR" }, { property_type: "terrain" }, { city: "Ville inventée", commune: null }]) assert.equal(C.comparer({ ...b, ...x }), null, JSON.stringify(x));
});

// --------------------------------------------------------------------- pages
await test("page du proprietaire : trois langues, source ecrite, contact, aucun trait, textes de refus", async () => {
  poser();
  await G.enregistrerAvisPrix(svc, B1, { fr: "Avis exemple.", en: "", de: "" });
  const j = await creer();
  for (const l of LANGUES) {
    const t = textes(l).espace_proprietaire;
    const html = await page(l, j);
    const txt = texteDe(html);
    assert.deepEqual([...html.matchAll(/data-chiffre="(\w+)"/g)].map((m) => m[1]), ["vues", "demandes", "visites_faites", "visites_prevues"], l);
    for (const x of [t.titre, t.avis, t.contacter, "Avis exemple.", "Observatoire de l'Habitat", "Mamer"]) assert.ok(txt.includes(texteDe(x)), `${l} ${x}`);
    assert.match(txt, /8.?522/);
    assert.match(html, /href="[^"]*\/contact"/);
    assert.doesNotMatch(txt, /[\u2013\u2014]|\{\w+\}|espace_proprietaire\.|undefined|NaN|plural/, l);
    assert.ok(texteDe(await page(l, "faux")).includes(texteDe(t.lien_invalide)), l);
    const meta = await P.generateMetadata({ params: Promise.resolve({ locale: l }) });
    assert.deepEqual([meta.robots, meta.referrer, meta.openGraph], [{ index: false, follow: false }, "no-referrer", null]);
  }
  db.tables.property_views = [];
  db.tables.leads = [];
  db.tables.rendez_vous = [];
  const t = textes("fr").espace_proprietaire;
  const vide = texteDe(await page("fr", j));
  for (const x of [t.vues_zero, t.demandes_zero, t.visites_faites_zero, t.visites_prevues_zero]) assert.ok(vide.includes(x), x);
  assert.doesNotMatch(lire("app/[locale]/espace-proprietaire/[jeton]/page.tsx"), /\bborder\b|border-|divide-|<hr|ring-|#[0-9a-f]{3,6}\b|searchParams|truncate|nowrap/i);
});
await test("page jamais indexee, ni mesuree, ni dans le plan du site", async () => {
  const { PRIVATE_PATHS } = await import("../lib/robots-rules");
  const { estPageAJeton } = await import("../lib/consent/pages-a-jeton");
  assert.ok((PRIVATE_PATHS as readonly string[]).includes("/*/espace-proprietaire/"));
  for (const l of LANGUES) assert.ok(estPageAJeton(`/${l}/espace-proprietaire/x`));
  assert.match(lire("next.config.ts"), /espace-proprietaire\|[\s\S]{0,300}noindex[\s\S]{0,200}no-referrer/);
  assert.match(lire("scripts/test-fuites.mjs"), /\/fr\/espace-proprietaire\//);
  const { TABLES_PRIVEES } = await import("../lib/security/tables-base.mjs");
  for (const x of ["liens_proprietaires", "avis_prix_proprietaires"]) assert.ok((TABLES_PRIVEES as readonly string[]).includes(x), x);
});
await test("admin : actions refusees sans session complete ; adresse rendue une fois, jamais par la page", async () => {
  poser();
  const avant = JSON.stringify(db.tables);
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    db.calls.length = 0;
    for (const r of [await A.creerLienProprietaireAction(B1, 3, "fr"), await A.revoquerLienProprietaireAction(B1, ID(901)), await A.enregistrerAvisPrixAction(B1, { fr: "x", en: "", de: "" })]) assert.deepEqual(r, { ok: false, erreur: "session" }, qui);
    assert.ok(!db.calls.some((c) => /proprietaires/.test(c)), qui);
  }
  assert.equal(JSON.stringify(db.tables), avant);
  as("admin");
  const r = await A.creerLienProprietaireAction(B1, 1, "fr");
  assert.ok(r.ok && r.adresse);
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  const html = await rendre(await Suivi({ params: Promise.resolve({ id: B1 }) }), "fr");
  assert.match(html, /data-bloc="proprietaire"/);
  assert.match(html, /data-lien="ouvert"/);
  assert.ok(!html.includes(r.adresse.split("/").at(-1)!) && !html.includes(String(db.tables.liens_proprietaires[0].empreinte)));
  assert.equal(db.externalCalls.length, 0);
});
await test("admin : SQL 95 absent ou panne dits en une phrase ; lien expire ou coupe ecrit ; trois langues", async () => {
  poser();
  db.missing.add("liens_proprietaires").add("avis_prix_proprietaires");
  assert.deepEqual(await G.lireGestionProprietaire(svc, B1), { etat: "sql95" });
  assert.deepEqual(await A.creerLienProprietaireAction(B1, 3, "fr"), { ok: false, erreur: "sql95" });
  session.cookies.set(COOKIE_ACTIF, { value: "1" });
  assert.ok(texteDe(await rendre(await Suivi({ params: Promise.resolve({ id: B1 }) }), "fr")).includes(textes("fr").admin_2027.proprio_sql));
  const maintenant = "2027-01-02T10:00:00.000Z";
  const lien = { id: ID(901), cree_le: "2026-11-01T10:00:00.000Z", expire_le: "2026-12-01T10:00:00.000Z", revoque_le: null, derniere_ouverture_le: null };
  for (const l of LANGUES) {
    const t = textes(l).admin_2027;
    const bloc = async (gestion: unknown) => rendre(createElement(BlocProprietaire, { bien: B1, gestion: gestion as never, maintenant }), l);
    const expire = await bloc({ etat: "ok", lien, avis: { fr: "", en: "", de: "" } });
    assert.match(expire, /data-lien="ferme"/);
    assert.ok(!texteDe(expire).includes(t.proprio_revoquer) && texteDe(expire).includes(texteDe(t.proprio_creer)), l);
    assert.equal(expire.match(/class="a27-aide-bouton"/g)?.length, 2);
    assert.equal(expire.match(/<option/g)?.length, 6);
    const ouvert = texteDe(await bloc({ etat: "ok", lien: { ...lien, expire_le: "2027-03-01T10:00:00.000Z" }, avis: { fr: "a", en: "", de: "" } }));
    assert.ok(ouvert.includes(t.proprio_revoquer) && ouvert.includes(texteDe(t.proprio_remplace)), l);
    assert.ok(texteDe(await bloc({ etat: "lecture" })).includes(texteDe(t.proprio_panne)), l);
    assert.doesNotMatch(ouvert + texteDe(expire), /[\u2013\u2014]|\{\w+\}|admin_2027\.|undefined/, l);
  }
});

await fin();
