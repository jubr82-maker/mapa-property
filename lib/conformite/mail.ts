// Chantier 2A (dec. 2026) : e-mail des documents client. Il part UNIQUEMENT
// vers l'adresse de Julien, qui relit puis transfere lui-meme au client.
// Jamais d'envoi direct au client : toute autre adresse est refusee ici, et
// la base le refuse aussi (envois_documents_client.destinataire).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AffaireComplete } from "@/lib/conformite/donnees";
import type { FichierGenere, LangueDoc } from "@/lib/conformite/documents/generer";
import { sendMail, type SendMailArgs, type SendMailResult } from "@/lib/email/smtp";
import { insecable } from "@/lib/format/numbers";

export const DESTINATAIRE_DOCUMENTS = "J.Brebion@mapagroup.org";

/** Seule l'adresse de Julien est acceptee (casse ignoree, une seule adresse). */
export function destinataireAutorise(to: unknown): to is string {
  if (typeof to !== "string") return false;
  if (/[\s,;<>\r\n]/.test(to)) return false;
  return to.toLowerCase() === DESTINATAIRE_DOCUMENTS.toLowerCase();
}

type RoleMail = "vendeur" | "acquereur" | "bailleur" | "locataire" | "mandataire";

const OBJET: Record<RoleMail, { vente: string; location: string }> = {
  acquereur: { vente: "Votre achat", location: "Votre location" },
  vendeur: { vente: "Votre vente", location: "Votre mise en location" },
  bailleur: { vente: "Votre vente", location: "Votre mise en location" },
  locataire: { vente: "Votre achat", location: "Votre location" },
  mandataire: { vente: "La vente", location: "La location" },
};

export function sujetMail(typeAffaire: AffaireComplete["affaire"]["type_affaire"], role: RoleMail, commune: string | null): string {
  const genre = typeAffaire === "vente" ? "vente" : "location";
  const debut = OBJET[role][genre];
  const lieu = commune && commune.trim() ? ` à ${commune.trim()}` : "";
  return `${debut}${lieu} : les documents à compléter`;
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
const dateLongue = (d: Date) => insecable(new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d));

function libelleFichier(nom: string): string {
  if (/^MAPA-Questionnaire-client-.*\.pdf$/.test(nom)) return "le questionnaire client, à remplir directement sur ordinateur ou sur téléphone";
  if (/^MAPA-Questionnaire-client-.*\.docx$/.test(nom)) return "le même questionnaire en version Word, si vous préférez ce format";
  if (nom.startsWith("MAPA-Pieces-a-fournir-")) return "la liste des documents à nous fournir pour votre situation";
  if (nom.startsWith("MAPA-Notice-donnees-personnelles")) return "la notice sur vos données personnelles";
  return "un document";
}

/** Corps du message, en francais simple et au vouvoiement. */
const ACCUEIL: Record<RoleMail, string> = {
  acquereur: "Merci pour votre confiance dans votre projet d'achat.",
  vendeur: "Merci pour votre confiance dans la vente de votre bien.",
  bailleur: "Merci pour votre confiance dans la mise en location de votre bien.",
  locataire: "Merci pour votre confiance dans votre projet de location.",
  mandataire: "Merci pour votre aide dans ce dossier.",
};

export function corpsMail(o: { typeAffaire: AffaireComplete["affaire"]["type_affaire"]; role: RoleMail; dateSignature: string | null; fichiers: string[] }): string {
  const vente = o.typeAffaire === "vente";
  const acte = vente ? "du compromis" : "du bail";
  const retour = dateRetourIdeale(o.dateSignature);
  const quand = retour
    ? `L'idéal est de nous les renvoyer au plus tard le ${dateLongue(retour)}, soit deux jours avant la signature ${acte}.`
    : `L'idéal est de nous les renvoyer au plus tard deux jours avant la signature ${acte}.`;
  const aQuestionnaire = o.fichiers.some((f) => f.startsWith("MAPA-Questionnaire-client-"));
  const lignes = [
    "Bonjour,",
    "",
    o.role === "vendeur" && !vente ? ACCUEIL.bailleur : o.role === "bailleur" && vente ? ACCUEIL.vendeur : ACCUEIL[o.role],
    "",
    "Au Luxembourg, la loi contre le blanchiment d'argent oblige tous les agents immobiliers à vérifier l'identité de leurs clients et, selon l'opération, l'origine des fonds. C'est une obligation légale qui s'applique à tous, elle ne traduit aucune méfiance à votre égard.",
    "",
    "Vous trouverez en pièces jointes :",
    ...o.fichiers.map((f, i) => `${i + 1}. ${libelleFichier(f)} (${f})`),
    "",
    ...(aQuestionnaire ? ["Vous pouvez remplir le questionnaire au choix en PDF, directement sur ordinateur ou sur téléphone, ou en Word, puis nous le renvoyer signé.", ""] : []),
    quand,
    "",
    "Vos informations restent strictement confidentielles. Elles ne servent qu'à votre dossier et ne sont transmises qu'aux personnes et autorités prévues par la loi. Nous les conservons cinq ans après la fin de l'opération, comme la loi l'impose, puis elles sont supprimées.",
    "",
    "Si une question n'est pas claire ou si vous préférez en parler de vive voix, n'hésitez pas à m'appeler.",
    "",
    "Bien cordialement,",
    "",
    "Julien Brebion, MAPA Property",
  ];
  return lignes.join("\n");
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
  const args: SendMailArgs = {
    to: DESTINATAIRE_DOCUMENTS,
    subject: sujetMail(e.affaire.affaire.type_affaire, partie.role, e.affaire.bien?.commune ?? null),
    text: corpsMail({ typeAffaire: e.affaire.affaire.type_affaire, role: partie.role, dateSignature: e.affaire.affaire.date_compromis_prevue, fichiers: noms }),
    kind: "documents_client",
    locale: "fr",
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
