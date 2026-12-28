// Etape 11 (dec. 2026) : modele unique des e-mails clients.
// Chaque e-mail destine a un client (envoye au client ou prepare pour Julien
// qui le transfere) passe par lib/email/layout.ts (emailClient) : fond blanc,
// texte noir 15 px, « Bonjour, », formule de fin, signature complete de
// Julien en FR, EN, DE, version texte equivalente, aucun tiret long ou moyen.
// Aucun reseau, aucun SMTP : on appelle les fonctions qui construisent les
// e-mails (et withLayout, avec une fausse base en memoire pour le lien de
// preferences). Donnees inventees seulement.
// Lancement : node --import tsx scripts/test-emails-clients.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { TARIFS } from "./test-helpers/tarifs";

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
const { withLayout, entetesDesinscription } = await import("../lib/email/smtp");
const { mailClientLead } = await import("../lib/email/lead-emails");
const { mailClientEstimation, mailClientImmeuble, mailAffinageEstimation } = await import("../lib/email/estimation-emails");
const { mailDocuments, sujetMail } = await import("../lib/conformite/mail");
const { mailPack, objetPack } = await import("../lib/crm/pack");
const { messageBien } = await import("../lib/email/proposer-bien");
/** Jeton invente du contact, pour la proposition d'un bien. */
const JETON_BIEN = "JetonFictif_0123456789-abcdefghi";
type Args = Awaited<ReturnType<typeof withLayout>>;

const LANGUES = ["fr", "en", "de"] as const;
type L = (typeof LANGUES)[number];
const BONJOUR: Record<L, string> = { fr: "Bonjour,", en: "Hello,", de: "Guten Tag," };
const FIN: Record<L, string> = { fr: "Bien cordialement,", en: "Kind regards,", de: "Mit freundlichen Grüßen," };
// E-mail d'estimation (27 dec. 2026) : la ligne de fin nomme Julien Brebion et sa fonction.
const FIN_ESTIMATION: Record<L, string> = { fr: "Julien Brebion, directeur immobilier chez MAPA Property", en: "Julien Brebion, Real Estate Director at MAPA Property", de: "Julien Brebion, Immobiliendirektor bei MAPA Property" };
const finDe = (nom: string, l: L) => (nom.startsWith("estimation") ? FIN_ESTIMATION[l] : FIN[l]);
// Mentions grises (lib/email/modeles-emails.json) ; 27 dec. 2026 : plus de tiret long.
const AGENCE: Record<L, string> = { fr: "MAPA Property, agence immobilière de MAPA Synergy Sàrl", en: "MAPA Property, real estate agency of MAPA Synergy Sàrl", de: "MAPA Property, Immobilienagentur der MAPA Synergy Sàrl" };
const LEGAL: Record<L, string> = { fr: "Luxembourg · N° LBR B241974 · TVA LU 31988923", en: "Luxembourg · No. LBR B241974 · VAT LU 31988923", de: "Luxemburg · Nr. LBR B241974 · USt-IdNr. LU 31988923" };
const CONFIDENTIALITE: Record<L, string> = { fr: "Courriel confidentiel, diffusion interdite.", en: "Confidential e-mail, distribution prohibited.", de: "Vertrauliche E-Mail, Weitergabe untersagt." };
const TIRETS = /[\u2013\u2014]/;

const message = (l: L) => JSON.parse(lire(`messages/${l}.json`));
const icu = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
const FICHIERS = ["MAPA-Questionnaire-client-C-2026-0042.pdf", "MAPA-Questionnaire-client-C-2026-0042.docx", "MAPA-Pieces-a-fournir-Acquereur.pdf", "MAPA-Notice-donnees-personnelles.pdf"];

const PROPOSITION = "proposition d'un bien (mailto)";
/** Seuls e-mails sans lien : envoyes a Julien ou reponse a un dossier en cours. Tout autre e-mail doit en porter un. */
const SANS_LIEN = ["pack du contact", "demande de precisions (relance de piece, mailto)", "envoi de documents"];
const LABEL_LIEN: Record<L, string> = { fr: "Gérer mes préférences ou me désinscrire", en: "Manage my preferences or unsubscribe", de: "Einstellungen verwalten oder abmelden" };

