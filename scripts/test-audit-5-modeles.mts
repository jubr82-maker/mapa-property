// Audit du 28 dec. 2026, lot 5 : modeles d'e-mails.
//  - G27, I183 : l'annee des voeux suit la date, texte et bandeau ;
//  - I186 : le public d'un modele est ecrit, jamais deduit d'une phrase ;
//  - G40 : une relance ne dit pas « suite a votre demande », mais garde son lien ;
//  - G31 : le mail de test est ecrit avec ses accents.
// Fausse base en memoire, faux envoi SMTP, personnes inventees, aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-5-modeles.mts
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { strict as assert } from "node:assert";
import { createRequire } from "node:module";

const vraiLog = console.log;
const muet = () => {};
Object.assign(console, { log: muet, info: muet, warn: muet, error: muet });
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    vraiLog(`PASS ${nom}`);
  } catch (e) {
    ko++;
    vraiLog(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};

for (const k of ["NEXT_PUBLIC_SITE_URL", "VERCEL_ENV", "OUTLOOK_COPIE_ENVOYES_ACTIF"]) delete process.env[k];
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif", EMAIL_RATE_LIMIT_PER_HOUR: "500" });
const db = installFakeSupabase({ email_preferences: [], email_log: [] });
const partis: { subject: string; text: string; headers?: Record<string, string> }[] = [];
(createRequire(import.meta.url)("nodemailer") as { createTransport: (o: unknown) => unknown }).createTransport = () => ({ sendMail: async (m: (typeof partis)[number]) => void partis.push(m) });

const M = await import("../lib/email/modeles-clients");
const { sendMail } = await import("../lib/email/smtp");
const { sendTestEmailAction } = await import("../app/admin/email-actions");

const LE = (iso: string) => new Date(iso);
await test("G27 : voeux de fin d'annee pour l'annee qui vient, de debut d'annee pour l'annee en cours", () => {
  for (const [jour, annee] of [["2026-12-28T10:00:00Z", "2027"], ["2027-01-05T10:00:00Z", "2027"], ["2027-12-20T10:00:00Z", "2028"], ["2028-01-02T10:00:00Z", "2028"], ["2027-12-31T23:30:00Z", "2028"]] as const) assert.equal(M.anneeDesVoeux(LE(jour)), annee, jour);
});
await test("G27 : aucun modele, aucune langue, ne garde l'ancienne annee un an plus tard", () => {
  const plusTard = LE("2027-12-20T10:00:00Z");
  let vus = 0;
  for (const id of M.MODELES_EMAIL) for (const l of M.LANGUES_EMAIL) {
    for (const v of M.VERSIONS_EMAIL) assert.ok(!JSON.stringify(M.texteValide(id, l, v, plusTard)).includes("2027"), `${id} ${l} ${v}`);
    const alt = M.avecAnnee(id, M.modele(id)!.bandeau_alt?.[l] ?? "", plusTard);
    assert.ok(!alt.includes("2027"), `${id} ${l} bandeau`);
    if ((JSON.stringify(M.texteValide(id, l, "general", plusTard)) + alt).includes("2028")) vus++;
  }
  assert.ok(vus >= 4, "temoin : l'annee est bien ecrite dans au moins un modele, dans les quatre langues");
});
await test("I186 : changer la phrase affichee ne change pas qui recoit le modele", () => {
  const attendu = Object.fromEntries(M.TEXTES_EMAIL.modeles.map((m) => [m.id, M.publicDu(m)]));
  for (const m of M.TEXTES_EMAIL.modeles) for (const phrase of ["", "Clients", "Contacts ayant accepté les envois"]) assert.equal(M.publicDu({ ...m, public: phrase }), attendu[m.id], m.id);
  assert.equal(attendu["suivi-demande"], "demande");
  assert.equal(attendu["recherche-achat"], "accord");
  assert.equal(attendu["avis-google"], "client_ou_accord");
  assert.equal(M.publicDu({ ...M.TEXTES_EMAIL.modeles[0], id: "nouveau", bandeau_gif: null, public: "Clients" }), "accord", "modele nouveau : accord exige");
});
await test("G40 : la relance garde le lien de desinscription, sans dire « suite a votre demande »", async () => {
  for (const locale of ["fr", "en", "de"]) {
    partis.length = 0;
    assert.ok((await sendMail({ to: `exemple-${locale}@domaine-test.lu`, subject: "Objet fictif", text: "Texte fictif", kind: "estimation_refinement", locale })).ok);
    assert.match(partis[0].text, /\/preferences-email\//, locale);
    assert.ok(partis[0].headers?.["List-Unsubscribe"], locale);
    assert.ok(!/votre demande|your request|Ihre[rn]? Anfrage/i.test(partis[0].text), locale);
  }
  partis.length = 0;
  await sendMail({ to: "exemple2@domaine-test.lu", subject: "Objet fictif", text: "Texte fictif", kind: "lead_client", locale: "fr" });
  assert.match(partis[0].text, /demande/, "temoin : la reponse a une demande garde la phrase");
});
await test("G31 : mail de test avec ses accents", async () => {
  as("admin");
  partis.length = 0;
  assert.ok((await sendTestEmailAction()).ok);
  assert.match(partis[0].text, /envoyé depuis/);
  assert.match(partis[0].text, /arrivé/);
});
await test("G41 : relance d'un vendeur, avec ou sans commune connue, dans les trois langues", async () => {
  const { texteRelance, defautRelance, PALIERS } = await import("../lib/crm/vendeurs");
  for (const palier of PALIERS) for (const l of ["fr", "en", "de"] as const) {
    const avec = await texteRelance(palier, l, "Mamer");
    const sans = await texteRelance(palier, l, null);
    assert.match(avec.corps, /\sMamer\b/, `${palier} ${l} : ${avec.corps}`);
    for (const t of [avec, sans]) assert.equal(defautRelance(t.objet, t.corps), null, `${palier} ${l} mal formee : ${t.corps}`);
    assert.doesNotMatch(sans.corps, /à votre commune|aucune? sur| {2}| \./, `${palier} ${l} : ${sans.corps}`);
    if (l === "fr") assert.match(sans.corps, /votre bien( sur|\.)/, palier);
  }
});
await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
