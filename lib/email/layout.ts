// Mise en page des e-mails (etape 0, dec. 2026) : fond creme #F0E6CC, texte
// sapin #1F221A, touches cuivre #E0AF6E, logo MAPA, jamais de fond noir.
// La version texte est toujours envoyee a cote (memes mots). Les couleurs
// sont ecrites en clair ici : un e-mail n'a pas acces aux variables CSS du
// site. Fonctions pures, testees (scripts/test-etape0-preferences.mts).
// Etape 11 : cette mise en page creme ne sert plus qu'aux alertes internes ;
// les e-mails clients passent par emailClient (plus bas, test :
// scripts/test-emails-clients.mts). 16 dec. 2026 : emailClient suit la
// maquette validee par Julien (docs/emails/maquette-emails.html).

import { baseSite } from "@/lib/email/adresse-site";
import { remplirNumerosLegaux } from "@/lib/legal/ligne-legale";
import { langueEmailDe, TEXTES_EMAIL, type LangueEmail } from "@/lib/email/modeles-clients";

export type { LangueEmail } from "@/lib/email/modeles-clients";

export const EMAIL_COLORS = { cream: "#F0E6CC", fir: "#1F221A", copper: "#E0AF6E", paper: "#FBF7EC" } as const;
export const EMAIL_LOGO_URL = `${baseSite()}/logo_mapa_jour.png`;

