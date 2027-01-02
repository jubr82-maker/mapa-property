// Ecran d'erreur de l'admin (2 janv. 2027) : chaque cas dit sa vraie cause, en
// francais, anglais et allemand, sans detail technique ni donnee, dans un seul
// bloc sans cadre. Donnees inventees, aucun reseau.
// Lancement : pnpm test:erreurs-admin
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { compteur } from "./test-helpers/compteur";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { rendre, texteDe, type MiniRendu } from "./test-helpers/mini-rendu";
import { casDeLaBase, casDeLEcran, codeDeLEcran, ErreurPage } from "../lib/admin/erreur-page";

installFakeSupabase({});
const { test, fin } = compteur();
const racine = join(import.meta.dirname, "..");
const LANGUES = ["fr", "en", "de"] as const;
type Langue = (typeof LANGUES)[number];
const textes = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(readFileSync(join(racine, `messages/${l}.json`), "utf8"))])) as Record<Langue, { admin_security: Record<string, string> } & Record<string, unknown>>;
const Ecran = (await import("../app/admin/error")).default;
const { LectureImpossible } = await import("../components/admin/LectureImpossible");
const { assertAdminAction } = await import("../lib/admin/require-admin");

const afficher = (composant: unknown, props: object, l: Langue) => rendre(composant, props as never, l);
const erreur = (message: string, x: object = {}) => Object.assign(new Error(message), x);
const ecran = (e: unknown, l: Langue = "fr") => afficher(Ecran, { error: e, reset() {}, retry() {} }, l);
const cas = (r: MiniRendu) => r.un((n) => n.props["data-erreur"] !== undefined).props["data-erreur"];

const SECRET = "Client Exemple 1 exemple1@domaine-test.lu relation leads";
/** Ce que Next.js remet vraiment au navigateur en production : un texte neutre et le code. */
const enProduction = (digest: string) => erreur("An error occurred in the Server Components render.", { digest });

await test("erreurs de la base : delai depasse ou base injoignable, acces refuse, autre erreur de lecture", () => {
  for (const e of [
    { code: "57014", message: "canceling statement due to statement timeout" }, { code: "08006" }, { code: "53300" }, { code: "PGRST001" }, { code: "PGRST003" }, { status: 503 }, { status: 504 },
    { code: "", message: "TypeError: fetch failed" }, erreur("connect ECONNREFUSED 127.0.0.1"), erreur("x", { name: "TimeoutError" }), erreur("x", { name: "AbortError" }),
  ]) assert.equal(casDeLaBase(e), "base", JSON.stringify(e));
  for (const e of [{ code: "42501", message: "permission denied for table exemple" }, { code: "PGRST301" }, { status: 403 }, { message: "new row violates row-level security policy" }]) assert.equal(casDeLaBase(e), "droits", JSON.stringify(e));
  for (const e of [{ code: "42703", message: "column exemple does not exist" }, { code: "PGRST116" }, { code: "42P01" }, new Error("x"), null, undefined, "x"]) assert.equal(casDeLaBase(e), "lecture", JSON.stringify(e));
});

await test("une erreur du code n'est jamais attribuee a la base", () => {
  for (const e of [enProduction("2338812345"), erreur("dureeTexte is on the client"), new TypeError("Cannot read properties of undefined"), new RangeError("Invalid time value"), enProduction("MAPA_site"), enProduction("MAPA_basex")]) assert.equal(casDeLEcran(e), "site", String(e));
  assert.equal(casDeLEcran(new TypeError("Failed to fetch")), "connexion");
  assert.equal(casDeLEcran(new TypeError("Load failed")), "connexion");
  for (const c of ["base", "droits", "lecture"] as const) assert.equal(casDeLEcran(enProduction(new ErreurPage(c, "x").digest)), c);
});

