// Chantier 2A (dec. 2026) : e-mail des documents client. Il part UNIQUEMENT
// vers l'adresse de Julien, qui relit puis transfere lui-meme au client.
// Jamais d'envoi direct au client : toute autre adresse est refusee ici, et
// la base le refuse aussi (envois_documents_client.destinataire).
import { luxembourgIsoDate } from "@/lib/datetime";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AffaireComplete } from "@/lib/conformite/donnees";
import { langueDoc, type FichierGenere, type LangueDoc } from "@/lib/conformite/documents/generer";
import { sendMail, type SendMailArgs, type SendMailResult } from "@/lib/email/smtp";
import { insecable } from "@/lib/format/numbers";
import { emailClient } from "@/lib/email/layout";

export const DESTINATAIRE_DOCUMENTS = "J.Brebion@mapagroup.org";

/** Seule l'adresse de Julien est acceptee (casse ignoree, une seule adresse). */
export function destinataireAutorise(to: unknown): to is string {
  if (typeof to !== "string") return false;
  if (/[\s,;<>\r\n]/.test(to)) return false;
  return to.toLowerCase() === DESTINATAIRE_DOCUMENTS.toLowerCase();
}

type RoleMail = "vendeur" | "acquereur" | "bailleur" | "locataire" | "mandataire";

type TextesMail = {
  objet: Record<RoleMail, { vente: string; location: string }>;
  sujet: (debut: string, commune: string | null) => string;
  accueil: Record<RoleMail, string>;
  /** Etape avant laquelle les documents doivent revenir. */
  avant: { compromis: string; bail: string; acte: string; entree: string };
  retour: (date: string, avant: string) => string;
  retourSansDate: (avant: string) => string;
  dates: string;
  loi: string;
  jointes: string;
  fichier: { questionnairePdf: string; questionnaireDocx: string; pieces: string; notice: string; autre: string };
  remplir: string;
  confidentiel: string;
  appel: string;
};

/**
 * Textes de l'e-mail dans la langue du client (audit G38). Les phrases sur la
 * loi, le remplissage et la confidentialite sont celles du pack d'un contact
 * (lib/crm/pack.ts). En allemand, le corps suit « Guten Tag, » : minuscule.
 */