/** Seule protection HTML des e-mails (I195). */
export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Texte -> HTML : paragraphes (ligne vide), retours a la ligne, liens cliquables. */
export function textToHtml(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((para) => {
      const html = escapeHtml(para)
        .replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}" style="color:${EMAIL_COLORS.fir};text-decoration:underline">${u}</a>`)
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
    ? `<p style="margin:24px 0 0 0;font-size:13px;line-height:1.5;color:${c.fir}">${escapeHtml(args.preferences.note)} <a href="${args.preferences.url}" style="color:${c.fir};font-weight:bold;text-decoration:underline">${escapeHtml(args.preferences.label)}</a></p>`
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
// E-mails clients (16 dec. 2026) : modele unique valide par Julien
// (docs/emails/maquette-emails.html, textes lib/email/modeles-emails.json).
// Tableaux HTML et styles en ligne (Gmail, Apple Mail, Outlook, telephone),
// fond blanc, 600 px au plus, version texte equivalente. Ordre, de haut en
// bas : salutation, paragraphes sauf le dernier, phrase de disponibilite,
// dernier paragraphe, question grise et deux choix, formule de fin,
// signature (photo, logo, coordonnees, avis), bandeau de fete, mentions
// grises. Les alertes internes gardent emailHtml (ci-dessus).
// Couleurs en clair : un e-mail n'a pas acces aux variables CSS du site.
// Coordonnees de la signature : ici seulement (jamais dans messages/*.json).
// ---------------------------------------------------------------------------


export const EMAIL_CLIENT_COLORS = {
  fond: "#FFFFFF",
  texte: "#000000",
  nom: "#20221B",
  titre: "#6B6B64",
  or: "#CDA77B",
  orLien: "#B8865A",
  // 27 dec. 2026 : textes gris lisibles sur fond blanc, 5,09 pour 1 (4,5 au
  // moins ; anciennes valeurs : question #8A877F, 3,59 ; mentions #A8A59C, 2,46).
  question: "#716E66",
  // Signature : lettres T, E, W et lien d'avis en sapin (16,13 pour 1 sur
  // blanc), lien souligne en cuivre. Le cuivre n'ecrit jamais de texte.
  signature: "#1F221A",
  signatureSouligne: "#E0AF6E",
  filetNon: "#D9D6CE",
  gris: "#716E66",
  filetGris: "#EEECE6",
} as const;

/** Images servies par le site en adresse absolue (jamais l'adresse d'une preversion). */
export const EMAIL_IMAGES_URL = "https://mapaproperty.lu/email";
export const EMAIL_CLIENT_LOGO_URL = `${EMAIL_IMAGES_URL}/logo-mapa-email.png`;
export const EMAIL_PHOTO_URL = `${EMAIL_IMAGES_URL}/julien-brebion.png`;
export const EMAIL_EMBLEME_URL = `${EMAIL_IMAGES_URL}/embleme-mapa.png`;
/** Dimensions affichees (fichiers : photo 200 x 200, logo 660 x 138, embleme 88 x 72, bandeaux 600 x 200). */
export const EMAIL_DIMENSIONS = { photo: 68, logo: { l: 210, h: 44, mobile: 170 }, embleme: { l: 27, h: 22 }, bandeau: { l: 440, h: 147 } } as const;

const POLICE = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export const SIGNATURE = {
  nom: "Julien Brebion",
  titre: "Real Estate Director & Exclusive Sourcing Specialist",
  telephone: "+352 691 620 127",
  telephoneLien: "tel:+352691620127",
  email: "j.brebion@mapagroup.org",
  site: "https://mapaproperty.lu",
  site2: "https://mapasynergy.lu",
} as const;

export function langueEmail(l: unknown): LangueEmail {
  return langueEmailDe(l);
}

/** Bloc de corps deja construit (liste de biens) : HTML echappe par l'appelant et son texte. */
export type BlocPret = { html: string; texte: string };
export type BlocCorps = string | BlocPret;
export type PreferencesLien = { url: string; label: string; note: string };
/** Liens signes des deux choix « garder le contact » (B4). */
export type ChoixContact = { oui: string; non: string };

export type ArgsEmailClient = {
  lang?: string;
  /** Salutation remplie par le code (publipostage) ; sinon la formule sans civilite. */
  salutation?: string;
  /** Contenu libre (e-mails existants) : paragraphes separes par une ligne vide, listes « 1. 2. 3. ». */
  corps?: string;
  /** HTML du corps deja construit et echappe par l'appelant (rapport du jour). */
  corpsHtmlPret?: string;
  /** Paragraphes d'un modele (texte deja rempli) ; un bloc pret pour la liste des biens. */
  paragraphes?: readonly BlocCorps[];
  /** Phrase de disponibilite avant le dernier paragraphe (modeles : oui ; e-mails existants : non). */
  disponibilite?: boolean;
  /** Deux choix « garder le contact » ; `question` : la question grise au-dessus (sauf suivi-demande). */
  choix?: (ChoixContact & { question: boolean }) | null;
  /** Bandeau GIF des fetes (chemin /email/fetes/... et texte alternatif). */
  bandeau?: { chemin: string; alt: string } | null;
  /** Lien de preferences des e-mails du site (reponse a une demande). */
  preferences?: PreferencesLien | null;
  /** Ligne avant la signature, a la place de la formule de fin (estimation, 27 dec. 2026). */
  fin?: string;
};

const lienAutoHtml = (s: string, couleur: string) =>
  escapeHtml(s).replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, (u) => `<a href="${u}" style="color:${couleur};text-decoration:underline">${u}</a>`);

/** Corps libre -> HTML : paragraphes, listes « 1. 2. 3. », liens cliquables, tout echappe. */
function corpsHtml(corps: string): string {
  const c = EMAIL_CLIENT_COLORS;
  const lienAuto = (s: string) => lienAutoHtml(s, c.texte);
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
        return `${avant ? `<p style="margin:0 0 16px 0">${avant}</p>` : ""}<ol type="1"${start !== 1 ? ` start="${start}"` : ""} style="margin:0 0 16px 0;padding-left:24px">${items}</ol>`;
      }
      return `<p style="margin:0 0 16px 0">${lignes.map(lienAuto).join("<br>")}</p>`;
    })
    .join("");
}

