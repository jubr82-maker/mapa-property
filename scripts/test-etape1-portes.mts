// Etape 1, phase 2 (dec. 2026) : toutes les portes de l'admin sont fermees.
// Les pages, routes et actions sont LISTEES AUTOMATIQUEMENT dans le code : une
// porte ajoutee sans verification fait echouer ce test. Chaque action et
// chaque route est vraiment executee sans connexion, avec un compte etranger
// et sans second facteur : elle doit refuser sans toucher a la base.
// Sans reseau. Lancement : node --import tsx scripts/test-etape1-portes.mts
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { as, session } from "./test-helpers/fake-next";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let pass = 0;
let fail = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};
function walk(dir: string, keep: (p: string) => boolean, out: string[] = []): string[] {
  for (const e of readdirSync(join(root, dir))) {
    const p = join(dir, e);
    if (statSync(join(root, p)).isDirectory()) walk(p, keep, out);
    else if (keep(p)) out.push(p);
  }
  return out;
}
const load = (f: string) => import(pathToFileURL(join(root, f)).href) as Promise<Record<string, unknown>>;

const ID = "11111111-1111-4111-8111-111111111111";
const db = installFakeSupabase({
  leads: [{ id: ID, email: "exemple161@domaine-test.lu", workflow_status: "new", workflow_history: [], type: "contact" }],
  mandats: [{ id: ID, client_name: "Client Fictif", lead_id: "lead-d-origine", status: "actif", workflow_history: [] }],
});
process.env.TRACKING_IP_SALT = "sel-de-test";
process.env.CRON_SECRET = "secret-de-test-0123456789";
// Silence des refus attendus ("admin access denied").
console.warn = () => undefined;
const realError = console.error;
console.error = () => undefined;

const REFUSED = ["anonymous", "stranger", "no_second_factor"] as const;
const LABEL = { anonymous: "sans connexion", stranger: "compte hors liste", no_second_factor: "sans second facteur", admin: "admin" };

