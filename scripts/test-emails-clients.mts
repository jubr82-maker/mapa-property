// Etape 11 (dec. 2026) : modele unique des e-mails clients.
// Chaque e-mail destine a un client (envoye au client ou prepare pour Julien
// qui le transfere) passe par lib/email/layout.ts (emailClient) : fond blanc,
// texte noir 15 px, « Bonjour, », formule de fin, signature complete de
// Julien en FR, EN, DE, version texte equivalente, aucun tiret long ou moyen.
// Aucun reseau, aucun SMTP : on appelle les fonctions qui construisent les
// e-mails (et withLayout, avec une fausse base en memoire pour le lien de
// preferences). Donnees inventees seulement.
// Lancement : node --import tsx scripts/test-emails-clients.mts
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message : e}`);
  }
};

// Jamais de SMTP ni d'adresse de site reelle dans ce test.
for (const k of ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "NEXT_PUBLIC_SITE_URL"]) delete process.env[k];
const db = installFakeSupabase({ email_preferences: [], email_log: [] });
db.unique.email_preferences = "email";

const { emailClient, EMAIL_CLIENT_LOGO_URL } = await import("../lib/email/layout");
const { withLayout } = await import("../lib/email/smtp");
const { mailClientLead } = await import("../lib/email/lead-emails");
const { mailClientEstimation, mailAffinageEstimation } = await import("../lib/email/estimation-emails");
const { mailDocuments, sujetMail } = await import("../lib/conformite/mail");
const { mailPack, objetPack } = await import("../lib/crm/pack");
type Args = Awaited<ReturnType<typeof withLayout>>;

const LANGUES = ["fr", "en", "de"] as const;
type L = (typeof LANGUES)[number];
const BONJOUR: Record<L, string> = { fr: "Bonjour,", en: "Hello,", de: "Guten Tag," };
const FIN: Record<L, string> = { fr: "Bien cordialement,", en: "Kind regards,", de: "Mit freundlichen Grüßen," };
const AGENCE: Record<L, string> = { fr: ", agence immobilière de MAPA Synergy Sàrl", en: ", real estate agency of MAPA Synergy Sàrl", de: ", Immobilienagentur der MAPA Synergy Sàrl" };
const CONFIDENTIALITE: Record<L, string> = { fr: "CONFIDENTIALITÉ : courriel confidentiel, diffusion interdite.", en: "CONFIDENTIALITY: confidential e-mail, distribution prohibited.", de: "VERTRAULICHKEIT: vertrauliche E-Mail, Weitergabe untersagt." };
const TIRETS = /[\u2013\u2014]/;

const message = (l: L) => JSON.parse(lire(`messages/${l}.json`));
const icu = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const FICHIERS = ["MAPA-Questionnaire-client-C-2026-0042.pdf", "MAPA-Questionnaire-client-C-2026-0042.docx", "MAPA-Pieces-a-fournir-Acquereur.pdf", "MAPA-Notice-donnees-personnelles.pdf"];
const RANGE = { low: 612000, mid: 645000, high: 678000 };

// Tous les e-mails clients, construits par le vrai code (donnees inventees).
async function emails(): Promise<{ nom: string; lang: L; externe: boolean; mail: { subject: string; text: string; html: string; listUnsubscribe?: string } }[]> {
  const out: { nom: string; lang: L; externe: boolean; mail: { subject: string; text: string; html: string; listUnsubscribe?: string } }[] = [];
  const fini = async (a: Parameters<typeof withLayout>[0]) => {
    const r: Args = await withLayout(a);
    return { subject: r.subject, text: r.text, html: r.html ?? "", listUnsubscribe: r.listUnsubscribe };
  };
  for (const l of LANGUES) {
    out.push({ nom: "reponse demande du site", lang: l, externe: true, mail: await fini(mailClientLead({ contactEmail: `fictif.${l}@test.invalid`, subject: "estimation", locale: l })) });
    out.push({ nom: "estimation", lang: l, externe: true, mail: await fini(mailClientEstimation({ contactEmail: `fictif.${l}@test.invalid`, commune: "Bertrange", range: RANGE, locale: l })) });
    out.push({ nom: "affinage estimation", lang: l, externe: true, mail: await fini(mailAffinageEstimation({ contactEmail: `fictif.${l}@test.invalid`, locale: l })) });
    const p = mailPack(l, FICHIERS);
    out.push({ nom: "pack du contact", lang: l, externe: false, mail: await fini({ to: "J.Brebion@mapagroup.org", subject: objetPack(l, "C-2026-0042"), ...p, kind: "documents_client", locale: l }) });
    const m = message(l);
    const relance = emailClient({ lang: l, corps: icu(m.admin_affaires.relance_mail.corps, { piece: "Pièce d'identité" }) });
    out.push({ nom: "demande de precisions (relance de piece, mailto)", lang: l, externe: false, mail: { subject: icu(m.admin_affaires.relance_mail.sujet, { affaire: "A-2026-0007" }), ...relance } });
    const bien = emailClient({ lang: l, corps: icu(m.admin_contacts.mail_bien_corps, { titre: "Maison fictive", ref: "MP-0000" }) });
    out.push({ nom: "proposition d'un bien (mailto)", lang: l, externe: false, mail: { subject: icu(m.admin_contacts.mail_bien_sujet, { ref: "MP-0000" }), ...bien } });
  }
  const d = mailDocuments({ typeAffaire: "vente", role: "acquereur", dateSignature: "2027-01-20", fichiers: FICHIERS });
  out.push({ nom: "envoi de documents", lang: "fr", externe: false, mail: await fini({ to: "J.Brebion@mapagroup.org", subject: sujetMail("vente", "acquereur", "Bertrange"), ...d, kind: "documents_client", locale: "fr" }) });
  return out;
}
const TOUS = await emails();

// HTML -> texte : listes numerotees, retours a la ligne, entites.
function versTexte(html: string): string {
  return html
    .replace(/<head>[\s\S]*?<\/head>/, "")
    .replace(/<ol([^>]*)>([\s\S]*?)<\/ol>/g, (_, attrs: string, items: string) => {
      let n = Number(/start="(\d+)"/.exec(attrs)?.[1] ?? 1);
      return "\n" + items.replace(/<li[^>]*>([\s\S]*?)<\/li>/g, (_m, x) => `${n++}. ${x}\n`);
    })
    .replace(/<br\s*\/?>|<\/p>|<\/tr>|<\/li>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}
const plat = (s: string) => s.replace(/\s+/g, " ").trim();

await test(`inventaire : ${TOUS.length} e-mails clients construits (FR, EN, DE)`, () => {
  assert.equal(TOUS.length, 19);
  for (const l of LANGUES) assert.ok(TOUS.filter((e) => e.lang === l).length >= 6);
});

await test("signature complete, texte et HTML, dans chaque e-mail et chaque langue", () => {
  for (const { nom, lang, mail } of TOUS) {
    const ctx = `${nom} (${lang})`;
    for (const ligne of ["Julien Brebion", "Real Estate Director & Exclusive Sourcing Specialist", "T +352 691 620 127", "E j.brebion@mapagroup.org", "W https://mapaproperty.lu", `MAPA Property${AGENCE[lang]}`, "LBR B241974", "LU 31988923", CONFIDENTIALITE[lang]]) {
      assert.ok(mail.text.includes(ligne), `${ctx} texte : ${ligne}`);
      assert.ok(plat(versTexte(mail.html)).includes(ligne), `${ctx} HTML : ${ligne}`);
    }
    const h = mail.html;
    assert.ok(new RegExp(`<img src="${EMAIL_CLIENT_LOGO_URL.replace(/[.]/g, "\\.")}" width="175" alt="MAPA Property"`).test(h), `${ctx} logo`);
    assert.ok(EMAIL_CLIENT_LOGO_URL === "https://mapaproperty.lu/logo_mapa_nuit.png", "logo dore, adresse absolue, repli mapaproperty.lu");
    assert.ok(/font-size:18px;line-height:1\.3;font-weight:bold;color:#20221B">Julien Brebion</.test(h), `${ctx} nom`);
    assert.ok(h.includes("color:#6B6B64;padding:2px 0 10px 0\">Real Estate Director &amp; Exclusive Sourcing Specialist<"), `${ctx} titre`);
    for (const x of ["T", "E", "W"]) assert.ok(h.includes(`<span style="color:#CDA77B;font-weight:bold">${x}</span>`), `${ctx} lettre ${x}`);
    assert.ok(h.includes('href="tel:+352691620127" style="color:#000000') && h.includes('href="mailto:j.brebion@mapagroup.org" style="color:#000000') && h.includes('href="https://mapaproperty.lu" style="color:#000000'), `${ctx} liens`);
    assert.ok(h.includes("border-top:1px solid #E3E1DA"), `${ctx} filet`);
    assert.ok(h.includes(`<strong style="color:#CDA77B">MAPA Property</strong>${AGENCE[lang].replace("&", "&amp;")}`), `${ctx} ligne MAPA Property`);
    assert.ok(/font-size:12px;line-height:1\.5;color:#99958B;padding-top:2px">Luxemb(ourg|urg) · /.test(h), `${ctx} ligne legale`);
    assert.ok(h.includes(`font-weight:bold;font-style:italic;color:#000000;padding-top:8px">${CONFIDENTIALITE[lang]}`), `${ctx} confidentialite`);
    assert.ok(!/mapaproperty\.com/i.test(h + mail.text), `${ctx} jamais .com`);
  }
});

