// Mise en page des e-mails (etape 0, dec. 2026) : fond creme #F0E6CC, texte
// sapin #1F221A, touches cuivre #E0AF6E, logo MAPA, jamais de fond noir.
// La version texte est toujours envoyee a cote (memes mots). Les couleurs
// sont ecrites en clair ici : un e-mail n'a pas acces aux variables CSS du
// site. Fonctions pures, testees (scripts/test-etape0-preferences.mts).
// Etape 11 : cette mise en page creme ne sert plus qu'aux alertes internes ;
// les e-mails clients passent par emailClient (plus bas, test :
// scripts/test-emails-clients.mts).

import { LIGNE_SIGNATURE_EMAIL } from "@/lib/legal/ligne-legale";

export const EMAIL_COLORS = { cream: "#F0E6CC", fir: "#1F221A", copper: "#E0AF6E", bronze: "#7A5428", paper: "#FBF7EC" } as const;
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://mapaproperty.lu").replace(/\/+$/, "");
export const EMAIL_LOGO_URL = `${SITE_URL}/logo_mapa_jour.png`;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Texte -> HTML : paragraphes (ligne vide), retours a la ligne, liens cliquables. */
export function textToHtml(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((para) => {
      const html = escapeHtml(para)
        .replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}" style="color:${EMAIL_COLORS.bronze};text-decoration:underline">${u}</a>`)
        .replace(/\n/g, "<br>");
      return `<p style="margin:0 0 16px 0">${html}</p>`;
    })
    .join("");
}

/**
 * E-mail complet : bandeau cuivre fin, logo, texte, pied (et lien de
 * preferences pour un contact externe).
 */
export function emailHtml(args: { text: string; lang?: string; preferences?: { url: string; label: string; note: string } | null }): string {
  const c = EMAIL_COLORS;
  const prefs = args.preferences
    ? `<p style="margin:24px 0 0 0;font-size:13px;line-height:1.5;color:${c.fir}">${escapeHtml(args.preferences.note)} <a href="${args.preferences.url}" style="color:${c.bronze};font-weight:bold;text-decoration:underline">${escapeHtml(args.preferences.label)}</a></p>`
    : "";
  return `<!doctype html><html lang="${args.lang ?? "fr"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"></head>
<body style="margin:0;padding:0;background:${c.cream};color:${c.fir}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${c.cream}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:${c.paper};border-top:4px solid ${c.copper};border-radius:8px">
<tr><td style="padding:24px 28px 8px 28px"><img src="${EMAIL_LOGO_URL}" width="180" alt="MAPA Property" style="display:block;border:0;max-width:180px;height:auto"></td></tr>
<tr><td style="padding:8px 28px 28px 28px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:${c.fir}">${textToHtml(args.text)}${prefs}</td></tr>
</table></td></tr></table></body></html>`;
}

// ---------------------------------------------------------------------------
// Etape 11 (dec. 2026) : modele unique des e-mails clients.
// Tous les e-mails destines a un client (envoyes au client ou prepares pour
// Julien qui les transfere) passent par emailClient : fond blanc, texte noir,
// police systeme 15 px, « Bonjour, » au debut, formule de fin, signature de
// Julien relevee sur le modele valide. Le contenu reste propre a chaque
// e-mail. Les alertes internes gardent emailHtml (ci-dessus).
// Couleurs en clair : un e-mail n'a pas acces aux variables CSS du site.
// ---------------------------------------------------------------------------

export type LangueEmail = "fr" | "en" | "de";

export const EMAIL_CLIENT_COLORS = { fond: "#FFFFFF", texte: "#000000", nom: "#20221B", titre: "#6B6B64", or: "#CDA77B", legal: "#99958B", filet: "#E3E1DA" } as const;

/** Logo dore (PNG : beaucoup de messageries bloquent le SVG). */
export const EMAIL_CLIENT_LOGO_URL = `${SITE_URL}/logo_mapa_nuit.png`;
const POLICE = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const SIGNATURE = {
  nom: "Julien Brebion",
  titre: "Real Estate Director & Exclusive Sourcing Specialist",
  telephone: "+352 691 620 127",
  telephoneLien: "tel:+352691620127",
  email: "j.brebion@mapagroup.org",
  site: "https://mapaproperty.lu",
  marque: "MAPA Property",
} as const;

const FORMULES: Record<LangueEmail, { bonjour: string; fin: string; agence: string; confidentialite: string }> = {
  fr: { bonjour: "Bonjour,", fin: "Bien cordialement,", agence: ", agence immobilière de MAPA Synergy Sàrl", confidentialite: "CONFIDENTIALITÉ : courriel confidentiel, diffusion interdite." },
  en: { bonjour: "Hello,", fin: "Kind regards,", agence: ", real estate agency of MAPA Synergy Sàrl", confidentialite: "CONFIDENTIALITY: confidential e-mail, distribution prohibited." },
  de: { bonjour: "Guten Tag,", fin: "Mit freundlichen Grüßen,", agence: ", Immobilienagentur der MAPA Synergy Sàrl", confidentialite: "VERTRAULICHKEIT: vertrauliche E-Mail, Weitergabe untersagt." },
};

export function langueEmail(l: unknown): LangueEmail {
  return l === "en" || l === "de" ? l : "fr";
}

/** Lignes de la signature en texte brut (meme ordre que le HTML). */
function signatureTexte(lang: LangueEmail): string[] {
  const f = FORMULES[lang];
  return [
    SIGNATURE.nom,
    SIGNATURE.titre,
    `T ${SIGNATURE.telephone}`,
    `E ${SIGNATURE.email}`,
    `W ${SIGNATURE.site}`,
    "",
    `${SIGNATURE.marque}${f.agence}`,
    LIGNE_SIGNATURE_EMAIL[lang],
    f.confidentialite,
  ];
}