await test("erreur du site : les phrases demandees, avec le code court", () => {
  const t = texteDe(ecran(enProduction("2338812345")).racine).replace(/[\u00a0\u202f]/g, " ");
  assert.ok(t.includes("Ce qui s'est passé : une erreur du site a empêché l'affichage de cette page. Rien n'est perdu."), t);
  assert.ok(t.includes("Quoi faire : réessaie ; si le message revient, transmets ce code à Claude : 2338812345"), t);
  const sans = texteDe(ecran(new Error(SECRET)).racine);
  assert.match(sans, /n'a pas de code/);
  assert.doesNotMatch(sans, /transmets ce code/);
  // Un « code » qui n'en est pas un n'est jamais affiche.
  assert.equal(codeDeLEcran(SECRET), null);
  assert.doesNotMatch(texteDe(ecran(enProduction(SECRET)).racine), /Exemple|domaine-test/);
});

await test("chaque cas a son propre texte, dans les trois langues, sans detail technique ni donnee", () => {
  const erreurs = { base: new ErreurPage("base", SECRET), droits: new ErreurPage("droits", SECRET), lecture: new ErreurPage("lecture", SECRET), connexion: new TypeError("Failed to fetch"), site: enProduction("2338812345") };
  for (const l of LANGUES) {
    const vus = new Set<string>();
    for (const [nom, e] of Object.entries(erreurs)) {
      const r = ecran(e, l);
      assert.equal(cas(r), nom);
      const t = texteDe(r.racine);
      const m = textes[l].admin_security;
      assert.ok(t.includes(m.erreur_passe) && t.includes(m.erreur_faire) && t.includes(m.erreur_reessayer), `${l} ${nom}`);
      assert.doesNotMatch(t, /Exemple|domaine-test|relation|MAPA_|digest|SQL|Supabase|Failed|Server Components/, `${l} ${nom}`);
      assert.doesNotMatch(t, /[\u2013\u2014]/);
      vus.add(t);
    }
    assert.equal(vus.size, 5, l);
  }
  assert.match(textes.fr.admin_security.erreur_base_passe, /ne répond pas/);
  for (const c of ["droits", "lecture", "site", "connexion"]) for (const l of LANGUES) assert.doesNotMatch(textes[l].admin_security[`erreur_${c}_passe`], /à temps|assez vite|fast enough|schnell genug/);
});

await test("une lecture ratee dit la vraie cause ; sans cause connue, seulement que la lecture a echoue", () => {
  for (const [e, attendu] of [[{ code: "57014" }, "base"], [{ code: "42501" }, "droits"], [{ code: "42703", message: SECRET }, "lecture"], [undefined, "lecture"]] as const) {
    const r = afficher(LectureImpossible, { erreur: e }, "fr");
    assert.equal(cas(r), attendu);
    assert.doesNotMatch(texteDe(r.racine), /Exemple|42703|57014|42501/);
  }
});

await test("sans session, une action refusee dit « acces refuse », pas « erreur du site »", async () => {
  as("anonymous");
  const e = await assertAdminAction().then(() => null, (x: unknown) => x as Error & { digest?: string });
  as("admin");
  assert.equal(e?.message, "forbidden");
  assert.equal(casDeLEcran(enProduction(e!.digest!)), "droits");
});

await test("plus aucun message n'affirme que la base n'a pas repondu, sauf le vrai cas", () => {
  for (const l of LANGUES) {
    const trouves = Object.entries(textes[l]).flatMap(([ns, v]) => [...JSON.stringify(v).matchAll(/"(\w+)":"([^"]*(?:la base n'a pas répondu|database did not answer|Datenbank hat nicht geantwortet)[^"]*)"/gi)].map((m) => `${ns}.${m[1]}`));
    assert.deepEqual(trouves, [], l);
  }
});

await test("alerte interne : une lecture ratee, une erreur du site, une reponse perdue et un refus ont chacun leur texte", async () => {
  process.env.FIELD_ENCRYPTION_KEY ??= Buffer.alloc(32, 7).toString("base64");
  const { creerSignalement, lireContexte } = await import("../app/admin/conformite/alertes/_components/serveur");
  const s = { dossier: null, affaire: null, personnes: [], faits: "Faits inventes", operation_montant: "", operation_suspendue: false, echeance_operation: null };
  /** Fausse base : `fin` est la reponse de la table des alertes, des affaires et des dossiers. */
  const base = (fin: () => unknown) => ({ from: (table: string) => {
    const api: Record<string, unknown> = {};
    for (const k of ["select", "eq", "in", "order", "limit", "insert", "update"]) api[k] = () => api;
    const r = async () => (/^(kyc_alertes|crm_affaires|kyc_dossiers)$/.test(table) ? fin() : { data: null, error: null });
    return Object.assign(api, { maybeSingle: r, single: r, then: (a: (v: unknown) => unknown, b: (e: unknown) => unknown) => r().then(a, b) });
  } }) as never;
  const signaler = async (fin: () => unknown) => { const r = await creerSignalement(base(fin), "exemple1@domaine-test.lu", s); return r.ok ? "ok" : r.erreur; };
  const lire = async (fin: () => unknown) => { const r = await lireContexte(base(fin), { dossier: null, affaire: "A-2027-0001" }); return r.ok ? "ok" : r.erreur; };
  const bogue = () => { throw new TypeError("erreur du code"); };
  assert.equal(await signaler(() => ({ data: null, error: { code: "23514" } })), "base");
  assert.equal(await signaler(() => ({ data: null, error: { code: "57014" } })), "sans_reponse");
  assert.equal(await signaler(bogue), "sans_reponse");
  assert.equal(await lire(() => ({ data: null, error: { code: "57014" } })), "lecture");
  assert.equal(await lire(bogue), "site");
  for (const l of LANGUES) {
    const err = (textes[l].admin_alertes as { err: Record<string, string> }).err;
    assert.equal(new Set(["base", "lecture", "site", "sans_reponse", "resume"].map((k) => err[k])).size, 5, l);
    for (const k of ["site", "sans_reponse", "resume"]) assert.doesNotMatch(err[k], /\bbase\b|database|Datenbank/, `${l} ${k}`);
  }
  // Dans le navigateur, une reponse qui n'arrive pas n'accuse jamais la base.
  for (const f of ["FicheAlerteForm", "SignalementForm"]) assert.doesNotMatch(readFileSync(join(racine, `app/admin/conformite/alertes/_components/${f}.tsx`), "utf8"), /erreur: "base"/, f);
});

await test("rapport du jour et controle Google : une erreur du code arrive a l'ecran d'erreur, avec son code", () => {
  const rapport = readFileSync(join(racine, "app/admin/rapport-du-jour/page.tsx"), "utf8"), google = readFileSync(join(racine, "app/admin/controle-google/page.tsx"), "utf8");
  assert.doesNotMatch(rapport, /construireRapport\(svc\)\.catch|LectureImpossible/);
  assert.match(google, /if \(!\(e instanceof Error && e\.cause\)\) throw e;/);
});

await test("un seul bloc, sans cadre, sans fond, aux couleurs de la page", () => {
  const r = ecran(enProduction("2338812345"));
  assert.equal(r.tous((n) => n.props.role === "alert").length, 1);
  assert.equal(r.tous((n) => n.props["data-a27-page"] !== undefined).length, 1, "pas de feuille claire autour dans le nouvel admin");
  const classes = [...r.tous(() => true), ...afficher(LectureImpossible, {}, "fr").tous(() => true)].map((n) => String(n.props.className ?? "")).join(" ");
  assert.doesNotMatch(classes, /border|rounded|shadow|\bbg-|\bp-\d/);
  const css = readFileSync(join(racine, "app/admin/aide.css"), "utf8");
  const bloc = css.match(/\.ka-panne \{([^}]*)\}/)?.[1] ?? "";
  assert.match(bloc, /color: inherit/);
  assert.doesNotMatch(bloc, /background|border|shadow|padding/);
});

await fin();
