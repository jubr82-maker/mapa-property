// Audit du 28 dec. 2026, lot 5 : couche d'envoi (lib/email/smtp.ts) et e-mails
// qui suivent une demande (lead-emails.ts, estimation-emails.ts).
//  - G6 : sans lien de desinscription, un e-mail de prospection ne part pas ;
//    un e-mail de service part, l'absence est notee et l'agence prevenue ;
//  - G13 : une campagne ne bloque jamais les demandes ni les alertes ;
//  - G14 : une preversion ne dit jamais « envoye » ;
//  - G29 : second essai seulement s'il est utile et sans risque de double ;
//  - G34 : le lien d'acces a l'espace vendeur n'est pas copie ;
//  - lot 4 : une base ou une messagerie muette ne bloque pas l'envoi ;
//  - G8, G9, F4, A39, G30 : objets et textes des e-mails d'une demande.
// Fausse base en memoire, faux envoi SMTP, personnes inventees, aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-5-envoi.mts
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

type Message = { to: string | string[]; subject: string; text: string; html?: string; headers?: Record<string, string> };
const db = installFakeSupabase({});
db.unique.email_preferences = "email";
const partis: Message[] = [];
let essais = 0;
let reglages: Record<string, unknown> = {};
let smtp: () => void = muet;
(createRequire(import.meta.url)("nodemailer") as { createTransport: (o: Record<string, unknown>) => unknown }).createTransport = (o) => {
  reglages = o;
  return {
    sendMail: async (m: Message) => {
      essais++;
      smtp();
      partis.push(m);
    },
  };
};
const base = globalThis.fetch;
let muette: string | null = null;
globalThis.fetch = (async (u: string | URL | Request, i?: RequestInit) => {
  // Table muette : aucune reponse, jusqu'a l'abandon demande par l'appelant.
  if (muette && String(u instanceof Request ? u.url : u).includes(`/${muette}`)) return new Promise((_, refuser) => i?.signal?.addEventListener("abort", () => refuser(new Error("abandon")), { once: true }));
  return base(u, i);
}) as typeof fetch;

const { sendMail, EXTERNAL_EMAIL_KINDS } = await import("../lib/email/smtp");
const { resetRateLimitMemory } = await import("../lib/rate-limit");
const { detectEmailOutage } = await import("../lib/email/outage");
type Args = Parameters<typeof sendMail>[0];

const depart = () => {
  partis.length = 0;
  essais = 0;
  smtp = muet;
  muette = null;
  db.missing.clear();
  db.tables.email_preferences = [];
  db.tables.email_log = [];
  delete process.env.VERCEL_ENV;
  process.env.EMAIL_RATE_LIMIT_PER_HOUR = "500";
  resetRateLimitMemory();
};
let n = 0;
const mail = (x: Partial<Args> = {}): Args => ({ to: `exemple${++n}@domaine-test.lu`, subject: "Objet fictif", text: "Texte fictif", kind: "lead_client", locale: "fr", ...x });
const panneSmtp = (e: Record<string, unknown>) => () => {
  throw Object.assign(new Error("panne simulee"), e);
};

