// Avis de valeur d'une demande, cote serveur (27 dec. 2026) : chargement,
// enregistrement des changements de Julien, PDF, e-mail. Toujours appele
// apres le controle de la session admin. Aucune IA.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ErreurPage } from "@/lib/admin/erreur-page";
import type { ReplyLang } from "@/lib/estimation/estimate-questionnaire-logic";
import { accordDemande } from "@/lib/email/accord-demande";
import { emailClient } from "@/lib/email/layout";
import type { EmailPret } from "@/lib/email/outlook";
import type { SendMailArgs } from "@/lib/email/smtp";
import { appliquerChangements, echeanceAvis, preparerAvis, type Avis } from "@/lib/estimation/avis";
import { calculerAvis } from "@/lib/estimation/avis-calcul";
import { chargerReglages, langueReponse, lireAvis, lirePrixImportes, type AvisEnBase, type ReglagesLus, type StatutAvis } from "@/lib/estimation/avis-donnees";
import { phraseVisite, textesEstimation } from "@/lib/estimation/avis-textes";
import { parcoursDe, tarifsDepuis, type TarifsVisite } from "@/lib/estimation/tarifs-visite";
import { generateValueOpinionPdf } from "@/lib/estimation/value-opinion-generate";
import type { ValueOpinionEstimation } from "@/lib/estimation/value-opinion-pdf";
import { ouvrirFormulaire } from "@/lib/security/formulaires-crypto";
import { supabaseService } from "@/lib/supabase-service";

export interface DemandeEstimation {
  id: string;
  created_at: string;
  contact_name: string | null;
  contact_email: string | null;
  consent: boolean | null;
  locale: string | null;
  inputs: Record<string, unknown>;
  client_output: unknown;
  internal_output: unknown;
}

export interface DossierAvis {
  demande: DemandeEstimation;
  /** null : type de bien sans calcul prepare (anciennes demandes), ou lecture en panne (`panne`). */
  avis: Avis | null;
  /** Reglages, prix importes ou avis illisibles : aucun avis n'est calcule avec de fausses valeurs (I81). */
  panne: boolean;
  langue: ReplyLang;
  statut: StatutAvis;
  recuLe: string;
  echeance: string;
  valideLe: string | null;
  /** false : SQL 70 pas encore lance, rien ne peut etre enregistre. */
  disponible: boolean;
  /** Avis deja en base, ou seulement calcule a l'ouverture. */
  enBase: boolean;
  /** Tarifs du jour de la visite sans projet de vente ; null : illisibles, aucun prix ne part. */
  tarifs: TarifsVisite | null;
}

/** Avis d'une demande : celui en base, sinon calcule maintenant avec les reglages du jour. */
export async function dossierDe(sb: SupabaseClient, demande: DemandeEstimation, lus?: ReglagesLus): Promise<DossierAvis> {
  const [{ ligne, disponible, panne: avisIllisible }, { reglages: r, panne: reglagesIllisibles }] = await Promise.all([lireAvis(sb, demande.id), lus ?? chargerReglages(sb)]);
  const langue = ligne?.langue ?? langueReponse(demande.inputs?.replyLang, demande.locale);
  const tarifs = tarifsDepuis(r);
  if (ligne) return { demande, avis: ligne.avis, panne: false, langue, statut: ligne.statut, recuLe: ligne.recu_le, echeance: ligne.echeance, valideLe: ligne.valide_le, disponible, enBase: true, tarifs };
  const imports = avisIllisible || reglagesIllisibles ? null : await lirePrixImportes(sb);
  const avis = imports ? preparerAvis(demande.inputs ?? {}, r, { annee: new Date(demande.created_at).getFullYear(), imports }) : null;
  return { demande, avis, panne: !imports, langue, statut: "a_faire", recuLe: demande.created_at, echeance: echeanceAvis(demande.created_at).toISOString(), valideLe: null, disponible, enBase: false, tarifs };
}

export async function chargerDossier(sb: SupabaseClient, id: string): Promise<DossierAvis | null> {
  const { data } = await sb.from("estimation_requests").select("id, created_at, contact_name, contact_email, consent, locale, inputs, client_output, internal_output").eq("id", id).maybeSingle();
  return data ? dossierDe(sb, ouvrirFormulaire("estimation_requests", data) as unknown as DemandeEstimation) : null;
}

/** Changements de l'ecran appliques a l'avis de reference ; null si une valeur est hors bornes. */
export function dossierModifie(d: DossierAvis, changements: unknown): DossierAvis | null {
  if (!d.avis) return null;
  const avis = appliquerChangements(d.avis, changements);
  if (!avis) return null;
  return { ...d, avis, langue: langueReponse((changements as { langue?: unknown }).langue, d.langue) };
}

/**
 * Range l'avis, sauf s'il est deja note envoye : la base garde ce que le client
 * a recu. L'envoi unique est decide ailleurs (lib/estimation/envoi-unique.ts).
 */