await test("« Bonjour, » au debut et formule de fin selon la langue", () => {
  for (const { nom, lang, mail } of TOUS) {
    assert.ok(mail.text.startsWith(`${BONJOUR[lang]}\n\n`), `${nom} (${lang}) debut`);
    assert.ok(mail.text.includes(`\n\n${FIN[lang]}\n\nJulien Brebion\n`), `${nom} (${lang}) fin`);
    assert.equal(mail.text.split(BONJOUR[lang]).length - 1, 1, `${nom} (${lang}) une seule salutation`);
    assert.equal(mail.text.split("Julien Brebion").length - 1, 1, `${nom} (${lang}) une seule signature`);
    assert.ok(mail.html.includes(`<p style="margin:0 0 16px 0">${BONJOUR[lang]}</p>`) && mail.html.includes(`<p style="margin:0 0 16px 0">${FIN[lang]}</p>`));
  }
  assert.ok(TOUS.every((e) => e.lang === "fr" ? e.mail.text.startsWith("Bonjour,") : true));
});

await test("HTML : fond blanc, texte noir, police systeme sans empattement, 15 px, interligne 1,5", () => {
  for (const { nom, lang, mail } of TOUS) {
    const h = mail.html;
    assert.ok(h.includes("background:#FFFFFF;color:#000000") && h.includes("font-size:15px;line-height:1.5;color:#000000"), `${nom} (${lang})`);
    assert.ok(/font-family:-apple-system,[^;"]*sans-serif/.test(h), `${nom} police`);
    assert.ok(!/#F0E6CC|#FBF7EC|background:#000/i.test(h), `${nom} plus de fond creme ni noir`);
    assert.ok(h.includes('content="light only"') && h.startsWith("<!doctype html><html lang=\"" + lang + "\""));
  }
});

await test("pieces jointes : liste numerotee « 1. 2. 3. » (texte) et <ol> (HTML)", () => {
  const avec = TOUS.filter((e) => /pack|documents/.test(e.nom));
  assert.equal(avec.length, 4);
  for (const { nom, mail } of avec) {
    for (let i = 1; i <= 4; i++) assert.ok(mail.text.includes(`\n${i}. `), `${nom} ${i}`);
    assert.ok(/<ol type="1" style="margin:0 0 16px 0;padding-left:24px">(<li[^>]*>[^<]+<\/li>){4}<\/ol>/.test(mail.html), nom);
  }
});

await test("version texte presente et equivalente au HTML (memes mots, meme ordre)", () => {
  for (const { nom, lang, mail } of TOUS) {
    assert.ok(mail.text.length > 200, `${nom} texte`);
    const sansPrefsTexte = mail.text.split(/\n\n(?=Vous recevez|You receive|Sie erhalten)/)[0];
    const sansPrefsHtml = mail.html.replace(/<p style="margin:20px 0 0 0;[\s\S]*?<\/p>/, "");
    assert.equal(plat(versTexte(sansPrefsHtml)), plat(sansPrefsTexte), `${nom} (${lang})`);
  }
});

await test("lien de preferences : en petit gris sous la signature (e-mails externes), texte et HTML, en-tete List-Unsubscribe", () => {
  for (const { nom, lang, externe, mail } of TOUS) {
    if (externe) {
      const url = mail.listUnsubscribe ?? "";
      assert.ok(url.startsWith(`https://mapaproperty.lu/${lang}/preferences-email/`), `${nom} (${lang}) url`);
      assert.ok(mail.text.trimEnd().endsWith(url), `${nom} texte : lien a la fin`);
      const i = mail.html.indexOf(url);
      assert.ok(i > mail.html.indexOf(CONFIDENTIALITE[lang]), `${nom} HTML : sous la signature`);
      assert.ok(/<p style="margin:20px 0 0 0;font-size:12px;line-height:1\.5;color:#99958B">/.test(mail.html), `${nom} petit gris`);
    } else {
      assert.ok(!mail.text.includes("preferences-email") && !mail.html.includes("preferences-email") && !mail.listUnsubscribe, `${nom} : pas de lien (prepare pour Julien)`);
    }
  }
});

await test("aucun tiret long ou moyen dans aucun e-mail (sujet, HTML, texte)", () => {
  for (const { nom, lang, mail } of TOUS) assert.ok(!TIRETS.test(mail.subject + mail.text + mail.html), `${nom} (${lang})`);
});

await test("valeurs inserees echappees dans le HTML", () => {
  const m = emailClient({ lang: "fr", corps: `Objet « <script>alert("x")</script> » & <b>gras</b>\n1. <img src=x onerror=y>` });
  assert.ok(!/<script|<b>|<img src=x/.test(m.html));
  assert.ok(m.html.includes("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;") && m.html.includes("&amp; &lt;b&gt;"));
  const p = emailClient({ lang: "en", corps: "x", preferences: { url: 'https://mapaproperty.lu/en/preferences-email/a"b', label: "<l>", note: "<n>" } });
  assert.ok(p.html.includes('a&quot;b"') && p.html.includes("&lt;l&gt;") && !p.html.includes("<n>"));
});

await test("alertes internes inchangees : mise en page creme, sans signature ni salutation ajoutees", async () => {
  const r = await withLayout({ to: "exemple156@domaine-test.lu", subject: "Nouveau lead", text: "Nouveau lead recu via le site.", kind: "lead_internal" });
  const h = r.html ?? "";
  assert.ok(h.includes("#F0E6CC") && h.includes("logo_mapa_jour.png"));
  assert.ok(!r.text.includes("Real Estate Director") && !r.text.startsWith("Bonjour") && !h.includes("logo_mapa_nuit.png"));
});

await test("chaque chemin d'envoi client passe par le modele (sources)", () => {
  const lead = lire("lib/email/lead-emails.ts");
  assert.ok(/sendMail\(mailClientLead\(/.test(lead) && /corpsClient: corps/.test(lead) && /kind: "lead_client"/.test(lead));
  const est = lire("lib/email/estimation-emails.ts");
  assert.ok(/sendMail\(mailClientEstimation\(/.test(est) && /sendMail\(mailAffinageEstimation\(/.test(est) && (est.match(/corpsClient: corps/g) ?? []).length === 2);
  assert.ok(/\.\.\.mailDocuments\(/.test(lire("lib/conformite/mail.ts")) && /return mailDocuments\(o\)\.text/.test(lire("lib/conformite/mail.ts")));
  assert.ok(/\.\.\.mailPack\(langueMail, noms\)/.test(lire("lib/crm/pack.ts")));
  assert.ok(/const corps = emailClient\(\{ lang: langue, corps: t\("relance_mail\.corps"/.test(lire("app/admin/affaires/actions.ts")));
  assert.ok(/emailClient\(\{ lang: locale, corps: t\("mail_bien_corps"/.test(lire("app/admin/contacts/_components/FicheView.tsx")));
  const smtp = lire("lib/email/smtp.ts");
  assert.ok(/if \(args\.corpsClient !== undefined\) \{\s*const m = emailClient\(\{ lang, corps: args\.corpsClient, preferences \}\)/.test(smtp));
});

// Fichiers du code (lib/, app/), hors node_modules.
function fichiers(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(join(root, dir))) {
    const p = `${dir}/${n}`;
    if (statSync(join(root, p)).isDirectory()) out.push(...fichiers(p));
    else if (/\.(ts|tsx|mts|json)$/.test(n)) out.push(p);
  }
  return out;
}
const CODE = [...fichiers("lib"), ...fichiers("app")];

await test("plus aucune signature ecrite a la main hors du modele", () => {
  const signature = CODE.filter((f) => /Real Estate Director(?:[\s,&]|&amp;)+Exclusive Sourcing Specialist/.test(lire(f)));
  assert.deepEqual(signature, ["lib/email/layout.ts"], signature.join(", "));
  // « Real Estate Director » seul : le modele, plus des textes qui ne sont pas
  // des e-mails (titre du poste dans les donnees structurees, page Qui
  // sommes-nous, reponses de l'assistante). Toute nouvelle occurrence echoue.
  const hors = CODE.filter((f) => lire(f).includes("Real Estate Director"));
  assert.deepEqual(hors.sort(), ["app/[locale]/qui-sommes-nous/page.tsx", "lib/elena/elena-qa.json", "lib/email/layout.ts", "lib/seo.ts"].sort(), hors.join(", "));
  // Anciennes signatures ecrites a la main (ligne de signature seule dans une chaine).
  const ancienne = CODE.filter((f) => /["'`](Julien Brebion, MAPA Property|MAPA Property team|MAPA Property Team|L'équipe MAPA Property)["'`]|691 620 127 · j\.brebion/.test(lire(f)));
  assert.deepEqual(ancienne, [], ancienne.join(", "));
  for (const l of LANGUES) assert.ok(!/Julien Brebion, MAPA Property|Bien cordialement|Kind regards|Mit freundlichen/.test(JSON.stringify([message(l).admin_affaires.relance_mail, message(l).admin_contacts.mail_bien_corps])), l);
});

await test("numeros LBR et TVA : centralises dans lib/legal (une constante), le modele ne les ecrit pas", () => {
  assert.ok(!/B241974|31988923/.test(lire("lib/email/layout.ts")));
  assert.ok(/LIGNE_SIGNATURE_EMAIL/.test(lire("lib/email/layout.ts")) && /export const LIGNE_SIGNATURE_EMAIL/.test(lire("lib/legal/ligne-legale.ts")));
  const hors = CODE.filter((f) => /B241974|31988923/.test(lire(f)) && !f.startsWith("lib/legal/") && f !== "app/[locale]/mentions-acquisition/page.tsx");
  assert.deepEqual(hors, [], hors.join(", "));
});

await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

console.log(`\n${ok} OK, ${ko} echec(s)`);
if (ko) process.exitCode = 1;
