// Audit du 28 dec. 2026, lot 6, defauts mineurs : F33 (adresse mal codee), F34
// et I28 (cle Supabase absente), F38 (temps de reponse du mot de passe perdu),
// D16 et IA27 (compte), I203 (appareil inconnu pendant une panne), I212 (garde
// des ventes), D21, D23, D24, D31 (scripts), E34, F39 (reglages), IA10, IA89,
// IA99, IA101. Fausse base, aucun reseau, aucun fichier de cles.
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-6-mineurs.mts
import { ADMIN, as, session } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { NextRequest } from "next/server";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";

let reussis = 0;
let rates = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    reussis++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    rates++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};
const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");

const db = installFakeSupabase({ admin_connections: [], admin_auth_log: [], admin_alerts: [], email_log: [], properties: [] });
const panne = installerPanneLecture();
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY"]) delete process.env[k];

const { default: proxy } = await import("../proxy");
const auth = await import("../app/admin/auth-actions");
const connexions = await import("../lib/admin/connections");
const ventes = await import("../lib/admin/sales-auth");

await test("F33 : une adresse de bien mal codee donne la page introuvable, jamais une panne", async () => {
  for (const seg of ["%E0%A4%A", "bien%", "%ff"]) {
    const r = await proxy(new NextRequest(`https://site.test/fr/biens/${seg}`));
    assert.match(r.headers.get("x-middleware-rewrite") ?? "", /\/fr\/adresse-introuvable$/, seg);
    for (const p of ["/fr/blog/", "/fr/off-market/", "/", "/fr/propriete/"]) assert.ok((await proxy(new NextRequest(`https://site.test${p}${seg}`))).status < 500, p + seg);
  }
});

await test("F34, I28 : sans cle Supabase, aucun client ne leve d'erreur et rien ne part sur le reseau", async () => {
  const garde = { url: process.env.NEXT_PUBLIC_SUPABASE_URL, anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, svc: process.env.SUPABASE_SERVICE_ROLE_KEY };
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    const { supabaseService } = await import("../lib/supabase-service");
    const { supabaseServer } = await import("../lib/supabase-server");
    const { supabase } = await import("../lib/supabase");
    const appels = db.externalCalls.length;
    for (const c of [supabaseService(), supabaseServer(), supabase]) {
      const { data, error } = await c.from("properties").select("id");
      assert.equal(data, null);
      assert.equal(error?.code, "supabase_absent");
      assert.ok((await c.storage.from("documents").download("x")).error, "stockage");
    }
    assert.equal(db.externalCalls.length, appels, "aucun appel");
    const r = await proxy(new NextRequest("https://site.test/admin"));
    assert.match(r.headers.get("location") ?? "", /\/admin\/login/, "l'admin renvoie a la connexion au lieu de tomber");
  } finally {
    process.env.NEXT_PUBLIC_SUPABASE_URL = garde.url;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = garde.anon;
    process.env.SUPABASE_SERVICE_ROLE_KEY = garde.svc;
  }
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, FAKE_SUPABASE_URL);
  assert.match(lire("lib/supabase-ssr-server.ts"), /reglagesSupabase\(/);
});

await test("F38 : mot de passe perdu, meme temps de reponse pour une adresse connue ou inconnue", async () => {
  as("anonymous");
  const duree = async (email: string) => {
    const t = Date.now();
    assert.deepEqual(await auth.forgotPasswordAction({ email, captchaToken: "" }), { ok: true });
    return Date.now() - t;
  };
  for (const e of [ADMIN.email, "exemple311@domaine-test.lu"]) assert.ok((await duree(e)) >= 1450, e === ADMIN.email ? "connue" : "inconnue");
});

await test("D16, IA27 : un code court a l'ecran, jamais le texte de Supabase ; une panne n'est pas « aucun appareil »", async () => {
  as("admin");
  session.factors = [];
  assert.deepEqual(await auth.enrollStartAction("Telephone"), { ok: false, error: "enroll" });
  assert.doesNotMatch(lire("app/admin/auth-actions.ts"), /error\??\.message/);
  session.factors = null;
  assert.equal((await auth.mfaStatusAction()).ok, false);
  session.factors = [];
});

await test("I203 : base en panne au moment d'une connexion, l'alerte « appareil inconnu » part quand meme", async () => {
  const appareil = connexions.deviceFrom({ cookie: "00000000-0000-4000-8000-0000000000c1", get: () => "essai" });
  const alertes = () => db.tables.email_log.length;
  let avant = alertes();
  panne.tables.add("admin_connections");
  await connexions.recordConnection(appareil, { step: "code", result: "ok", email: ADMIN.email });
  panne.tables.clear();
  assert.ok(alertes() > avant, "aucune alerte");
  assert.equal(db.tables.admin_connections.at(-1)?.new_device, true);
  // Appareil deja vu : toujours aucune alerte.
  avant = alertes();
  await connexions.recordConnection(appareil, { step: "code", result: "ok", email: ADMIN.email });
  assert.equal(alertes(), avant);
  // SQL 45 pas lance : pas d'alerte a chaque connexion.
  db.missing.add("admin_connections");
  await connexions.recordConnection(appareil, { step: "code", result: "ok", email: ADMIN.email });
  db.missing.clear();
  assert.equal(alertes(), avant);
});

