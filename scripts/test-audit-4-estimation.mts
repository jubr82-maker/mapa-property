// Audit du 28 dec. 2026, F1 et A23 : le visiteur ne lit « envoye » que si sa
// demande d'estimation est enregistree ou, a defaut, recue par l'e-mail interne.
// Appelle la vraie route /api/estimate : fausse base, faux SMTP, faux Turnstile.
// Aucun reseau, aucun fichier de cles, personnes inventees.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-4-estimation.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import "./test-helpers/fake-next";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { lignesTarifs } from "./test-helpers/tarifs";

// Horloge acceleree : toute attente d'une seconde ou plus (site et controle) dure
// 20 fois moins. Leur ordre ne change pas, donc « le site repond avant la limite
// du visiteur » reste verifie. Avant, ce controle durait 3 a 4 minutes, trop pour
// la limite de 240 s de la suite complete.
const ACCELERE = 20;
const attendre = globalThis.setTimeout;
const plusCourt = (ms?: number) => (ms && ms >= 1000 ? ms / ACCELERE : ms);
globalThis.setTimeout = Object.assign(((f: () => void, ms?: number, ...a: []) => attendre(f, plusCourt(ms), ...a)) as typeof setTimeout, attendre);
const delaiSignal = AbortSignal.timeout.bind(AbortSignal);
AbortSignal.timeout = (ms) => delaiSignal(plusCourt(ms)!);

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
    vrai.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 600) : e}`);
  }
};

for (const k of ["TURNSTILE_SECRET_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY", "OUTLOOK_BROUILLONS_ACTIF", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV", "MAPA_NOTIFICATION_EMAILS"]) delete process.env[k];
Object.assign(process.env, {
  NODE_ENV: "production",
  FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif",
  EMAIL_RATE_LIMIT_PER_HOUR: "1000",
});

const db = installFakeSupabase({ reglages_prix: lignesTarifs() });

// --- Pannes choisies par chaque controle ---------------------------------------
type Panne = "reseau" | "attente" | { code: string; message: string };
/** Reponse forcee pour une requete de la base ; undefined : la fausse base repond. */
let panneBase: ((table: string, methode: string, corps: Record<string, unknown>) => Panne | undefined) | null = null;
const servir = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (panneBase && url.origin === FAKE_SUPABASE_URL) {
    const corps = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    const table = url.pathname.split("/").pop()!;
    const p = panneBase(table, (init?.method ?? "GET").toUpperCase(), Array.isArray(corps) ? corps[0] : corps);
    if (p) db.calls.push(`${table}:panne`);
    if (p === "reseau") throw new TypeError("fetch failed");
    if (p === "attente")
      return new Promise<Response>((_, rejeter) => {
        const s = init?.signal;
        if (s?.aborted) rejeter(s.reason);
        s?.addEventListener("abort", () => rejeter(s.reason));
      });
    if (p) return new Response(JSON.stringify(p), { status: 400, headers: { "content-type": "application/json" } });
  }
  return servir(input, init);
}) as typeof fetch;

type Envoi = { to: unknown; subject?: string; text?: string };
const envois: Envoi[] = [];
const INTERNE = "@mapagroup.org";
const estInterne = (e: Envoi) => JSON.stringify(e.to).includes(INTERNE);
let smtp: (interne: boolean) => "ok" | "panne" | "attente" = () => "ok";
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({
  sendMail: async (m: Envoi) => {
    const etat = smtp(estInterne(m));
    if (etat === "panne") throw Object.assign(new Error("refus"), { code: "EAUTH" });
    if (etat === "attente") await new Promise(() => {});
    envois.push(m);
  },
});

const { POST } = await import("../app/api/estimate/route");
const { ouvrirFormulaire } = await import("../lib/security/formulaires-crypto");

const CLIENT = "exemple1@domaine-test.lu";
const TELEPHONE = "+352 621 000 001";
const corps = {
  contactPhone: TELEPHONE, contactPhoneCountry: "+352",
  type: "appartement", state: "good", country: "LU", commune: "Steinfort", locality: "Steinfort", livingSurface: 85, condition: "good", energy: "D", bedrooms: 2,
  floorType: "middle", adresseBien: "1 rue de l'Exemple", contactFirstName: "Client", contactLastName: "Exemple Un", contactEmail: CLIENT,
  message: "Message fictif du client", rgpdConsent: true, locale: "fr", replyLang: "fr", delaiVente: "valeur_seule", visiteDemandee: false,
};
let visiteur = 1;
const poster = async (c: Record<string, unknown> = {}, limiteMs = 60_000, { garder = false, entetes = {} }: { garder?: boolean; entetes?: Record<string, string> } = {}) => {
  envois.length = 0;
  db.calls.length = 0;
  if (!garder) for (const t of ["estimation_requests", "estimation_avis", "email_log", "form_events", "email_preferences"]) db.tables[t] = [];
  const reponse = POST(new Request("http://local.test/api/estimate", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": `198.51.100.${visiteur++}`, ...entetes }, body: JSON.stringify({ ...corps, ...c }) })).catch(() => null);
  let minuterie: NodeJS.Timeout | undefined;
  const r = await Promise.race([reponse, new Promise<"muette">((f) => (minuterie = setTimeout(() => f("muette"), limiteMs)))]);
  clearTimeout(minuterie);
  if (r === "muette") throw new Error(`aucune reponse au visiteur apres ${limiteMs / 1000} s`);
  if (!r) throw new Error("exception non geree par la route");
  return {
    status: r.status,
    json: (await r.json()) as Record<string, unknown>,
    lignes: db.tables.estimation_requests.map((l) => ouvrirFormulaire("estimation_requests", l) as Record<string, unknown>),
    interne: envois.filter(estInterne),
    client: envois.filter((e) => !estInterne(e)),
  };
};
const remettre = () => {
  panneBase = null;
  smtp = () => "ok";
  db.missing.clear();
};
const EN_PANNE = () => "panne" as const;
const NON_ENREGISTREE = /NON ENREGISTRÉE/;
const surInsertion = (p: Panne) => (table: string, methode: string) => (table === "estimation_requests" && methode === "POST" ? p : undefined);
const dateProche = (v: unknown) => typeof v === "string" && Math.abs(Date.parse(v) - Date.now()) < 120_000;

// --- La route ------------------------------------------------------------------

await test("tout marche : une ligne avec l'accord date, les deux e-mails, aucun avertissement", async () => {
  remettre();
  const r = await poster();
  assert.deepEqual([r.status, r.json.ok, r.lignes.length], [200, true, 1], JSON.stringify(r.json));
  assert.equal(r.lignes[0].consent, true);
  assert.equal(r.lignes[0].contact_phone, TELEPHONE);
  assert.ok(dateProche(r.lignes[0].rgpd_consent_at));
  assert.deepEqual([r.interne.length, r.client.length], [1, 1]);
  assert.doesNotMatch(r.interne[0].text!, NON_ENREGISTREE);
});

await test("ni base ni e-mail interne : erreur dite au visiteur, dans les quatre langues, aucun e-mail « demande recue »", async () => {
  const textes = new Set<unknown>();
  for (const replyLang of ["fr", "en", "de", "lb"]) {
    remettre();
    db.missing.add("estimation_requests");
    // L'e-mail au client, lui, partirait : il ne doit pas annoncer une demande perdue.
    smtp = (interne) => (interne ? "panne" : "ok");
    const r = await poster({ replyLang });
    assert.deepEqual([r.status, r.json.error, r.json.ok], [500, "not_saved", undefined], `${replyLang} ${JSON.stringify(r.json)}`);
    assert.equal(r.client.length, 0, `${replyLang} : e-mail au client`);
    assert.equal(r.json.message, JSON.parse(lire(`messages/estimation/${replyLang}.json`)).formulaire.echec_envoi);
    assert.ok(typeof r.json.message === "string" && r.json.message.length > 40);
    textes.add(r.json.message);
  }
  assert.equal(textes.size, 4);
});

await test("base en echec, e-mail interne recu : succes, et l'e-mail interne porte l'alerte et toute la demande", async () => {
  remettre();
  db.missing.add("estimation_requests");
  const r = await poster();
  assert.deepEqual([r.status, r.json.ok, r.lignes.length], [200, true, 0]);
  assert.deepEqual([r.interne.length, r.client.length], [1, 1]);
  assert.match(r.interne[0].subject!, NON_ENREGISTREE);
  assert.match(r.interne[0].text!, NON_ENREGISTREE);
  for (const x of ["Client Exemple Un", CLIENT, "1 rue de l'Exemple", TELEPHONE, "Message fictif du client", "Steinfort", new Date().toISOString().slice(0, 10)]) assert.ok(r.interne[0].text!.includes(x), x);
  assert.ok(db.tables.form_events.some((e) => e.form === "estimate" && e.outcome === "db_error"), "echec compte dans la sante des formulaires");
});

await test("e-mail interne de secours : telephone compris, objet qui alerte, destinataires internes seulement", async () => {
  const { mailSecours } = await import("../lib/forms/estimation-secours");
  const m = mailSecours({ raison: "panne", recuLe: new Date(), nom: "Client Exemple Un", email: CLIENT, telephone: "+352621000001", langue: "fr", commune: "Steinfort", type: "appartement", inputs: { type: "appartement" }, calcul: {} });
  assert.ok(m.text.includes("+352621000001"));
  assert.match(m.subject, NON_ENREGISTREE);
  assert.equal(m.kind, "estimation_internal");
  assert.ok([m.to].flat().every((a) => a.endsWith(INTERNE)));
});

await test("base bonne, e-mails en panne : la demande est gardee, succes, echec note dans le journal des envois", async () => {
  remettre();
  smtp = EN_PANNE;
  const r = await poster();
  assert.deepEqual([r.status, r.json.ok, r.lignes.length], [200, true, 1]);
  assert.ok(db.tables.email_log.some((l) => l.kind === "estimation_internal" && l.success === false && l.failure_reason === "EAUTH"));
});

await test("cle serveur absente : e-mail interne avec alerte ou, s'il echoue, erreur", async () => {
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    remettre();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const r = await poster();
    assert.equal(r.status, 200);
    assert.match(r.interne[0]?.text ?? "", NON_ENREGISTREE);
    smtp = EN_PANNE;
    assert.equal((await poster()).status, 500);
  } finally {
    process.env.SUPABASE_SERVICE_ROLE_KEY = cle;
  }
});

await test("coupure pendant l'enregistrement : un seul essai (jamais de doublon), e-mail interne ou erreur", async () => {
  remettre();
  panneBase = surInsertion("reseau");
  const r = await poster();
  assert.equal(r.status, 200);
  assert.match(r.interne[0].text!, NON_ENREGISTREE);
  assert.equal(db.calls.filter((c) => c === "estimation_requests:panne").length, 1);
  smtp = EN_PANNE;
  assert.equal((await poster()).status, 500);
});

await test("base qui ne repond jamais : delai borne, e-mail interne, succes", async () => {
  remettre();
  panneBase = surInsertion("attente");
  const r = await poster();
  assert.equal(r.status, 200);
  assert.match(r.interne[0].text!, NON_ENREGISTREE);
});

await test("base et messagerie qui ne repondent jamais : erreur au visiteur, jamais une attente sans fin", async () => {
  remettre();
  panneBase = surInsertion("attente");
  smtp = () => "attente";
  assert.equal((await poster()).status, 500);
});

await test("demande enregistree, puis tout le reste bloque (avis, prix, journal des formulaires, e-mails) : succes quand meme", async () => {
  remettre();
  panneBase = (table, methode) => (table === "estimation_requests" && methode === "POST" ? undefined : "attente");
  smtp = () => "attente";
  const r = await poster({}, 100_000);
  assert.deepEqual([r.status, r.lignes.length], [200, 1]);
});

await test("demande enregistree, puis une exception : succes, la ligne est la", async () => {
  remettre();
  panneBase = (table) => (table === "prix_officiels_imports" || table === "estimation_avis" ? "reseau" : undefined);
  const r = await poster();
  assert.deepEqual([r.status, r.lignes.length, r.interne.length], [200, 1, 1]);
});

// --- Essais de repli : l'accord date ne se perd jamais ---------------------------

const colonneAbsente = (...cols: string[]) => (table: string, methode: string, c: Record<string, unknown>): Panne | undefined => {
  const col = table === "estimation_requests" && methode === "POST" ? cols.find((x) => x in c) : undefined;
  return col ? { code: "PGRST204", message: `Could not find the '${col}' column of 'estimation_requests' in the schema cache` } : undefined;
};
const verifierRepli = (r: Awaited<ReturnType<typeof poster>>, quoi: string) => {
  assert.deepEqual([r.status, r.lignes.length], [200, 1], quoi);
  const l = r.lignes[0];
  const inputs = l.inputs as Record<string, unknown>;
  assert.ok(l.consent === true || inputs.rgpdConsent === true, `${quoi} : accord`);
  assert.ok(dateProche(l.rgpd_consent_at) || dateProche(inputs.rgpdConsentAt), `${quoi} : date de l'accord`);
  assert.equal(l.contact_name ?? inputs.contactName, "Client Exemple Un", `${quoi} : nom`);
  assert.equal(l.message ?? inputs.message, "Message fictif du client", `${quoi} : message`);
  assert.equal(l.contact_email, CLIENT, quoi);
};