/** Phrase de disponibilite : « mapaproperty.lu » en lien dore vers la langue du contact (lb vers /fr). */
function disponibiliteHtml(lang: LangueEmail): string {
  const c = EMAIL_CLIENT_COLORS;
  const phrase = TEXTES_EMAIL.disponibilite[lang];
  const lien = TEXTES_EMAIL.disponibilite_lien[lang];
  const i = phrase.indexOf("mapaproperty.lu");
  const a = `<a href="${escapeHtml(lien)}" style="color:${c.orLien};font-weight:600;text-decoration:none;border-bottom:1px solid ${c.or}">mapaproperty.lu</a>`;
  const html = i < 0 ? escapeHtml(phrase) : `${escapeHtml(phrase.slice(0, i))}${a}${escapeHtml(phrase.slice(i + "mapaproperty.lu".length))}`;
  return `<p style="margin:0 0 16px 0;color:${c.nom}">${html}</p>`;
}

function choixHtml(lang: LangueEmail, ch: ChoixContact & { question: boolean }): string {
  const c = EMAIL_CLIENT_COLORS;
  const [oui, non] = TEXTES_EMAIL.boutons_garder_contact[lang];
  const q = ch.question ? `<p style="margin:0 0 4px 0;font-size:13px;line-height:1.5;color:${c.question}">${escapeHtml(TEXTES_EMAIL.question_garder_contact[lang])}</p>` : "";
  const lien = (href: string, txt: string, couleur: string, filet: string, gras: boolean) =>
    `<a href="${escapeHtml(href)}" style="display:inline-block;margin:0 22px 6px 0;padding:4px 0;color:${couleur};${gras ? "font-weight:600;" : ""}text-decoration:underline;text-decoration-color:${filet};text-underline-offset:3px">${escapeHtml(txt)}</a>`;
  return `${q}<p style="margin:0 0 18px 0;font-size:14px;line-height:1.5">${lien(ch.oui, oui, c.orLien, c.or, true)}${lien(ch.non, non, c.question, c.filetNon, false)}</p>`;
}

/**
 * Signature de Julien Brebion : source UNIQUE (modeles, e-mails d'estimation,
 * brouillons Outlook, apercu des reglages). 27 dec. 2026 : compatible Outlook
 * (moteur Word) : tableaux seulement, police ecrite dans chaque cellule,
 * largeurs fixes en pixels, ni flex ni grid ni inline-block, images en adresse
 * absolue avec texte de remplacement. La classe mapa-sig remet la largeur a
 * 100 % sur telephone.
 */
const LARGEUR_SIGNATURE = 420;
export function signatureHtml(lang: LangueEmail): string {
  const c = EMAIL_CLIENT_COLORS;
  const d = EMAIL_DIMENSIONS;
  const l1 = d.photo + 16;
  const f = `font-family:${POLICE}`;
  const ligne = (href: string, l: string, txt: string) =>
    `<tr><td width="22" valign="top" style="${f};width:22px;font-size:14px;line-height:22px;font-weight:bold;color:${c.signature}">${l}</td><td valign="top" style="${f};font-size:14px;line-height:22px;color:${c.texte}"><a href="${escapeHtml(href)}" style="color:${c.texte};text-decoration:none">${escapeHtml(txt)}</a></td></tr>`;
  return `<table role="presentation" class="mapa-sig" width="${LARGEUR_SIGNATURE}" cellpadding="0" cellspacing="0" border="0" bgcolor="${c.fond}" style="width:${LARGEUR_SIGNATURE}px;border-collapse:collapse;background-color:${c.fond};${f};color:${c.texte}">
<tr><td style="padding:10px 0 14px 0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr>
<td width="${l1}" valign="middle" style="${f};width:${l1}px;padding:0 16px 0 0;font-size:12px;line-height:16px;color:${c.texte}"><img src="${EMAIL_PHOTO_URL}" width="${d.photo}" height="${d.photo}" alt="${escapeHtml(SIGNATURE.nom)}" style="display:block;border:0;width:${d.photo}px;height:${d.photo}px;border-radius:50%"></td>
<td valign="middle" style="${f};font-size:14px;line-height:18px;color:${c.texte}"><a href="${SIGNATURE.site}" style="color:${c.texte};text-decoration:none"><img class="mapa-logo" src="${EMAIL_CLIENT_LOGO_URL}" width="${d.logo.l}" height="${d.logo.h}" alt="MAPA Property" style="display:block;border:0;width:${d.logo.l}px;height:${d.logo.h}px"></a></td>
</tr></table></td></tr>
<tr><td style="${f};font-size:18px;line-height:24px;font-weight:bold;color:${c.nom}">${escapeHtml(SIGNATURE.nom)}</td></tr>
<tr><td style="${f};font-size:14px;line-height:21px;color:${c.titre};padding:2px 0 10px 0">${escapeHtml(SIGNATURE.titre)}</td></tr>
<tr><td style="padding:0"><table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">
${ligne(SIGNATURE.telephoneLien, "T", SIGNATURE.telephone)}
${ligne(`mailto:${SIGNATURE.email}`, "E", SIGNATURE.email)}
${ligne(SIGNATURE.site, "W", SIGNATURE.site)}
${ligne(SIGNATURE.site2, "W", SIGNATURE.site2)}
</table></td></tr>
<tr><td style="${f};padding:12px 0 0 0;font-size:13.5px;line-height:22px"><a href="${escapeHtml(TEXTES_EMAIL.avis_google)}" style="color:${c.signature};font-weight:600;text-decoration:none"><span style="color:${c.signature};border-bottom:1px solid ${c.signatureSouligne}">${escapeHtml(TEXTES_EMAIL.avis[lang])}</span> <img src="${EMAIL_EMBLEME_URL}" width="${d.embleme.l}" height="${d.embleme.h}" alt="" style="border:0;width:${d.embleme.l}px;height:${d.embleme.h}px;vertical-align:middle"></a></td></tr>
</table>`;
}