await test("G6 : lien impossible, la prospection ne part pas", async () => {
  depart();
  db.missing.add("email_preferences");
  const r = await sendMail(mail({ kind: "estimation_refinement" }));
  assert.equal(r.ok, false);
  assert.equal(r.error, "no_preferences_link");
  assert.equal(partis.filter((m) => m.subject === "Objet fictif").length, 0);
  const note = db.tables.email_log.find((l) => l.kind === "estimation_refinement");
  assert.deepEqual([note?.success, note?.failure_reason], [false, "no_preferences_link"]);
});
await test("I179 : une relance de vendeur a son propre type, avec toutes les protections de la prospection", async () => {
  const kind = "relance_vendeur" as Args["kind"];
  depart();
  db.missing.add("email_preferences");
  const r = await sendMail(mail({ kind }));
  assert.deepEqual([r.ok, r.error], [false, "no_preferences_link"]);
  assert.equal(partis.filter((m) => m.subject === "Objet fictif").length, 0);
  depart();
  assert.equal((await sendMail(mail({ kind, corpsClient: "Texte fictif" }))).ok, true);
  assert.ok(partis[0].headers?.["List-Unsubscribe"], "lien de desinscription");
  assert.ok(!/suite à votre demande/i.test(partis[0].text), "jamais « suite a votre demande »");
  assert.equal(db.tables.email_log[0]?.kind, kind);
  depart();
  process.env.EMAIL_RATE_LIMIT_PER_HOUR = "10";
  let bons = 0;
  for (let i = 0; i < 12; i++) if ((await sendMail(mail({ kind }))).ok) bons++;
  assert.equal(bons, 5, "moitie de la limite, comme toute prospection");
  const { readFileSync } = createRequire(import.meta.url)("node:fs") as typeof import("node:fs");
  for (const f of ["vendeurs", "vendeurs-crm"]) assert.match(readFileSync(`${import.meta.dirname}/../lib/crm/${f}.ts`, "utf8"), /kind: "relance_vendeur"/, f);
});
await test("G6 : lien impossible, l'e-mail de service part, l'absence est notee, l'agence est prevenue une seule fois", async () => {
  depart();
  db.missing.add("email_preferences");
  for (let i = 0; i < 3; i++) assert.equal((await sendMail(mail())).ok, true);
  assert.equal(partis.filter((m) => m.subject === "Objet fictif").length, 3);
  const notes = db.tables.email_log.filter((l) => l.kind === "lead_client");
  assert.ok(notes.length === 3 && notes.every((l) => l.success === true && l.failure_reason === "no_preferences_link"), JSON.stringify(notes));
  const alertes = partis.filter((m) => m.subject !== "Objet fictif");
  assert.equal(alertes.length, 1);
  assert.match(alertes[0].subject, /désinscription/);
  assert.ok(!alertes[0].text.includes("domaine-test.lu"), "aucune adresse de client");
});
await test("G13 : une campagne laisse la place aux demandes, et les demandes aux alertes", async () => {
  depart();
  process.env.EMAIL_RATE_LIMIT_PER_HOUR = "10";
  const envoyer = async (kind: Args["kind"], fois: number) => {
    let bons = 0;
    for (let i = 0; i < fois; i++) if ((await sendMail(mail({ kind, html: "<p>x</p>" }))).ok) bons++;
    return bons;
  };
  assert.equal(await envoyer("campagne_client", 12), 5);
  assert.equal(await envoyer("lead_client", 12), 3);
  assert.equal(await envoyer("lead_internal", 12), 2);
  assert.equal(await envoyer("security_alert", 3), 3);
});
await test("G13 : le compteur de la base, commun a tous les serveurs, est respecte", async () => {
  depart();
  const cles: string[] = [];
  db.rpc.rate_limit_hit = (a) => {
    cles.push(String(a.p_key));
    return [{ allowed: false, remaining: 0, reset_in_ms: 1000 }];
  };
  const r = await sendMail(mail({ kind: "campagne_client", html: "<p>x</p>" }));
  const service = await sendMail(mail());
  delete db.rpc.rate_limit_hit;
  assert.equal(r.error, "rate_limit_exceeded");
  assert.equal(service.ok, false);
  assert.equal(partis.length, 0);
  assert.ok(cles.length > 0 && cles.every((c) => !c.includes("@")), "aucune adresse dans la cle");
});
await test("F15 : une meme adresse ne recoit pas des dizaines d'accuses, sans faire croire a une panne", async () => {
  depart();
  let bons = 0;
  for (let i = 0; i < 12; i++) if ((await sendMail(mail({ to: "exemple157@domaine-test.lu" }))).ok) bons++;
  assert.ok(bons >= 3 && bons <= 8, String(bons));
  assert.equal((await sendMail(mail())).ok, true, "les autres recoivent toujours le leur");
  const lignes = db.tables.email_log.slice(0, -1).map((l) => ({ created_at: String(l.created_at), success: l.success === true, failure_reason: l.failure_reason as string | null }));
  assert.equal(detectEmailOutage(lignes).active, false);
});
await test("G14 : preversion, un e-mail client non envoye est un echec clair et ecrit au journal", async () => {
  depart();
  process.env.VERCEL_ENV = "preview";
  const r = await sendMail(mail());
  assert.deepEqual([r.ok, r.error], [false, "preview"]);
  assert.equal(partis.length, 0);
  assert.equal(db.tables.email_log[0]?.failure_reason, "preview");
});
await test("G29 : refus definitif, un seul essai ; refus passager, un second", async () => {
  for (const [e, attendu] of [[{ code: "EAUTH", responseCode: 535 }, 1], [{ code: "EENVELOPE", responseCode: 550 }, 1], [{ code: "EENVELOPE", responseCode: 450 }, 2], [{ code: "ESOCKET", syscall: "connect" }, 2]] as const) {
    depart();
    smtp = panneSmtp(e);
    assert.equal((await sendMail(mail())).ok, false);
    assert.equal(essais, attendu, JSON.stringify(e));
  }
});
await test("G29 : reponse perdue, jamais de double pour un client ; une alerte interne est retentee", async () => {
  depart();
  smtp = panneSmtp({ code: "ETIMEDOUT" });
  const r = await sendMail(mail());
  assert.deepEqual([r.incertain, essais], [true, 1]);
  depart();
  smtp = panneSmtp({ code: "ETIMEDOUT" });
  await sendMail(mail({ kind: "security_alert" }));
  assert.equal(essais, 2);
});
await test("G34 : l'e-mail du lien d'acces vendeur n'est pas copie dans les elements envoyes", async () => {
  depart();
  let copies = 0;
  const env = { OUTLOOK_COPIE_ENVOYES_ACTIF: "1", IONOS_IMAP_HOST: "imap.fictif.invalid", IONOS_IMAP_USER: "fictif", IONOS_IMAP_PASSWORD: "fictif" };
  const creerClient = () => ({ connect: async () => {}, list: async () => [{ path: "Sent", name: "Sent", specialUse: "\\Sent" }], append: async () => ++copies, logout: async () => {}, close: muet });
  await sendMail(mail({ kind: "espace_vendeur" }), { env, creerClient });
  assert.equal(copies, 0);
  await sendMail(mail(), { env, creerClient });
  assert.equal(copies, 1, "temoin : un autre e-mail est copie");
});
await test("Lot 4 : messagerie et journal muets, l'envoi repond quand meme", async () => {
  depart();
  for (const k of ["connectionTimeout", "greetingTimeout", "socketTimeout"]) assert.ok(Number(reglages[k]) > 0 && Number(reglages[k]) <= 20_000, k);
  muette = "email_log";
  const debut = Date.now();
  const r = await Promise.race([sendMail(mail()), new Promise<null>((f) => setTimeout(() => f(null), 6000))]);
  assert.ok(r?.ok, "aucune reponse apres 6 secondes");
  assert.ok(Date.now() - debut < 6000);
});

