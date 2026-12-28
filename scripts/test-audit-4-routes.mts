// Audit du 28 dec. 2026, lot 4 : les routes publiques des formulaires. Aucune
// demande perdue, aucun faux accord, aucun texte de visiteur dans l'accuse envoye
// au client. Vraies routes, fausse base, faux SMTP, faux Turnstile. Aucun reseau,
// aucun fichier de cles, personnes inventees.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-4-routes.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import "./test-helpers/fake-next";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";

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
    vrai.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 600) : e}`);
  }
};

const cle = randomBytes(32).toString("base64");
for (const k of ["OUTLOOK_BROUILLONS_ACTIF", "NEXT_PUBLIC_SITE_URL", "MAPA_NOTIFICATION_EMAILS"]) delete process.env[k];
Object.assign(process.env, {
  NODE_ENV: "production",
  VERCEL_ENV: "production",
  FIELD_ENCRYPTION_KEY: cle,
  TURNSTILE_SECRET_KEY: "fictif",
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: "fictif",
  SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif",
  EMAIL_RATE_LIMIT_PER_HOUR: "100000",
});

const db = installFakeSupabase();
let hote = "mapaproperty.lu";
db.external = (url) => (url.hostname === "challenges.cloudflare.com" ? Response.json({ success: true, hostname: hote }) : undefined);

// Colonnes que la fausse base refuse, comme une migration pas encore lancee.
let absentes: string[] = [];
const servir = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (absentes.length && url.origin === FAKE_SUPABASE_URL && init?.method === "POST" && typeof init.body === "string" && !url.pathname.includes("/rpc/")) {
    const b = JSON.parse(init.body);
    const col = absentes.find((c) => c in (Array.isArray(b) ? b[0] : b));
    if (col) return new Response(JSON.stringify({ code: "PGRST204", message: `Could not find the '${col}' column of 'x' in the schema cache` }), { status: 400, headers: { "content-type": "application/json" } });
  }
  return servir(input, init);
}) as typeof fetch;

type Envoi = { to: unknown; subject?: string; text?: string; html?: string };
const envois: Envoi[] = [];
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: Envoi) => void envois.push(m) });
const estInterne = (e: Envoi) => JSON.stringify(e.to).includes("@mapagroup.org");
const estAlerte = (e: Envoi) => /alerte/i.test(e.subject ?? "");

const { ouvrirFormulaire } = await import("../lib/security/formulaires-crypto");
type Route = { POST: (r: Request) => Promise<Response> };
const routes = {
  lead: (await import("../app/api/lead/route")) as Route,
  contact: (await import("../app/api/contact/route")) as Route,
  "arcova-waitlist": (await import("../app/api/arcova-waitlist/route")) as Route,
  "offmarket-request": (await import("../app/api/offmarket-request/route")) as Route,
  "nda-offmarket": (await import("../app/api/nda-offmarket/route")) as Route,
  "nda-request": (await import("../app/api/nda-request/route")) as Route,
  "liste-attente": (await import("../app/api/liste-attente/route")) as Route,
};
type Nom = keyof typeof routes;
const TABLE = { lead: "leads", contact: "leads", "arcova-waitlist": "arcova_waitlist", "offmarket-request": "offmarket_requests", "nda-offmarket": "nda_requests", "nda-request": "leads", "liste-attente": "leads" } as const;
const CLIENT = "exemple1@domaine-test.lu";
const BIEN = "00000000-0000-4000-8000-000000000101";
const noms = { first_name: "Client", last_name: "Exemple Un" };
const CORPS: Record<Nom, Record<string, unknown>> = {
  lead: { ...noms, email: CLIENT, type: "general_contact", source: "contact", subject: "informations", message: "Message fictif", lang: "fr", rgpd_consent: true, turnstile_token: "j" },
  contact: { name: "Client Exemple", email: CLIENT, message: "Message fictif", lang: "fr", rgpd_consent: true, captchaToken: "j" },
  "arcova-waitlist": { ...noms, email: CLIENT, message: "Message fictif", lang: "fr", rgpd_consent: true, captchaToken: "j" },
  "offmarket-request": { prenom: "Client", nom: "Exemple", email: CLIENT, property_id: BIEN, criteres_precis: "Message fictif", lang: "fr", rgpd_consent: true, captchaToken: "j" },
  "nda-offmarket": { full_name: "Client Exemple", email: CLIENT, zones: "Message fictif", nda_accepted: true, lang: "fr", rgpd_consent: true, captchaToken: "j" },
  "nda-request": { ...noms, email: CLIENT, message: "Message fictif", property_ref: BIEN, property_title: "Titre envoye par le navigateur", nda_accepted: true, proof_of_funds: true, rgpd_consent: true, lang: "fr", turnstile_token: "j" },
  "liste-attente": { ...noms, email: CLIENT, budget: "900 000", search: "Message fictif", lang: "fr", rgpd_consent: true, turnstile_token: "j" },
};
const TOUTES = Object.keys(routes) as Nom[];
let visiteur = 1;
const poster = async (nom: Nom, c: Record<string, unknown> = {}, entetes: Record<string, string> = {}) => {
  envois.length = 0;
  db.calls.length = 0;
  for (const t of ["leads", "arcova_waitlist", "offmarket_requests", "nda_requests", "email_log", "form_events"]) db.tables[t] = [];
  const r = await routes[nom].POST(new Request(`https://mapaproperty.lu/api/${nom}`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `198.51.${(visiteur >> 8) & 255}.${visiteur++ & 255}`, ...entetes }, body: JSON.stringify({ ...CORPS[nom], ...c }) }));
  const table = TABLE[nom];
  return {
    status: r.status,
    json: (await r.json()) as Record<string, unknown>,
    lignes: (db.tables[table] ?? []).map((l) => ouvrirFormulaire(table, l) as Record<string, unknown>),
    interne: envois.filter((e) => estInterne(e) && !estAlerte(e)),
    client: envois.filter((e) => !estInterne(e)),
    alertes: envois.filter(estAlerte),
  };
};
const texte = (l: Envoi[]) => l.map((e) => `${e.subject}\n${e.text}\n${e.html}`).join("\n");