await test("colonne absente : seule cette colonne est retiree ; accord, date, nom et message toujours gardes", async () => {
  for (const cols of [["energy_class"], ["contact_name"], ["message"], ["consent"], ["rgpd_consent_at"], ["consent", "rgpd_consent_at", "contact_name", "message", "first_name", "last_name", "vefa"]]) {
    remettre();
    panneBase = colonneAbsente(...cols);
    const r = await poster();
    verifierRepli(r, cols.join(","));
    for (const garde of ["consent", "rgpd_consent_at", "contact_name", "message", "floor_type"]) if (!cols.includes(garde)) assert.ok(garde in r.lignes[0], `${cols} : ${garde} retiree sans raison`);
  }
});

await test("les textes personnels deplaces dans l'instantane sont chiffres", async () => {
  remettre();
  panneBase = colonneAbsente("contact_name", "message");
  await poster();
  const brut = db.tables.estimation_requests[0].inputs as Record<string, unknown>;
  for (const k of ["contactName", "message"]) assert.match(String(brut[k]), /^f1:/, k);
});

await test("valeur refusee par la base (contrainte) : enregistree sans les colonnes facultatives, accord date garde", async () => {
  remettre();
  panneBase = (table, methode, c) => (table === "estimation_requests" && methode === "POST" && "energy_class" in c ? { code: "23514", message: "violates check constraint" } : undefined);
  verifierRepli(await poster(), "23514");
});