// ------------------------------------------------------------------ pages
const PUBLIC_PAGES = new Set(["app/admin/login/page.tsx", "app/admin/forgot-password/page.tsx", "app/admin/reset-password/page.tsx"]);
const pages = walk("app/admin", (p) => p.endsWith("/page.tsx")).sort();
await test(`pages admin : ${pages.length} trouvees, verification en tete de chacune`, () => {
  const bad: string[] = [];
  for (const f of pages) {
    if (PUBLIC_PAGES.has(f)) continue;
    const src = read(f);
    const i = src.indexOf("export default async function");
    if (i < 0) { bad.push(`${f} : pas de page serveur`); continue; }
    const body = src.slice(i);
    const g = body.search(/await (requireAdminPage|requireSalesAdminPage|requireAdminPendingMfa)\(/);
    const op = body.search(/\.from\(|supabaseService\(|createSupabaseServerClient\(|\bload[A-Z]\w*\(|\bfetch\w*\(/);
    if (g < 0) bad.push(`${f} : aucune verification`);
    else if (op >= 0 && op < g) bad.push(`${f} : lecture avant la verification`);
    if (/requireAdminPendingMfa/.test(body) && f !== "app/admin/mfa/page.tsx") bad.push(`${f} : acceptee sans second facteur`);
  }
  assert.deepEqual(bad, []);
});
// TOUTES les pages de l'admin (28 dec. 2026, C5) sont executees pour de vrai
// dans les trois refus ; avant, quinze seulement l'etaient. Chaque page est
// essayee meme si une autre echoue, et le nombre de pages vraiment executees
// est exige. Seule page ouverte sans second facteur : celle qui le demande.
const PROTEGEES = pages.filter((f) => !PUBLIC_PAGES.has(f));
const DEMANDE_LE_SECOND_FACTEUR = "app/admin/mfa/page.tsx";
const params = { id: ID, ref: "C-2026-0001", slug: "mamer", nom: "clients", cle: "linkedin", registre: "alertes", etape: "1", question: "identite", langue: "fr" };
const executees: Record<string, number> = {};
for (const kind of REFUSED) {
  const visees = PROTEGEES.filter((f) => kind !== "no_second_factor" || f !== DEMANDE_LE_SECOND_FACTEUR);
  await test(`${visees.length} pages, ${LABEL[kind]} : renvoyees sans lire la base`, async () => {
    const bad: string[] = [];
    const vues = new Set<string>();
    for (const p of visees) {
      as(kind);
      db.calls.length = 0;
      let page: (x: unknown) => Promise<unknown>;
      try {
        page = (await load(p)).default as typeof page;
        assert.equal(typeof page, "function", "pas de page");
      } catch (e) {
        bad.push(`${p} : illisible, non verifiee (${e instanceof Error ? e.message : e})`);
        continue;
      }
      let digest = "";
      try {
        await page({ params: Promise.resolve(params), searchParams: Promise.resolve({}) });
      } catch (e) {
        digest = String((e as { digest?: string }).digest ?? (e as Error).message);
      }
      vues.add(p);
      // Remuneration (requireSalesAdminPage) : la connexion garde la page
      // demandee ; un compte hors liste va a l'accueil de l'admin, qui le refuse.
      const vente = p.startsWith("app/admin/remuneration/");
      const attendu = kind === "no_second_factor" ? "/admin/mfa" : !vente ? "/admin/login" : kind === "stranger" ? "/admin" : `/admin/login?from=${encodeURIComponent(`/${p.slice(4, -"/page.tsx".length)}`)}`;
      if (digest !== `NEXT_REDIRECT;push;${attendu}`) bad.push(`${p} : ${digest || "page servie"}`);
      if (db.calls.length) bad.push(`${p} : base touchee (${db.calls.join(", ")})`);
    }
    executees[kind] = vues.size;
    assert.deepEqual(bad, []);
    assert.equal(vues.size, visees.length, "pages vraiment executees");
    assert.ok(vues.size >= 100, `seulement ${vues.size} pages`);
  });
}

// ---------------------------------------------------------------- actions
const actionFiles = walk("app", (p) => /\.tsx?$/.test(p)).concat(walk("lib", (p) => /\.tsx?$/.test(p)), walk("components", (p) => /\.tsx?$/.test(p)))
  .filter((f) => /^\s*["']use server["']/.test(read(f).slice(0, 60)))
  .sort();
// Parcours de connexion : publics par nature (gardes propres, test-security.ts).
// C8 (28 dec. 2026) : exclus par fichier ET par nom. Une action qui porterait
// le meme nom ailleurs est controlee comme les autres.
const AUTH_FLOW = new Set([
  ...["loginAction", "forgotPasswordAction", "logoutAction", "mfaStatusAction", "mfaVerifyAction", "enrollStartAction", "enrollConfirmAction", "resetPasswordAction"].map((n) => `app/admin/auth-actions.ts ${n}`),
  ...["passkeyLoginStartAction", "passkeyLoginCompleteAction", "passkeyLoginReportAction"].map((n) => `app/admin/passkey-actions.ts ${n}`),
]);
await test("actions de connexion : chaque exception existe encore dans son fichier", async () => {
  for (const x of AUTH_FLOW) assert.equal(typeof (await load(x.split(" ")[0]))[x.split(" ")[1]], "function", x);
});
const form = () => {
  const f = new FormData();
  f.set("title", "Titre de test");
  f.set("title_fr", "Titre de test");
  f.set("property_type", "appartement");
  return f;
};
// 28 dec. 2026 : une action qui oublie son refus peut planter un peu plus loin
// et repondre quand meme « ok: false » : l'essai reel ne le voit pas. Le code
// est donc lu aussi : la garde, puis tout de suite la sortie si elle refuse.
await test("actions serveur : chaque garde est suivie de son refus, avant toute autre operation", () => {
  const bad: string[] = [];
  let n = 0;
  const NOTE = String.raw`(?:\s*//[^\n]*\n)*\s*`;
  const SORTIE = String.raw`\{?${NOTE}(?:return|throw|redirect\()`;
  const REFUS = [
    /await (?:assertAdminAction|requireAdminPage|requireSalesAdminPage)\(/, // leve ou renvoie d'elle-meme
    new RegExp(String.raw`const (\w+) = await (?:requireAdmin|requireSalesAdmin)\(\);${NOTE}if \(!\1\.ok\b[^\n]*\) ${SORTIE}`),
    new RegExp(String.raw`if \(!\(await (?:requireAdmin|requireSalesAdmin)\(\)\)\.ok\b[^\n]*\) ${SORTIE}`),
  ];
  const OPERATION = /\.from\(|\.rpc\(|\.storage\b|supabaseService\(|sendMail\(|revalidate(?:Path|Tag)\(|\bfetch\(/;
  for (const f of actionFiles) {
    const src = read(f);
    const debuts = [...src.matchAll(/export async function (\w+)\(/g)];
    debuts.forEach((m, i) => {
      if (AUTH_FLOW.has(`${f} ${m[1]}`)) return;
      n++;
      const corps = src.slice(m.index, debuts[i + 1]?.index ?? src.length);
      const regles = [...REFUS];
      // Refus rendu par une fonction du meme fichier, dont c'est la premiere instruction.
      if (/\nfunction autorise\(admin: RequireAdminResult, [^\n]*\{\n\s*if \(!admin\.ok \|\| [^\n]*\) return null;/.test(src)) regles.push(new RegExp(String.raw`const admin = await requireAdmin\(\);${NOTE}const qui = autorise\(admin, [^\n]*\);${NOTE}if \(!qui\b(?! &&)[^\n]*\) ${SORTIE}`));
      // Menu : tout est confie a enregistrerMenu, dont le refus est la premiere instruction.
      if (f === "app/admin/menu-actions.ts" && /export async function enregistrerMenu\(admin: RequireAdminResult[^\n]*\{\n\s*if \(!admin\.ok\) return \{ ok: false,/.test(read("lib/admin/menu-prefs.ts"))) regles.push(/const admin = await requireAdmin\(\);\n\s*return enregistrerMenu\(admin, disposition\);\n\}/);
      const refus = Math.min(...regles.map((r) => corps.search(r)).map((x) => (x < 0 ? Infinity : x)));
      const op = corps.search(OPERATION);
      if (refus === Infinity) bad.push(`${f} ${m[1]} : garde sans refus`);
      else if (op >= 0 && op < refus) bad.push(`${f} ${m[1]} : operation avant le refus`);
    });
  }
  assert.deepEqual(bad, []);
  assert.ok(n >= 150, `seulement ${n} actions lues`);
});
let actionCount = 0;
for (const kind of REFUSED) {
  await test(`actions serveur, ${LABEL[kind]} : toutes refusees sans toucher a la base`, async () => {
    const bad: string[] = [];
    actionCount = 0;
    for (const f of actionFiles) {
      const mod = await load(f);
      for (const [name, fn] of Object.entries(mod)) {
        if (typeof fn !== "function" || AUTH_FLOW.has(`${f} ${name}`) || name === "default") continue;
        actionCount++;
        for (const args of [[ID, form(), "x", "y"], [form(), ID, "x"], [ID, "new", "x"], [{}, {}, {}]]) {
          as(kind);
          db.calls.length = 0;
          session.auth.length = 0;
          let refused = false;
          try {
            const r = (await (fn as (...a: unknown[]) => Promise<unknown>)(...args)) as { ok?: boolean } | null | undefined;
            refused = r?.ok === false;
          } catch (e) {
            const m = String((e as { digest?: string }).digest ?? (e as Error).message);
            // Refus de assertAdminAction : son message et son code (lib/admin/erreur-page.ts), les deux.
            refused = ((e as Error).message === "forbidden" && m === "MAPA_droits") || m.includes("/admin/login") || m.includes("/admin/mfa");
          }
          if (!refused) bad.push(`${f} ${name} : non refusee`);
          if (db.calls.length) bad.push(`${f} ${name} : base touchee (${db.calls.join(", ")})`);
        }
      }
    }
    assert.deepEqual([...new Set(bad)], []);
    assert.ok(actionCount >= 50, `seulement ${actionCount} actions trouvees`);
  });
}

// ----------------------------------------------------------------- routes
// 28 dec. 2026 (C3) : toutes les routes du projet sont cherchees, ou qu'elles
// soient. Une route est soit gardee (admin, essayee dans les trois refus), soit
// une tache de nuit (essayee plus bas), soit dans cette liste, avec sa raison.
const toutesLesRoutes = walk("app", (p) => /\/route\.(ts|tsx|js|mjs)$/.test(p)).sort();
const ROUTES_OUVERTES: Record<string, string> = {
  "app/admin/auth/callback/route.ts": "retour du lien de mot de passe, essaye juste apres",
  "app/admin/manifest.webmanifest/route.ts": "nom et icones, aucune donnee",
  "app/admin/sw.js/route.ts": "code fixe des notifications, aucune donnee",
  "app/api/arcova-waitlist/route.ts": "formulaire",
  "app/api/chatbot/route.ts": "Elena",
  "app/api/contact-reveal/route.ts": "coordonnees de l'agence",
  "app/api/contact/route.ts": "formulaire",
  "app/api/csp-report/route.ts": "rapport du navigateur",
  "app/api/email-preferences/route.ts": "jeton personnel",
  "app/api/email-preferences/un-clic/[token]/route.ts": "jeton personnel",
  "app/api/espace-vendeur/confirmer/route.ts": "jeton personnel",
  "app/api/espace-vendeur/demande/route.ts": "jeton personnel",
  "app/api/estimate/route.ts": "formulaire",
  "app/api/garder-contact/route.ts": "jeton personnel",
  "app/api/garder-contact/un-clic/[jeton]/route.ts": "jeton personnel",
  "app/api/health/route.ts": "etat du site",
  "app/api/indexnow-key/[key]/route.ts": "cle publique d'IndexNow",
  "app/api/lead/route.ts": "formulaire",
  "app/api/liste-attente/route.ts": "formulaire",
  "app/api/nda-offmarket/route.ts": "formulaire",
  "app/api/nda-request/route.ts": "formulaire",
  "app/api/offmarket-request/route.ts": "formulaire",
  "app/api/property-gone/route.ts": "page d'un bien retire",
  "app/api/search-ia/route.ts": "recherche du site",
  "app/api/track-view/route.ts": "mesure d'audience, avec accord",
  "app/api/track/route.ts": "mesure d'audience, avec accord",
  "app/l/[code]/route.ts": "lien court",
  "app/sitemap.xml/route.ts": "plan du site",
  "app/sitemaps/[file]/route.ts": "plan du site",
};
const deNuit = (f: string) => f.startsWith("app/api/cron/");
await test(`${toutesLesRoutes.length} routes du projet : chacune gardee, de nuit, ou ouverte avec sa raison`, () => {
  const absentes = Object.keys(ROUTES_OUVERTES).filter((f) => !toutesLesRoutes.includes(f));
  assert.deepEqual(absentes, [], "routes ouvertes qui n'existent plus");
  const inconnues = toutesLesRoutes.filter((f) => !(f in ROUTES_OUVERTES) && !deNuit(f) && !/^app\/(api\/)?admin\//.test(f));
  assert.deepEqual(inconnues, [], "nouvelles routes a garder, ou a classer avec leur raison");
  assert.deepEqual(Object.keys(ROUTES_OUVERTES).filter((f) => f.startsWith("app/api/admin/")), [], "jamais une route de l'API de l'admin");
});
const routes = toutesLesRoutes.filter((f) => !(f in ROUTES_OUVERTES) && !deNuit(f));
await test("retour du lien de mot de passe : sans lien valable, page d'erreur, aucune session, base intacte", async () => {
  const { GET } = (await load("app/admin/auth/callback/route.ts")) as { GET: (r: Request) => Promise<Response> };
  for (const kind of REFUSED) for (const q of ["", "?next=/admin/leads", "?token_hash=faux&type=pirate", "?type=recovery"]) {
    as(kind);
    db.calls.length = 0;
    session.auth.length = 0;
    const req = new Request(`https://site.test/admin/auth/callback${q}`);
    Object.defineProperty(req, "nextUrl", { value: new URL(req.url) });
    const res = await GET(req);
    assert.equal(res.headers.get("location"), "https://site.test/admin/reset-password?error=invalid_link", `${kind} ${q}`);
    assert.deepEqual([db.calls.length, session.auth.length], [0, 0], `${kind} ${q}`);
  }
});
for (const kind of REFUSED) {
  await test(`${routes.length} routes admin, ${LABEL[kind]} : code 401 ou 403, base intacte`, async () => {
    const bad: string[] = [];
    assert.ok(routes.length >= 34 && routes.includes("app/admin/presence/route.ts"), `${routes.length} routes`);
    for (const f of routes) {
      const mod = await load(f);
      const essais = ["GET", "POST", "PUT", "PATCH", "DELETE"].filter((m) => typeof mod[m] === "function");
      if (!essais.length) bad.push(`${f} : aucune methode reconnue`);
      for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) {
        const fn = mod[method] as ((r: Request, c: unknown) => Promise<Response>) | undefined;
        if (!fn) continue;
        as(kind);
        db.calls.length = 0;
        const req = new Request("https://site.test/api/admin/x?url=https://site.test/fr", { method, headers: { "content-type": "application/json" }, body: method === "GET" ? undefined : "{}" });
        Object.defineProperty(req, "nextUrl", { value: new URL(req.url) });
        const res = await fn(req, { params: Promise.resolve({ id: ID, cle: "linkedin", langue: "fr", format: "carre", n: "0", piece: "question" }) });
        if (res.status !== 401 && res.status !== 403) bad.push(`${f} ${method} : ${res.status}`);
        if (db.calls.length) bad.push(`${f} ${method} : base touchee`);
      }
    }
    assert.deepEqual(bad, []);
  });
}
await test("routes de nuit : refusees sans secret, avec un faux secret, et avec « Bearer undefined »", async () => {
  as("admin");
  const nuit = walk("app/api/cron", (p) => p.endsWith("/route.ts"));
  assert.ok(nuit.length >= 3 && nuit.includes("app/api/cron/daily/route.ts") && nuit.includes("app/api/cron/backup/route.ts"), `routes de nuit trouvees : ${nuit.join(", ")}`);
  for (const f of nuit) {
    const mod = await load(f);
    for (const auth of ["", "Bearer undefined", "Bearer secret-de-test-0123456788", "secret-de-test-0123456789"]) {
      db.calls.length = 0;
      const res = await ((mod.GET ?? mod.POST) as (r: Request) => Promise<Response>)(new Request("https://site.test/api/cron/x", { method: mod.GET ? "GET" : "POST", headers: auth ? { authorization: auth } : {} }));
      assert.equal(res.status, 401, `${f} "${auth}"`);
      assert.deepEqual(db.calls, [], f);
    }
  }
  assert.ok(/timingSafeEqual/.test(read("lib/security/cron-auth.ts")));
});

// ------------------------------------------------------------ admin complet
await test("admin complet : le suivi d'un lead s'enregistre", async () => {
  as("admin");
  const { updateWorkflowStatus, addAdminNote, setNextFollowUp } = (await load("app/admin/leads/actions.ts")) as Record<string, (...a: unknown[]) => Promise<{ ok: boolean; error?: string }>>;
  assert.deepEqual(await updateWorkflowStatus(ID, "in_progress", "Motif de test"), { ok: true });
  assert.deepEqual(await addAdminNote(ID, "Note de test"), { ok: true });
  assert.deepEqual(await setNextFollowUp(ID, "2026-12-24"), { ok: true });
  assert.deepEqual(await setNextFollowUp(ID, null), { ok: true });
  assert.equal(db.tables.leads[0].workflow_status, "in_progress");
  assert.equal(db.tables.leads[0].next_follow_up, null);
});
await test("admin complet : statut hors liste, identifiant, date et longueur refuses avec un motif clair", async () => {
  as("admin");
  const before = JSON.stringify(db.tables);
  for (const mod of ["leads", "mandats", "liste-attente", "arcova"]) {
    const a = (await load(`app/admin/${mod}/actions.ts`)) as Record<string, (...x: unknown[]) => Promise<{ ok: boolean; error?: string }>>;
    for (const r of [await a.updateWorkflowStatus(ID, "pirate"), await a.updateWorkflowStatus("x' or 1=1", "new"), await a.addAdminNote(ID, "x".repeat(10_001)), await a.setNextFollowUp(ID, "2026-02-31"), await a.updateWorkflowStatus(ID, { a: 1 })]) {
      assert.equal(r.ok, false, mod);
      assert.ok(r.error && /refus|trop long/i.test(r.error), `${mod} : ${r.error}`);
    }
  }
  assert.equal(JSON.stringify(db.tables), before, "rien n'est ecrit");
});
await test("mandat : seules les colonnes prevues sont ecrites (pas lead_id ni client_email)", async () => {
  as("admin");
  const { updateMandat } = (await load("app/admin/mandats/actions.ts")) as Record<string, (...a: unknown[]) => Promise<{ ok: boolean; error?: string }>>;
  assert.deepEqual(await updateMandat(ID, { bien_adresse: "1 rue Fictive", prix_mise_en_vente: 500000, date_debut: "2026-12-01", notes: "", lead_id: "autre", client_email: "exemple167@domaine-test.lu", workflow_history: [] }), { ok: true });
  const row = db.tables.mandats[0];
  assert.equal(row.bien_adresse, "1 rue Fictive");
  assert.equal(row.notes, null);
  assert.equal(row.lead_id, "lead-d-origine");
  assert.ok(!("client_email" in row));
  for (const bad of [{ prix_mise_en_vente: -1 }, { prix_mise_en_vente: "abc" }, { date_fin: "hier" }, { notes: "x".repeat(10_001) }, { bien_adresse: { $ne: 1 } }, { status: "pirate" }]) assert.equal((await updateMandat(ID, bad)).ok, false, JSON.stringify(bad).slice(0, 60));
});
await test("photos : un fichier d'un autre bien ou hors dossier n'est jamais supprime", async () => {
  as("admin");
  // Depuis E13 (28 dec. 2026) l'effacement se fait dans l'enregistrement : les
  // memes chemins interdits, cette fois avec de vrais fichiers dans le stockage.
  const { savePropertyPhotos } = (await load("app/admin/properties/[id]/photos/actions.ts")) as Record<string, (...a: unknown[]) => Promise<{ ok: boolean }>>;
  const AUTRE = "22222222-2222-4222-8222-222222222222";
  const PUBLIC = `${FAKE_SUPABASE_URL}/storage/v1/object/public/`;
  const interdits = [`property-images/${AUTRE}/a.webp`, "property-images/autre/a.webp", "documents/x.pdf", `documents/${ID}/x.pdf`];
  const permis = `property-images/${ID}/b.webp`;
  for (const f of [...interdits, permis]) db.storage[f] = Buffer.from("fictif");
  const visees = [`${PUBLIC}property-images/${AUTRE}/a.webp`, `${PUBLIC}property-images/${ID}/../autre/a.webp`, `${PUBLIC}property-images/${ID}/%2e%2e/autre/a.webp`, `${PUBLIC}documents/x.pdf`, `${PUBLIC}documents/${ID}/x.pdf`, `https://pirate.test/storage/v1/object/public/${permis}`];
  const ligne = (url: string, sort: number) => ({ id: `photo-${sort}`, property_id: ID, url, sort });
  for (const url of visees) {
    db.tables.property_images = [ligne(url, 0)];
    await savePropertyPhotos(ID, [], [url]);
    for (const f of [...interdits, permis]) assert.ok(db.storage[f], `${f} efface par ${url}`);
  }
  assert.equal((await savePropertyPhotos("..", [], ["../x"])).ok, false);
  // L'essai voit bien un effacement : la photo de ce bien, elle, disparait.
  db.tables.property_images = [ligne(`${PUBLIC}${permis}`, 0)];
  assert.equal((await savePropertyPhotos(ID, [], [`${PUBLIC}${permis}`])).ok, true);
  assert.ok(!db.storage[permis], "photo du bien effacee");
});

// ---------------------------------------------------------------- entrees
const V = await import("../lib/validators/input");
await test("validation : longueurs, formes, dates, nombres, adresses", () => {
  const { invalidField, RULES, isRowId, isUuid, isIsoDate, boundedNumber, isHttpsUrl, isVideoUrl } = V;
  assert.equal(invalidField({ first_name: "Client-Démo d'Exemple" }, { first_name: RULES.name }), null);
  assert.equal(invalidField({ first_name: "<script>" }, { first_name: RULES.name }), "first_name");
  assert.equal(invalidField({ m: "x".repeat(5001) }, { m: RULES.message }), "m");
  assert.equal(invalidField({ m: ["x"] }, { m: RULES.message }), "m");
  assert.equal(invalidField({ m: "a\u0000b" }, { m: RULES.message }), "m");
  assert.equal(invalidField({ lang: "xx" }, { lang: RULES.lang }), "lang");
  assert.equal(invalidField({}, { lang: RULES.lang }), null);
  assert.ok(isUuid(ID) && isRowId("42") && !isRowId("0") && !isRowId("1;drop") && !isRowId(null));
  assert.ok(isIsoDate("2028-02-29") && !isIsoDate("2027-02-29"));
  assert.equal(boundedNumber("12", 0, 10), null);
  assert.equal(boundedNumber(Infinity, 0, 10), null);
  assert.ok(isHttpsUrl("https://exemple.test/a") && !isHttpsUrl("javascript:alert(1)") && !isHttpsUrl("http://exemple.test") && !isHttpsUrl("https://a:b@exemple.test"));
  assert.ok(isVideoUrl("/videos/a.mp4") && !isVideoUrl("//pirate.test/a.mp4") && !isVideoUrl("/\\pirate.test"));
});
await test("validation : corps trop gros arrete, objet libre borne, jeton retire", async () => {
  const big = new Request("https://site.test", { method: "POST", body: JSON.stringify({ m: "x".repeat(70_000) }) });
  assert.equal(await V.readJsonBody(big), null);
  assert.deepEqual(await V.readJsonBody(new Request("https://site.test", { method: "POST", body: "pas du json" })), {});
  assert.deepEqual(await V.readJsonBody(new Request("https://site.test", { method: "POST", body: "[1]" })), {});
  const b = V.boundedJson({ captchaToken: "t", a: "x".repeat(999), ok: 1, "cle interdite!": 1, deep: { a: { b: { c: { d: 1 } } } } }, { drop: ["captchaToken"], maxString: 10 }) as Record<string, unknown>;
  assert.ok(!("captchaToken" in b) && !("cle interdite!" in b) && (b.a as string).length === 10 && b.ok === 1);
});
await test("formulaires publics : chaque route controle la taille du corps et ses champs", () => {
  for (const r of ["contact", "lead", "liste-attente", "arcova-waitlist", "nda-request", "offmarket-request", "nda-offmarket", "estimate", "chatbot"]) {
    const s = read(`app/api/${r}/route.ts`);
    assert.ok(/readJsonBody/.test(s) && /invalidField\(/.test(s), r);
    assert.ok(!/await req\.json\(\)/.test(s), `${r} : corps lu sans limite`);
  }
  // C10 (28 dec. 2026) : toutes les routes du projet, plus une liste a la main.
  // Pieces jointes (formData) : bornees par l'hebergeur et par chaque depot.
  const sansLimite = toutesLesRoutes.filter((f) => /\b(?:req|request)\s*\.\s*(?:json|text|arrayBuffer|blob)\(\)/.test(read(f)));
  assert.deepEqual(sansLimite, [], "corps lu sans limite");
});
await test("formulaire de contact : message trop long refuse (400), corps enorme refuse (413), rien n'est ecrit", async () => {
  const { POST } = (await load("app/api/contact/route.ts")) as { POST: (r: Request) => Promise<Response> };
  const n = db.tables.leads.length;
  const send = (b: unknown, ip: string) => POST(new Request("https://site.test/api/contact", { method: "POST", headers: { "x-forwarded-for": ip }, body: JSON.stringify(b) }));
  assert.equal((await send({ name: "Client Fictif", email: "exemple161@domaine-test.lu", message: "x".repeat(5001) }, "198.51.100.1")).status, 400);
  assert.equal((await send({ name: "Client Fictif", email: "exemple161@domaine-test.lu", message: "x".repeat(80_000) }, "198.51.100.2")).status, 413);
  assert.equal(db.tables.leads.length, n);
});

// ------------------------------------------------------------ redirections
await test("redirections : uniquement un chemin interne de l'admin", async () => {
  const { safeAdminRedirect } = await import("../lib/admin/security-config");
  for (const ok of ["/admin", "/admin/leads", "/admin/leads?tab=a&b=1", "/admin?x=1", "/admin#a"]) assert.equal(safeAdminRedirect(ok), ok);
  for (const bad of ["https://pirate.test", "//pirate.test", "/\\pirate.test", "/admin.pirate.test", "/administration", "/admin/../fr", "/admin/../../x", "/admin\r\nX: y", "javascript:alert(1)", "/admin\\@pirate.test", "/fr", "", null, undefined, "/admin/" + "a".repeat(600)]) assert.equal(safeAdminRedirect(bad), "/admin", String(bad).slice(0, 40));
});
await test("redirections : chaque lecture du parametre from= ou next= passe par safeAdminRedirect", () => {
  const bad: string[] = [];
  for (const f of [...walk("app/admin", (p) => /\.tsx?$/.test(p)), ...walk("components/admin", (p) => /\.tsx?$/.test(p))]) {
    const s = read(f);
    if (/\b(searchParams|sp|params)\b[^\n]{0,30}(\.get\(["'](from|next|redirect|return)["']\)|\.(from|next)\b)/.test(s) && !/safeAdminRedirect\(/.test(s) && !/from !== |period/.test(s)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});
await test("lien de mot de passe : en production, l'adresse vient du site, jamais de l'en-tete Host", async () => {
  const { forgotPasswordAction } = (await load("app/admin/auth-actions.ts")) as { forgotPasswordAction: (i: unknown) => Promise<unknown> };
  process.env.VERCEL_ENV = "production";
  process.env.NEXT_PUBLIC_SITE_URL = "https://mapaproperty.lu";
  const secret = process.env.TURNSTILE_SECRET_KEY;
  delete process.env.TURNSTILE_SECRET_KEY;
  session.headers.host = "pirate.test";
  session.auth.length = 0;
  await forgotPasswordAction({ email: "admin@mapagroup.org", captchaToken: "x" });
  const reset = session.auth.find((a) => a.startsWith("reset:"));
  assert.ok(reset, "lien demande : l'essai a bien eu lieu");
  assert.ok(reset.startsWith("reset:https://mapaproperty.lu/admin/auth/callback"), reset);
  assert.ok(!session.auth.some((a) => a.includes("pirate.test")));
  delete process.env.VERCEL_ENV;
  delete session.headers.host;
  if (secret) process.env.TURNSTILE_SECRET_KEY = secret;
});

await test("second facteur : mot de passe et nouvel appareil refuses en aal1, meme si la lecture des facteurs tombe en panne", async () => {
  const a = (await load("app/admin/auth-actions.ts")) as Record<string, (...x: unknown[]) => Promise<{ ok: boolean; error?: string }>>;
  const pw = "Mot-de-passe-de-test-2026!";
  for (const factors of [null, [{ id: ID, status: "verified", factor_type: "totp" }]]) {
    as("no_second_factor");
    session.factors = factors;
    session.auth.length = 0;
    assert.equal((await a.resetPasswordAction({ next: pw, confirm: pw })).error, "mfa_required");
    assert.equal((await a.enrollStartAction("Appareil de test")).error, "mfa_required");
    assert.ok(!session.auth.includes("updateUser"));
  }
  session.factors = [];
});

// ---------------------------------------------------------------- fichiers
await test("fichiers : type lu dans le contenu, SVG et faux JPEG refuses", async () => {
  const { detectPhotoType, detectVideoType, detectFileType } = await import("../lib/security/file-type");
  const { processUploadedImage, NotAPhotoError } = await import("../lib/images/process-upload");
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><script>alert(1)</script></svg>');
  assert.equal(detectPhotoType(svg), null);
  assert.equal(detectFileType(svg, "photo.jpg"), null);
  await assert.rejects(() => processUploadedImage(svg), NotAPhotoError);
  await assert.rejects(() => processUploadedImage(Buffer.from("%PDF-1.7 faux document de test")), NotAPhotoError);
  await assert.rejects(() => processUploadedImage(Buffer.from("<?xml version='1.0'?><svg/>            ")), NotAPhotoError);
  const sharp = (await import("sharp")).default;
  const png = await sharp({ create: { width: 20, height: 10, channels: 3, background: "#3d4f63" } }).png().toBuffer();
  const out = await processUploadedImage(png);
  assert.deepEqual([out.extension, out.width, out.height], ["webp", 20, 10]);
  const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic"), Buffer.alloc(16)]);
  assert.equal(detectPhotoType(heic), "heif");
  assert.equal(detectVideoType(heic), null, "une photo n'est pas une video");
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypisom"), Buffer.alloc(16)]);
  assert.deepEqual(detectVideoType(mp4), { ext: "mp4", mime: "video/mp4" });
});
await test("fichiers : noms regeneres par le serveur (photos, documents, videos, blog)", () => {
  // Documents et videos : le nom est choisi dans leur module de depot (audit E6, E14), qui ne recoit pas le nom d'origine.
  for (const f of ["app/admin/properties/[id]/photos/actions.ts", "lib/documents/fichier-document.ts", "lib/images/deposer-video.ts", "app/admin/blog/actions.ts"]) {
    const s = read(f);
    assert.ok(/randomUUID\(\)/.test(s), f);
    assert.ok(!/Math\.random/.test(s), f);
  }
  for (const f of ["app/api/admin/upload-video/route.ts", "lib/images/deposer-video.ts"]) assert.ok(!/file\.name|Math\.random/.test(read(f)), f);
  assert.match(read("app/api/admin/upload-video/route.ts"), /return deposerVideo\(/);
  const doc = read("app/admin/documents/actions.ts");
  assert.match(doc, /\.upload\(path, chiffre,/);
  assert.match(doc, /const \{ chemin: path, chiffre \} = pret;/);
  assert.ok(!/Math\.random/.test(doc));
});

// ------------------------------------------------------------------ secrets
await test("navigateur : aucun composant ne contient ni n'importe une cle secrete", () => {
  const all = [...walk("app", (p) => /\.tsx?$/.test(p)), ...walk("components", (p) => /\.tsx?$/.test(p)), ...walk("lib", (p) => /\.tsx?$/.test(p))];
  const set = new Set(all);
  const resolve = (from: string, spec: string): string | null => {
    const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? join(from, "..", spec) : null;
    if (!base) return null;
    return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((c) => set.has(c)) ?? null;
  };
  // Depart : composants navigateur. Une action serveur ("use server") n'est
  // jamais envoyee au navigateur : la recherche s'y arrete.
  const isClient = (f: string) => /^\s*["']use client["']/.test(read(f).slice(0, 400).replace(/^(\s*\/\/[^\n]*\n)+/, ""));
  const isAction = (f: string) => /^\s*["']use server["']/.test(read(f).slice(0, 60));
  const queue = all.filter(isClient);
  assert.ok(queue.length > 50);
  const seen = new Set(queue);
  const via = new Map<string, string>();
  const chain = (f: string): string => (via.has(f) ? `${chain(via.get(f) as string)} > ${f}` : f);
  const bad: string[] = [];
  while (queue.length) {
    const f = queue.pop() as string;
    const s = read(f);
    for (const m of s.matchAll(/process\.env\.(\w+)/g)) if (!m[1].startsWith("NEXT_PUBLIC_") && m[1] !== "NODE_ENV") bad.push(`${chain(f)} : ${m[1]}`);
    // Imports de types seuls : effaces a la compilation.
    for (const m of s.matchAll(/(?:^|\n)\s*(?:import|export)\s+(?!type\b)([^;"']*?from\s*)?["']([^"']+)["']/g)) {
      const names = m[1] ?? "";
      if (/^\{\s*(type\s+\w+(\s+as\s+\w+)?\s*,?\s*)+\}\s*from\s*$/.test(names)) continue;
      const t = resolve(f, m[2]);
      if (!t || seen.has(t) || isAction(t)) continue;
      seen.add(t);
      via.set(t, f);
      queue.push(t);
    }
  }
  assert.ok(!seen.has("lib/supabase-service.ts"), `cle de service importee par un composant navigateur : ${chain("lib/supabase-service.ts")}`);
  assert.deepEqual([...new Set(bad)], []);
});
await test("variables publiques : liste fermee des NEXT_PUBLIC_ lues par le code", () => {
  const names = new Set<string>();
  for (const f of [...walk("app", (p) => /\.tsx?$/.test(p)), ...walk("components", (p) => /\.tsx?$/.test(p)), ...walk("lib", (p) => /\.tsx?$/.test(p))]) for (const m of read(f).matchAll(/process\.env\.(NEXT_PUBLIC_\w+)/g)) names.add(m[1]);
  const secretLike = [...names].filter((n) => /SECRET|SERVICE|PRIVATE|PASSWORD|TOKEN|SALT|ENCRYPTION/.test(n) && n !== "NEXT_PUBLIC_CF_ANALYTICS_TOKEN"); // jeton de mesure d'audience, public par nature
  assert.deepEqual(secretLike, []);
});

console.error = realError;
assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`\n${actionCount} actions, ${routes.length} routes, ${pages.length} pages controlees`);
console.log(`Pages vraiment executees : ${REFUSED.map((k) => `${LABEL[k]} ${executees[k] ?? 0}`).join(", ")}, sur ${PROTEGEES.length}`);
console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
