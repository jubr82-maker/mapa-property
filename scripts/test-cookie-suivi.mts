// Cookie de suivi mp_sess (22 dec. 2026) : lu et pose seulement avec l'accord
// statistiques, efface au refus ou au retrait de l'accord. Navigateur simule
// (cookies, localStorage), sans reseau, sans donnee reelle.
// Lancement : node --import tsx scripts/test-cookie-suivi.mts
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync, statSync } from "node:fs";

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

// ---- navigateur simule : chaque lecture et ecriture de cookie est notee.
// jar : cookies sans domaine (hote seul) ; jarDomaine : cookies poses avec
// domain=mapaproperty.lu (le point initial ne change rien, comme un navigateur).
const jar = new Map<string, string>();
const jarDomaine = new Map<string, string>();
const journal: { op: "lecture" | "ecriture"; valeur?: string }[] = [];
const document = {
  get cookie() {
    journal.push({ op: "lecture" });
    return [...jar, ...jarDomaine].map(([k, v]) => `${k}=${v}`).join("; ");
  },
  set cookie(v: string) {
    journal.push({ op: "ecriture", valeur: v });
    const [paire, ...attributs] = v.split(";").map((s) => s.trim());
    const [nom, valeur] = paire.split("=");
    const expire = attributs.find((a) => /^expires=/i.test(a));
    const efface = /max-age=0/i.test(v) || (expire && new Date(expire.slice(8)).getTime() < Date.now());
    const domaine = attributs.find((a) => /^domain=/i.test(a))?.slice(7).replace(/^\./, "");
    const cible = domaine === undefined ? jar : domaine === "mapaproperty.lu" ? jarDomaine : null;
    if (!cible) return; // domaine etranger a la page : refuse par le navigateur
    if (efface) cible.delete(nom);
    else cible.set(nom, valeur);
  },
  referrer: "",
  documentElement: { lang: "fr" },
};
const stockage = new Map<string, string>();
const localStorage = { getItem: (k: string) => stockage.get(k) ?? null, setItem: (k: string, v: string) => void stockage.set(k, v), removeItem: (k: string) => void stockage.delete(k) };
const envois: unknown[] = [];
Object.assign(globalThis, {
  document,
  window: { localStorage, dispatchEvent: () => true, location: { hostname: "mapaproperty.lu", pathname: "/fr/estimation", search: "", href: "https://test.invalid/fr/estimation" } },
  location: { hostname: "mapaproperty.lu" },
  localStorage,
  fetch: async (_u: string, o: { body: string }) => { envois.push(JSON.parse(o.body)); return new Response(null, { status: 204 }); },
});

const store = await import("../lib/consent/store");
const tracking = await import("../lib/tracking/track");
const sessionCookie = await import("../lib/tracking/session-cookie");
const raz = () => { jar.clear(); jarDomaine.clear(); journal.length = 0; stockage.clear(); envois.length = 0; };

await test("sans decision : aucun cookie lu ni ecrit, aucun envoi", () => {
  raz();
  assert.equal(tracking.readTrackingSessionId(), null);
  tracking.track("page_view");
  assert.deepEqual(journal, []);
  assert.deepEqual(envois, []);
});
await test("refus : rien n'est lu ni ecrit, meme si un ancien cookie existe", () => {
  raz();
  store.rejectAll();
  jar.set("mp_sess", "00000000-0000-4000-8000-000000000001");
  journal.length = 0;
  assert.equal(tracking.readTrackingSessionId(), null);
  tracking.track("page_view");
  assert.deepEqual(journal, []);
  assert.deepEqual(envois, []);
});
await test("accord : identifiant aleatoire pose (90 jours, path /), puis relu", () => {
  raz();
  store.acceptAll();
  assert.equal(tracking.readTrackingSessionId(), null, "pas encore de cookie");
  tracking.track("page_view");
  const sid = jar.get("mp_sess");
  assert.match(sid ?? "", /^[0-9a-f-]{36}$/);
  const pose = journal.filter((j) => j.op === "ecriture" && j.valeur?.startsWith("mp_sess=")).at(-1)?.valeur ?? "";
  assert.match(pose, /; path=\/; SameSite=Lax$/);
  // Durée écrite dans la politique des cookies : 90 jours, à une minute près.
  const fin = Date.parse(/; expires=([^;]+);/.exec(pose)?.[1] ?? "");
  assert.ok(Math.abs(fin - Date.now() - 90 * 86_400_000) < 60_000, `durée : ${(fin - Date.now()) / 86_400_000} jours`);
  assert.equal(tracking.readTrackingSessionId(), sid);
  assert.equal((envois[0] as { session_id: string }).session_id, sid);
});
for (const [nom, retrait] of [["refus par la banniere", () => store.rejectAll()], ["retrait par « Gerer les cookies »", () => store.saveChoices({ stats: false, marketing: true })]] as const) {
  await test(`${nom} : cookie efface (date passee, meme chemin)`, () => {
    raz();
    store.acceptAll();
    tracking.track("page_view");
    assert.ok(jar.has("mp_sess"));
    journal.length = 0;
    retrait();
    assert.equal(jar.has("mp_sess"), false);
    const ecriture = journal.find((j) => j.op === "ecriture")?.valeur ?? "";
    assert.match(ecriture, /^mp_sess=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=\/;/);
    assert.equal(tracking.readTrackingSessionId(), null);
  });
}
await test("accord garde (marketing seul retire) : le cookie reste", () => {
  raz();
  store.acceptAll();
  tracking.track("page_view");
  store.saveChoices({ stats: true, marketing: false });
  assert.ok(jar.has("mp_sess"));
});