await test("I203 : les listes de connexions disent si elles ont ete lues", async () => {
  const { lireJournalConnexions } = await import("../lib/admin/auth-log");
  panne.tables.add("admin_connections");
  panne.tables.add("admin_auth_log");
  assert.deepEqual([(await connexions.lireAlertesConnexion()).lu, (await lireJournalConnexions()).lu], [false, false]);
  panne.tables.clear();
  assert.deepEqual([(await connexions.lireAlertesConnexion()).lu, (await lireJournalConnexions()).lu], [true, true]);
});

await test("I212 : la garde des ventes ne depend pas des majuscules, et garde sa propre liste", async () => {
  const avec = async (email: string) => {
    session.user = { id: ADMIN.id, email };
    session.aal = "aal2";
    return (await ventes.requireSalesAdmin()).ok;
  };
  assert.equal(await avec(ADMIN.email.toUpperCase()), true);
  assert.equal(await avec("exemple312@domaine-test.lu"), false);
  as("admin");
});

await test("D21 : le secret de purge ne part que vers le vrai site ou ce Mac", async () => {
  const { adresseDePurge } = await import("./security/adresse-purge.mjs");
  assert.equal(adresseDePurge("https://mapaproperty.lu/"), "https://mapaproperty.lu");
  assert.equal(adresseDePurge("http://localhost:3000"), "http://localhost:3000");
  for (const u of ["http://mapaproperty.lu", "https://mapaproperty.lu.exemple.test", "https://exemple.test", "https://x@exemple.test", "https://mapaproperty.lu@exemple.test", "https://beta.mapaproperty.lu", "ftp://localhost", "mapaproperty.lu", ""]) assert.equal(adresseDePurge(u), null, u);
  const s = lire("scripts/purge-offmarket-isr.mjs");
  assert.match(s, /adresseDePurge\(/);
  assert.doesNotMatch(s, /beta\./);
});

await test("D23, D24, D31 : scripts d'un seul usage retires, message court en cas d'echec", () => {
  for (const f of ["clear-contacts-from-descriptions", "migrate-videos-supabase-to-r2"]) {
    const s = lire(`scripts/${f}.mjs`);
    assert.match(s, /^process\.exit\(1\);$/m, f);
    assert.doesNotMatch(s, /dotenv|createClient|SERVICE_ROLE/, f);
  }
  assert.doesNotMatch(lire("scripts/seed-cms.ts"), /console\.error\([^)]*, e\)/);
});

await test("E34, F39, I41 : image a lien court jamais gardee en cache, envoi limite a la vraie limite", async () => {
  const { isOptimizedImageSrc } = await import("../lib/image-hosts");
  const base = "https://dutfkblygfvhhwpzxmfz.supabase.co/storage/v1/object";
  assert.equal(isOptimizedImageSrc(`${base}/public/property-images/a.webp`), true);
  assert.equal(isOptimizedImageSrc(`${base}/sign/documents/a.webp?token=x`), false);
  const { default: config } = await import("../next.config");
  assert.equal((config.experimental?.serverActions as { bodySizeLimit?: string }).bodySizeLimit, "4.5mb");
});

await test("IA10 : un controle de fuite qui echoue n'est plus annonce comme fait", () => {
  const s = lire("app/admin/pilotage-actions.ts");
  assert.doesNotMatch(s, /lancerControleFuite\([^;]*\.catch\(\(\) => undefined\)/);
  assert.match(s, /detail: "failed"/);
});

await test("IA89, IA99 : page Securite, panne dite et detail lisible dans les trois langues", async () => {
  const s = lire("app/admin/securite/page.tsx");
  assert.match(s, /error: facteursIllisibles/);
  assert.match(s, /fuite_d_/);
  assert.doesNotMatch(s, /<dt>\{k\}<\/dt>/);
  // Chaque precision ecrite par le controle de fuite a son texte.
  const cles = new Set<string>(["objets"]);
  for (const m of lire("lib/security/controle-fuite.ts").matchAll(/detail: \{([^{}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const k = part.trim().match(/^([a-z_]+)(?::|$)/)?.[1];
      if (k) cles.add(k);
    }
  }
  assert.ok(cles.size >= 20, String(cles.size));
  for (const l of ["fr", "en", "de"]) {
    const t = (JSON.parse(lire(`messages/${l}.json`)) as Record<string, Record<string, string>>).admin_security;
    for (const k of [...cles].map((c) => `fuite_d_${c}`).concat("fuite_oui", "fuite_non")) assert.ok(t[k]?.length > 1, `${l} ${k}`);
  }
});

await test("IA101 : dans un article, un lien vers une page du site s'ouvre dans la meme fenetre", async () => {
  const { sanitizeArticleHtml } = await import("../lib/security/sanitize");
  for (const h of ["/fr/contact", "https://mapaproperty.lu/fr/contact", "#suite", "tel:+352000000"]) assert.doesNotMatch(sanitizeArticleHtml(`<a href="${h}" target="_blank">x</a>`), /target=/, h);
  const ext = sanitizeArticleHtml('<a href="https://exemple.test/" target="_blank">x</a>');
  assert.match(ext, /target="_blank"/);
  assert.match(ext, /noopener noreferrer/);
  assert.match(sanitizeArticleHtml('<a href="https://mapaproperty.lu.exemple.test/">x</a>'), /noopener/);
});

console.log(`\n${reussis} reussis, ${rates} echoues`);
process.exit(rates ? 1 : 0);