// --- Essai suivant ---------------------------------------------------------------

await test("essai suivant : jeton Turnstile neuf accepte apres l'erreur, ancien jeton refuse", async () => {
  remettre();
  Object.assign(process.env, { TURNSTILE_SECRET_KEY: "fictif", NEXT_PUBLIC_TURNSTILE_SITE_KEY: "fictif" });
  const uses = new Set<string>();
  db.external = (url, init) => {
    if (url.hostname !== "challenges.cloudflare.com") return undefined;
    const jeton = new URLSearchParams(String(init?.body)).get("response") ?? "";
    const success = !uses.has(jeton);
    uses.add(jeton);
    return Response.json({ success });
  };
  try {
    db.missing.add("estimation_requests");
    smtp = EN_PANNE;
    assert.equal((await poster({ captchaToken: "jeton-1" })).status, 500);
    remettre();
    assert.equal((await poster({ captchaToken: "jeton-1" })).status, 403);
    const r = await poster({ captchaToken: "jeton-2" });
    assert.deepEqual([r.status, r.lignes.length], [200, 1]);
  } finally {
    db.external = undefined;
    delete process.env.TURNSTILE_SECRET_KEY;
    delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  }
});

await test("adresse prise pour un essai (jamais enregistree en ligne) : succes seulement si l'e-mail interne est parti", async () => {
  remettre();
  const r = await poster({ contactEmail: "scan@mapaproperty.lu" });
  assert.deepEqual([r.status, r.lignes.length], [200, 0]);
  assert.match(r.interne[0].text!, NON_ENREGISTREE);
  // F18 : une vraie personne dont l'adresse commence par « scan » est enregistree.
  assert.equal((await poster({ contactEmail: "scan@domaine-test.lu" })).lignes.length, 1);
  smtp = EN_PANNE;
  assert.equal((await poster({ contactEmail: "scan@mapaproperty.lu" })).status, 500);
});