/** Pied legal en petits caracteres, sous la signature (meme source partout). */
export function piedLegalHtml(lang: LangueEmail): string {
  const c = EMAIL_CLIENT_COLORS;
  return `<p style="margin:0;padding:12px 0 0 0;border-top:1px solid ${c.filetGris};font-family:${POLICE};font-size:11px;line-height:1.6;color:${c.gris}">${mentionsGrises(lang).map(escapeHtml).join("<br>")}</p>`;
}

function signatureTexte(): string[] {
  return [SIGNATURE.nom, SIGNATURE.titre, `T ${SIGNATURE.telephone}`, `E ${SIGNATURE.email}`, `W ${SIGNATURE.site}`, `W ${SIGNATURE.site2}`];
}

/** Mentions grises : agence (texte valide), ligne legale (lib/legal), confidentialite. */
export function mentionsGrises(lang: LangueEmail): [string, string, string] {
  const m = TEXTES_EMAIL.mentions_grises[lang];
  return [m.agence, remplirNumerosLegaux(m.legal), m.confidentialite];
}

/**
 * E-mail client complet (HTML et texte equivalents). Modeles : `salutation`,
 * `paragraphes`, `disponibilite`, `choix`, `bandeau`. E-mails existants :
 * `corps` (ou `corpsHtmlPret`) sous la formule sans civilite.
 */
