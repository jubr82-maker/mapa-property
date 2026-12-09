// Chantier 2A (dec. 2026) : production des documents remis a un client
// pour une partie d'une affaire : questionnaire (PDF a remplir + Word),
// liste des pieces (PDF) et notice donnees personnelles (PDF).
// Pre-remplissage depuis le CRM : identite, coordonnees, role, bien, prix,
// notaire. Les versions anglaise et allemande ne sont produites pour un envoi
// que si leur traduction est validee dans conformite_reglages.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AffaireComplete, ContactOuvert } from "@/lib/conformite/donnees";
import { rendreDocx } from "@/lib/conformite/documents/docx";
import { rendrePdf } from "@/lib/conformite/documents/pdf";
import { listePieces, type SituationPieces } from "@/lib/conformite/documents/pieces";
import { noticeDonnees } from "@/lib/conformite/documents/notice";
import { questionnairePersonne, questionnaireSociete, type Prerempli, type RolePrincipal } from "@/lib/conformite/documents/questionnaires";
import { DE } from "@/lib/conformite/documents/textes-de";
import { EN } from "@/lib/conformite/documents/textes-en";
import { FR, type Textes } from "@/lib/conformite/documents/textes-fr";

export type LangueDoc = "fr" | "en" | "de";
export const TEXTES: Record<LangueDoc, Textes> = { fr: FR, en: EN, de: DE };

export type ReglagesTraduction = { traduction_en_validee: boolean; traduction_de_validee: boolean };

/** Le francais est toujours permis ; l'anglais et l'allemand une fois valides. */
export function langueAutorisee(langue: LangueDoc, r: ReglagesTraduction | null): boolean {
  if (langue === "fr") return true;
  if (!r) return false;
  return langue === "en" ? r.traduction_en_validee === true : r.traduction_de_validee === true;
}

export async function chargerReglagesTraduction(svc: SupabaseClient): Promise<ReglagesTraduction | null> {
  const { data, error } = await svc.from("conformite_reglages").select("traduction_en_validee,traduction_de_validee").eq("id", 1).maybeSingle();
  if (error || !data) return null;
  return data as ReglagesTraduction;
}

/** 1234567.5 -> "1 234 568" (espaces simples, lisibles dans tous les PDF). */
export function montant(n: number | null | undefined): string | null {
  if (n === null || n === undefined || !Number.isFinite(n)) return null;
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** "2026-12-09" -> "09/12/2026". */
export function dateCourte(v: string | Date | null | undefined): string | null {
  if (!v) return null;
  const iso = v instanceof Date ? v.toISOString() : v;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

const NOM_ROLE: Record<string, string> = { vendeur: "Vendeur", acquereur: "Acquereur", bailleur: "Bailleur", locataire: "Locataire", mandataire: "Mandataire" };

/** Noms de fichier imposes (identiques dans les trois langues). */
export function nomsFichiers(referenceAffaire: string, role: string) {
  return {
    questionnairePdf: `${FR.fichiers.questionnaire}-${referenceAffaire}.pdf`,
    questionnaireDocx: `${FR.fichiers.questionnaire}-${referenceAffaire}.docx`,
    pieces: `${FR.fichiers.pieces}-${NOM_ROLE[role] ?? "Client"}.pdf`,
    notice: `${FR.fichiers.notice}.pdf`,
  };
}

function nomComplet(c: ContactOuvert | null): string | null {
  if (!c) return null;
  const n = [c.prenom, c.nom].filter((x) => x && x.trim()).join(" ").trim();
  return n || null;
}

export function prerempliDepuis(a: AffaireComplete, partieId: string, langue: LangueDoc): Prerempli | null {
  const p = a.parties.find((x) => x.id === partieId);
  if (!p) return null;
  const c = p.contact;
  const commune = a.bien?.commune ?? null;
  return {
    langue,
    referenceAffaire: a.affaire.reference,
    role: p.role === "mandataire" ? null : (p.role as RolePrincipal),
    identite: {
      nom: c.nom,
      prenom: c.prenom,
      dateNaissance: dateCourte(c.date_naissance),
      lieuNaissance: c.lieu_naissance,
      nationalite: c.nationalite,
      adresse: c.adresse,
      telephone: c.telephone,
      email: c.email,
    },
    bien: {
      adresse: commune,
      prix: montant(a.affaire.prix),
      date: dateCourte(a.affaire.date_compromis_prevue),
      notaire: a.affaire.notaire,
    },
  };
}

export type FichierGenere = { nom: string; type: "application/pdf" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"; contenu: Uint8Array };

export type ResultatDocuments = { ok: true; langue: LangueDoc; fichiers: FichierGenere[] } | { ok: false; erreur: "partie_introuvable" | "traduction_non_validee" };

/**
 * Documents a remettre a une partie. `reglages` vient de conformite_reglages :
 * sans validation, une demande en anglais ou en allemand est refusee.
 */
export async function genererDocumentsClient(
  a: AffaireComplete,
  partieId: string,
  opts: { langue?: LangueDoc; reglages: ReglagesTraduction | null; maintenant?: Date },
): Promise<ResultatDocuments> {
  const p = a.parties.find((x) => x.id === partieId);
  if (!p) return { ok: false, erreur: "partie_introuvable" };
  const langue: LangueDoc = opts.langue ?? p.contact.langue ?? "fr";
  if (!langueAutorisee(langue, opts.reglages)) return { ok: false, erreur: "traduction_non_validee" };
  const t = TEXTES[langue];
  const maintenant = opts.maintenant ?? new Date();
  const pre = prerempliDepuis(a, partieId, langue)!;
  const estSociete = p.societe !== null || p.contact.type_contact === "societe";
  const noms = nomsFichiers(a.affaire.reference, p.role);
  const fichiers: FichierGenere[] = [];

  if (p.role !== "mandataire") {
    const soc = p.societe ?? (p.contact.type_contact === "societe" ? p.contact : null);
    const q = estSociete
      ? questionnaireSociete(t, { ...pre, societe: { denomination: soc?.nom ?? null, siege: soc?.adresse ?? null, telephone: soc?.telephone ?? null, email: soc?.email ?? null } })
      : questionnairePersonne(t, pre);
    fichiers.push({ nom: noms.questionnairePdf, type: "application/pdf", contenu: await rendrePdf(q, { date: maintenant }) });
    fichiers.push({ nom: noms.questionnaireDocx, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", contenu: new Uint8Array(await rendreDocx(q)) });
  }

  const situation: SituationPieces = {
    langue,
    role: p.role,
    typeClient: estSociete ? "societe" : "personne_physique",
    avecPret: p.avec_pret,
    mandataire: a.parties.some((x) => x.role === "mandataire"),
    typeAffaire: a.affaire.type_affaire,
    referenceAffaire: a.affaire.reference,
  };
  fichiers.push({ nom: noms.pieces, type: "application/pdf", contenu: await rendrePdf(listePieces(t, situation), { date: maintenant }) });
  fichiers.push({
    nom: noms.notice,
    type: "application/pdf",
    contenu: await rendrePdf(noticeDonnees(t, { langue, nomClient: nomComplet(p.contact), dateRemise: dateCourte(maintenant) ?? "" }), { date: maintenant }),
  });
  return { ok: true, langue, fichiers };
}
