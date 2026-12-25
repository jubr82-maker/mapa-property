// Alertes de securite sur le telephone (25 dec. 2026) : chiffrement et
// signature compares aux exemples officiels des RFC, ouverture, rappels,
// « Vu », relais, taches absentes, route planifiee, service worker, gardes.
// Fausse base en memoire, aucun reseau. Lancement :
//   node --import tsx scripts/test-alertes-telephone.mts
import { as, session } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { createDecipheriv, createECDH, createHmac, randomBytes, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};

// Cles generees ici, jamais de vraies cles.
const serveur = createECDH("prime256v1"); serveur.generateKeys();
process.env.VAPID_PUBLIC_KEY = serveur.getPublicKey().toString("base64url");
process.env.VAPID_PRIVATE_KEY = Buffer.concat([Buffer.alloc(32 - serveur.getPrivateKey().length), serveur.getPrivateKey()]).toString("base64url");
process.env.MAPA_ALERTE_RELAIS_EMAIL = "exemple7@domaine-test.lu";
process.env.ALERTES_CRON_SECRET = "secret-de-test-".padEnd(40, "x");
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"]) delete process.env[k];

const db = installFakeSupabase({ securite_alertes: [], push_abonnements: [], cron_runs: [], securite_evenements: [], email_log: [] });
db.external = (url, init) => { recus.push({ url: url.href, corps: Buffer.from(init?.body as Uint8Array), entetes: new Headers(init?.headers) }); return new Response(null, { status: statut }); };
const recus: { url: string; corps: Buffer; entetes: Headers }[] = [];
let statut = 201;

const { chiffrerMessage, clePubliqueVapid, enteteVapid } = await import("@/lib/push/chiffrement");
const { endpointValide, lienAdminValide } = await import("@/lib/push/envoi");
const suivi = await import("@/lib/security/alertes-suivi");
const { sendAdminAlert } = await import("@/lib/pilotage/alerts");
const { ADMIN_EMAIL_JULIEN, ADMIN_EMAIL_JBREBION } = await import("@/lib/admin/admin-emails");
const route = await import("@/app/api/cron/alertes/route");
const actions = await import("@/app/admin/alertes-securite/actions");

const hm = (k: Buffer, d: Buffer) => createHmac("sha256", k).update(d).digest();
const hk = (sel: Buffer, s: Buffer, info: Buffer, n: number) => hm(hm(sel, s), Buffer.concat([info, Buffer.from([1])])).subarray(0, n);
const tel = createECDH("prime256v1"); tel.generateKeys();
const auth = randomBytes(16);
/** Ce que fait le telephone : dechiffrement ecrit a part du code teste. */
function dechiffrer(c: Buffer): string {
  const sel = c.subarray(0, 16);
  const pub = c.subarray(21, 21 + c[20]);
  const ct = c.subarray(21 + c[20]);
  const ikm = hk(auth, tel.computeSecret(pub), Buffer.concat([Buffer.from("WebPush: info\0"), tel.getPublicKey(), pub]), 32);
  const d = createDecipheriv("aes-128-gcm", hk(sel, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16), hk(sel, ikm, Buffer.from("Content-Encoding: nonce\0"), 12));
  d.setAuthTag(ct.subarray(-16));
  const clair = Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]);
  assert.equal(clair.at(-1), 2);
  return clair.subarray(0, -1).toString("utf8");
}
const abonnement = (id: string, compte = ADMIN_EMAIL_JULIEN) => ({ id, compte, nom: "iPhone", endpoint: `https://web.push.apple.com/${id}`, p256dh: tel.getPublicKey().toString("base64url"), auth: auth.toString("base64url"), cree_le: "2026-12-25T00:00:00Z", dernier_envoi_le: null, retire_le: null });
const T0 = new Date("2026-12-25T10:00:00Z");
const plus = (min: number) => new Date(T0.getTime() + min * 60_000);
const vider = () => { db.tables.securite_alertes = []; db.tables.push_abonnements = [abonnement("a1")]; recus.length = 0; statut = 201; saines(); };
const saines = (d = plus(-30)) => { db.tables.cron_runs = [{ id: "1", task: "backup", ok: true, detail: "ok", created_at: d.toISOString() }, { id: "2", task: "controle_fuite", ok: true, detail: "ok 6", created_at: d.toISOString() }]; };