function signatureHtml(lang: LangueEmail): string {
  const c = EMAIL_CLIENT_COLORS;
  const f = FORMULES[lang];
  const lettre = (l: string) => `<span style="color:${c.or};font-weight:bold">${l}</span>&nbsp;`;
  const lien = (href: string, txt: string) => `<a href="${escapeHtml(href)}" style="color:${c.texte};text-decoration:none">${escapeHtml(txt)}</a>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 0 0;font-family:${POLICE};color:${c.texte}">
<tr><td style="padding:0 0 12px 0"><img src="${escapeHtml(EMAIL_CLIENT_LOGO_URL)}" width="175" alt="MAPA Property" style="display:block;border:0;width:175px;max-width:175px;height:auto"></td></tr>
<tr><td style="font-size:18px;line-height:1.3;font-weight:bold;color:${c.nom}">${escapeHtml(SIGNATURE.nom)}</td></tr>
<tr><td style="font-size:14px;line-height:1.5;color:${c.titre};padding:2px 0 10px 0">${escapeHtml(SIGNATURE.titre)}</td></tr>
<tr><td style="font-size:14px;line-height:1.6;color:${c.texte}">${lettre("T")}${lien(SIGNATURE.telephoneLien, SIGNATURE.telephone)}<br>${lettre("E")}${lien(`mailto:${SIGNATURE.email}`, SIGNATURE.email)}<br>${lettre("W")}${lien(SIGNATURE.site, SIGNATURE.site)}</td></tr>
<tr><td style="padding:12px 0"><div style="border-top:1px solid ${c.filet};height:0;line-height:0;font-size:0">&nbsp;</div></td></tr>
<tr><td style="font-size:14px;line-height:1.5;color:${c.texte}"><strong style="color:${c.or}">${escapeHtml(SIGNATURE.marque)}</strong>${escapeHtml(f.agence)}</td></tr>
<tr><td style="font-size:12px;line-height:1.5;color:${c.legal};padding-top:2px">${escapeHtml(LIGNE_SIGNATURE_EMAIL[lang])}</td></tr>
<tr><td style="font-size:11px;line-height:1.5;font-weight:bold;font-style:italic;color:${c.texte};padding-top:8px">${escapeHtml(f.confidentialite)}</td></tr>
</table>`;
}

/** Corps -> HTML : paragraphes, listes « 1. 2. 3. », liens cliquables, tout echappe. */
function corpsHtml(corps: string): string {
  const c = EMAIL_CLIENT_COLORS;
  const lienAuto = (s: string) => escapeHtml(s).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}" style="color:${c.texte};text-decoration:underline">${u}</a>`);
  return corps
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const lignes = p.split("\n");
      const numeros = lignes.map((l) => /^(\d+)\.\s+(.*)$/.exec(l.trim()));
      const debut = numeros.findIndex(Boolean);
      if (debut >= 0 && numeros.slice(debut).every(Boolean)) {
        const avant = lignes.slice(0, debut).map(lienAuto).join("<br>");
        const items = numeros.slice(debut).map((m) => `<li style="margin:0 0 4px 0">${lienAuto(m![2])}</li>`).join("");
        const start = Number(numeros[debut]![1]);
        return `${avant ? `<p style="margin:0 0 8px 0">${avant}</p>` : ""}<ol type="1"${start !== 1 ? ` start="${start}"` : ""} style="margin:0 0 16px 0;padding-left:24px">${items}</ol>`;
      }
      return `<p style="margin:0 0 16px 0">${lignes.map(lienAuto).join("<br>")}</p>`;
    })
    .join("");
}

export type PreferencesLien = { url: string; label: string; note: string };

/**
 * E-mail client complet (HTML et texte equivalents). `corps` : le contenu
 * propre a l'e-mail, sans salutation, formule de fin ni signature.
 * `corpsHtmlPret` (barriere IA, rapport du jour) : HTML du corps deja
 * construit et echappe par l'appelant, a la place de la conversion du texte.
 */
export function emailClient(args: { lang?: string; corps: string; preferences?: PreferencesLien | null; corpsHtmlPret?: string }): { text: string; html: string } {
  const lang = langueEmail(args.lang);
  const f = FORMULES[lang];
  const c = EMAIL_CLIENT_COLORS;
  const corps = args.corps.replace(/\r\n/g, "\n").trim();
  const p = args.preferences ?? null;
  const text = [f.bonjour, "", corps, "", f.fin, "", ...signatureTexte(lang), ...(p ? ["", p.note, `${p.label} : ${p.url}`] : [])].join("\n");
  const prefs = p
    ? `<p style="margin:20px 0 0 0;font-size:12px;line-height:1.5;color:${c.legal}">${escapeHtml(p.note)} <a href="${escapeHtml(p.url)}" style="color:${c.legal};text-decoration:underline">${escapeHtml(p.label)}</a></p>`
    : "";
  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light"></head>
<body style="margin:0;padding:0;background:${c.fond};color:${c.texte}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${c.fond}"><tr><td style="padding:24px 16px;background:${c.fond};font-family:${POLICE};font-size:15px;line-height:1.5;color:${c.texte}">
<div style="max-width:600px">
<p style="margin:0 0 16px 0">${escapeHtml(f.bonjour)}</p>
${args.corpsHtmlPret ?? corpsHtml(corps)}
<p style="margin:0 0 16px 0">${escapeHtml(f.fin)}</p>
${signatureHtml(lang)}
${prefs}
</div></td></tr></table></body></html>`;
  return { text, html };
}