// Tous les e-mails clients, construits par le vrai code (donnees inventees).
async function emails(): Promise<{ nom: string; lang: L; externe: boolean; mail: { subject: string; text: string; html: string; listUnsubscribe?: string; listUnsubscribeUnClic?: string } }[]> {
  const out: { nom: string; lang: L; externe: boolean; mail: { subject: string; text: string; html: string; listUnsubscribe?: string; listUnsubscribeUnClic?: string } }[] = [];
  const fini = async (a: Parameters<typeof withLayout>[0]) => {
    const r: Args = await withLayout(a);
    return { subject: r.subject, text: r.text, html: r.html ?? "", listUnsubscribe: r.listUnsubscribe, listUnsubscribeUnClic: r.listUnsubscribeUnClic };
  };
  for (const l of LANGUES) {
    out.push({ nom: "reponse demande du site", lang: l, externe: true, mail: await fini(mailClientLead({ contactEmail: `fictif.${l}@test.invalid`, subject: "estimation", locale: l })) });
    out.push({ nom: "estimation", lang: l, externe: true, mail: await fini(mailClientEstimation({ contactEmail: `fictif.${l}@test.invalid`, langue: l, repere: Buffer.from("%PDF fictif") })) });
    for (const parcours of ["vente", "convenance"] as const) out.push({ nom: `estimation immeuble ${parcours}`, lang: l, externe: true, mail: await fini(mailClientImmeuble({ contactEmail: `fictif.${l}@test.invalid`, langue: l, parcours })) });
    out.push({ nom: "affinage estimation", lang: l, externe: true, mail: await fini(mailAffinageEstimation({ contactEmail: `fictif.${l}@test.invalid`, locale: l, tarifs: TARIFS })!) });
    const p = mailPack(l, FICHIERS);
    out.push({ nom: "pack du contact", lang: l, externe: false, mail: await fini({ to: "J.Brebion@mapagroup.org", subject: objetPack(l, "C-2026-0042"), ...p, kind: "documents_client", locale: l }) });
    const m = message(l);
    const relance = emailClient({ lang: l, corps: icu(m.admin_affaires.relance_mail.corps, { piece: "Pièce d'identité" }) });
    out.push({ nom: "demande de precisions (relance de piece, mailto)", lang: l, externe: false, mail: { subject: icu(m.admin_affaires.relance_mail.sujet, { affaire: "A-2026-0007" }), ...relance } });
    // Audit du 28 dec. 2026 (G2) : texte seul (mailto), construit par le vrai code, avec le lien personnel de desinscription.
    const bien = await messageBien({ langue: l, titre: "Maison fictive", ref: "MP-0000", jeton: JETON_BIEN });
    const memeHtml = emailClient({ lang: l, corps: icu(m.admin_contacts.mail_bien_corps, { titre: "Maison fictive", ref: "MP-0000" }) }).html;
    out.push({ nom: PROPOSITION, lang: l, externe: false, mail: { subject: bien.sujet, text: bien.texte, html: memeHtml } });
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
    .replace(/<\/td>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}
const plat = (s: string) => s.replace(/\s+/g, " ").trim();

await test(`inventaire : ${TOUS.length} e-mails clients construits (FR, EN, DE)`, () => {
  assert.equal(TOUS.length, 25); // dont l'immeuble de rapport : 2 raisons x 3 langues (27 dec. 2026)
  for (const l of LANGUES) assert.ok(TOUS.filter((e) => e.lang === l).length >= 6);
});

await test("signature validee (16 dec. 2026) : photo, logo, coordonnees, avis, mentions grises, texte et HTML, chaque langue", () => {
  for (const { nom, lang, mail } of TOUS) {
    const ctx = `${nom} (${lang})`;
    for (const ligne of ["Julien Brebion", "Real Estate Director & Exclusive Sourcing Specialist", "T +352 691 620 127", "E j.brebion@mapagroup.org", "W https://mapaproperty.lu", "W https://mapasynergy.lu", AGENCE[lang], LEGAL[lang], CONFIDENTIALITE[lang]]) {
      assert.ok(mail.text.includes(ligne), `${ctx} texte : ${ligne}`);
    }
    const h = mail.html;
    assert.ok(EMAIL_CLIENT_LOGO_URL === "https://mapaproperty.lu/email/logo-mapa-email.png", "logo haute qualite, adresse absolue");
    assert.ok(h.includes(`<img class="mapa-logo" src="${EMAIL_CLIENT_LOGO_URL}" width="210" height="44" alt="MAPA Property"`), `${ctx} logo 210 px`);
    assert.ok(h.includes('src="https://mapaproperty.lu/email/julien-brebion.png" width="68" height="68" alt="Julien Brebion"') && h.includes("border-radius:50%"), `${ctx} photo ronde 68 px`);
    assert.ok(h.includes(".mapa-logo{width:170px!important"), `${ctx} logo 170 px sur telephone`);
    assert.ok(/font-size:18px;line-height:24px;font-weight:bold;color:#20221B">Julien Brebion</.test(h), `${ctx} nom`);
    for (const x of ["T", "E", "W"]) assert.match(h, new RegExp(`<td width="22" [^>]*color:#1F221A">${x}</td>`), `${ctx} lettre ${x}`);
    assert.ok(!/display:\s*(?:flex|grid|inline-block)|data:image/i.test(h.slice(h.indexOf("mapa-sig\" width"), h.indexOf("embleme-mapa.png"))), `${ctx} signature en tableaux, sans image integree`);
    for (const href of ["tel:+352691620127", "mailto:j.brebion@mapagroup.org", "https://mapaproperty.lu", "https://mapasynergy.lu", "https://g.page/r/CQG9KfmbALYxEBM/review"]) assert.ok(h.includes(`href="${href}"`), `${ctx} lien ${href}`);
    assert.ok(h.includes('src="https://mapaproperty.lu/email/embleme-mapa.png" width="27" height="22"'), `${ctx} oiseau dore 22 px`);
    assert.ok(h.indexOf(CONFIDENTIALITE[lang]) > h.indexOf("embleme-mapa.png"), `${ctx} mentions grises tout en bas`);
    assert.ok(!/google\.com\/(images|favicon)|stars?\b|★/i.test(h), `${ctx} ni logo Google ni etoiles`);
    assert.ok(!/mapaproperty\.com/i.test(h + mail.text), `${ctx} jamais .com`);
  }
});

await test("salutation « Bonjour, » (sans civilite connue) au debut et formule de fin selon la langue", () => {
  for (const { nom, lang, mail } of TOUS) {
    assert.ok(mail.text.startsWith(`${BONJOUR[lang]}\n\n`), `${nom} (${lang}) debut`);
    assert.ok(mail.text.includes(`\n\n${finDe(nom, lang)}\n\nJulien Brebion\n`), `${nom} (${lang}) fin`);
    assert.equal(mail.text.split(BONJOUR[lang]).length - 1, 1, `${nom} (${lang}) une seule salutation`);
    assert.equal(mail.text.split("\nJulien Brebion\n").length - 1, 1, `${nom} (${lang}) une seule signature`);
    assert.ok(mail.html.includes(`<p style="margin:0 0 16px 0">${BONJOUR[lang]}</p>`) && mail.html.includes(`<p style="margin:0 0 16px 0">${finDe(nom, lang)}</p>`));
  }
});

await test("HTML : tableaux, fond blanc, texte noir, police systeme 15 px, 600 px au plus", () => {
  for (const { nom, lang, mail } of TOUS) {
    const h = mail.html;
    assert.ok(h.includes("background:#FFFFFF;color:#000000") && h.includes("font-size:15px;line-height:1.5;color:#000000"), `${nom} (${lang})`);
    assert.ok(/font-family:-apple-system,[^;"]*sans-serif/.test(h), `${nom} police`);
    assert.ok(h.includes('style="max-width:600px"') && h.includes('role="presentation"'), `${nom} tableau 600 px`);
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
    const sansPrefsTexte = mail.text.split(/\n\n(?=Vous recevez|You receive|Sie erhalten|Gérer mes|Manage my|Einstellungen verwalten)/)[0];
    const sansPrefsHtml = mail.html.replace(/<p style="margin:14px 0 0 0;[\s\S]*?<\/p>/, "");
    // Texte : l'adresse de l'avis remplace l'image de l'oiseau ; meme suite de mots sinon.
    const t = plat(sansPrefsTexte).replace(/ : https:\/\/g\.page\/r\/CQG9KfmbALYxEBM\/review/, " →");
    assert.equal(plat(versTexte(sansPrefsHtml)), t, `${nom} (${lang})`);
  }
});

await test("lien de preferences (e-mails du site) en petit gris tout en bas ; en-tetes mailto, https et One-Click", () => {
  for (const { nom, lang, externe, mail } of TOUS) {
    if (externe) {
      const url = mail.listUnsubscribe ?? "";
      assert.ok(url.startsWith(`https://mapaproperty.lu/${lang}/preferences-email/`), `${nom} (${lang}) url`);
      assert.ok(mail.text.trimEnd().endsWith(url), `${nom} texte : lien a la fin`);
      const i = mail.html.indexOf(url);
      assert.ok(i > mail.html.indexOf(CONFIDENTIALITE[lang]), `${nom} HTML : sous les mentions`);
      assert.ok(/<p style="margin:14px 0 0 0;font-size:11px;line-height:1\.6;color:#716E66">/.test(mail.html), `${nom} petit gris`);
      const e = entetesDesinscription(mail);
      assert.match(e["List-Unsubscribe"] ?? "", /^<mailto:j\.brebion@mapagroup\.org\?subject=Unsubscribe>, <https:\/\/mapaproperty\.lu\/api\/email-preferences\/un-clic\/[A-Za-z0-9_-]{32}>$/, nom);
      assert.equal(e["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    } else if (nom === PROPOSITION) {
      // Un seul lien, celui du contact, dans sa langue, tout a la fin ; aucune phrase « suite a votre demande ».
      assert.ok(mail.text.endsWith(`\n\n${LABEL_LIEN[lang]} : https://mapaproperty.lu/${lang}/preferences-email/${JETON_BIEN}`), `${nom} (${lang}) lien`);
      assert.equal(mail.text.split("preferences-email").length - 1, 1, `${nom} (${lang}) un seul lien`);
      assert.ok(!/Vous recevez|You receive|Sie erhalten/.test(mail.text) && !/\n{3,}/.test(mail.text), `${nom} (${lang}) bas de page`);
    } else {
      assert.ok(SANS_LIEN.includes(nom), `${nom} : e-mail sans lien non prevu`);
      assert.ok(!mail.text.includes("preferences-email")&& !mail.html.includes("preferences-email") && !mail.listUnsubscribe, `${nom} : pas de lien (prepare pour Julien)`);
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
  assert.ok(/sendMail\(mailClientEstimation\(/.test(est) && /const mail = mailAffinageEstimation\([\s\S]*envoyerUneFois\(sb, id, "affinage", \(\) => sendMail\(mail\)\)/.test(lire("app/admin/estimations/actions.ts")) &&(est.match(/corpsClient: (?:corps|m\.body)/g) ?? []).length === 3 && /sendMail\(mailClientImmeuble\(/.test(est));
  assert.ok(/\.\.\.mailDocuments\(/.test(lire("lib/conformite/mail.ts")) && /return mailDocuments\(o\)\.text/.test(lire("lib/conformite/mail.ts")));
  assert.ok(/\.\.\.mailPack\(langueMail, noms\)/.test(lire("lib/crm/pack.ts")));
  assert.ok(/const corps = emailClient\(\{ lang: langue, corps: t\("relance_mail\.corps"/.test(lire("app/admin/affaires/actions.ts")));
  // Proposition d'un bien : message construit par le serveur seulement, apres la verification du refus et avec le jeton du contact.
  const bien = lire("lib/email/proposer-bien.ts");
  assert.ok(/emailClient\(\{ lang: o\.langue, corps: t\("mail_bien_corps"[^\n]*, preferences \}\)/.test(bien));
  assert.ok(/verifierProposition\(svc, ref\);\n {2}if \(!v\.ok\) return v;[\s\S]*ensurePreferenceToken\(v\.email, svc\);\n {2}if \(!jeton\) return \{ ok: false[\s\S]*mailto:/.test(bien));
  assert.ok(/await preparerProposition\([\s\S]{0,140}if \(!message\.ok\) return[\s\S]{0,200}await proposerBien\(/.test(lire("app/admin/contacts/actions.ts")));
  assert.deepEqual([...fichiers("app"), ...fichiers("lib"), ...fichiers("components")].filter((f) => !f.endsWith(".json") && lire(f).includes("mail_bien_corps")), ["lib/email/proposer-bien.ts"], "aucun autre chemin");
  const smtp = lire("lib/email/smtp.ts");
  assert.ok(/if \(args\.corpsClient !== undefined\) \{[\s\S]{0,140}const m = emailClient\(\{ lang: args\.locale === "lb" \? "lb" : lang, corps: args\.corpsClient, preferences, fin: args\.finClient \}\)/.test(smtp));
  assert.ok(/headers: entetesDesinscription\(args\)/.test(smtp), "en-tetes de desinscription poses a l'envoi");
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
  // 16 dec. 2026 : le modele porte les marqueurs {LBR} et {TVA}, remplis par lib/legal.
  assert.ok(/remplirNumerosLegaux/.test(lire("lib/email/layout.ts")) && /export function remplirNumerosLegaux/.test(lire("lib/legal/ligne-legale.ts")));
  assert.ok(!/B241974|31988923/.test(lire("lib/email/modeles-emails.json")));
  for (const l of ["fr", "en", "de", "lb"]) assert.match(JSON.parse(lire("lib/email/modeles-emails.json")).mentions_grises[l].legal, /\{LBR\}.*\{TVA\}/, l);
  const hors = CODE.filter((f) => /B241974|31988923/.test(lire(f)) && !f.startsWith("lib/legal/") && f !== "app/[locale]/mentions-acquisition/page.tsx");
  assert.deepEqual(hors, [], hors.join(", "));
});

// Rendu identique avant et apres les marqueurs {LBR} {TVA} (16 dec. 2026) :
// empreintes SHA-256 du texte et du HTML d'un e-mail client fictif, relevees
// sur le code d'avant (ligne legale ecrite en dur), dans les 4 langues.
await test("marqueurs {LBR} {TVA} : rendu des e-mails strictement identique avant et apres, 4 langues", async () => {
  const { createHash } = await import("node:crypto");
  const { emailClient, mentionsGrises } = await import("../lib/email/layout");
  const h = (x: string) => createHash("sha256").update(x).digest("hex");
  const AVANT: Record<string, { text: string; html: string }> = {
    // Empreintes relevees de nouveau le 27 dec. 2026 (signature en tableaux pour
    // Outlook, ligne agence sans tiret long, gris lisibles). HTML releve encore le
    // meme jour : lettres T, E, W et lien d'avis en sapin, souligne en cuivre ;
    // avec les anciennes couleurs, l'empreinte d'avant est retrouvee a l'identique.
    fr: { text: "8171f8cdd61dd9d88de0d82e07ceb1b07741f74a10a9a904b6a9a0acf4862070", html: "bbcc158f68ecd7d2896f81e40d8d93f1af6c6442a042f522f9807ba03e078b4d" },
    en: { text: "9206bdfff6b94d684126fa0176b0474be0c3bc12a1a6010a159c07735e2ec3ff", html: "c06d15e156ace74db0b9a3fe509c86e147cd166f3e60c11b3e65e2c19521231a" },
    de: { text: "ba3dd579e47a41471eca8711e5ffa98e6fa12382166aa1bf4a3789b75a50f6c3", html: "3aa9a4c74c51c5d906ee909059eea1dc7266a3969570739a32c788cea10b3520" },
    lb: { text: "47819adb275d171a85a86c4ea66c3b39637c2c3da14e7a100f94fa0dfbad94ce", html: "790322d42fac4f60988b544575198654b3ff1a9535eee31e46f4f06088c48308" },
  };
  for (const l of ["fr", "en", "de", "lb"] as const) {
    const r = emailClient({ lang: l, corps: "Texte fictif de controle.", disponibilite: true });
    assert.equal(h(r.text), AVANT[l].text, `${l} texte`);
    assert.equal(h(r.html), AVANT[l].html, `${l} html`);
    if (l !== "lb") assert.equal(mentionsGrises(l)[1], LEGAL[l], l);
    assert.ok(!/\{LBR\}|\{TVA\}/.test(r.text + r.html), l);
  }
});

await test("aucun appel reseau exterieur", () => assert.deepEqual(db.blocked, []));

console.log(`\n${ok} OK, ${ko} echec(s)`);
if (ko) process.exitCode = 1;