// ---- cookies Google Analytics (identifiants fictifs)
const poserGa = () => {
  jar.set("_ga", "GA1.1.000000001.0000000001");
  jarDomaine.set("_ga", "GA1.1.000000002.0000000002");
  jarDomaine.set("_ga_TEST000001", "GS1.1.0000000001.1.0.0000000001.0.0.0");
  jar.set("_ga_EXEMPLE2", "GS1.1.0000000002.1.0.0000000002.0.0.0");
  jar.set("autre_cookie", "1");
};
const resteGa = () => [...jar.keys(), ...jarDomaine.keys()].filter((n) => /^_ga/.test(n));
await test("page chargee sans accord : aucun cookie _ga ni _ga_* ne reste (sans domaine et domaine mapaproperty.lu)", () => {
  raz();
  poserGa();
  sessionCookie.effacerCookiesSuivi();
  assert.deepEqual(resteGa(), []);
  assert.ok(jar.has("autre_cookie"), "les autres cookies ne sont pas touches");
  const ecritures = journal.filter((j) => j.op === "ecriture").map((j) => j.valeur ?? "");
  for (const v of ["", "; domain=mapaproperty.lu", "; domain=.mapaproperty.lu"]) {
    assert.ok(ecritures.includes(`_ga=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/; SameSite=Lax${v}`), `variante ${v || "sans domaine"}`);
  }
});
for (const [nom, retrait] of [["refus par la banniere", () => store.rejectAll()], ["retrait par « Gerer les cookies »", () => store.saveChoices({ stats: false, marketing: true })]] as const) {
  await test(`${nom} : aucun cookie _ga ni _ga_* ne reste`, () => {
    raz();
    store.acceptAll();
    poserGa();
    retrait();
    assert.deepEqual(resteGa(), []);
  });
}
await test("accord statistiques garde : les cookies _ga restent", () => {
  raz();
  store.acceptAll();
  poserGa();
  store.saveChoices({ stats: true, marketing: false });
  assert.equal(resteGa().length, 4);
});
await test("Google Analytics coupe par ga-disable-<ID> tant que l'accord manque", () => {
  const src = readFileSync("components/consent/ConsentGatedAnalytics.tsx", "utf8");
  assert.match(src, /\[`ga-disable-\$\{GA4_MEASUREMENT_ID\}`\] = !ok;/);
});

// ---- code source
const walk = (dir: string): string[] => readdirSync(dir).flatMap((e) => (statSync(`${dir}/${e}`).isDirectory() ? walk(`${dir}/${e}`) : /\.tsx?$/.test(e) ? [`${dir}/${e}`] : []));
const code = ["app", "components", "lib", "hooks"].flatMap(walk);
await test("document.cookie : uniquement dans lib/tracking/session-cookie.ts", () => {
  assert.deepEqual(code.filter((f) => /document\.cookie/.test(readFileSync(f, "utf8"))), ["lib/tracking/session-cookie.ts"]);
});
await test("questionnaire d'estimation : identifiant de suivi par readTrackingSessionId (accord verifie), sinon identifiant de l'onglet", () => {
  const src = readFileSync("components/forms/EstimateQuestionnaire.tsx", "utf8");
  assert.match(src, /sessionIdRef\.current = readTrackingSessionId\(\) \?\? \(sid \|\| newId\(\)\)/);
  assert.ok(!/mp_sess|cookie/i.test(src.replace(/\/\/.*$/gm, "")));
});
await test("au chargement sans accord (autre onglet, ancien retrait) : cookies de suivi effaces", () => {
  const src = readFileSync("components/consent/ConsentGatedAnalytics.tsx", "utf8");
  assert.match(src, /if \(!ok\) effacerCookiesSuivi\(\);/);
});

console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