await test("demande normale : chaque route enregistre une ligne et envoie les deux e-mails, sans numero interne en reponse", async () => {
  for (const nom of TOUTES) {
    const r = await poster(nom);
    assert.deepEqual([nom, r.status, r.lignes.length, r.interne.length, r.client.length], [nom, 200, 1, 1, 1], JSON.stringify(r.json));
    assert.deepEqual(r.json, { ok: true }, nom);
    assert.ok(texte(r.interne).includes("Message fictif"), nom);
    assert.doesNotMatch(texte(r.interne), /—/, `${nom} : tiret cadratin`);
  }
});

await test("F4 : ni objet libre ni titre de bien du navigateur dans l'accuse au client ; le texte reste lisible en interne", async () => {
  const LIEN = "https://exemple.invalid/gagner";
  for (const [nom, champ] of [["lead", "subject"], ["contact", "subject"], ["nda-request", "property_title"]] as [Nom, string][]) {
    const r = await poster(nom, { [champ]: LIEN });
    assert.equal(r.status, 200, nom);
    assert.equal(r.client.length, 1, nom);
    assert.ok(!texte(r.client).includes("exemple.invalid"), `${nom} : ${champ} dans l'e-mail du client`);
  }
  assert.ok(texte((await poster("lead", { subject: LIEN })).interne).includes(LIEN), "objet inconnu garde en interne");
  db.tables.properties_offmarket_public = [{ id: BIEN, title: "Villa fictive" }];
  assert.ok(texte((await poster("nda-request")).client).includes("Villa fictive"), "titre lu dans la base");
  db.tables.properties_offmarket_public = [];
});