const TEXTES_MAIL: Record<LangueDoc, TextesMail> = {
  fr: {
    objet: {
      acquereur: { vente: "Votre achat", location: "Votre location" },
      vendeur: { vente: "Votre vente", location: "Votre mise en location" },
      bailleur: { vente: "Votre vente", location: "Votre mise en location" },
      locataire: { vente: "Votre achat", location: "Votre location" },
      mandataire: { vente: "La vente", location: "La location" },
    },
    sujet: (debut, commune) => `${debut}${commune ? ` à ${commune}` : ""} : les documents à compléter`,
    accueil: {
      acquereur: "Merci pour votre confiance dans votre projet d'achat.",
      vendeur: "Merci pour votre confiance dans la vente de votre bien.",
      bailleur: "Merci pour votre confiance dans la mise en location de votre bien.",
      locataire: "Merci pour votre confiance dans votre projet de location.",
      mandataire: "Merci pour votre aide dans ce dossier.",
    },
    avant: { compromis: "la signature du compromis", bail: "la signature du bail", acte: "la signature de l'acte notarié", entree: "l'entrée dans les lieux" },
    retour: (date, avant) => `L'idéal est de nous les renvoyer au plus tard le ${date}, soit deux jours avant ${avant}.`,
    retourSansDate: (avant) => `L'idéal est de nous les renvoyer au plus tard deux jours avant ${avant}.`,
    dates: "fr-FR",
    loi: "Au Luxembourg, la loi contre le blanchiment d'argent oblige tous les agents immobiliers à vérifier l'identité de leurs clients et, selon l'opération, l'origine des fonds. C'est une obligation légale qui s'applique à tous, elle ne traduit aucune méfiance à votre égard.",
    jointes: "Vous trouverez en pièces jointes :",
    fichier: {
      questionnairePdf: "le questionnaire client, à remplir directement sur ordinateur ou sur téléphone",
      questionnaireDocx: "le même questionnaire en version Word, si vous préférez ce format",
      pieces: "la liste des documents à nous fournir pour votre situation",
      notice: "la notice sur vos données personnelles",
      autre: "un document",
    },
    remplir: "Vous pouvez remplir le questionnaire au choix en PDF, directement sur ordinateur ou sur téléphone, ou en Word, puis nous le renvoyer signé.",
    confidentiel:
      "Vos informations restent strictement confidentielles. Elles ne servent qu'à votre dossier et ne sont transmises qu'aux personnes et autorités prévues par la loi. Nous les conservons cinq ans après la fin de l'opération, comme la loi l'impose, puis elles sont supprimées.",
    appel: "Si une question n'est pas claire ou si vous préférez en parler de vive voix, n'hésitez pas à m'appeler.",
  },
  en: {
    objet: {
      acquereur: { vente: "Your purchase", location: "Your rental" },
      vendeur: { vente: "Your sale", location: "Letting your property" },
      bailleur: { vente: "Your sale", location: "Letting your property" },
      locataire: { vente: "Your purchase", location: "Your rental" },
      mandataire: { vente: "The sale", location: "The rental" },
    },
    sujet: (debut, commune) => `${debut}${commune ? ` in ${commune}` : ""}: the documents to complete`,
    accueil: {
      acquereur: "Thank you for trusting us with your purchase.",
      vendeur: "Thank you for trusting us with the sale of your property.",
      bailleur: "Thank you for trusting us with the letting of your property.",
      locataire: "Thank you for trusting us with your rental project.",
      mandataire: "Thank you for your help with this file.",
    },
    avant: { compromis: "the signing of the preliminary sale agreement", bail: "the signing of the lease", acte: "the signing of the notarial deed", entree: "the move-in date" },
    retour: (date, avant) => `Ideally, please send them back to us by ${date} at the latest, two days before ${avant}.`,
    retourSansDate: (avant) => `Ideally, please send them back to us at least two days before ${avant}.`,
    dates: "en-GB",
    loi: "In Luxembourg, the anti-money laundering law requires every real estate agent to check the identity of its clients and, depending on the transaction, the origin of the funds. This legal obligation applies to everyone and does not reflect any distrust towards you.",
    jointes: "Please find attached:",
    fichier: {
      questionnairePdf: "the client questionnaire, to fill in directly on a computer or a phone",
      questionnaireDocx: "the same questionnaire in Word, if you prefer this format",
      pieces: "the list of documents to provide for your situation",
      notice: "the notice about your personal data",
      autre: "a document",
    },
    remplir: "You can fill in the questionnaire either as a PDF, directly on a computer or a phone, or in Word, then send it back to us signed.",
    confidentiel:
      "Your information remains strictly confidential. It is used only for your file and is shared only with the persons and authorities provided for by law. We keep it for five years after the end of the transaction, as the law requires, and then delete it.",
    appel: "If anything is unclear or if you would rather talk it through, please feel free to call me.",
  },
  de: {
    objet: {
      acquereur: { vente: "Ihr Kauf", location: "Ihre Anmietung" },
      vendeur: { vente: "Ihr Verkauf", location: "Ihre Vermietung" },
      bailleur: { vente: "Ihr Verkauf", location: "Ihre Vermietung" },
      locataire: { vente: "Ihr Kauf", location: "Ihre Anmietung" },
      mandataire: { vente: "Der Verkauf", location: "Die Vermietung" },
    },
    sujet: (debut, commune) => `${debut}${commune ? ` in ${commune}` : ""}: die auszufüllenden Unterlagen`,
    accueil: {
      acquereur: "vielen Dank für Ihr Vertrauen bei Ihrem Kaufvorhaben.",
      vendeur: "vielen Dank für Ihr Vertrauen beim Verkauf Ihrer Immobilie.",
      bailleur: "vielen Dank für Ihr Vertrauen bei der Vermietung Ihrer Immobilie.",
      locataire: "vielen Dank für Ihr Vertrauen bei Ihrer Anmietung.",
      mandataire: "vielen Dank für Ihre Unterstützung in dieser Angelegenheit.",
    },
    avant: { compromis: "der Unterzeichnung des Vorvertrags", bail: "der Unterzeichnung des Mietvertrags", acte: "der Unterzeichnung der notariellen Urkunde", entree: "dem Einzug" },
    retour: (date, avant) => `Bitte senden Sie uns die Unterlagen möglichst bis spätestens ${date} zurück, also zwei Tage vor ${avant}.`,
    retourSansDate: (avant) => `Bitte senden Sie uns die Unterlagen möglichst spätestens zwei Tage vor ${avant} zurück.`,
    dates: "de-DE",
    loi: "In Luxemburg verpflichtet das Gesetz zur Bekämpfung der Geldwäsche alle Immobilienmakler, die Identität ihrer Kunden und, je nach Geschäft, die Herkunft der Mittel zu prüfen. Diese gesetzliche Pflicht gilt für alle und ist kein Ausdruck von Misstrauen Ihnen gegenüber.",
    jointes: "Im Anhang finden Sie:",
    fichier: {
      questionnairePdf: "den Fragebogen, direkt am Computer oder Telefon auszufüllen",
      questionnaireDocx: "denselben Fragebogen in Word, falls Sie dieses Format bevorzugen",
      pieces: "die Liste der Unterlagen, die wir in Ihrem Fall benötigen",
      notice: "das Merkblatt zu Ihren personenbezogenen Daten",
      autre: "ein Dokument",
    },
    remplir: "Sie können den Fragebogen als PDF direkt am Computer oder Telefon oder in Word ausfüllen und uns unterschrieben zurücksenden.",
    confidentiel:
      "Ihre Angaben bleiben streng vertraulich. Sie dienen nur Ihrer Akte und werden nur an die gesetzlich vorgesehenen Personen und Behörden weitergegeben. Wir bewahren sie fünf Jahre nach Abschluss des Geschäfts auf, wie es das Gesetz verlangt, und löschen sie danach.",
    appel: "Wenn etwas unklar ist oder Sie lieber persönlich darüber sprechen möchten, rufen Sie mich gerne an.",
  },
};

