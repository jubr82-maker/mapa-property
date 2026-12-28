// Chantier 2A (dec. 2026) : production des documents remis a un client
// pour une partie d'une affaire : questionnaire (PDF a remplir + Word),
// liste des pieces (PDF) et notice donnees personnelles (PDF).
// Pre-remplissage depuis le CRM : identite, coordonnees, role, bien, prix,
// notaire. Les versions anglaise et allemande ne sont produites pour un envoi
// que si leur traduction est validee dans conformite_reglages.
import { luxembourgIsoDate } from "@/lib/datetime";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AffaireComplete, ContactOuvert } from "@/lib/conformite/donnees";
import { rendreDocx } from "@/lib/conformite/documents/docx";
import { rendrePdf } from "@/lib/conformite/documents/pdf";
import { listePieces, type SituationPieces } from "@/lib/conformite/documents/pieces";
import { noticeDonnees } from "@/lib/conformite/documents/notice";
import { questionnairePersonne, questionnaireSociete, type Prerempli, type RolePrincipal } from "@/lib/conformite/documents/questionnaires";
import { DE } from "@/lib/conformite/documents/textes-de";
import { adresseCompleteBien, champsManquants, DETAILS_VIDES, ligneActe, ligneCompromis, type ChampUtile } from "@/lib/crm/affaire-details";
import { EN } from "@/lib/conformite/documents/textes-en";
import { FR, type Textes } from "@/lib/conformite/documents/textes-fr";
import { siDefinitif } from "@/lib/documents/texte-provisoire";

export type LangueDoc = "fr" | "en" | "de";
/** Langues des documents (16 dec. 2026 : le luxembourgeois des contacts n'a pas de documents valides, francais). */
export const LANGUES_DOC: readonly LangueDoc[] = ["fr", "en", "de"];
export const estLangueDoc = (v: unknown): v is LangueDoc => v === "fr" || v === "en" || v === "de";
export const langueDoc = (v: unknown): LangueDoc => (estLangueDoc(v) ? v : "fr");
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

/** "2026-12-09" -> "09/12/2026" ; un instant : son jour a Luxembourg (audit I207). */
export function dateCourte(v: string | Date | null | undefined): string | null {
  if (!v) return null;
  const iso = v instanceof Date ? luxembourgIsoDate(v) : v;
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
  const t = TEXTES[langue];
  const d = a.details ?? DETAILS_VIDES;
  const inconnu = (k: ChampUtile) => d.inconnus.includes(k);
  // Documents exacts : adresse complete du bien, jamais la commune seule.
  const adresse = adresseCompleteBien(d.adresse, langue) ?? (inconnu("adresse") ? t.operation.aPreciser : null);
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
      adresse,
      prix: montant(a.affaire.prix) ?? (inconnu("prix") ? t.operation.aPreciser : null),
      compromis: ligneCompromis(t.operation, d.compromisEtat, a.affaire.date_compromis_prevue, inconnu("date_compromis"), luxembourgIsoDate(new Date())),
      acte: ligneActe(t.operation, d.actePrecision, d.acteDate, inconnu("date_acte")),
      notaire: a.affaire.notaire ?? (inconnu("notaire") ? t.operation.aPreciser : null),
      typeAffaire: a.affaire.type_affaire,
    },
  };
}

export type FichierGenere = { nom: string; type: "application/pdf" | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"; contenu: Uint8Array };

export type ResultatDocuments =
  | { ok: true; langue: LangueDoc; fichiers: FichierGenere[] }
  | { ok: false; erreur: "partie_introuvable" | "traduction_non_validee" | "champs_manquants" }
  /** Audit A44 : un document contient encore un texte a valider, cite dans `texte`. */
  | { ok: false; erreur: "texte_provisoire"; texte: string };

type OptionsDocuments = { langue?: LangueDoc; reglages: ReglagesTraduction | null; maintenant?: Date; /** Noms des fichiers voulus ; absent : tous. */ seulement?: readonly string[] };

/**
 * Documents a remettre a une partie. `reglages` vient de conformite_reglages :
 * sans validation, une demande en anglais ou en allemand est refusee.
 */
export async function genererDocumentsClient(a: AffaireComplete, partieId: string, opts: OptionsDocuments): Promise<ResultatDocuments> {
  const r = await siDefinitif(() => produireDocuments(a, partieId, opts));
  return r.ok ? r.valeur : r;
}

async function produireDocuments(a: AffaireComplete, partieId: string, opts: OptionsDocuments): Promise<ResultatDocuments> {
  const p = a.parties.find((x) => x.id === partieId);
  if (!p) return { ok: false, erreur: "partie_introuvable" };
  const langue: LangueDoc = langueDoc(opts.langue ?? p.contact.langue);
  if (!langueAutorisee(langue, opts.reglages)) return { ok: false, erreur: "traduction_non_validee" };
  // Documents exacts : rien ne manque avant de creer un document (adresse,
  // compromis, acte, prix, notaire si l'acte est proche), sauf champ coche
  // « inconnu pour l'instant ». SQL 55 absent : pas de controle possible.
  if (a.details?.sql55 && champsManquants(a.affaire, a.details, opts.maintenant).length) return { ok: false, erreur: "champs_manquants" };
  const t = TEXTES[langue];
  const maintenant = opts.maintenant ?? new Date();
  const pre = prerempliDepuis(a, partieId, langue)!;
  const estSociete = p.societe !== null || p.contact.type_contact === "societe";
  const noms = nomsFichiers(a.affaire.reference, p.role);
  const fichiers: FichierGenere[] = [];
  const voulu = (nom: string) => !opts.seulement || opts.seulement.includes(nom);

  if (p.role !== "mandataire") {
    const soc = p.societe ?? (p.contact.type_contact === "societe" ? p.contact : null);
    const q = estSociete
      ? questionnaireSociete(t, { ...pre, societe: { denomination: soc?.nom ?? null, siege: soc?.adresse ?? null, telephone: soc?.telephone ?? null, email: soc?.email ?? null } })
      : questionnairePersonne(t, pre);
    if (voulu(noms.questionnairePdf)) fichiers.push({ nom: noms.questionnairePdf, type: "application/pdf", contenu: await rendrePdf(q, { date: maintenant }) });
    if (voulu(noms.questionnaireDocx)) fichiers.push({ nom: noms.questionnaireDocx, type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", contenu: new Uint8Array(await rendreDocx(q)) });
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
  if (voulu(noms.pieces)) fichiers.push({ nom: noms.pieces, type: "application/pdf", contenu: await rendrePdf(listePieces(t, situation), { date: maintenant }) });
  if (voulu(noms.notice)) fichiers.push({
    nom: noms.notice,
    type: "application/pdf",
    contenu: await rendrePdf(noticeDonnees(t, { langue, nomClient: nomComplet(p.contact), dateRemise: dateCourte(maintenant) ?? "" }), { date: maintenant }),
  });
  return { ok: true, langue, fichiers };
}