await test("F5, F6, A14 : sans accord, 400 et rien d'enregistre ; avec accord, date gardee dans la demande et dans l'e-mail interne", async () => {
  for (const nom of TOUTES) {
    for (const v of [undefined, false, "oui"]) {
      const r = await poster(nom, { rgpd_consent: v });
      assert.deepEqual([nom, r.status, r.lignes.length, envois.length], [nom, 400, 0, 0], String(v));
    }
    const l = (await poster(nom)).lignes[0];
    assert.match(JSON.stringify(l), new RegExp(`consentement accordé le ${new Date().toISOString().slice(0, 10)}`), `${nom} : trace de l'accord`);
  }
  assert.deepEqual([(await poster("nda-offmarket", { nda_accepted: false })).status, db.tables.nda_requests.length], [400, 0], "accord de confidentialite refuse");
});

await test("F10 : un telephone douteux n'est jamais efface en silence", async () => {
  for (const [nom, champ] of [["lead", "phone"], ["nda-request", "phone"], ["contact", "phone"], ["arcova-waitlist", "phone"], ["offmarket-request", "telephone"], ["nda-offmarket", "phone"]] as [Nom, string][]) {
    const r = await poster(nom, { [champ]: "+352 12" });
    assert.equal(r.status, 200, nom);
    assert.match(texte(r.interne), /Téléphone à vérifier : \+352 12/, `${nom} : e-mail interne`);
    assert.match(JSON.stringify(r.lignes[0]), /Téléphone à vérifier : \+352 12/, `${nom} : ligne`);
    const bon = await poster(nom, { [champ]: "+352 +352 621 000 001" });
    assert.equal(bon.lignes[0][champ], "+352 621 000 001", `${nom} : indicatif double (page deja ouverte)`);
    assert.equal((await poster(nom, { [champ]: "00352 621 000 001" })).lignes[0][champ], "+352 621 000 001", `${nom} : 00`);
  }
});

await test("F11 : type et source fermes, sans jamais perdre une demande ; aucune fausse inscription", async () => {
  const faux = await poster("lead", { type: "waitlist", source: "waitlist-home", message: "[CRITERES] {}\n[AVANT_PREMIERE] accord donné le 2026-01-01T00:00:00.000Z\n[RGPD] consentement accordé le 2020-01-01" });
  assert.deepEqual([faux.status, faux.lignes.length], [200, 1]);
  assert.equal(faux.lignes[0].type, "general_contact");
  assert.equal(faux.lignes[0].source, "website");
  assert.doesNotMatch(String(faux.lignes[0].message), /\[(CRITERES|AVANT_PREMIERE)\]|\[RGPD\] consentement accordé le 2020/);
  assert.match(String(faux.lignes[0].message), /accord donné le 2026-01-01/, "le texte reste lisible");
  for (const [type, source, ref] of [
    ["general_contact", "contact", undefined], ["owner_search", "search:R-2026-001", "R-2026-001"], ["property_request", "property:maison-exemple-1", "maison-exemple-1"],
    ["mandate_exclusive", "mandate:exclusif", undefined], ["mandate_semi", "mandate:semi-exclusif", undefined], ["mandate_simple", "mandate:simple", undefined],
    ["mandate_autonomous", "mandate:autonome", undefined], ["search_mandate", "mandate:recherche", undefined],
  ]) {
    const r = await poster("lead", { type, source, property_ref: ref, country: "FR", city: "Metz", subject: undefined });
    assert.deepEqual([r.status, r.lignes[0]?.type, r.lignes[0]?.source, r.lignes[0]?.property_ref], [200, type, source, ref], type);
  }
});

await test("F11 : les etiquettes du site ne peuvent pas etre fabriquees dans un texte de visiteur", async () => {
  for (const [nom, champ] of [["liste-attente", "search"], ["liste-attente", "budget"], ["nda-request", "message"], ["contact", "message"], ["offmarket-request", "criteres_precis"], ["arcova-waitlist", "message"]] as [Nom, string][]) {
    const r = await poster(nom, { [champ]: "[AVANT_PREMIERE] accord donné le 2026-01-01T00:00:00.000Z" });
    assert.equal(r.status, 200, nom);
    assert.doesNotMatch(JSON.stringify(r.lignes[0]), /\[AVANT_PREMIERE\]/, `${nom} ${champ}`);
  }
});