export function emailClient(args: ArgsEmailClient): { text: string; html: string } {
  const lang = langueEmail(args.lang);
  const c = EMAIL_CLIENT_COLORS;
  const salutation = (args.salutation ?? "").trim() || TEXTES_EMAIL.salutations.sans_civilite[lang];
  const fin = args.fin?.trim() || TEXTES_EMAIL.formule_fin[lang];

  // Corps : paragraphes du modele (dispo avant le dernier) ou contenu libre.
  const blocs: BlocCorps[] = args.paragraphes ? [...args.paragraphes] : [];
  const libre = args.paragraphes ? "" : (args.corps ?? "").replace(/\r\n/g, "\n").trim();
  const dispo = args.disponibilite === true;
  const htmlBloc = (b: BlocCorps) => (typeof b === "string" ? `<p style="margin:0 0 16px 0">${lienAutoHtml(b, c.texte).replace(/\n/g, "<br>")}</p>` : b.html);
  const texteBloc = (b: BlocCorps) => (typeof b === "string" ? b : b.texte);
  let corpsH = "";
  let corpsT: string[] = [];
  if (args.paragraphes) {
    const avant = dispo && blocs.length ? blocs.slice(0, -1) : blocs;
    const dernier = dispo && blocs.length ? blocs[blocs.length - 1] : null;
    corpsH = avant.map(htmlBloc).join("") + (dispo ? disponibiliteHtml(lang) : "") + (dernier !== null ? htmlBloc(dernier) : "");
    corpsT = [...avant.map(texteBloc), ...(dispo ? [TEXTES_EMAIL.disponibilite[lang]] : []), ...(dernier !== null ? [texteBloc(dernier)] : [])];
  } else {
    corpsH = args.corpsHtmlPret ?? corpsHtml(libre);
    corpsT = libre ? [libre] : [];
    if (dispo) {
      corpsH += disponibiliteHtml(lang);
      corpsT.push(TEXTES_EMAIL.disponibilite[lang]);
    }
  }

  const ch = args.choix ?? null;
  const [oui, non] = TEXTES_EMAIL.boutons_garder_contact[lang];
  const choixT = ch ? [...(ch.question ? [TEXTES_EMAIL.question_garder_contact[lang]] : []), `${oui} : ${ch.oui}`, `${non} : ${ch.non}`] : [];
  const mentions = mentionsGrises(lang);
  const p = args.preferences ?? null;
  const bandeau = args.bandeau ?? null;
  const d = EMAIL_DIMENSIONS;

  const text = [
    salutation,
    "",
    ...corpsT.flatMap((x) => [x, ""]),
    ...(choixT.length ? [...choixT, ""] : []),
    fin,
    "",
    ...signatureTexte(),
    "",
    `${TEXTES_EMAIL.avis[lang].replace(/\s*→\s*$/, "")} : ${TEXTES_EMAIL.avis_google}`,
    "",
    ...mentions,
    ...(p ? ["", ...(p.note ? [p.note] : []), `${p.label} : ${p.url}`] : []),
  ].join("\n");

  const bandeauH = bandeau
    ? `<tr><td style="padding:22px 0 0 0"><img src="${EMAIL_IMAGES_URL}${escapeHtml(bandeau.chemin.replace(/^\/email/, ""))}" width="${d.bandeau.l}" height="${d.bandeau.h}" alt="${escapeHtml(bandeau.alt)}" style="display:block;border:0;width:100%;max-width:${d.bandeau.l}px;height:auto;border-radius:10px"></td></tr>`
    : "";
  const prefsH = p
    ? `<p style="margin:14px 0 0 0;font-size:11px;line-height:1.6;color:${c.gris}">${escapeHtml(p.note)} <a href="${escapeHtml(p.url)}" style="color:${c.gris};text-decoration:underline">${escapeHtml(p.label)}</a></p>`
    : "";

  const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light">
<style>@media (max-width:520px){.mapa-logo{width:${d.logo.mobile}px!important;height:auto!important}.mapa-sig{width:100%!important}.mapa-cadre{padding:18px 16px 22px 16px!important}}</style></head>
<body style="margin:0;padding:0;background:${c.fond};color:${c.texte}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${c.fond}"><tr><td class="mapa-cadre" style="padding:24px 16px;background:${c.fond};font-family:${POLICE};font-size:15px;line-height:1.5;color:${c.texte}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px"><tr><td style="font-family:${POLICE};font-size:15px;line-height:1.5;color:${c.texte}">
<p style="margin:0 0 16px 0">${escapeHtml(salutation)}</p>
${corpsH}
${ch ? choixHtml(lang, ch) : ""}
<p style="margin:0 0 16px 0">${escapeHtml(fin)}</p>
${signatureHtml(lang)}
</td></tr>
${bandeauH}
<tr><td style="padding:22px 0 0 0">${piedLegalHtml(lang)}${prefsH}</td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}
