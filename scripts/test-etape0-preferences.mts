// Etape 0, phase 9 (dec. 2026) : lien de preferences dans chaque e-mail
// externe, page de preferences, mise en page creme. Faux serveur SMTP local
// qui accepte les messages, fausse base en memoire. Sans reseau exterieur.
// Lancement : node --import tsx scripts/test-etape0-preferences.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { startFakeSmtp } from "./test-helpers/fake-smtp";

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

const smtp = await startFakeSmtp("ok");
process.env.SMTP_HOST = "127.0.0.1";
process.env.SMTP_PORT = String(smtp.port);
process.env.SMTP_USER = "faux";
process.env.SMTP_PASSWORD = "faux";
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";
const db = installFakeSupabase({ email_preferences: [], email_log: [] });
db.unique.email_preferences = "email";
const { sendLeadEmails } = await import("../lib/email/lead-emails");
const { emailHtml, textToHtml, EMAIL_COLORS } = await import("../lib/email/layout");
const { isPreferenceToken, EMAIL_TOPICS } = await import("../lib/email/preferences");
const decodeQP = (s: string) => s.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

await test("accuse de reception : lien personnel de preferences (texte et HTML), jeton imprevisible", async () => {
  await sendLeadEmails({ contactEmail: "exemple160@domaine-test.lu", firstName: "Testeur", message: "Message invente", type: "general_contact", source: "contact", locale: "de" });
  const row = db.tables.email_preferences[0];
  assert.ok(row && isPreferenceToken(row.token), "jeton cree");
  assert.deepEqual(row.topics, [...EMAIL_TOPICS], "par defaut tout est coche");
  const all = smtp.messages.map(decodeQP);
  const client = all.find((m) => m.includes("exemple160@domaine-test.lu") && /^To: .*exemple160/m.test(m))!;
  assert.ok(client, "message client recu");
  const iTexte = client.search(/Content-Type: text\/plain/i);
  const iHtml = client.search(/Content-Type: text\/html/i);
  assert.ok(iTexte > 0 && iHtml > iTexte, "version texte gardee a cote du HTML");
  // Le lien est cherche dans CHAQUE version : l'une ne cache plus l'oubli de l'autre.
  const lien = `/de/preferences-email/${row.token}`;
  assert.ok(client.slice(iTexte, iHtml).includes(lien), "version texte : lien dans la langue du contact");
  assert.ok(client.slice(iHtml).includes(`href="`) && new RegExp(`href="[^"]*${lien}"`).test(client.slice(iHtml)), "version HTML : lien cliquable dans la langue du contact");
});
await test("e-mails internes (notification a Julien) : aucun lien de preferences", () => {
  const internal = smtp.messages.map(decodeQP).find((m) => !/^To: .*exemple160/m.test(m))!;
  assert.ok(internal && !internal.includes("preferences-email"));
});
await test("meme adresse : meme jeton (pas de doublon)", async () => {
  await sendLeadEmails({ contactEmail: "Exemple160@Domaine-Test.lu", firstName: "Testeur", message: "Encore", type: "general_contact", source: "contact", locale: "fr" });
  assert.equal(db.tables.email_preferences.length, 1);
});
await test("mise en page : fond creme, texte sapin, cuivre, logo, jamais de fond noir", () => {
  const html = emailHtml({ text: "Bonjour,\n\nVoir https://mapaproperty.lu/fr/contact.", lang: "fr", preferences: { url: "https://mapaproperty.lu/fr/preferences-email/x", label: "Gerer", note: "Note" } });
  assert.ok(html.includes(`background:${EMAIL_COLORS.cream}`) && EMAIL_COLORS.cream === "#F0E6CC");
  assert.ok(html.includes(`color:${EMAIL_COLORS.fir}`) && EMAIL_COLORS.fir === "#1F221A");
  assert.ok(html.includes(EMAIL_COLORS.copper) && EMAIL_COLORS.copper === "#E0AF6E");
  assert.ok(/<img src="[^"]*logo_mapa_jour\.png"/.test(html));
  assert.ok(!/background:\s*#(000|000000|1F221A|111|222)\b/i.test(html), "aucun fond sombre");
  assert.ok(html.includes('content="light only"'));
  assert.ok(textToHtml("a <b>\nc").includes("a &lt;b&gt;<br>c"));
});
await test("page de preferences : une adresse par langue, lecture et ecriture par jeton (fonctions serveur), jamais indexee ni suivie", () => {
  const page = read("app/[locale]/preferences-email/[token]/page.tsx");
  assert.ok(page.includes('rpc("email_preferences_get"') && page.includes("index: false") && page.includes('dynamic = "force-dynamic"'));
  const api = read("app/api/email-preferences/route.ts");
  assert.ok(api.includes('rpc("email_preferences_set"') && api.includes("rateLimit(") && api.includes("isPreferenceToken(body.token)"));
  assert.ok(read("components/tracking/TrackPageView.tsx").includes('pathname.includes("/preferences-email/")'));
  assert.ok(read("lib/robots-rules.ts").includes('"/*/preferences-email/"'));
  const form = read("components/email/EmailPreferencesForm.tsx");
  assert.ok(form.includes('t("keep_all")') && form.includes('t("save_topics")') && form.includes('t("unsubscribe_all")'));
  for (const l of ["fr", "en", "de"]) assert.ok(!/[–—]/.test(JSON.stringify(JSON.parse(read(`messages/${l}.json`)).email_prefs)));
});
await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));
await smtp.close();
console.log(`\n${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