// --- Bornes, doublons, origine, journal ---------------------------------------------

await test("F28 : valeurs impossibles ignorees, valeurs du questionnaire gardees, etat ou surface impossibles refuses", async () => {
  remettre();
  const bonnes = { surfaceTotal: 110, worksLevel: "moyens", worksYear: 2021, worksAmount: 15000, parkingIndoor: 3, parkingOutdoor: 1, terraceArea: 0, balconyArea: 8, gardenArea: 0, year: 1995, vefa: false };
  const l = (await poster(bonnes)).lignes[0];
  assert.deepEqual([l.surface_total, l.works_level, l.works_year, l.works_amount, l.parking_indoor, l.parking_outdoor, l.terrace_area, l.balcony_area, l.garden_area, l.vefa], [110, "moyens", 2021, 15000, 3, 1, 0, 8, 0, false]);
  assert.equal((l.inputs as Record<string, unknown>).year, 1995);
  const folles = { surfaceTotal: 9e9, worksLevel: "pirate", worksYear: 99999, worksAmount: 9e12, parkingIndoor: 5000, parkingOutdoor: -1, terraceArea: 1e9, balconyArea: "beaucoup", gardenArea: -5, year: 1200, vefa: "oui", landSurface: 9e9 };
  const r = await poster(folles);
  assert.deepEqual([r.status, r.lignes.length], [200, 1], "la demande n'est pas perdue");
  const inputs = r.lignes[0].inputs as Record<string, unknown>;
  for (const k of Object.keys(folles)) assert.ok(!(k in inputs), `${k} : ${JSON.stringify(inputs[k])}`);
  for (const k of ["surface_total", "works_level", "works_year", "works_amount", "parking_indoor", "parking_outdoor", "terrace_area", "balcony_area", "garden_area", "vefa"]) assert.equal(r.lignes[0][k] ?? null, null, k);
  for (const c of [{ state: "pirate" }, { livingSurface: 5 }, { livingSurface: 2e6 }]) assert.equal((await poster(c)).status, 400, JSON.stringify(c));
});