// ------------------------------------------------- e-mails d'une demande
const { mailClientLead, sendLeadEmails } = await import("../lib/email/lead-emails");
const { sendEstimationEmails } = await import("../lib/email/estimation-emails");
const LIBRE = "texte libre http://exemple.invalid";

await test("G9, F4 : le texte du visiteur n'est jamais recopie dans l'accuse, trois langues", () => {
  for (const locale of ["fr", "en", "de"] as const) {
    const m = mailClientLead({ contactEmail: "exemple@domaine-test.lu", subject: LIBRE, locale });
    const tout = `${m.subject}\n${m.text}\n${m.corpsClient}`;
    assert.ok(!/texte libre|exemple\.invalid/.test(tout), locale);
    assert.match(tout, { fr: /votre demande/i, en: /your request/i, de: /Ihre Anfrage/ }[locale], locale);
  }
});
await test("F4 : les objets ecrits par le site sont traduits", () => {
  // Objets et types tels que les routes de app/api les ecrivent.
  const cas: [string | undefined, string, RegExp][] = [
    ["estimation", "general_contact", /Valuation/],
    ["Liste d'attente, nouvelle inscription", "waitlist", /Waiting list/],
    ["Inscription ARCOVA", "arcova_waitlist", /ARCOVA project/],
    ["NDA, Villa fictive", "offmarket_request", /Off-market property/],
    [undefined, "mandate_exclusive", /Sale mandate/],
  ];
  for (const [subject, type, attendu] of cas) {
    const [fr, en, de] = (["fr", "en", "de"] as const).map((locale) => String(mailClientLead({ contactEmail: "exemple@domaine-test.lu", subject, type, locale } as Parameters<typeof mailClientLead>[0]).corpsClient));
    assert.match(en, attendu);
    assert.ok(fr !== en && en !== de, type);
    assert.ok(!/liste d'attente|inscription/i.test(en + de), type);
  }
  const bien = (subject: string, type: string) => String(mailClientLead({ contactEmail: "exemple@domaine-test.lu", subject, type, locale: "fr" }).corpsClient);
  assert.match(bien("NDA, Villa fictive", "offmarket_request"), /Villa fictive/, "titre lu dans la base par la route");
  assert.ok(!bien("NDA, Villa fictive", "general_contact").includes("Villa"), "jamais pour un type qu'un visiteur peut choisir");
  assert.ok(!bien("NDA, voir http://exemple.invalid", "offmarket_request").includes("exemple"));
});
await test("G30 : accuse sans ligne coupee, lien du site dans la bonne langue, guillemets justes", () => {
  for (const locale of ["fr", "en", "de"] as const) {
    const corps = String(mailClientLead({ contactEmail: "exemple@domaine-test.lu", subject: "estimation", locale }).corpsClient);
    for (const p of corps.split("\n\n")) for (const ligne of p.split("\n").slice(0, -1)) assert.match(ligne, /[.:!?]$|^\S+$/, `${locale} : ligne coupee « ${ligne} »`);
    for (const lien of corps.match(/https:\/\/mapaproperty\.lu\S*/g) ?? []) assert.match(lien, new RegExp(`^https://mapaproperty\\.lu/${locale}(/|$|\\W)`), lien);
    assert.ok(!/„[^“]*"/.test(corps), locale);
  }
});
await test("G8, A39 : objet interne sans nom, sans texte libre, sans titre de bien", async () => {
  depart();
  await sendLeadEmails({ contactEmail: "exemple@domaine-test.lu", firstName: "Prenomfictif", lastName: "Nomfictif", message: "Message fictif", subject: LIBRE, type: "general_contact", source: "contact", locale: "fr" });
  const interne = partis.find((m) => /Nouveau lead/.test(m.subject))!;
  assert.ok(interne, "e-mail interne parti");
  assert.ok(!/Prenomfictif|Nomfictif|texte libre|exemple\.invalid/.test(interne.subject), interne.subject);
  assert.match(interne.text, /Nomfictif/);
});
await test("Lot 4 : les deux envois d'une demande rendent leur resultat", async () => {
  depart();
  const l = (await sendLeadEmails({ contactEmail: "exemple@domaine-test.lu", firstName: "A", message: "x", type: "general_contact", source: "contact", locale: "fr" })) as unknown as { interne: { ok: boolean }; client: { ok: boolean } | null };
  assert.deepEqual([l?.interne?.ok, l?.client?.ok], [true, true]);
  assert.equal(typeof sendEstimationEmails, "function");
  assert.ok(EXTERNAL_EMAIL_KINDS.includes("estimation_client"));
});
// G21 : liste unique. Un type ou un fichier qui envoie sans etre range ici arrete le controle.
const REFUS_VERIFIE: Record<string, string> = {
  // Prospection : fichier -> essai qui envoie vraiment a une personne desinscrite et exige 0 message.
  "lib/email/campagnes.ts": "scripts/test-audit-5-campagnes.mts",
  "app/admin/estimations/actions.ts": "scripts/test-audit-5-refus.mts",
  "lib/crm/vendeurs.ts": "scripts/test-vendeurs.mts",
  "lib/crm/vendeurs-crm.ts": "scripts/test-vendeurs.mts",
};
const SERVICE_OU_INTERNE = [
  "app/admin/email-actions.ts", "app/admin/estimations/avis-actions.ts", "app/api/estimate/route.ts", "lib/forms/alerte-panne.ts", "lib/forms/estimation-secours.ts", "lib/security/alertes-suivi.ts", "lib/claude/deadlines-store.ts", "lib/claude/overuse-alert.ts", "lib/conformite/mail.ts", "lib/crm/pack.ts",
  "lib/email/estimation-emails.ts", "lib/email/lead-emails.ts", "lib/email/refus.ts", "app/admin/estimations/visite-actions.ts", "lib/pilotage/alerts.ts",
  "lib/pilotage/controle-run.ts", "lib/pilotage/weekly-summary.ts", "lib/security/rapport-quotidien.ts", "lib/backup/report-step.ts", "lib/vendeur/espace.ts", "lib/vendeur/gestion.ts",
];
await test("G21 : chaque type d'e-mail et chaque fichier qui envoie est range, prospection comprise", () => {
  const { readdirSync, readFileSync, existsSync } = createRequire(import.meta.url)("node:fs") as typeof import("node:fs");
  const racine = `${import.meta.dirname}/..`;
  const code = ["app", "lib"].flatMap((d) => (readdirSync(`${racine}/${d}`, { recursive: true }) as string[]).filter((f) => /\.tsx?$/.test(f)).map((f) => `${d}/${f}`));
  const envoient = code.filter((f) => f !== "lib/email/smtp.ts" && /\bsendMail\b/.test(readFileSync(`${racine}/${f}`, "utf8").replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ""))).sort();
  const ranges = [...Object.keys(REFUS_VERIFIE), ...SERVICE_OU_INTERNE];
  assert.deepEqual({ a_ranger: envoient.filter((f) => !ranges.includes(f)), disparus: ranges.filter((f) => !envoient.includes(f)) }, { a_ranger: [], disparus: [] });
  for (const [f, essai] of Object.entries(REFUS_VERIFIE)) {
    assert.ok(existsSync(`${racine}/${essai}`), essai);
    assert.match(readFileSync(`${racine}/${f}`, "utf8"), /aRefuse\(/, `${f} relit le refus avant d'envoyer`);
  }
});
await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