await test("RFC 8291, annexe A : meme message chiffre que l'exemple officiel", () => {
  // Cles publiques recalculees depuis les cles privees : l'exemple recopie est coherent.
  const as = createECDH("prime256v1"); as.setPrivateKey(Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"));
  const ua = createECDH("prime256v1"); ua.setPrivateKey(Buffer.from("q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94", "base64url"));
  const uaPub = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
  assert.equal(as.getPublicKey().toString("base64url"), "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8");
  assert.equal(ua.getPublicKey().toString("base64url"), uaPub);
  const c = chiffrerMessage("When I grow up, I want to be a watermelon", uaPub, "BTBZMqHH6r4Tts7J_aSIgg", { clePrivee: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", sel: "DGv6ra1nlYgDCS1FRnbzlw" });
  assert.equal(c.toString("base64url"), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

await test("RFC 8292, partie 2.4 : la signature de l'exemple officiel est verifiee avec notre lecture de la cle", () => {
  const jeton = "eyJ0eXAiOiJKV1QiLCJhbGciOiJFUzI1NiJ9.eyJhdWQiOiJodHRwczovL3B1c2guZXhhbXBsZS5uZXQiLCJleHAiOjE0NTM1MjM3NjgsInN1YiI6Im1haWx0bzpwdXNoQGV4YW1wbGUuY29tIn0";
  const sig = Buffer.from("i3CYb7t4xfxCDquptFOepC9GAu_HLGkMlMuCGSK2rpiUfnK9ojFwDXb1JrErtmysazNjjvW2L9OkSSHzvoD1oA", "base64url");
  const cle = clePubliqueVapid("BA1Hxzyi1RUM1b5wjxsn7nGxAszw2u61m164i3MrAIxHF6YK5h4SDYic-dRuU_RCPCfA5aq9ojSwk5Y2EmClBPs");
  assert.ok(verify("sha256", Buffer.from(jeton), { key: cle, dsaEncoding: "ieee-p1363" }, sig));
});

await test("VAPID : notre signature est valide, liee au service, limitee a 12 heures", () => {
  const h = enteteVapid("https://web.push.apple.com/abc", { publique: process.env.VAPID_PUBLIC_KEY!, privee: process.env.VAPID_PRIVATE_KEY!, sujet: "https://mapaproperty.lu" }, T0.getTime());
  const [, t, k] = h.match(/^vapid t=([^,]+), k=(.+)$/)!;
  const [a, b, s] = t.split(".");
  assert.ok(verify("sha256", Buffer.from(`${a}.${b}`), { key: clePubliqueVapid(k), dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url")));
  const c = JSON.parse(Buffer.from(b, "base64url").toString());
  assert.equal(c.aud, "https://web.push.apple.com");
  assert.equal(c.exp - T0.getTime() / 1000, 43200);
});

await test("le serveur n'appelle que les services de notification connus et n'ouvre que l'admin", () => {
  assert.ok(endpointValide("https://web.push.apple.com/x") && endpointValide("https://fcm.googleapis.com/fcm/send/x"));
  for (const v of ["http://web.push.apple.com/x", "https://169.254.169.254/", "https://web.push.apple.com.exemple.test/x", "https://localhost/x", `https://a${"@"}web.push.apple.com/x`, "", null]) assert.ok(!endpointValide(v), String(v));
  assert.ok(lienAdminValide("/admin/alertes-securite") && !lienAdminValide("//exemple.test") && !lienAdminValide("https://exemple.test") && !lienAdminValide("/admin/../x"));
});

await test("anomalie : alerte ouverte, notification au texte fixe, sans aucun detail ni donnee", async () => {
  vider();
  await sendAdminAlert("export_unusual", { export_what: "t:export_what_contacts", export_rows: 80, account: "exemple1@domaine-test.lu", device: "Client Exemple 1" });
  assert.equal(db.tables.securite_alertes.length, 1);
  assert.ok(!JSON.stringify(db.tables.securite_alertes).match(/exemple1|Client Exemple/));
  assert.equal(recus.length, 1);
  const m = JSON.parse(dechiffrer(recus[0].corps));
  assert.deepEqual(m, { titre: "MAPA Property", texte: "Alerte sécurité, ouvre ton admin", lien: `/admin/alertes-securite/${db.tables.securite_alertes[0].id}` });
  assert.equal(recus[0].entetes.get("content-encoding"), "aes128gcm");
});

await test("export normal ou passkey ajoutee : e-mail seulement, pas d'alerte sur le telephone", async () => {
  vider();
  await sendAdminAlert("export_done", { export_rows: 3 });
  await sendAdminAlert("passkey_added", {});
  assert.equal(db.tables.securite_alertes.length + recus.length, 0);
});

await test("rappel toutes les 10 minutes tant que l'alerte n'est pas vue, plus rien apres « Vu »", async () => {
  vider();
  const id = (await suivi.ouvrirAlerte("leak_detected", {}, T0))!;
  await suivi.ouvrirAlerte("leak_detected", {}, plus(1));
  assert.equal(db.tables.securite_alertes.length, 1, "pas de doublon");
  assert.equal(db.tables.securite_alertes[0].occurrences, 2);
  assert.equal(recus.length, 1);
  await suivi.traiterAlertes(plus(5)); assert.equal(recus.length, 1, "trop tot");
  for (const m of [10, 20, 30]) await suivi.traiterAlertes(plus(m));
  assert.equal(recus.length, 4);
  assert.ok(await suivi.marquerVu(id, ADMIN_EMAIL_JULIEN, plus(31)));
  await suivi.traiterAlertes(plus(40)); await suivi.traiterAlertes(plus(90));
  assert.equal(recus.length, 4);
  assert.equal(db.tables.securite_alertes[0].vu_par, ADMIN_EMAIL_JULIEN);
  assert.equal(db.tables.securite_alertes[0].relais_le, null, "vue avant une heure : pas de relais");
});

await test("sans reponse au bout d'une heure : e-mail au relais, une seule fois ; echec retente ; notification si son appareil est inscrit", async () => {
  vider();
  const partis: { to: unknown; text?: string }[] = [];
  let marche = false;
  const envoyer = (async (m: { to: unknown; text?: string }) => { partis.push(m); return { ok: marche }; }) as never;
  await suivi.ouvrirAlerte("login_burst", {}, T0);
  assert.equal((await suivi.traiterAlertes(plus(59), envoyer)).relais, 0);
  assert.equal(partis.length, 0, "rien avant une heure");
  assert.equal((await suivi.traiterAlertes(plus(60), envoyer)).relais, 0);
  assert.deepEqual([db.tables.securite_alertes[0].relais_mode, db.tables.securite_alertes[0].relais_le], ["echec", null]);
  marche = true;
  assert.equal((await suivi.traiterAlertes(plus(70), envoyer)).relais, 1);
  assert.equal(db.tables.securite_alertes[0].relais_mode, "email");
  await suivi.traiterAlertes(plus(80), envoyer);
  assert.equal(partis.length, 2, "un echec puis un envoi, rien de plus");
  assert.deepEqual(partis[1].to, ["exemple7@domaine-test.lu"]);
  // Le relais a un compte admin et un appareil : notification, pas d'e-mail, et rien avant une heure.
  vider();
  const garde = process.env.MAPA_ALERTE_RELAIS_EMAIL;
  process.env.MAPA_ALERTE_RELAIS_EMAIL = ADMIN_EMAIL_JBREBION;
  db.tables.push_abonnements = [abonnement("relais", ADMIN_EMAIL_JBREBION)];
  await suivi.ouvrirAlerte("login_burst", {}, T0);
  await suivi.traiterAlertes(plus(30), envoyer);
  assert.equal(recus.length, 0);
  await suivi.traiterAlertes(plus(60), envoyer);
  assert.equal(db.tables.securite_alertes[0].relais_mode, "notification");
  assert.deepEqual([recus.length, partis.length], [1, 2]);
  process.env.MAPA_ALERTE_RELAIS_EMAIL = garde;
});

await test("un compte qui n'est plus administrateur ne recoit plus rien ; appareil disparu (410) retire", async () => {
  vider();
  db.tables.push_abonnements = [abonnement("a1"), abonnement("a2", "exemple8@domaine-test.lu")];
  await suivi.ouvrirAlerte("new_device", {}, T0);
  assert.deepEqual(recus.map((r) => r.url), ["https://web.push.apple.com/a1"]);
  statut = 410;
  await suivi.traiterAlertes(plus(10));
  assert.ok(db.tables.push_abonnements[0].retire_le);
});

await test("sauvegarde en echec ou absente, controle quotidien absent : une alerte, pas une par passage", async () => {
  vider();
  db.tables.cron_runs[0].ok = false;
  assert.deepEqual((await suivi.traiterAlertes(T0)).ouvertes, ["backup_failed"]);
  await suivi.marquerVu(String(db.tables.securite_alertes[0].id), "x", plus(2));
  assert.deepEqual((await suivi.traiterAlertes(plus(10))).ouvertes, [], "meme echec, deja signale");
  vider(); saines(plus(-27 * 60));
  assert.deepEqual((await suivi.traiterAlertes(T0)).ouvertes, ["backup_failed", "daily_missing"]);
  vider(); db.tables.cron_runs[1] = { id: "2", task: "controle_fuite", ok: false, detail: "rouge: pages_publiques", created_at: plus(-5).toISOString() };
  assert.deepEqual((await suivi.traiterAlertes(T0)).ouvertes, [], "une fuite a deja sa propre alerte");
  vider(); assert.deepEqual((await suivi.traiterAlertes(T0)).ouvertes, [], "tout va bien : silence");
});

await test("alerte d'essai : meme chemin, sans relais, arretee au bout d'une heure", async () => {
  vider();
  await suivi.ouvrirAlerte("essai", {}, T0);
  await suivi.traiterAlertes(plus(10)); assert.equal(recus.length, 2);
  const r = await suivi.traiterAlertes(plus(61));
  assert.equal(recus.length, 2); assert.equal(r.relais, 0);
});

await test("defaut 5 du controle : un second essai sonne ; sans appareil, l'echec est annonce ; rappel meme sans tache planifiee", async () => {
  vider();
  as("admin");
  assert.deepEqual(await actions.essaiAction(), { ok: true });
  assert.deepEqual(await actions.essaiAction(), { ok: true }, "essai encore ouvert : il sonne quand meme");
  assert.equal(recus.length, 2);
  db.tables.push_abonnements = [];
  assert.deepEqual(await actions.essaiAction(), { ok: false, erreur: "essai_aucun_appareil" }, "jamais de reussite sans appareil atteint");
  vider();
  await suivi.ouvrirAlerte("login_burst", {}, T0);
  await suivi.ouvrirAlerte("login_burst", {}, plus(3));
  assert.equal(recus.length, 1, "trop tot pour sonner de nouveau");
  await suivi.ouvrirAlerte("login_burst", {}, plus(12));
  assert.equal(recus.length, 2, "nouvelle occurrence apres 9 minutes : sonne, meme sans le SQL 64");
  assert.equal(db.tables.securite_alertes.length, 1);
});

await test("defaut 4 du controle : apres deconnexion pour inactivite, la page de l'alerte est gardee", () => {
  const src = readFileSync(join(import.meta.dirname, "..", "proxy.ts"), "utf8");
  assert.match(src, /redirectTo\("\/admin\/login", \{ reason: "idle", \.\.\.\(isServerAction \|\| ADMIN_PUBLIC_PATHS\.has\(pathname\) \? \{\} : \{ from: pathname \}\) \}\)/);
});

await test("« Resolu » : note obligatoire, coordonnees masquees", async () => {
  vider();
  const id = (await suivi.ouvrirAlerte("new_device", {}, T0))!;
  assert.equal(await suivi.marquerResolu(id, "x", "  "), "note");
  assert.equal(await suivi.marquerResolu(id, "x", "Verifie avec exemple1@domaine-test.lu", plus(3)), "ok");
  assert.ok(db.tables.securite_alertes[0].vu_le && !String(db.tables.securite_alertes[0].note).includes("exemple1@"));
});

await test("route planifiee : refusee sans le bon secret, acceptee avec", async () => {
  vider();
  const appel = (a?: string) => route.POST(new Request("https://exemple.test/api/cron/alertes", { method: "POST", headers: a ? { authorization: a } : {} }));
  for (const a of [undefined, "Bearer", "Bearer undefined", "Bearer mauvais"]) assert.equal((await appel(a)).status, 401);
  assert.equal((await appel(`Bearer ${process.env.ALERTES_CRON_SECRET}`)).status, 200);
  const garde = process.env.ALERTES_CRON_SECRET; process.env.ALERTES_CRON_SECRET = "court";
  assert.equal((await appel("Bearer court")).status, 401, "secret trop court refuse");
  process.env.ALERTES_CRON_SECRET = garde;
});

await test("actions : interdites sans session complete", async () => {
  vider(); session.user = null; session.aal = null;
  const id = "00000000-0000-4000-8000-000000000001";
  for (const r of [await actions.vuAction(id), await actions.resoluAction(id, "note"), await actions.essaiAction(), await actions.retirerAppareilAction(id), await actions.inscrireAppareilAction({ endpoint: "https://web.push.apple.com/z", p256dh: "", auth: "", nom: "" })]) assert.deepEqual(r, { ok: false, erreur: "interdit" });
  assert.equal(db.tables.securite_alertes.length, 0);
});

await test("sans le SQL 63 : aucune erreur, les e-mails partent comme avant", async () => {
  vider(); db.missing.add("securite_alertes"); db.missing.add("push_abonnements");
  await sendAdminAlert("leak_detected", { leak_count: 1 });
  assert.equal((await suivi.traiterAlertes(T0)).disponible, false);
  assert.equal(recus.length, 0);
  db.missing.clear();
});

await test("service worker : affiche le texte recu, n'ouvre que l'admin, n'intercepte et ne garde rien", async () => {
  const { GET } = await import("@/app/admin/sw.js/route");
  const rep = GET();
  assert.equal(rep.headers.get("service-worker-allowed"), "/admin");
  const code = await rep.text();
  assert.ok(!/"fetch"|\bcaches\b|indexedDB|importScripts/.test(code));
  const ecoutes: Record<string, (e: unknown) => void> = {};
  const vus: { titre: string; o: { body: string; data: { lien: string } } }[] = [];
  const ouvertes: string[] = [];
  const self = { addEventListener: (n: string, f: (e: unknown) => void) => (ecoutes[n] = f), registration: { getNotifications: async () => [], showNotification: async (titre: string, o: never) => void vus.push({ titre, o }) }, clients: { matchAll: async () => [], openWindow: async (u: string) => void ouvertes.push(u) } };
  vm.runInNewContext(code, { self, URL });
  let p: Promise<unknown> = Promise.resolve();
  const waitUntil = (x: Promise<unknown>) => (p = x);
  ecoutes.push({ data: { json: () => ({ titre: "MAPA Property", texte: "T", lien: "https://exemple.test" }) }, waitUntil }); await p;
  assert.equal(vus[0].o.data.lien, "/admin/alertes-securite", "lien exterieur refuse");
  ecoutes.push({ data: null, waitUntil }); await p; assert.equal(vus.length, 2, "toujours une notification visible");
  ecoutes.notificationclick({ notification: { close() {}, data: { lien: "/admin/alertes-securite/x" } }, waitUntil }); await p;
  assert.deepEqual(ouvertes, ["/admin/alertes-securite/x"]);
});

await test("SQL 63 et 64 : aucun secret, transaction, retour arriere, tables fermees", () => {
  const a = lire("supabase/manual/63_alertes_notifications.sql"), b = lire("supabase/manual/64_rappels_planifies.sql");
  for (const s of [a, b]) assert.ok(/^BEGIN;/m.test(s) && /^COMMIT;/m.test(s) && s.includes("RETOUR EN ARRIERE") && !/Bearer [A-Za-z0-9]/.test(s));
  assert.ok(/REVOKE ALL ON public\.securite_alertes, public\.push_abonnements FROM PUBLIC, anon, authenticated/.test(a) && b.includes("vault.decrypted_secrets"));
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