export function sujetMail(typeAffaire: AffaireComplete["affaire"]["type_affaire"], role: RoleMail, commune: string | null, langue: LangueDoc = "fr"): string {
  const t = TEXTES_MAIL[langue];
  return t.sujet(t.objet[role][typeAffaire === "vente" ? "vente" : "location"], commune?.trim() || null);
}

/** Date de retour ideale : deux jours avant le compromis (ou le bail). */
export function dateRetourIdeale(dateSignature: string | null): Date | null {
  if (!dateSignature || !/^\d{4}-\d{2}-\d{2}/.test(dateSignature)) return null;
  const d = new Date(`${dateSignature.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 2);
  return d;
}

// Finitions (dec. 2026) : espaces insecables, la date ne se coupe jamais
// (apercu du mail dans l'admin, et le mail lui-meme).
const dateLongue = (d: Date, locale: string) => insecable(new Intl.DateTimeFormat(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d));

function libelleFichier(nom: string, t: TextesMail["fichier"]): string {
  if (/^MAPA-Questionnaire-client-.*\.pdf$/.test(nom)) return t.questionnairePdf;
  if (/^MAPA-Questionnaire-client-.*\.docx$/.test(nom)) return t.questionnaireDocx;
  if (nom.startsWith("MAPA-Pieces-a-fournir-")) return t.pieces;
  if (nom.startsWith("MAPA-Notice-donnees-personnelles")) return t.notice;
  return t.autre;
}

/**
 * Prochaine etape pour la date de retour du mail : le compromis (ou le bail)
 * s'il n'est pas signe ; sinon l'acte notarie (ou l'entree dans les lieux).
 * Date deja passee (retour ideal avant aujourd'hui) : pas de date.
 */
export function signaturePourMail(a: AffaireComplete, maintenant = new Date()): { dateSignature: string | null; etape: "compromis" | "acte" } {
  const signe = a.details?.compromisEtat === "signe";
  const etape = signe ? "acte" : "compromis";
  const date = signe ? (a.details?.acteDate ?? null) : a.affaire.date_compromis_prevue;
  const retour = dateRetourIdeale(date);
  const aujourdhui = luxembourgIsoDate(maintenant);
  return { dateSignature: retour && retour.toISOString().slice(0, 10) >= aujourdhui ? date : null, etape };
}

function contenuMail(o: { typeAffaire: AffaireComplete["affaire"]["type_affaire"]; role: RoleMail; dateSignature: string | null; etape?: "compromis" | "acte"; fichiers: string[]; /** Langue du client ; absente : francais. */ langue?: LangueDoc }): string {
  const t = TEXTES_MAIL[o.langue ?? "fr"];
  const vente = o.typeAffaire === "vente";
  const avant = t.avant[o.etape === "acte" ? (vente ? "acte" : "entree") : vente ? "compromis" : "bail"];
  const retour = dateRetourIdeale(o.dateSignature);
  const quand = retour ? t.retour(dateLongue(retour, t.dates), avant) : t.retourSansDate(avant);
  const aQuestionnaire = o.fichiers.some((f) => f.startsWith("MAPA-Questionnaire-client-"));
  // Etape 11 (dec. 2026) : contenu seul ; « Bonjour, », formule de fin et
  // signature de Julien viennent du modele unique des e-mails clients.
  const lignes = [
    o.role === "vendeur" && !vente ? t.accueil.bailleur : o.role === "bailleur" && vente ? t.accueil.vendeur : t.accueil[o.role],
    "",
    t.loi,
    "",
    t.jointes,
    ...o.fichiers.map((f, i) => `${i + 1}. ${libelleFichier(f, t.fichier)} (${f})`),
    "",
    ...(aQuestionnaire ? [t.remplir, ""] : []),
    quand,
    "",
    t.confidentiel,
    "",
    t.appel,
  ];
  return lignes.join("\n");
}

/** E-mail complet (texte et HTML) par le modele unique des e-mails clients. */
export function mailDocuments(o: Parameters<typeof contenuMail>[0]): { text: string; html: string } {
  return emailClient({ lang: o.langue ?? "fr", corps: contenuMail(o) });
}

/** Texte complet de l'e-mail (apercu dans l'admin et envoi). */
export function corpsMail(o: Parameters<typeof contenuMail>[0]): string {
  return mailDocuments(o).text;
}

export type EnvoiDocuments = {
  affaire: AffaireComplete;
  partieId: string;
  langue: LangueDoc;
  fichiers: FichierGenere[];
  envoyePar: string;
  /** Pour les tests : remplace l'envoi reel. */
  envoyer?: (args: SendMailArgs) => Promise<SendMailResult>;
};

/**
 * Envoie les documents a Julien et inscrit l'envoi dans
 * envois_documents_client. Le destinataire est fixe dans le code.
 */
export async function envoyerDocumentsAJulien(svc: SupabaseClient, e: EnvoiDocuments, to: string = DESTINATAIRE_DOCUMENTS): Promise<{ ok: boolean; erreur?: string }> {
  if (!destinataireAutorise(to)) return { ok: false, erreur: "destinataire_refuse" };
  const partie = e.affaire.parties.find((p) => p.id === e.partieId);
  if (!partie) return { ok: false, erreur: "partie_introuvable" };
  const noms = e.fichiers.map((f) => f.nom);
  // Langue du client pour l'e-mail, meme si ses documents partent encore en
  // francais (traduction non validee) : comme le pack d'un contact (audit G38).
  const langue = langueDoc(partie.contact.langue);
  const args: SendMailArgs = {
    to: DESTINATAIRE_DOCUMENTS,
    subject: sujetMail(e.affaire.affaire.type_affaire, partie.role, e.affaire.bien?.commune ?? null, langue),
    ...mailDocuments({ typeAffaire: e.affaire.affaire.type_affaire, role: partie.role, ...signaturePourMail(e.affaire), fichiers: noms, langue }),
    kind: "documents_client",
    locale: langue,
    attachments: e.fichiers.map((f) => ({ filename: f.nom, content: Buffer.from(f.contenu), contentType: f.type })),
  };
  // Seconde barriere juste avant l'envoi.
  if (!destinataireAutorise(args.to)) return { ok: false, erreur: "destinataire_refuse" };
  const r = await (e.envoyer ?? sendMail)(args);
  const { error } = await svc.from("envois_documents_client").insert({
    affaire_id: e.affaire.affaire.id,
    partie_id: e.partieId,
    documents: noms,
    langue: e.langue,
    destinataire: DESTINATAIRE_DOCUMENTS,
    resultat: r.ok ? "envoye" : "echec",
    envoye_par: e.envoyePar,
  });
  if (error) console.error("[conformite/mail] envoi non inscrit", { code: error.code });
  return r.ok ? { ok: true } : { ok: false, erreur: r.error ?? "envoi_echoue" };
}
