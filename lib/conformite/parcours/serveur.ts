// Refonte KYC, etape 2 (23 dec. 2026) : parcours en questions, cote serveur.
// TOUJOURS appele apres la garde administrateur (page : requireAdminPage ;
// action : requireAdmin), avec le client de service.
//   - lecture : chargerEcranDossier (ouverture du dossier journalisee AVANT
//     toute lecture dechiffree), puis les colonnes du SQL du 23/12/2026 et
//     les questions « en attente » ;
//   - ecritures : listes fermees, journal ecrit AVANT chaque ecriture
//     (journal indisponible : rien n'est ecrit), contraintes de la base
//     jamais contournees (signal a Oui avec niveau Eleve dans la MEME mise a
//     jour, justification de 10 caracteres, preuve PDF du controle PPE) ;
//   - journal : des codes et des references, jamais un nom ni un montant.
// Sources qui font foi : la personne sur la fiche contact (piece,
// expiration, profession, identite) ; les preuves du controle dans le
// dossier ; l'extrait RBE sur la fiche de la societe.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ouvrir, sceller } from "@/lib/conformite/chiffrement";
import {
  aujourdhuiLux, chargerEcranDossier, dateCourte, dateHeure, etatPieceIdentite, lancerFiltrage, lignePieceIdentite, modifierStatutPiece, REF_DOSSIER, UUID, validerCompte,
  validerDecision, validerRisque, versionListe, type BeneficiaireVue, type EtatPieceIdentite, type PieceVue,
} from "@/lib/conformite/ecrans/dossier";
import { journaliser } from "@/lib/conformite/journal";
import {
  DECISIONS, estDans, MODES_RENCONTRE, NIVEAUX_RISQUE, SIGNAUX, TYPES_PIECE_IDENTITE, VALIDATEURS, type ColonneSignal, type EtatPartie, type NiveauRisque, type ResultatFiltrage, type Role,
  type TypeAffaire, type TypePiece,
} from "@/lib/conformite/listes";
import { prochaineRevue } from "@/lib/conformite/regles";
import { lireContactOuPanne, lireContactParReference } from "@/lib/crm/contacts";
import { etatFiche, validerClient } from "@/lib/crm/controles";
import { champsManquants, dans, dateExiste, PERSONNES_MAPA, TYPES_PIECE_ID, validerFiche, type FicheComplete } from "@/lib/crm/fiche";
import { lignesBloquantes } from "@/lib/crm/kyc4";
import { estMotifRefus, lienEtape, type EtapeKyc, type EtapeVue } from "@/lib/crm/kyc4-listes";
import { chargerFicheKyc, retirerValidationApresRefus, verifierAvantAcceptation } from "@/lib/crm/kyc4-serveur";
import { estCodePays, nomPays } from "@/lib/geo/pays";
import {
  applicable, attentePossible, avancementParties, calculRisque, CHOIX_VR, choixDe, codesAttenteDe, estCodeAttente, estQuestion, etats, etatsDossierAMettreAJour,
  FINANCEMENTS_PARCOURS, LETTRES_PARCOURS, manquesAvantDecision, pieceDe, piecesJustif, reprise, secteurPourChoix, vrRequis,
  type ChoixVr, type CodeAttente, type CodeQuestion, type EtatPartieParcours, type EtatQuestion, type Instantane, type LettreParcours, type ModeRisque,
} from "@/lib/conformite/parcours/questions";

type Brut = Record<string, unknown>;
type Erreur = { code?: string } | null | undefined;

export type RetourParcours = { ok: true; info?: Record<string, number> } | { ok: false; erreur: string };