await test("F28 : immeuble sur dossier, sans etat ni surface : toujours accepte", async () => {
  remettre();
  const r = await poster({ type: "immeuble", dossier: true, unitsCount: 6, state: undefined, livingSurface: undefined, adresseBien: undefined, condition: undefined, energy: undefined, bedrooms: undefined, floorType: undefined });
  assert.deepEqual([r.status, r.lignes.length], [200, 1], JSON.stringify(r.json));
});

await test("F32 : le meme envoi recommence n'est enregistre qu'une fois, « envoye », sans second e-mail ; un autre envoi passe", async () => {
  remettre();
  db.unique.estimation_requests = "envoi_id";
  try {
    const envoi_id = "00000000-0000-4000-8000-0000000000e1";
    assert.equal((await poster({ envoi_id })).lignes[0].envoi_id, envoi_id);
    const encore = await poster({ envoi_id }, 60_000, { garder: true });
    assert.deepEqual([encore.status, encore.json.ok, encore.lignes.length, envois.length], [200, true, 1, 0]);
    assert.equal((await poster({ envoi_id: "00000000-0000-4000-8000-0000000000e2" }, 60_000, { garder: true })).lignes.length, 2);
    // SQL 85 pas encore lance : la demande est gardee, rien d'autre n'est retire.
    panneBase = colonneAbsente("envoi_id");
    const sans = await poster({ envoi_id });
    verifierRepli(sans, "envoi_id");
    assert.ok("energy_class" in sans.lignes[0] && "message" in sans.lignes[0]);
  } finally {
    delete db.unique.estimation_requests;
  }
});