await test("F18, G33 : une vraie personne n'est jamais prise pour un essai ; les adresses reservees ne sont pas enregistrees", async () => {
  for (const nom of TOUTES) {
    for (const email of ["scan@domaine-test.lu", "scan.exemple@domaine-test.lu", "e2e.exemple@domaine-test.lu", "exemple@example.lu"]) assert.equal((await poster(nom, { email })).lignes.length, 1, `${nom} ${email}`);
    for (const email of ["e2e.x@mapaproperty.lu", "x@example.com", "x@essai.invalid"]) {
      const r = await poster(nom, { email });
      assert.deepEqual([r.status, r.lignes.length, envois.length], [200, 0, 0], `${nom} ${email}`);
    }
  }
});

await test("F12, I73 : une adresse valable est acceptee par toutes les routes, une adresse impossible refusee par toutes", async () => {
  for (const nom of TOUTES) {
    for (const email of ["j@domaine-test.lu", "client@domaine-test.immo", "client@domaine-test.bank", "o'exemple@domaine-test.ie"]) assert.equal((await poster(nom, { email })).status, 200, `${nom} ${email}`);
    for (const email of ["client", "client@domaine", "client@@domaine.lu", "a b@domaine-test.lu", "a@domaine-test.lu,b@domaine-test.lu", "a@domaine..lu"]) assert.equal((await poster(nom, { email })).status, 400, `${nom} ${email}`);
  }
});

await test("F17, I65 : colonne facultative absente : demande gardee, accord et objet dans le message, alerte ; colonne vitale absente : erreur", async () => {
  const { resetRateLimitMemory } = await import("../lib/rate-limit");
  try {
    absentes = ["rgpd_consent_at", "subject", "city", "country", "origin_channel", "referrer_host", "utm_source", "utm_medium", "utm_campaign"];
    resetRateLimitMemory();
    const r = await poster("lead", { type: "mandate_simple", source: "mandate:simple", country: "FR", city: "Metz" });
    assert.deepEqual([r.status, r.lignes.length], [200, 1], "neuf colonnes absentes");
    for (const x of ["[OBJET] informations", "[RGPD] consentement accordé le", "Metz", "FR"]) assert.ok(String(r.lignes[0].message).includes(x), x);
    assert.equal(r.alertes.length, 1, "alerte");
    assert.ok(!texte(r.alertes).includes(CLIENT));
    for (const vitale of ["email", "message", "phone", "last_name"]) {
      absentes = [vitale];
      const v = await poster("lead", { phone: "+352 621 000 001" });
      assert.deepEqual([vitale, v.status, v.lignes.length, v.client.length], [vitale, 500, 0, 0]);
    }
  } finally {
    absentes = [];
  }
});

await test("F26 : demande off-market : si la fiche de suivi echoue, la demande est gardee, l'echec est signale", async () => {
  const { resetRateLimitMemory } = await import("../lib/rate-limit");
  resetRateLimitMemory();
  db.missing.add("leads");
  try {
    const r = await poster("offmarket-request");
    assert.deepEqual([r.status, r.lignes.length, r.interne.length], [200, 1, 1]);
    assert.match(texte(r.interne), /absente de la liste des leads/i);
  } finally {
    db.missing.delete("leads");
  }
});

await test("A3 : cle de chiffrement absente : la demande est gardee et une alerte part, une seule fois", async () => {
  const { resetRateLimitMemory } = await import("../lib/rate-limit");
  resetRateLimitMemory();
  try {
    delete process.env.FIELD_ENCRYPTION_KEY;
    const r = await poster("lead");
    assert.deepEqual([r.status, r.lignes.length, r.alertes.length], [200, 1, 1]);
    assert.match(texte(r.alertes), /FIELD_ENCRYPTION_KEY/);
    assert.ok(!texte(r.alertes).includes(CLIENT), "aucune donnee de client");
    assert.equal((await poster("arcova-waitlist")).alertes.length, 0, "deja envoyee");
  } finally {
    process.env.FIELD_ENCRYPTION_KEY = cle;
  }
});

