// Modele d'e-mail client rempli a la main pour Outlook (C2, 27 dec. 2026).
// Meme publipostage et meme signature que les envois du site ; aucun contact
// du CRM n'est lu. Fonction pure.
import { SIGNATURE } from "@/lib/email/layout";
import { adresseValable, type EmailPret } from "@/lib/email/outlook";
import { composerEmail, type BienSelection, type Civilite, type DonneesContact } from "@/lib/email/publipostage";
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
}
export const TYPES_MODELE = ["maison", "appartement"] as const;

// Sans fiche de contact, pas de lien signe : le choix revient par e-mail.
const SUJETS: Record<LangueEmail, { oui: string; non: string }> = {
  fr: { oui: "Oui, gardons le contact", non: "Non merci, ne plus me contacter" },
  en: { oui: "Yes, let us stay in touch", non: "No thank you, please do not contact me again" },
  de: { oui: "Ja, bleiben wir in Kontakt", non: "Nein danke, bitte nicht mehr kontaktieren" },
  lb: { oui: "Jo, loosst eis a Kontakt bleiwen", non: "Nee merci, w.e.g. net méi kontaktéieren" },
};
const mailto = (sujet: string) => `mailto:${SIGNATURE.email}?subject=${encodeURIComponent(sujet)}`;

const net = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\r\n<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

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
  };
  return s.email && !adresseValable(s.email) ? null : s;
}

export function modelePourOutlook(id: string, l: LangueEmail, texte: TexteModele, s: SaisieModele, biens: readonly BienSelection[]): { ok: true; email: EmailPret } | { ok: false; raison: string } {
  const civilite: Civilite = s.civilite === "Mme" ? "madame" : s.civilite === "M" ? "monsieur" : null;
  const type = (TYPES_MODELE as readonly string[]).includes(s.type) ? s.type : null;
  const commune = findOfficialCommune(s.commune);
  const bien = { type, commune };
  const d: DonneesContact = {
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
  };
  const r = composerEmail(id, l, texte, d, { oui: mailto(SUJETS[l].oui), non: mailto(SUJETS[l].non) }, { biens });
  if (!r.ok) return { ok: false, raison: r.raison === "biens_manquants" ? "biens_manquants" : "modele" };
  return { ok: true, email: { to: s.email, objet: r.email.objet, html: r.email.html, text: r.email.text } };
}