const ABSENT = new Set(["42703", "42P01", "PGRST204", "PGRST205"]);
const absent = (e: Erreur) => !!e && ABSENT.has(String(e.code ?? ""));
const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** Colonnes ajoutees par le SQL du 23/12/2026 (aucune n'est chiffree). */
const COLONNES_PARCOURS = "partie_id,pour_autrui,financement,vr_pret_documente,vr_comptes_societe_verifies,niveau_risque_mode,motif_refus,refiltrage_avant_acte_le,fin_relation";

/** Champs d'identite de la question « fiche » (champsManquants, lib/crm/fiche.ts). */
const IDENTITE = ["nom_naissance", "prenoms", "date_naissance", "lieu_naissance", "nationalites", "adresse"];

// ===========================================================================
// Lecture
// ===========================================================================

export type FiltrageParcours = { id: string; source: string; contact_reference: string; fait_le: string; version: string; resultat: ResultatFiltrage; revu: boolean };

export type VueParcours = {
  reference: string;
  dossierId: string;
  aujourdhui: string;
  contact: { id: string; reference: string; nom: string };
  societe: { reference: string } | null;
  affaire: { id: string; reference: string; type: TypeAffaire } | null;
  instant: Instantane;
  etats: Record<CodeQuestion, EtatQuestion>;
  parties: Record<LettreParcours, EtatPartieParcours>;
  reprise: CodeQuestion | null;
  manquesDecision: CodeQuestion[];
  /** null : des questions du parcours restent a faire (la fiche KYC n'est pas encore regardee). */
  ficheKyc: FicheKycParcours | null;
  /** Questions en attente depuis le (date courte). */
  attentesDepuis: Partial<Record<CodeAttente, string>>;
  details: {
    prix: number | null;
    identite: { nom: string; naissance: string; nationalites: string; adresse: string; manquants: string[] };
    piece: { type: string | null; numero: string | null; expiration: string | null; expiration_courte: string; etat: EtatPieceIdentite | null };
    secteur: string | null;
    pieces: Partial<Record<TypePiece, PieceVue & { date_courte: string }>>;
    rbe_fiche_le: string;
    beneficiaires: BeneficiaireVue[];
    filtrages: FiltrageParcours[];
    ppe: { reponse: string; controle_fait: boolean };
    risque: { niveau: NiveauRisque | null; mode: ModeRisque | null; justification: string | null; prochaine_revue: string };
    compte: { titulaire: string | null; raison: string | null };
    vr: Record<ChoixVr, boolean> & { accord_le: string };
    vrRequis: ChoixVr[];
    decision: { conditions: string | null; valide_par: string | null; valide_le: string; motif_refus: string | null; decision_brute: string | null };
    validateurs: { responsable: string; suppleant: string };
    autres: {
      objet: string | null;
      e_coherence: boolean | null;
      vr_justificatifs: boolean;
      vr_raison: boolean;
      vr_suivi: boolean;
      refiltrage_avant_acte_le: string;
      fin_relation: string;
      etats: Record<LettreParcours, EtatPartie>;
      avec_pret: boolean | null;
      fiche: { origine_fonds: string | null; mode_paiement: string | null; banque: string | null; ppe_reponse: string | null; profession: string | null };
      autresPieces: TypePiece[];
    };
  };
};

/** Ligne de la fiche KYC qui retient « Accepter », avec la question du parcours ou l'ecran qui la regle. */
export type ManqueFicheKyc = { etape: EtapeKyc; cle: string; ref: string | null; question: CodeQuestion | null; href: string | null };
/** Fiche KYC du client (calculee seulement quand toutes les questions du parcours sont faites). */
export type FicheKycParcours = { verte: boolean; erreur: string | null; manques: ManqueFicheKyc[]; lien: string };

export type ChargementParcours = { ok: true; vue: VueParcours } | { ok: false; erreur: "introuvable" | "journal" | "lecture" | "sql61" | "cle_absente" };

/** Pieces deja portees par une question (les autres vont dans « Autres informations »). */
const PIECES_QUESTIONS: TypePiece[] = [
  "procuration_mandataire", "pouvoir_signataire", "justificatif_domicile", "extrait_rcs", "statuts_coordonnes", "titre_propriete", "extrait_rbe", "piece_identite",
  "accord_pret", "preuve_fonds_propres", "origine_apport", "identite_payeur_tiers",
];

/**
 * Charge le parcours d'un dossier. Ouverture journalisee AVANT toute lecture
 * dechiffree (chargerEcranDossier). Met aussi a jour les etats A a H du
 * dossier quand une partie est complete (jamais de « Fait » remis a « A
 * faire ») : journal d'abord, journal indisponible : affichage seulement.
 */
export async function chargerParcours(svc: SupabaseClient, qui: string, reference: string, maintenant: Date = new Date()): Promise<ChargementParcours> {
  if (!REF_DOSSIER.test(reference)) return { ok: false, erreur: "introuvable" };
  const e = await chargerEcranDossier(svc, qui, reference, maintenant);
  if (!e.ok) return e;
  const v = e.vue;
  if (v.cleAbsente) return { ok: false, erreur: "cle_absente" };
  const d = v.dossier;

  const { data: plus, error: eP } = await svc.from("kyc_dossiers").select(`${COLONNES_PARCOURS},vr_justificatifs_supplementaires,vr_raison_economique,vr_suivi_renforce`).eq("id", d.id).maybeSingle();
  if (eP && absent(eP)) return { ok: false, erreur: "sql61" };
  if (!plus) return { ok: false, erreur: "lecture" };
  const x = plus as Brut;
  const { data: att, error: eA } = await svc.from("kyc_parcours_attentes").select("question,depuis_le,levee_le").eq("dossier_id", d.id);
  if (eA) return { ok: false, erreur: absent(eA) ? "sql61" : "lecture" };
  const attentes: Instantane["attentes"] = {};
  const attentesDepuis: VueParcours["attentesDepuis"] = {};
  for (const a of (att ?? []) as Brut[]) {
    if (!estCodeAttente(a.question) || a.levee_le) continue;
    attentes[a.question] = true;
    attentesDepuis[a.question] = dateCourte(txt(a.depuis_le)?.slice(0, 10) ?? null);
  }

  // Personne : la fiche contact fait foi (identite, piece, profession).
  const lu = await lireContactParReference(svc, v.contact.reference);
  if (!lu) return { ok: false, erreur: "lecture" };
  if (lu.contact.illisibles.length) return { ok: false, erreur: "cle_absente" };
  const c = lu.contact;
  const f = c.fiche;
  const manquants = champsManquants(etatFiche(c)).filter((m) => IDENTITE.includes(m));

  // Societe : celle du client ou celle qu'il represente (extrait RBE sur sa fiche).
  // Non lue : la societe manquerait aux personnes a filtrer sans que rien ne le dise (I172).
  const { data: partie, error: ePartie } = await svc.from("crm_parties").select("affaire_id,societe_representee_id").eq("id", x.partie_id as string).maybeSingle();
  if (ePartie) return { ok: false, erreur: "lecture" };
  const societeId = c.type_contact === "societe" ? c.id : txt((partie as Brut | null)?.societe_representee_id);
  let societe: VueParcours["societe"] = null;
  let rbeLe: string | null = null;
  if (societeId) {
    const { data: s, error: eS } = await svc.from("crm_contacts").select("reference,rbe_depose_le").eq("id", societeId).maybeSingle();
    if (eS) return { ok: false, erreur: "lecture" };
    if (s) {
      societe = { reference: String((s as Brut).reference) };
      rbeLe = txt((s as Brut).rbe_depose_le);
    }
  }

  // Filtrage sanctions : chaque liste faite pour le client et chacun de ses beneficiaires effectifs.
  const personnes = [v.contact.reference, ...(societe && societe.reference !== v.contact.reference ? [societe.reference] : []), ...v.beneficiaires.map((b) => b.personne_reference)].filter(Boolean);
  const faite = (s: string) => personnes.every((p) => v.filtrages.some((fl) => fl.source === s && fl.contact_reference === p));
  const sanctions = v.filtrages.filter((fl) => fl.source === "sanctions_ue" || fl.source === "sanctions_onu");
  const presse = v.filtrages.filter((fl) => fl.source === "presse_defavorable").sort((a, b) => b.fait_le.localeCompare(a.fait_le))[0] ?? null;

  const signaux = d.signaux;
  const mode = x.niveau_risque_mode === "auto" || x.niveau_risque_mode === "manuel" ? x.niveau_risque_mode : null;
  const vr: Record<ChoixVr, boolean> = { origine: d.vr.origine, pret: x.vr_pret_documente === true, comptes_societe: x.vr_comptes_societe_verifies === true, accord: d.vr.accord };
  const instant: Instantane = {
    role: v.partie.role,
    societe: v.partie.est_societe,
    typeAffaire: v.affaire?.type_affaire ?? null,
    prix: v.bien?.prix ?? null,
    dossier: {
      mode_rencontre: d.mode_rencontre,
      pour_autrui: typeof x.pour_autrui === "boolean" ? x.pour_autrui : null,
      piece_vue_original_le: d.piece_vue_original_le,
      financement: txt(x.financement),
      e_compte_payeur_au_nom: d.e_compte_payeur_au_nom,
      compte_recoit_au_nom: d.compte_recoit_au_nom,
      signaux,
      niveau_risque: d.niveau_risque,
      niveau_risque_mode: mode,
      vr,
      decision: d.decision,
      ppe_controle_fait: d.ppe_controle_fait,
    },
    fiche: { identiteManquante: manquants, piece_type: txt(f.piece_type), piece_numero: !!txt(f.piece_numero), piece_pays: txt(f.piece_pays), piece_expiration: txt(f.piece_expiration), secteur: txt(f.secteur) },
    pieces: Object.fromEntries(Object.entries(v.pieces).map(([k, p]) => [k, { statut: p!.statut, a_fichier: p!.a_fichier }])),
    rbe_fiche: !!rbeLe,
    beneficiaires: v.beneficiaires.map((b) => ({ identite_verifiee: b.identite_verifiee })),
    sanctions: { ue: faite("sanctions_ue"), onu: faite("sanctions_onu"), a_examiner: sanctions.filter((s) => s.resultat === "a_examiner" && !s.revue).length },
    presse: presse?.resultat ?? null,
    attentes,
  };

  // Etats A a H du dossier : « A faire » -> « Fait » ou « Sans objet » seulement.
  const maj = etatsDossierAMettreAJour(instant, d.etats);
  const colonnes: Record<LettreParcours, string> = {
    A: "etat_a_partie_operation", B: "etat_b_identite", C: "etat_c_beneficiaires", D: "etat_d_filtrage", E: "etat_e_origine_fonds", F: "etat_f_risque", G: "etat_g_vigilance_renforcee", H: "etat_h_decision",
  };
  const etatsDossier = { ...d.etats } as Record<LettreParcours, EtatPartie>;
  const ligne = Object.fromEntries(Object.entries(maj).map(([l, etat]) => [colonnes[l as LettreParcours], etat]));
  if (Object.keys(ligne).length && (await journaliser(svc, { qui, objet: "dossier", action: "modification", cible_id: d.id, cible_reference: reference, detail: `parcours:etats ${Object.entries(maj).map(([l, s]) => `${l}=${s}`).join(",")}` }))) {
    const { error } = await svc.from("kyc_dossiers").update(ligne).eq("id", d.id);
    if (!error) Object.assign(etatsDossier, maj);
  }

  const identiteNom = [c.type_contact === "societe" ? null : (f.prenoms?.length ? f.prenoms.join(" ") : c.prenom), f.nom_naissance || c.nom].filter(Boolean).join(" ");
  const naissance = [dateCourte(f.date_naissance ?? null), [f.ville_naissance, f.pays_naissance ? nomPays(f.pays_naissance, "fr") : null].filter(Boolean).join(", ")].filter(Boolean).join(", ");
  const adresse = [c.adresse4.rue, [c.adresse4.code_postal, c.adresse4.ville].filter(Boolean).join(" "), c.adresse4.pays ? nomPays(c.adresse4.pays, "fr") : null].filter(Boolean).join(", ");
  // Toutes les questions faites : la fiche KYC doit aussi etre entierement au vert.
  const ficheKyc = manquesAvantDecision(instant).length ? null : await etatFicheKyc(svc, qui, v.contact.reference, instant, maintenant);
  const pieces: VueParcours["details"]["pieces"] = {};
  for (const [k, p] of Object.entries(v.pieces)) pieces[k as TypePiece] = { ...p!, date_courte: dateCourte(p!.date_reception) };
  const lettre = (l: string) => l as LettreParcours;

  return {
    ok: true,
    vue: {
      reference,
      dossierId: d.id,
      aujourdhui: v.aujourdhui,
      contact: { id: v.contact.id, reference: v.contact.reference, nom: v.contact.nom },
      societe,
      affaire: v.affaire ? { id: String((partie as Brut | null)?.affaire_id ?? ""), reference: v.affaire.reference, type: v.affaire.type_affaire } : null,
      instant,
      etats: etats(instant),
      parties: avancementParties(instant),
      reprise: reprise(instant),
      manquesDecision: manquesAvantDecision(instant),
      ficheKyc,
      attentesDepuis,
      details: {
        prix: instant.prix,
        identite: { nom: identiteNom, naissance, nationalites: (f.nationalites ?? []).map((n) => nomPays(n, "fr")).join(", "), adresse, manquants },
        piece: {
          type: txt(f.piece_type),
          numero: txt(f.piece_numero),
          expiration: txt(f.piece_expiration),
          expiration_courte: dateCourte(f.piece_expiration ?? null),
          etat: etatPieceIdentite(f.piece_expiration ?? null, v.aujourdhui),
        },
        secteur: txt(f.secteur),
        pieces,
        rbe_fiche_le: dateCourte(rbeLe?.slice(0, 10) ?? null),
        beneficiaires: v.beneficiaires,
        filtrages: v.filtrages
          .filter((fl) => fl.source === "sanctions_ue" || fl.source === "sanctions_onu" || fl.source === "presse_defavorable" || fl.source === "ppe")
          .map((fl) => ({ id: fl.id, source: fl.source, contact_reference: fl.contact_reference, fait_le: dateHeure(fl.fait_le), version: versionListe(fl.version_liste), resultat: fl.resultat, revu: !!fl.revue })),
        ppe: { reponse: d.ppe_reponse, controle_fait: d.ppe_controle_fait },
        risque: { niveau: d.niveau_risque, mode, justification: d.justification_risque, prochaine_revue: dateCourte(d.prochaine_revue) },
        compte: { titulaire: d.compte_titulaire, raison: d.compte_raison },
        vr: { ...vr, accord_le: dateCourte(d.vr.accord_le) },
        vrRequis: vrRequis(instant),
        decision: {
          conditions: d.conditions_decision,
          valide_par: d.valide_par,
          valide_le: dateCourte(d.valide_le?.slice(0, 10) ?? null),
          motif_refus: txt(x.motif_refus),
          decision_brute: d.decision,
        },
        validateurs: v.validateurs,
        autres: {
          objet: d.objet,
          e_coherence: d.e_coherence,
          vr_justificatifs: d.vr.justificatifs,
          vr_raison: d.vr.raison,
          vr_suivi: d.vr.suivi,
          refiltrage_avant_acte_le: dateCourte(txt(x.refiltrage_avant_acte_le)?.slice(0, 10) ?? null),
          fin_relation: dateCourte(txt(x.fin_relation)?.slice(0, 10) ?? null),
          etats: Object.fromEntries(LETTRES_PARCOURS.map((l) => [lettre(l), etatsDossier[l]])) as Record<LettreParcours, EtatPartie>,
          avec_pret: v.partie.avec_pret,
          fiche: { origine_fonds: txt(f.origine_fonds), mode_paiement: txt(f.mode_paiement), banque: txt(f.banque), ppe_reponse: txt(f.ppe_reponse), profession: txt(f.profession) },
          autresPieces: (Object.keys(v.pieces) as TypePiece[]).filter((t) => !PIECES_QUESTIONS.includes(t)),
        },
      },
    },
  };
}

/** Ligne de la fiche KYC -> question du parcours qui la regle (si elle s'applique au dossier). */
const QUESTION_DE_LIGNE: Record<string, CodeQuestion> = {
  nom: "fiche", date_naissance: "fiche", lieu_naissance: "fiche", nationalites: "fiche", adresse: "fiche", profession: "profession",
  sanctions_ue: "filtrage", sanctions_onu: "filtrage", piece: "piece", rencontre: "rencontre", original_vu: "original", copie_certifiee: "original", procuration: "pouvoirs",
  rcs: "rcs", extrait_rbe: "rbe", beneficiaires: "ube", beneficiaire: "ube", presse: "presse", ppe: "filtrage",
  compte_payeur: "compte", compte_recoit: "recoit", justificatifs: "justif", signaux: "signaux", niveau: "signaux", vigilance: "vr",
};

/**
 * Fiche KYC du client, avec la meme regle que son bouton « Accepter »
 * (lignesBloquantes) : chaque ligne qui retient la decision, avec la
 * question du parcours qui la regle, sinon l'ecran de la fiche KYC (lien de
 * la ligne, ou son etape). Lecture seulement. Partie pure, testable sans base.
 */
export function etatDeLaFiche(etapes: readonly EtapeVue[], dossier: { niveau_risque: string | null } | null, instant: Instantane, ref: string): FicheKycParcours {
  const lien = lienEtape(ref, "decision");
  const manques = lignesBloquantes(etapes.filter((e) => e.etape !== "decision"), !!dossier).map(({ etape, ligne }): ManqueFicheKyc => {
    const q = QUESTION_DE_LIGNE[ligne.cle];
    const question = q && applicable(q, instant) ? q : null;
    const action = ligne.actions.find((a): a is Extract<typeof a, { genre: "lien" }> => a.genre === "lien");
    return { etape, cle: ligne.cle, ref: ligne.ref ?? null, question, href: question ? null : (action?.href ?? lienEtape(ref, etape)) };
  });
  // Meme regle que la fiche : un dossier sans niveau de risque retient aussi la decision.
  const sansNiveau = !!dossier && !dossier.niveau_risque;
  return { verte: !manques.length && !sansNiveau, erreur: null, manques, lien };
}

async function etatFicheKyc(svc: SupabaseClient, qui: string, ref: string, instant: Instantane, maintenant: Date): Promise<FicheKycParcours> {
  const k = await chargerFicheKyc(svc, qui, ref, { maintenant, journal: false });
  if (!k.ok) return { verte: false, erreur: k.erreur, manques: [], lien: lienEtape(ref, "decision") };
  return etatDeLaFiche(k.vue.fiche.etapes, k.instant.dossier, instant, ref);
}

// ===========================================================================
// Ecritures
// ===========================================================================

type Cible = {
  id: string;
  reference: string;
  contactId: string;
  contactRef: string;
  societeId: string | null;
  /** Affaire de la partie du dossier (jamais celle envoyee par le navigateur). */
  affaireId: string | null;
  instant: Instantane;
  ligne: Brut;
};

const COLONNES_ECRITURE = `id,reference,partie_id,mode_rencontre,pour_autrui,niveau_risque,niveau_risque_mode,justification_risque,valide_le,financement,${SIGNAUX.map((s) => s.colonne).join(",")},vr_accord_gerant,vr_accord_gerant_le`;

/**
 * Dossier vise par une ecriture et branchements utiles (role, forme, affaire,
 * niveau) : assez pour refuser une question qui ne s'applique pas. Aucune
 * lecture dechiffree ici. Panne : « lecture », jamais « introuvable » (I172).
 */
async function chargerCible(svc: SupabaseClient, dossierId: unknown): Promise<Cible | "introuvable" | "lecture"> {
  if (typeof dossierId !== "string" || !UUID.test(dossierId)) return "introuvable";
  const { data: d, error: eD } = await svc.from("kyc_dossiers").select(COLONNES_ECRITURE).eq("id", dossierId).maybeSingle();
  if (eD) return "lecture";
  if (!d) return "introuvable";
  const x = d as unknown as Brut;
  const { data: p, error: eP } = await svc.from("crm_parties").select("role,affaire_id,contact_id,societe_representee_id").eq("id", x.partie_id as string).maybeSingle();
  if (eP) return "lecture";
  if (!p) return "introuvable";
  const pa = p as Brut;
  const { data: c, error: eC } = await svc.from("crm_contacts").select("id,reference,type_contact").eq("id", pa.contact_id as string).maybeSingle();
  if (eC) return "lecture";
  if (!c) return "introuvable";
  const { data: a, error: eA } = await svc.from("crm_affaires").select("type_affaire,prix").eq("id", pa.affaire_id as string).maybeSingle();
  if (eA) return "lecture";
  const societe = (c as Brut).type_contact === "societe";
  const prix = (a as Brut | null)?.prix;
  const signaux = Object.fromEntries(SIGNAUX.map((s) => [s.colonne, typeof x[s.colonne] === "boolean" ? x[s.colonne] : null])) as Record<ColonneSignal, boolean | null>;
  const instant: Instantane = {
    role: (pa.role as Role) ?? null,
    societe: societe || !!pa.societe_representee_id,
    typeAffaire: ((a as Brut | null)?.type_affaire as TypeAffaire | undefined) ?? null,
    prix: prix === null || prix === undefined ? null : Number(prix),
    dossier: {
      mode_rencontre: txt(x.mode_rencontre),
      pour_autrui: typeof x.pour_autrui === "boolean" ? x.pour_autrui : null,
      piece_vue_original_le: null,
      financement: txt(x.financement),
      e_compte_payeur_au_nom: null,
      compte_recoit_au_nom: null,
      signaux,
      niveau_risque: estDans(NIVEAUX_RISQUE, x.niveau_risque) ? x.niveau_risque : null,
      niveau_risque_mode: x.niveau_risque_mode === "auto" || x.niveau_risque_mode === "manuel" ? x.niveau_risque_mode : null,
      vr: { origine: false, pret: false, comptes_societe: false, accord: x.vr_accord_gerant === true },
      decision: null,
      ppe_controle_fait: false,
    },
    fiche: { identiteManquante: [], piece_type: null, piece_numero: false, piece_pays: null, piece_expiration: null, secteur: null },
    pieces: {},
    rbe_fiche: false,
    beneficiaires: [],
    sanctions: { ue: false, onu: false, a_examiner: 0 },
    presse: null,
    attentes: {},
  };
  return {
    id: String(x.id),
    reference: String(x.reference),
    contactId: String((c as Brut).id),
    contactRef: String((c as Brut).reference),
    societeId: societe ? String((c as Brut).id) : txt(pa.societe_representee_id),
    affaireId: txt(pa.affaire_id),
    instant,
    ligne: x,
  };
}

/** Ligne au journal AVANT l'ecriture : false, rien n'est ecrit. */
function tracer(svc: SupabaseClient, qui: string, d: { id: string; reference: string }, detail: string, objet: "dossier" | "piece" | "contact" = "dossier", cible?: { id: string; reference: string }) {
  return journaliser(svc, { qui, objet, action: "modification", cible_id: (cible ?? d).id, cible_reference: (cible ?? d).reference, detail });
}

function erreurBase(e: Erreur): string {
  if (absent(e)) return "sql61";
  if (e && String(e.code) === "23514") return "contrainte";
  return "ecriture";
}

async function majDossier(svc: SupabaseClient, d: { id: string }, ligne: Brut): Promise<RetourParcours> {
  const { error } = await svc.from("kyc_dossiers").update(ligne).eq("id", d.id);
  return error ? { ok: false, erreur: erreurBase(error) } : { ok: true };
}

/** La reponse est arrivee : l'attente est levee (levee_le rempli ; la ligne reste). */
async function leverAttentes(svc: SupabaseClient, dossierId: string, codes: CodeAttente[], maintenant: Date): Promise<void> {
  if (!codes.length) return;
  const { error } = await svc.from("kyc_parcours_attentes").update({ levee_le: maintenant.toISOString() }).eq("dossier_id", dossierId).in("question", codes).is("levee_le", null);
  if (error) console.error("[conformite/parcours] levee d'attente impossible", { code: error.code });
}

/** Trace d'une reponse du parcours, par une action qui ecrit ailleurs (prix, depot) : journal d'abord. */
export async function tracerReponse(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; question?: unknown; code?: unknown; typePiece?: unknown }): Promise<RetourParcours & { cible?: Cible }> {
  if (!estQuestion(input?.question)) return { ok: false, erreur: "saisie" };
  const d = await chargerCible(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  if (!applicable(input.question, d.instant)) return { ok: false, erreur: "branchement" };
  // Depot : seulement la piece (ou les pieces du financement) que porte la question.
  if (input.typePiece !== undefined) {
    const permis: readonly string[] = input.question === "justif" ? piecesJustif(d.instant.dossier.financement) : [pieceDe(input.question, d.instant)].filter((x): x is TypePiece => !!x);
    if (typeof input.typePiece !== "string" || !permis.includes(input.typePiece)) return { ok: false, erreur: "saisie" };
  }
  const code = typeof input.code === "string" && /^[a-z_]{1,40}$/.test(input.code) ? input.code : "renseigne";
  if (!(await tracer(svc, qui, d, `parcours:${input.question}=${code}`))) return { ok: false, erreur: "journal" };
  return { ok: true, cible: d };
}

/** Apres une reponse enregistree par une autre action : attente levee. */
export async function apresReponse(svc: SupabaseClient, dossierId: string, question: CodeQuestion, maintenant: Date = new Date()): Promise<void> {
  await leverAttentes(svc, dossierId, codesAttenteDe(question), maintenant);
}

// ---------------------------------------------------------------------------
// « Je n'ai pas encore l'info »
// ---------------------------------------------------------------------------

export async function mettreEnAttente(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; question?: unknown }, maintenant: Date = new Date()): Promise<RetourParcours> {
  if (!estQuestion(input?.question)) return { ok: false, erreur: "saisie" };
  // Question dont le code n'est pas dans la contrainte de la base : pas de mise en attente.
  if (!attentePossible(input.question)) return { ok: false, erreur: "attente_impossible" };
  const d = await chargerCible(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  if (!applicable(input.question, d.instant)) return { ok: false, erreur: "branchement" };
  // Signaux : seulement ceux qui n'ont pas encore de reponse.
  const codes = input.question === "signaux" ? SIGNAUX.map((s) => s.colonne).filter((c) => typeof d.instant.dossier.signaux[c] !== "boolean") : codesAttenteDe(input.question);
  if (!codes.length) return { ok: false, erreur: "deja_repondu" };
  if (!(await tracer(svc, qui, d, `parcours:attente:${input.question}${input.question === "signaux" ? ` ${codes.length}` : ""}`))) return { ok: false, erreur: "journal" };
  const { data: lignes, error: eL } = await svc.from("kyc_parcours_attentes").select("id,question").eq("dossier_id", d.id).in("question", codes);
  if (eL) return { ok: false, erreur: erreurBase(eL) };
  const existantes = new Map(((lignes ?? []) as Brut[]).map((l) => [String(l.question), String(l.id)]));
  const par = String(qui).trim().toLowerCase().slice(0, 200) || "inconnu";
  for (const c of codes) {
    const id = existantes.get(c);
    const { error } = id
      ? await svc.from("kyc_parcours_attentes").update({ depuis_le: maintenant.toISOString(), par, levee_le: null }).eq("id", id)
      : await svc.from("kyc_parcours_attentes").insert({ dossier_id: d.id, question: c, depuis_le: maintenant.toISOString(), par });
    if (error) return { ok: false, erreur: erreurBase(error) };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Reponses aux questions a choix, montant et date
// ---------------------------------------------------------------------------

/**
 * Fiche contact (fait foi pour la personne) : champs de la fiche chiffree,
 * journal d'abord. `copieDossier` (piece et expiration) : la copie du
 * dossier (piece_type, piece_numero et piece_expiration, chiffres) reprend
 * les trois valeurs de la fiche telles qu'elles sont apres la reponse :
 * « piece vue pour cette operation », lue par l'ecran du dossier et les
 * rappels d'expiration. Deux lignes au journal (contact puis dossier) AVANT
 * les deux ecritures ; journal indisponible : rien n'est ecrit.
 */
async function modifierFiche(svc: SupabaseClient, qui: string, d: Cible, question: CodeQuestion, code: string, patch: Partial<FicheComplete>, copieDossier = false): Promise<RetourParcours> {
  const lecture = await lireContactOuPanne(svc, d.contactRef);
  if (!lecture.ok) return lecture;
  const lu = lecture.valeur;
  if (!lu.sql54) return { ok: false, erreur: "sql54" };
  if (lu.contact.illisibles.length) return { ok: false, erreur: "cle_absente" };
  const fiche: FicheComplete = { ...lu.contact.fiche, ...patch };
  if (validerFiche(fiche)) return { ok: false, erreur: "saisie" };
  let ligne: Brut;
  let copie: Brut | null = null;
  try {
    ligne = sceller("crm_contacts", { fiche_complete: JSON.stringify(fiche) });
    if (copieDossier) {
      // Seules les valeurs presentes sur la fiche sont recopiees : une valeur
      // deja saisie dans le dossier n'est jamais remplacee par du vide.
      const valeurs = {
        type: estDans(TYPES_PIECE_IDENTITE, fiche.piece_type) ? fiche.piece_type : null,
        numero: txt(fiche.piece_numero),
        expiration: txt(fiche.piece_expiration),
      };
      const pleine = lignePieceIdentite(valeurs);
      copie = Object.fromEntries(
        ([["piece_type", valeurs.type], ["piece_numero", valeurs.numero], ["piece_expiration", valeurs.expiration]] as const).filter(([, x]) => x !== null).map(([k]) => [k, pleine[k]]),
      );
    }
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  if (!(await tracer(svc, qui, d, `parcours:${question}=${code}`, "contact", { id: d.contactId, reference: d.contactRef }))) return { ok: false, erreur: "journal" };
  if (copie && !(await tracer(svc, qui, d, `parcours:${question}=copie_dossier`))) return { ok: false, erreur: "journal" };
  const { error } = await svc.from("crm_contacts").update(ligne).eq("id", d.contactId);
  if (error) return { ok: false, erreur: erreurBase(error) };
  return copie ? majDossier(svc, d, copie) : { ok: true };
}

export async function repondre(
  svc: SupabaseClient,
  qui: string,
  input: { dossierId?: unknown; question?: unknown; valeur?: unknown; numero?: unknown; titulaire?: unknown; raison?: unknown },
  maintenant: Date = new Date(),
): Promise<RetourParcours> {
  const q = input?.question;
  if (!estQuestion(q)) return { ok: false, erreur: "saisie" };
  const val = input.valeur;
  const d = await chargerCible(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  if (!applicable(q, d.instant)) return { ok: false, erreur: "branchement" };
  const dansChoix = (v: unknown): v is string => typeof v === "string" && choixDe(q).includes(v);
  const journalPuis = async (code: string, ligne: Brut): Promise<RetourParcours> => {
    if (!(await tracer(svc, qui, d, `parcours:${q}=${code}`))) return { ok: false, erreur: "journal" };
    return majDossier(svc, d, ligne);
  };
  let r: RetourParcours;
  switch (q) {
    case "rencontre":
      if (!estDans(MODES_RENCONTRE, val)) return { ok: false, erreur: "saisie" };
      r = await journalPuis(val, { mode_rencontre: val });
      break;
    case "pourautrui":
      if (!dansChoix(val)) return { ok: false, erreur: "saisie" };
      r = await journalPuis(val, { pour_autrui: val === "oui" });
      break;
    case "financement":
      if (!(FINANCEMENTS_PARCOURS as readonly unknown[]).includes(val)) return { ok: false, erreur: "saisie" };
      r = await journalPuis(String(val), { financement: val });
      break;
    case "original":
      // « Pas encore » : mise en attente (mettreEnAttente). A distance : copie certifiee deposee (depot).
      if (val !== "oui" || pieceDe("original", d.instant)) return { ok: false, erreur: "saisie" };
      r = await journalPuis("oui", { piece_vue_original_le: aujourdhuiLux(maintenant) });
      break;
    case "piece": {
      if (!dansChoix(val) || !(TYPES_PIECE_ID as readonly string[]).includes(val)) return { ok: false, erreur: "saisie" };
      const numero = typeof input.numero === "string" ? input.numero.replace(/\s+/g, " ").trim() : "";
      if (numero.length < 2 || numero.length > 40) return { ok: false, erreur: "numero" };
      r = await modifierFiche(svc, qui, d, q, val, { piece_type: val, piece_numero: numero }, true);
      break;
    }
    case "pays_piece":
      // Liste fermee des pays de la fiche contact (estCodePays), ecrite la ou la fiche KYC la lit (fiche_complete.piece_pays).
      if (!estCodePays(val)) return { ok: false, erreur: "saisie" };
      r = await modifierFiche(svc, qui, d, q, "renseigne", { piece_pays: val });
      break;
    case "expiration":
      if (typeof val !== "string" || !dateExiste(val)) return { ok: false, erreur: "date" };
      r = await modifierFiche(svc, qui, d, q, "renseigne", { piece_expiration: val }, true);
      break;
    case "profession": {
      if (!dansChoix(val)) return { ok: false, erreur: "saisie" };
      const lu = await lireContactOuPanne(svc, d.contactRef);
      if (!lu.ok) return lu;
      const secteur = secteurPourChoix(val, lu.valeur.contact.fiche.secteur ?? null);
      if (!secteur) return { ok: false, erreur: "saisie" };
      r = await modifierFiche(svc, qui, d, q, val, { secteur });
      break;
    }
    case "ube": {
      // « Pas encore » : mise en attente.
      if (val !== "oui_toutes" || !d.societeId) return { ok: false, erreur: "saisie" };
      const { data: bs, error: eB } = await svc.from("kyc_beneficiaires").select("id").eq("societe_id", d.societeId);
      if (eB) return { ok: false, erreur: "lecture" };
      if (!(bs ?? []).length) return { ok: false, erreur: "aucun_beneficiaire" };
      if (!(await tracer(svc, qui, d, `parcours:ube=oui_toutes ${(bs ?? []).length}`))) return { ok: false, erreur: "journal" };
      const { error } = await svc.from("kyc_beneficiaires").update({ identite_verifiee: true }).eq("societe_id", d.societeId);
      r = error ? { ok: false, erreur: erreurBase(error) } : { ok: true };
      break;
    }
    case "presse": {
      if (!dansChoix(val)) return { ok: false, erreur: "saisie" };
      const resultat: ResultatFiltrage = val === "rien" ? "aucune_correspondance" : "a_examiner";
      if (!(await tracer(svc, qui, d, `parcours:presse=${val}`))) return { ok: false, erreur: "journal" };
      const { error } = await svc
        .from("kyc_filtrages")
        .insert({ dossier_id: d.id, contact_id: d.contactId, source: "presse_defavorable", resultat, fait_le: `${aujourdhuiLux(maintenant)}T12:00:00Z` });
      r = error ? { ok: false, erreur: erreurBase(error) } : { ok: true };
      break;
    }
    case "compte": case "recoit": {
      if (!dansChoix(val)) return { ok: false, erreur: "saisie" };
      const v = validerCompte({ valeur: val === "oui", titulaire: input.titulaire, raison: input.raison });
      if (!v.ok) return v;
      const champ = q === "compte" ? "e_compte_payeur_au_nom" : "compte_recoit_au_nom";
      let ligne: Brut;
      try {
        ligne = sceller("kyc_dossiers", { [champ]: v.valeur, compte_titulaire: v.titulaire, compte_raison: v.raison });
      } catch {
        return { ok: false, erreur: "cle_absente" };
      }
      r = await journalPuis(val, ligne);
      break;
    }
    case "pouvoirs": case "domicile": case "rcs": case "statuts": case "titre": case "rbe": case "justif": {
      // « Non » : la piece manque (statut existant). « Oui, depose » passe par le depot du fichier.
      if (val !== "non") return { ok: false, erreur: "saisie" };
      const types = q === "justif" ? piecesJustif(d.instant.dossier.financement) : [pieceDe(q, d.instant)!];
      if (!types.length) return { ok: false, erreur: "financement_absent" };
      // Pieces non lues : une piece deja recue ne doit jamais repasser a « manque » (I172).
      const { data: pc, error: ePc } = await svc.from("kyc_pieces").select("type_piece,statut").eq("dossier_id", d.id).in("type_piece", [...types]);
      if (ePc) return { ok: false, erreur: "lecture" };
      if (!(await tracer(svc, qui, d, `parcours:${q}=non`))) return { ok: false, erreur: "journal" };
      const recues = new Set(((pc ?? []) as Brut[]).filter((p) => p.statut === "recue").map((p) => String(p.type_piece)));
      r = { ok: true };
      for (const t of types) {
        if (recues.has(t)) continue;
        r = await modifierStatutPiece(svc, qui, { dossierId: d.id, typePiece: t, statut: "manque" }, maintenant);
        if (!r.ok) break;
      }
      break;
    }
    default:
      return { ok: false, erreur: "saisie" };
  }
  if (r.ok) await leverAttentes(svc, d.id, codesAttenteDe(q), maintenant);
  return r;
}

// ---------------------------------------------------------------------------
// F. Signaux et niveau de risque
// ---------------------------------------------------------------------------

/**
 * Reponse a un ou plusieurs signaux (« Aucun de ces signaux » : les 8 a
 * Non). Le signal, le niveau calcule, la justification redigee par le
 * serveur, la date de revue et le mode s'ecrivent en UNE seule mise a jour :
 * la regle de la base (signal a Oui seulement avec niveau Eleve) est
 * respectee a chaque instant et n'est jamais contournee.
 */
export async function enregistrerSignaux(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; signaux?: unknown }, maintenant: Date = new Date()): Promise<RetourParcours> {
  const s = input?.signaux;
  if (!s || typeof s !== "object") return { ok: false, erreur: "saisie" };
  const entrees = Object.entries(s as Brut);
  if (!entrees.length || entrees.some(([k, v]) => !SIGNAUX.some((x) => x.colonne === k) || typeof v !== "boolean")) return { ok: false, erreur: "saisie" };
  const d = await chargerCible(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  const nouveaux = { ...d.instant.dossier.signaux, ...(s as Record<ColonneSignal, boolean>) };
  // La justification porte le niveau choisi a la main : illisible, on ne la remplace pas.
  const actuelle = ouvrir("kyc_dossiers", { justification_risque: d.ligne.justification_risque });
  if (actuelle.illisibles) return { ok: false, erreur: "cle_absente" };
  const calcul = calculRisque(nouveaux, { niveau: d.instant.dossier.niveau_risque, mode: d.instant.dossier.niveau_risque_mode, justification: txt(actuelle.justification_risque) });
  let ligne: Brut = { ...(s as Brut) };
  let detail = `parcours:signaux ${entrees.map(([k, v]) => `${k}=${v ? "oui" : "non"}`).join(",")}`;
  if (calcul.ecrire) {
    const depuis = typeof d.ligne.valide_le === "string" ? d.ligne.valide_le : maintenant;
    Object.assign(ligne, { niveau_risque: calcul.niveau, justification_risque: calcul.justification, niveau_risque_mode: calcul.mode });
    if (calcul.niveau !== d.instant.dossier.niveau_risque) ligne.prochaine_revue = prochaineRevue(calcul.niveau, depuis);
    detail += `;risque_auto:${calcul.niveau}`;
    try {
      ligne = sceller("kyc_dossiers", ligne);
    } catch {
      return { ok: false, erreur: "cle_absente" };
    }
  }
  if (!(await tracer(svc, qui, d, detail))) return { ok: false, erreur: "journal" };
  const r = await majDossier(svc, d, ligne);
  if (r.ok) await leverAttentes(svc, d.id, entrees.map(([k]) => k as CodeAttente), maintenant);
  return r;
}

/** Niveau choisi a la main (« Moyen » seulement ainsi), avec une justification ecrite d'au moins 10 caracteres. */
export async function enregistrerRisqueManuel(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; niveau?: unknown; justification?: unknown }, maintenant: Date = new Date()): Promise<RetourParcours> {
  if (!estDans(NIVEAUX_RISQUE, input?.niveau)) return { ok: false, erreur: "saisie" };
  const d = await chargerCible(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  const v = validerRisque({ niveau: input.niveau, justification: input.justification }, d.instant.dossier.signaux);
  if (!v.ok) return v;
  const depuis = typeof d.ligne.valide_le === "string" ? d.ligne.valide_le : maintenant;
  let ligne: Brut;
  try {
    ligne = sceller("kyc_dossiers", { niveau_risque: v.niveau, justification_risque: v.justification, niveau_risque_mode: "manuel", prochaine_revue: prochaineRevue(v.niveau, depuis) });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  if (!(await tracer(svc, qui, d, `parcours:risque_manuel:${v.niveau}`))) return { ok: false, erreur: "journal" };
  return majDossier(svc, d, ligne);
}

// ---------------------------------------------------------------------------
// G. Vigilance renforcee
// ---------------------------------------------------------------------------

/** Les 4 choix de la maquette ; « Validation par le responsable » enregistre la date du jour (regle de la base). */
export async function enregistrerVigilanceParcours(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; choix?: unknown }, maintenant: Date = new Date()): Promise<RetourParcours> {
  const choix = input?.choix;
  if (!Array.isArray(choix) || choix.some((c) => typeof c !== "string" || !(c in CHOIX_VR))) return { ok: false, erreur: "saisie" };
  const d = await chargerCible(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  if (!applicable("vr", d.instant)) return { ok: false, erreur: "branchement" };
  const a = new Set(choix as ChoixVr[]);
  const ligne: Brut = Object.fromEntries((Object.keys(CHOIX_VR) as ChoixVr[]).map((c) => [CHOIX_VR[c], a.has(c)]));
  ligne.vr_accord_gerant_le = a.has("accord") ? (txt(d.ligne.vr_accord_gerant_le) && d.ligne.vr_accord_gerant === true ? d.ligne.vr_accord_gerant_le : aujourdhuiLux(maintenant)) : null;
  if (!(await tracer(svc, qui, d, `parcours:vr=${[...a].sort().join(",") || "aucun"}`))) return { ok: false, erreur: "journal" };
  const r = await majDossier(svc, d, ligne);
  if (r.ok) await leverAttentes(svc, d.id, ["vr"], maintenant);
  return r;
}

/** « Autres informations » : les 3 cases de la vigilance renforcee hors maquette, jamais remises a zero par le parcours. */
export async function enregistrerVigilanceAutres(svc: SupabaseClient, qui: string, input: { dossierId?: unknown; champ?: unknown; valeur?: unknown }): Promise<RetourParcours> {
  const champs = ["vr_justificatifs_supplementaires", "vr_raison_economique", "vr_suivi_renforce"];
  if (typeof input?.champ !== "string" || !champs.includes(input.champ) || typeof input.valeur !== "boolean") return { ok: false, erreur: "saisie" };
  const d = await chargerCible(svc, input.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  if (!(await tracer(svc, qui, d, `parcours:autres:${input.champ}=${input.valeur ? "oui" : "non"}`))) return { ok: false, erreur: "journal" };
  return majDossier(svc, d, { [input.champ]: input.valeur });
}

// ---------------------------------------------------------------------------
// D. Filtrage
// ---------------------------------------------------------------------------

/** Le bouton lance seulement le filtrage sanctions existant (listes UE et ONU), meme moteur que l'ecran du dossier. */
export async function lancerFiltrageParcours(svc: SupabaseClient, qui: string, input: { dossierId?: unknown }, maintenant: Date = new Date()): Promise<RetourParcours> {
  const d = await chargerCible(svc, input?.dossierId);
  if (typeof d === "string") return { ok: false, erreur: d };
  if (!(await tracer(svc, qui, d, "parcours:filtrage=lance"))) return { ok: false, erreur: "journal" };
  const r = await lancerFiltrage(svc, qui, { dossierId: d.id }, maintenant);
  if (r.ok) await leverAttentes(svc, d.id, ["filtrage"], maintenant);
  return r;
}

// ---------------------------------------------------------------------------
// H. Decision
// ---------------------------------------------------------------------------

/**
 * Decision : bloquee tant qu'une question applicable n'est pas faite (les
 * questions en attente comptent comme manquantes). Validation obligatoire,
 * niveau de risque deja retenu, conditions pour « sous conditions », motif
 * de la liste fermee obligatoire pour un refus (comme aujourd'hui). Journal
 * d'abord, une seule mise a jour du dossier.
 * Meme effet sur la fiche contact que la fiche KYC (lib/crm/kyc4-serveur.ts),
 * avec le meme code :
 *  - « Accepter » et « Accepter sous conditions » : personne de MAPA qui
 *    valide obligatoire, controles relances et fiche entierement au vert
 *    AVANT toute ecriture (verifierAvantAcceptation), puis, apres la
 *    decision, validation du client (validerClient : registre, contact,
 *    ligne « client_valide » au journal) ;
 *  - « Refuser » : ligne « kyc_refus » au journal du contact avant toute
 *    ecriture, puis la validation du client est retiree
 *    (retirerValidationApresRefus).
 */
export async function enregistrerDecisionParcours(
  svc: SupabaseClient,
  qui: string,
  input: { reference?: unknown; decision?: unknown; validePar?: unknown; conditions?: unknown; motif?: unknown; par?: unknown },
  maintenant: Date = new Date(),
): Promise<RetourParcours> {
  if (typeof input?.reference !== "string" || !REF_DOSSIER.test(input.reference)) return { ok: false, erreur: "saisie" };
  if (!estDans(DECISIONS, input.decision) || !choixDe("decision").includes(input.decision)) return { ok: false, erreur: "saisie" };
  if (!estDans(VALIDATEURS, input.validePar)) return { ok: false, erreur: "validation" };
  const accepte = input.decision === "accepter" || input.decision === "sous_conditions";
  if (accepte && !dans(PERSONNES_MAPA, input.par)) return { ok: false, erreur: "valide_par" };
  if (input.decision === "refuser" && !estMotifRefus(input.motif)) return { ok: false, erreur: "motif" };
  const p = await chargerParcours(svc, qui, input.reference, maintenant);
  if (!p.ok) return { ok: false, erreur: p.erreur };
  if (p.vue.manquesDecision.length) return { ok: false, erreur: "decision_bloquee" };
  const v = validerDecision({ decision: input.decision, validePar: input.validePar, conditions: input.conditions }, p.vue.instant.dossier.niveau_risque);
  if (!v.ok) return v;
  const motif = v.decision === "refuser" ? (input.motif as string) : null;
  const d = { id: p.vue.dossierId, reference: p.vue.reference };
  const contactRef = p.vue.contact.reference;
  let ligne: Brut;
  try {
    ligne = sceller("kyc_dossiers", {
      decision: v.decision,
      conditions_decision: v.conditions,
      valide_par: v.validePar,
      valide_le: maintenant.toISOString(),
      prochaine_revue: prochaineRevue(p.vue.instant.dossier.niveau_risque!, maintenant),
      motif_refus: motif,
    });
  } catch {
    return { ok: false, erreur: "cle_absente" };
  }
  // Memes controles que la fiche KYC, avant toute ecriture.
  if (accepte) {
    const verif = await verifierAvantAcceptation(svc, qui, contactRef, maintenant);
    if (!verif.ok) return { ok: false, erreur: verif.erreur };
  }
  const lecture = motif ? await lireContactOuPanne(svc, contactRef) : null;
  if (lecture && !lecture.ok) return lecture;
  const lu = lecture?.ok ? lecture.valeur : null;
  if (lu && !(await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: lu.contact.id, cible_reference: contactRef, detail: `kyc_refus:${motif}` }))) {
    return { ok: false, erreur: "journal" };
  }
  if (!(await tracer(svc, qui, d, `parcours:decision=${v.decision}${motif ? `;motif:${motif}` : ""}`))) return { ok: false, erreur: "journal" };
  const r = await majDossier(svc, d, ligne);
  if (!r.ok) return r;
  await leverAttentes(svc, d.id, ["decision"], maintenant);
  if (accepte) {
    const vc = await validerClient(svc, qui, contactRef, input.par as string, { maintenant });
    if (!vc.ok) return { ok: false, erreur: `client_non_valide:${vc.erreur}` };
  } else if (lu) {
    // Client refuse mais encore « valide » : jamais annonce comme fait, un second essai termine.
    if (!(await retirerValidationApresRefus(svc, lu.contact, maintenant))) return { ok: false, erreur: "ecriture" };
  }
  return { ok: true };
}