await test("F3 : anti-robots sans cle sur le site en ligne : refus dit au visiteur, et alerte", async () => {
  const { resetRateLimitMemory } = await import("../lib/rate-limit");
  const { verifyCaptchaIfConfigured } = await import("../lib/security/captcha");
  resetRateLimitMemory();
  try {
    delete process.env.TURNSTILE_SECRET_KEY;
    const r = await poster("lead");
    assert.deepEqual([r.status, r.lignes.length, r.alertes.length], [403, 0, 1]);
    assert.match(texte(r.alertes), /TURNSTILE_SECRET_KEY/);
    resetRateLimitMemory();
    envois.length = 0;
    assert.equal((await verifyCaptchaIfConfigured("j")).reason, "captcha_not_configured");
    assert.equal(envois.filter(estAlerte).length, 1, "parcours qui continue sans controle : alerte aussi");
  } finally {
    process.env.TURNSTILE_SECRET_KEY = "fictif";
  }
});

await test("F21, D12 : jeton d'un autre site refuse ; Cloudflare muet : refus apres un delai court", async () => {
  hote = "pirate.invalid";
  assert.equal((await poster("lead")).status, 403);
  hote = "www.mapaproperty.lu";
  assert.equal((await poster("lead")).status, 200);
  hote = "mapaproperty.lu";
  const avant = db.external;
  db.external = (_u, init) => new Promise((_, non) => init?.signal?.addEventListener("abort", () => non(init.signal!.reason)));
  let garde: NodeJS.Timeout | undefined;
  try {
    const r = await Promise.race([poster("lead"), new Promise<null>((f) => (garde = setTimeout(() => f(null), 12_000)))]);
    assert.equal(r?.status, 403, "aucune reponse apres 12 s");
  } finally {
    clearTimeout(garde);
    db.external = avant;
  }
});

await test("F24 : champ piege rempli : reponse normale, rien d'enregistre", async () => {
  for (const nom of TOUTES) {
    const r = await poster(nom, { honeypot: "robot" });
    assert.deepEqual([nom, r.status, r.lignes.length, envois.length], [nom, 200, 0, 0]);
  }
});

