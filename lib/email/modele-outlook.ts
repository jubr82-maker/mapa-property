// Modele d'e-mail client rempli a la main pour Outlook (C2, 27 dec. 2026).
// Meme publipostage et meme signature que les envois du site ; aucun contact
// du CRM n'est lu. Fonction pure.
// Janv. 2027 : document a demander (liste fermee) et message retouche par
// Julien pour cette seule personne, sans changer le modele.
import { SIGNATURE } from "@/lib/email/layout";
import { adresseValable, type EmailPret } from "@/lib/email/outlook";
import { composerEmail, estLigneSalutation, remplirModele, type BienSelection, type Civilite, type DonneesContact } from "@/lib/email/publipostage";
import type { LangueEmail, TexteModele } from "@/lib/email/modeles-clients";
import { findOfficialCommune } from "@/lib/estimation/coverage";

export interface SaisieModele {
  email: string;
  civilite: string;
  prenom: string;
  nom: string;
  type: string;
  commune: string;
  role: string;
  biens: string[];
  /** Code du document a demander (lib/email/documents-client.ts). */
  piece: string;
  /** Objet et message ecrits pour cette personne ; vides : le texte du modele. */
  objet: string;
  message: string;
}
export const TYPES_MODELE = ["maison", "appartement"] as const;
export const MESSAGE_MAX = 6000;

// Sans fiche de contact, pas de lien signe : le choix revient par e-mail.
const SUJETS: Record<LangueEmail, { oui: string; non: string }> = {
  fr: { oui: "Oui, gardons le contact", non: "Non merci, ne plus me contacter" },
  en: { oui: "Yes, let us stay in touch", non: "No thank you, please do not contact me again" },
  de: { oui: "Ja, bleiben wir in Kontakt", non: "Nein danke, bitte nicht mehr kontaktieren" },
  lb: { oui: "Jo, loosst eis a Kontakt bleiwen", non: "Nee merci, w.e.g. net méi kontaktéieren" },
};
const mailto = (sujet: string) => `mailto:${SIGNATURE.email}?subject=${encodeURIComponent(sujet)}`;

const net = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\r\n<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Message de plusieurs paragraphes : les retours a la ligne restent. */
const netMessage = (v: unknown) => (typeof v === "string" ? v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F<>]+/g, " ").trim().slice(0, MESSAGE_MAX) : "");

/** Saisie du navigateur, nettoyee ; null si l'adresse ecrite n'en est pas une. */
export function lireSaisie(x: unknown): SaisieModele | null {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const s: SaisieModele = {
    email: net(o.email, 200),
    civilite: net(o.civilite, 10),
    prenom: net(o.prenom, 60),
    nom: net(o.nom, 80),
    type: net(o.type, 20),
    commune: net(o.commune, 80),
    role: net(o.role, 20),
    biens: Array.isArray(o.biens) ? o.biens.filter((b): b is string => typeof b === "string").slice(0, 5) : [],
    piece: net(o.piece, 60),
    objet: net(o.objet, 200),
    message: netMessage(o.message),
  };
  return s.email && !adresseValable(s.email) ? null : s;
}

/** `document` : nom du papier demande, deja dans la langue de l'e-mail. */
export function donneesSaisie(l: LangueEmail, s: SaisieModele, document: string | null = null): DonneesContact {
  const civilite: Civilite = s.civilite === "Mme" ? "madame" : s.civilite === "M" ? "monsieur" : null;
  const type = (TYPES_MODELE as readonly string[]).includes(s.type) ? s.type : null;
  const commune = findOfficialCommune(s.commune);
  const bien = { type, commune };
  return {
    civilite,
    nom: s.nom || null,
    prenom: s.prenom || null,
    saluerPrenom: false,
    langue: l,
    recherche: bien,
    vend: bien,
    demande: { ...bien, reference: null },
    affaire: { type: "vente", role: s.role === "acquereur" ? "acquereur" : "vendeur", typeBien: type, commune },
    communeAdresse: commune,
    document,
  };
}

/** Objet et message du modele deja remplis, prets a etre retouches ; la salutation, la signature et les choix sont ajoutes ensuite. null : une donnee manque. */
export function messageRempli(id: string, l: LangueEmail, texte: TexteModele, s: SaisieModele, document: string | null = null): { objet: string; message: string } | null {
  const r = remplirModele(id, l, texte, donneesSaisie(l, s, document));
  return r.ok ? { objet: r.email.objet, message: r.email.paragraphes.map((p) => (typeof p === "string" ? p : p.texte)).join("\n\n") } : null;
}

/** Texte du modele, ou celui que Julien a ecrit pour cette personne (la salutation du modele reste). */
function texteChoisi(texte: TexteModele, s: SaisieModele): TexteModele {
  const message = s.message.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  return {
    objet: s.objet || texte.objet,
    paragraphes: message.length ? [...(estLigneSalutation(texte.paragraphes[0]) ? [texte.paragraphes[0]] : []), ...message] : texte.paragraphes,
  };
}

export function modelePourOutlook(id: string, l: LangueEmail, texte: TexteModele, s: SaisieModele, biens: readonly BienSelection[], document: string | null = null): { ok: true; email: EmailPret } | { ok: false; raison: string } {
  const r = composerEmail(id, l, texteChoisi(texte, s), donneesSaisie(l, s, document), { oui: mailto(SUJETS[l].oui), non: mailto(SUJETS[l].non) }, { biens });
  if (!r.ok) return { ok: false, raison: r.raison === "biens_manquants" || r.raison === "document_manquant" ? r.raison : "modele" };
  return { ok: true, email: { to: s.email, objet: r.email.objet, html: r.email.html, text: r.email.text } };
}