await test("F31 : demande envoyee par la page d'un autre site : refusee ; depuis le site : acceptee", async () => {
  remettre();
  const autre = await poster({}, 60_000, { entetes: { origin: "https://pirate.invalid" } });
  assert.deepEqual([autre.status, autre.lignes.length, envois.length], [403, 0, 0]);
  assert.equal((await poster({}, 60_000, { entetes: { origin: "https://www.mapaproperty.lu" } })).status, 200);
});

await test("I76 : une lecture refusee (loyers, ventes comparables) laisse une trace, la demande passe", async () => {
  remettre();
  panneBase = (table) => (table === "lu_market_prices_by_commune" || table === "mapa_historical_sales" ? { code: "42501", message: "refus" } : undefined);
  const traces: string[] = [];
  console.error = (...a: unknown[]) => void traces.push(JSON.stringify(a));
  const r = await poster();
  console.error = muet;
  assert.deepEqual([r.status, r.lignes.length], [200, 1]);
  assert.ok(traces.some((t) => t.includes("loyers") && t.includes("42501")) && traces.some((t) => t.includes("comparables") && t.includes("42501")), traces.join("\n"));
});

// --- Cote navigateur ---------------------------------------------------------------

await test("navigateur : jeton renouvele apres toute reponse, coupure ou delai depasse ; panne distinguee d'une saisie refusee", async () => {
  const { panneServeur, posterEstimation } = await import("../lib/forms/envoi-estimation");
  const avant = globalThis.fetch;
  let renouveles = 0;
  const essayer = async (f: (init?: RequestInit) => Promise<Response>, delai?: number) => {
    globalThis.fetch = ((_: unknown, init?: RequestInit) => f(init)) as typeof fetch;
    renouveles = 0;
    const res = await posterEstimation({}, () => void renouveles++, delai);
    assert.equal(renouveles, 1, "un jeton neuf, une seule fois");
    return panneServeur(res);
  };
  try {
    assert.equal(await essayer(async () => Response.json({ ok: true })), null);
    assert.equal(await essayer(async () => Response.json({ error: "invalid_payload" }, { status: 400 })), null);
    assert.deepEqual(await essayer(async () => Response.json({ error: "not_saved", message: "Texte" }, { status: 500 })), { message: "Texte" });
    assert.deepEqual(await essayer(async () => new Response("<html>", { status: 504 })), { message: null });
    assert.deepEqual(await essayer(async () => { throw new TypeError("coupure"); }), { message: null });
    const garde = setTimeout(muet, 5_000);
    assert.deepEqual(await essayer((init) => new Promise((_, non) => init!.signal!.addEventListener("abort", () => non(init!.signal!.reason))), 20), { message: null });
    clearTimeout(garde);
  } finally {
    globalThis.fetch = avant;
  }
});

await test("les deux formulaires : message de panne vrai, meme texte que la route, succes seulement si la route dit ok", () => {
  for (const l of ["fr", "en", "de"]) {
    const t = JSON.parse(lire(`messages/${l}.json`)).estimate_questionnaire.server_error;
    assert.equal(t, JSON.parse(lire(`messages/estimation/${l}.json`)).formulaire.echec_envoi, l);
    assert.ok(typeof t === "string" && t.length > 40, l);
  }
  for (const f of ["EstimateQuestionnaire", "ImmeubleForm"]) {
    const c = lire(`components/forms/${f}.tsx`);
    assert.match(c, /await posterEstimation\(/, f);
    assert.match(c, /await panneServeur\(res\)/, f);
    assert.match(c, /t\("server_error"\)/, f);
    assert.match(c, /\.ok !== true/, `${f} : un statut 200 sans ok n'est pas un succes`);
    assert.doesNotMatch(c, /fetch\("\/api\/estimate"/, f);
  }
});

Object.assign(console, vrai);
console.log(`${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
