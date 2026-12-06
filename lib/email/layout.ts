// Mise en page des e-mails (etape 0, dec. 2026) : fond creme #F0E6CC, texte
// sapin #1F221A, touches cuivre #E0AF6E, logo MAPA, jamais de fond noir.
// La version texte est toujours envoyee a cote (memes mots). Les couleurs
// sont ecrites en clair ici : un e-mail n'a pas acces aux variables CSS du
// site. Fonctions pures, testees (scripts/test-etape0-preferences.mts).

export const EMAIL_COLORS = { cream: "#F0E6CC", fir: "#1F221A", copper: "#E0AF6E", bronze: "#7A5428", paper: "#FBF7EC" } as const;
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://mapaproperty.lu";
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