export async function rangerAvis(sb: SupabaseClient, d: DossierAvis, suite: { statut?: StatutAvis; valide?: boolean } = {}): Promise<boolean> {
  const maintenant = new Date().toISOString();
  const ligne: Partial<AvisEnBase> & { maj_le: string } = {
    estimation_id: d.demande.id,
    avis: d.avis!,
    langue: d.langue,
    recu_le: d.recuLe,
    echeance: d.echeance,
    statut: suite.statut ?? d.statut,
    maj_le: maintenant,
    ...(suite.valide ? { valide_le: maintenant } : {}),
  };
  const { data, error } = await sb.from("estimation_avis").update(ligne).eq("estimation_id", d.demande.id).neq("statut", "envoye").select("estimation_id");
  if (!error && data.length) return true;
  // Aucune ligne modifiee : pas encore en base, ou deja envoyee (la cle unique refuse alors l'ajout).
  const ajout = error ? { error } : await sb.from("estimation_avis").insert(ligne);
  if (ajout.error) console.error("[estimation_avis] enregistrement refuse", { code: ajout.error.code });
  return !ajout.error;
}

/**
 * L'avis est parti (par le site ou par Julien) : la demande n'attend plus.
 * L'ecriture passe par la cle du serveur, prise ici et jamais recue d'un appelant.
 */
export async function noterAvisParti(d: DossierAvis): Promise<boolean> {
  const sb = supabaseService();
  const range = d.statut === "envoye" || (await rangerAvis(sb, d, { statut: "envoye", valide: true }));
  const { error } = await sb.from("estimation_requests").update({ status: "avis_sent" }).eq("id", d.demande.id);
  return range && !error;
}

export const pdfAvis = (d: DossierAvis): Promise<Buffer> => generateValueOpinionPdf(d.demande as unknown as ValueOpinionEstimation, d.langue, { avis: d.avis! });

export const nomPdfAvis = (l: ReplyLang): string => `mapa-${textesEstimation(l).avis_email.fichier}.pdf`;

const visiteDe = (d: DossierAvis) => phraseVisite(d.langue, d.demande.inputs ?? {}, d.tarifs);
/** L'e-mail de l'avis contient un prix et les tarifs sont illisibles : il attend. A verifier avant tout envoi, brouillon ou copie. */
export const attendTarifs = (d: DossierAvis): boolean => visiteDe(d) === null;

/**
 * Ce qui manque avant tout envoi ou brouillon : base prete, une raison, une
 * adresse, un accord, une valeur, des tarifs lisibles. Meme regle pour l'ecran
 * d'envoi et pour le briefing. `d.avis` doit exister.
 */
export function manqueAvis(d: DossierAvis): "sql70" | "raison" | "sans_email" | "sans_accord" | "sans_valeur" | "tarifs" | null {
  if (!d.disponible) return "sql70";
  if (!parcoursDe(d.demande.inputs?.delaiVente)) return "raison";
  if (!d.demande.contact_email) return "sans_email";
  if (!accordDemande(d.demande)) return "sans_accord";
  if (!(calculerAvis(d.avis!).valeur > 0)) return "sans_valeur";
  // Tarifs illisibles : un e-mail qui contient un prix attend, l'avis reste dans Aujourd'hui.
  return attendTarifs(d) ? "tarifs" : null;
}

/** Texte de l'e-mail de l'avis : la phrase sur la visite suit le parcours du client. */
export function corpsAvis(d: DossierAvis): string {
  const visite = visiteDe(d);
  if (visite === null) throw new ErreurPage("lecture", "tarifs illisibles");
  return textesEstimation(d.langue).avis_email.body.replace("{visite}", visite);
}

/** E-mail de l'avis, avec la signature unique. Envoye par le site : modele et lien de preferences (withLayout). */
export function mailAvis(d: DossierAvis, pdf: Buffer): SendMailArgs {
  const m = textesEstimation(d.langue);
  const corps = corpsAvis(d);
  return {
    to: d.demande.contact_email ?? "",
    subject: m.avis_email.subject,
    text: emailClient({ lang: d.langue, corps, fin: m.email.signature }).text,
    corpsClient: corps,
    finClient: m.email.signature,
    kind: "estimation_client",
    locale: d.langue,
    attachments: [{ filename: nomPdfAvis(d.langue), content: pdf, contentType: "application/pdf" }],
  };
}

/** Le meme e-mail pour Outlook ; sans PDF : pour la copie, qui ne porte pas de piece jointe. */
export function brouillonAvis(d: DossierAvis, pdf?: Buffer): EmailPret {
  const m = textesEstimation(d.langue);
  const e = emailClient({ lang: d.langue, corps: corpsAvis(d), fin: m.email.signature });
  return {
    to: d.demande.contact_email ?? "",
    objet: m.avis_email.subject,
    html: e.html,
    text: e.text,
    ...(pdf ? { pieces: [{ filename: nomPdfAvis(d.langue), content: pdf, contentType: "application/pdf" }] } : {}),
  };
}