await test("F30 : robot et adresse d'essai comptes a part, vraie demande « ok » ; coordonnees demandees comptees", async () => {
  const { resetRateLimitMemory } = await import("../lib/rate-limit");
  const { HONEYPOT } = await import("../lib/estimation/estimate-questionnaire-logic");
  const { POST: estimer } = (await import("../app/api/estimate/route")) as Route;
  const { POST: reveler } = (await import("../app/api/contact-reveal/route")) as Route;
  resetRateLimitMemory();
  const compte = () => (db.tables.form_events ?? []).map((l) => l.outcome);
  for (const nom of TOUTES) {
    await poster(nom);
    assert.deepEqual(compte(), ["ok"], `${nom} : vraie demande`);
    await poster(nom, { honeypot: "robot" });
    assert.deepEqual(compte(), ["robot"], `${nom} : robot`);
    await poster(nom, { email: "x@example.com" });
    assert.deepEqual(compte(), ["essai"], `${nom} : essai`);
  }
  const appeler = (route: Route["POST"], chemin: string, corps: unknown) =>
    route(new Request(`https://mapaproperty.lu/api/${chemin}`, { method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0", "x-forwarded-for": "203.0.113.88" }, body: JSON.stringify(corps) }));
  db.tables.form_events = [];
  assert.equal((await appeler(estimer, "estimate", { [HONEYPOT]: "robot" })).status, 200);
  assert.deepEqual(compte(), ["robot"], "estimation : robot");
  db.tables.form_events = [];
  assert.equal((await appeler(reveler, "contact-reveal", { token: "j" })).status, 200);
  assert.deepEqual(db.tables.form_events.map((l) => [l.form, l.outcome]), [["contact_reveal", "ok"]], "coordonnees");
});

await test("N1 : page d'un autre site ou navigateur suspect : compte « refuse » ; echec anti-robots : toujours « captcha »", async () => {
  const { resetRateLimitMemory } = await import("../lib/rate-limit");
  resetRateLimitMemory();
  const compte = () => (db.tables.form_events ?? []).map((l) => l.outcome);
  for (const nom of TOUTES) {
    assert.equal((await poster(nom, {}, { origin: "https://pirate.invalid" })).status, 403);
    assert.deepEqual(compte(), ["refuse"], nom);
  }
  hote = "pirate.invalid";
  try {
    assert.equal((await poster("lead")).status, 403);
    assert.deepEqual(compte(), ["captcha"]);
  } finally {
    hote = "mapaproperty.lu";
  }
  const { POST: estimer } = (await import("../app/api/estimate/route")) as Route;
  const { POST: reveler } = (await import("../app/api/contact-reveal/route")) as Route;
  for (const [route, chemin, plus] of [[estimer, "estimate", { origin: "https://pirate.invalid" }], [reveler, "contact-reveal", { "user-agent": "curl/8" }]] as const) {
    db.tables.form_events = [];
    const r = await route(new Request(`https://mapaproperty.lu/api/${chemin}`, { method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0", "x-forwarded-for": "203.0.113.89", ...plus }, body: "{}" }));
    assert.deepEqual([chemin, r.status, ...compte()], [chemin, 403, "refuse"]);
  }
  // La base accepte tout texte dans cette colonne (SQL 06), et la page Sante le lit.
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync("supabase/manual/execution/06_pilotage_tables.sql", "utf8"), /outcome\s+TEXT NOT NULL,\n/);
  const { loadFormHealth } = await import("../lib/pilotage/health");
  db.tables.form_events = [{ id: 1, created_at: new Date().toISOString(), form: "lead", outcome: "refuse" }];
  const sante = (await loadFormHealth()).rows[0] as unknown as Record<string, number>;
  assert.deepEqual([sante.refuse, sante.captcha], [1, 0]);
  assert.match(readFileSync("app/admin/sante/page.tsx", "utf8"), /r\.robot \+ r\.essai \+ r\.refuse/, "colonne des demandes ecartees");
});

await test("F31 : une demande envoyee par la page d'un autre site est refusee ; le site, et un navigateur sans origine, passent", async () => {
  for (const nom of TOUTES) {
    assert.deepEqual([(await poster(nom, {}, { origin: "https://pirate.invalid" })).status, db.tables[TABLE[nom]].length], [403, 0], nom);
    for (const origin of ["https://mapaproperty.lu", "https://www.mapaproperty.lu", "null"]) assert.equal((await poster(nom, {}, { origin })).status, 200, `${nom} ${origin}`);
  }
});

await test("F32 : le meme envoi recommence apres une coupure n'est enregistre qu'une fois, et le visiteur lit « envoye »", async () => {
  const id = "00000000-0000-4000-8000-000000000999";
  db.unique.leads = "envoi_id";
  try {
    const r1 = await poster("lead", { envoi_id: id });
    assert.equal(r1.lignes.length, 1);
    const ligne = db.tables.leads[0];
    envois.length = 0;
    const r2 = await routes.lead.POST(new Request("https://mapaproperty.lu/api/lead", { method: "POST", headers: { "x-forwarded-for": "203.0.113.77" }, body: JSON.stringify({ ...CORPS.lead, envoi_id: id }) }));
    assert.deepEqual([r2.status, db.tables.leads.length, db.tables.leads[0] === ligne, envois.length], [200, 1, true, 0]);
  } finally {
    delete db.unique.leads;
  }
  // SQL 85 pas encore lance : la demande passe comme avant.
  absentes = ["envoi_id"];
  assert.deepEqual([(await poster("lead", { envoi_id: id })).status, db.tables.leads.length], [200, 1]);
  absentes = [];
});

Object.assign(console, vrai);
assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
