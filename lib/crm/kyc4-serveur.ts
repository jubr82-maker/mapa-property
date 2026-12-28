// Fiche client KYC en 4 etapes (15 dec. 2026) : lecture et actions cote
// serveur. TOUJOURS appele apres la garde administrateur.
//   - ouverture journalisee AVANT toute lecture dechiffree (comme la fiche
//     contact) ; le dossier de conformite lie est ouvert par
//     chargerEcranDossier, qui journalise aussi son ouverture ;
//   - tout est repris du code existant : dernier controle et reponses
//     manuelles (controles.ts), dossier (ecrans/dossier.ts), pack
//     (historique « documents envoyes »), signatures du gerant ;
//   - decision : regles du dossier (enregistrerDecision) et validation du
//     client (validerClient), jamais en double ;
//   - journaux : references et codes, jamais un nom.
// Ce fichier n'importe ni lib/claude/client.ts ni lib/conformite/versia.ts :
// aucune donnee de client ne part vers une IA.
import type { SupabaseClient } from "@supabase/supabase-js";
import { journaliser } from "@/lib/conformite/journal";
import { chargerEcranDossier, enregistrerDecision, lancerFiltrage, modifierEtatPartie, type DossierVue, type Lettre } from "@/lib/conformite/ecrans/dossier";
import { LIENS_OFFICIELS } from "@/lib/conformite/ecrans/espace";
import { dernieresSignatures, type Signature } from "@/lib/conformite/ecrans/signatures";
import { estDans, VALIDATEURS, type Validateur } from "@/lib/conformite/listes";
import { estRefContact, sqlAbsent } from "@/lib/crm/contacts-outils";
import { lireContactOuPanne } from "@/lib/crm/contacts";
import { dernierControle, enregistrerManuel, etatFiche, lancerControles, manuelsPourFiche, validerClient } from "@/lib/crm/controles";
import { champsManquants, dans, PERSONNES_MAPA, type PersonneMapa } from "@/lib/crm/fiche";
import { construireFicheKyc, etatsDossierDepuisFiche, type DossierInstant, type InstantKyc } from "@/lib/crm/kyc4";
import { estMotifRefus, type FicheKyc, type MotifRefus } from "@/lib/crm/kyc4-listes";
import { luxembourgIsoDate } from "@/lib/datetime";
import { REF_PIEGE } from "@/lib/security/piege";

type Brut = Record<string, unknown>;
export type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };
const txt = (v: unknown): string | null => (typeof v === "string" && v !== "" ? v : null);

/** SQL 58 passe ? (motif de refus sur le contact). Une panne n'est pas un SQL absent : la lecture suivante la dira. */
export async function sql58Present(svc: SupabaseClient): Promise<boolean> {
  const { error } = await svc.from("crm_contacts").select("kyc_refus_motif").limit(1);
  return !sqlAbsent(error);
}

/** Signatures du gerant (meme lecture que l'espace conformite), ou « panne ». */
async function lireSignaturesGerant(svc: SupabaseClient): Promise<InstantKyc["signatures"] | "panne"> {
  const { data, error } = await svc.from("conformite_documents_signes").select("id,document,signe_le,signataire,version,depose_le").order("depose_le", { ascending: false }).limit(200);
  if (error && !sqlAbsent(error)) return "panne";
  if (error || !data) return {};
  const d = dernieresSignatures((data as Brut[]).map((r) => ({ id: String(r.id), document: r.document, signe_le: String(r.signe_le ?? ""), signataire: "", version: null, depose_le: String(r.depose_le ?? "") }) as Signature));
  return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v!.signe_le]));
}

/** Partie la plus utile du contact : affaire en cours d'abord, puis la plus recente. Table absente : aucune ; panne : « panne ». */
async function partieDuContact(svc: SupabaseClient, contactId: string): Promise<{ partieId: string; affaire: InstantKyc["affaire"] } | null | "panne"> {
  const { data, error } = await svc.from("crm_parties").select("id,cree_le,crm_affaires(reference,type_affaire,prix,statut)").eq("contact_id", contactId).limit(50);
  if (error && !sqlAbsent(error)) return "panne";
  if (error || !data?.length) return null;
  const lignes = (data as Brut[]).map((p) => {
    const a = (Array.isArray(p.crm_affaires) ? p.crm_affaires[0] : p.crm_affaires) as Brut | null;
    return { id: String(p.id), cree_le: String(p.cree_le ?? ""), a };
  });
  lignes.sort((x, y) => Number(y.a?.statut === "en_cours") - Number(x.a?.statut === "en_cours") || y.cree_le.localeCompare(x.cree_le));
  const p = lignes[0];
  return {
    partieId: p.id,
    affaire: p.a ? { reference: String(p.a.reference), type_affaire: String(p.a.type_affaire), prix: p.a.prix === null || p.a.prix === undefined ? null : Number(p.a.prix), statut: String(p.a.statut) } : null,
  };
}

function dossierInstant(v: DossierVue, motifRefus: string | null): DossierInstant {
  const d = v.dossier;
  const compte = v.partie.role === "vendeur" ? d.compte_recoit_au_nom : d.e_compte_payeur_au_nom;
  return {
    id: d.id,
    reference: d.reference,
    role: v.partie.role,
    avec_pret: v.partie.avec_pret,
    etats: d.etats,
    mode_rencontre: d.mode_rencontre,
    objet: d.objet,
    piece_vue_original_le: d.piece_vue_original_le,
    ppe_reponse: d.ppe_reponse,
    ppe_controle_fait: d.ppe_controle_fait,
    signaux: d.signaux,
    niveau_risque: d.niveau_risque,
    vr: { origine: d.vr.origine, justificatifs: d.vr.justificatifs, raison: d.vr.raison, accord: d.vr.accord, suivi: d.vr.suivi },
    decision: d.decision,
    valide_le: d.valide_le,
    prochaine_revue: d.prochaine_revue,
    fin_conservation: d.fin_conservation,
    compte_au_nom: compte,
    pieces: Object.fromEntries(Object.entries(v.pieces).map(([k, p]) => [k, p!.statut])),
    documents: v.documents,
    motif_refus: motifRefus,
  };
}

export type VueKyc = {
  reference: string;
  nom: string;
  /** Pour la recherche construite dans le navigateur (presse, personnes exposees). */
  recherche: { prenom: string; nom: string };
  societe: boolean;
  roles: string[];
  role_dossier: string | null;
  affaire: string | null;
  dossier: string | null;
  fiche: FicheKyc;
  sql58: boolean;
  aujourdhui: string;
  kyc_refus_motif: string | null;
};

export type ChargementKyc = { ok: true; vue: VueKyc; instant: InstantKyc } | { ok: false; erreur: string; garde?: string };

const PANNE = { ok: false, erreur: "lecture" } as const;

/**
 * Instantane des donnees reelles puis description des 4 etapes. Une lecture en
 * panne rend l'erreur « lecture » : un dossier de conformite illisible n'est
 * jamais un client sans dossier (I161).
 */
export async function chargerFicheKyc(svc: SupabaseClient, qui: string, ref: string, opts: { maintenant?: Date; journal?: boolean } = {}): Promise<ChargementKyc> {
  if (!estRefContact(ref) || ref === REF_PIEGE) return { ok: false, erreur: "introuvable" };
  const { data: cible, error: eCible } = await svc.from("crm_contacts").select("id,reference").eq("reference", ref).maybeSingle();
  if (eCible) return PANNE;
  if (!cible) return { ok: false, erreur: "introuvable" };
  if (opts.journal !== false && !(await journaliser(svc, { qui, objet: "contact", action: "ouverture", cible_id: String((cible as Brut).id), cible_reference: ref, detail: "fiche_kyc" }))) return { ok: false, erreur: "journal" };
  const lecture = await lireContactOuPanne(svc, ref);
  if (!lecture.ok) return lecture;
  const lu = lecture.valeur;
  if (!lu.sql54) return { ok: false, erreur: "sql54" };
  const c = lu.contact;
  if (c.fusionne_dans) {
    const { data } = await svc.from("crm_contacts").select("reference").eq("id", c.fusionne_dans).maybeSingle();
    return { ok: false, erreur: "fusionne", garde: txt((data as Brut | null)?.reference) ?? undefined };
  }
  if (c.illisibles.length) return { ok: false, erreur: "illisible" };
  const maintenant = opts.maintenant ?? new Date();
  const societe = c.type_contact === "societe";

  const [controle, manuels, partie, sql58, signatures, pack] = await Promise.all([
    dernierControle(svc, c.id),
    manuelsPourFiche(svc, c),
    partieDuContact(svc, c.id),
    sql58Present(svc),
    lireSignaturesGerant(svc),
    svc.from("crm_historique").select("le").eq("contact_id", c.id).eq("type_echange", "documents_envoyes").order("le", { ascending: false }).limit(1),
  ]);
  if (partie === "panne" || signatures === "panne" || (pack.error && !sqlAbsent(pack.error))) return PANNE;
  const manuel = (k: string) => manuels.find((m) => m.controle === k && m.a_jour) ?? null;

  // Dossier de conformite de la partie (ouverture journalisee par chargerEcranDossier).
  let dossier: DossierInstant | null = null;
  if (partie) {
    const { data: dd, error: eDossier } = await svc.from("kyc_dossiers").select("reference").eq("partie_id", partie.partieId).maybeSingle();
    if (eDossier && !sqlAbsent(eDossier)) return PANNE;
    const refDossier = txt((dd as Brut | null)?.reference);
    if (refDossier) {
      const e = await chargerEcranDossier(svc, qui, refDossier, maintenant);
      if (!e.ok) return e.erreur === "journal" ? { ok: false, erreur: "journal" } : PANNE;
      let motif: string | null = null;
      if (sql58) {
        const { data: m, error: eMotif } = await svc.from("kyc_dossiers").select("motif_refus").eq("reference", refDossier).maybeSingle();
        if (eMotif) return PANNE;
        motif = txt((m as Brut | null)?.motif_refus);
      }
      dossier = dossierInstant(e.vue, motif);
    }
  }

  // Societe : personnes liees (controles au vert, piece presente).
  const liees: InstantKyc["liees"] = [];
  if (societe) {
    const reps = c.fiche.representants ?? [];
    const bes = c.fiche.beneficiaires ?? [];
    for (const r of [...new Set([...reps, ...bes.map((b) => b.reference)])].filter((x) => x !== c.reference).slice(0, 20)) {
      const p = await lireContactOuPanne(svc, r);
      // Non lue : elle passerait pour une personne sans piece manquante.
      if (!p.ok && p.erreur === "lecture") return PANNE;
      const pc = p.ok ? p.valeur.contact : null;
      liees.push({
        reference: r,
        representant: reps.includes(r),
        beneficiaire: bes.some((b) => b.reference === r),
        pourcentage: bes.find((b) => b.reference === r)?.pourcentage ?? null,
        vert: pc?.dernier_controle_etat === "ok",
        piece_manquante: !!pc && pc.type_contact !== "societe" && champsManquants(etatFiche(pc)).includes("piece"),
      });
    }
  }

  let kycRefus: string | null = null;
  if (sql58) {
    const { data: kr, error: eRefus } = await svc.from("crm_contacts").select("kyc_refus_motif").eq("id", c.id).maybeSingle();
    if (eRefus) return PANNE;
    kycRefus = txt((kr as Brut | null)?.kyc_refus_motif);
  }

  const presse = manuel("presse");
  const rbe = manuel("rbe_comparaison");
  const instant: InstantKyc = {
    reference: c.reference,
    societe,
    roles: c.roles,
    aujourdhui: luxembourgIsoDate(maintenant),
    maintenantIso: maintenant.toISOString(),
    manquants: champsManquants(etatFiche(c)),
    fiche: {
      piece_type: c.fiche.piece_type, piece_numero: c.fiche.piece_numero, piece_pays: c.fiche.piece_pays, piece_expiration: c.fiche.piece_expiration,
      origine_fonds: c.fiche.origine_fonds, mode_paiement: c.fiche.mode_paiement, ppe_reponse: c.fiche.ppe_reponse,
      representants: c.fiche.representants, beneficiaires: c.fiche.beneficiaires,
    },
    loyerRecherche: c.roles.includes("locataire") ? c.budget_max : null,
    controle: controle ? { fait_le: controle.fait_le, lignes: controle.lignes } : null,
    manuels: {
      presse: presse ? { resultat: presse.resultat, le: presse.le } : null,
      vigilance_pays: !!manuel("vigilance_pays"),
      vigilance_ppe: !!manuel("vigilance_ppe"),
      rbe: rbe ? { resultat: rbe.resultat, le: rbe.le } : null,
    },
    rbe_depose_le: c.rbe_depose_le,
    valide_le: c.valide_le,
    liees,
    affaire: partie?.affaire ?? null,
    dossier,
    pack_envoye_le: txt(((pack.data as Brut[] | null) ?? [])[0]?.le),
    signatures,
    sql58,
    liens: { lbr: LIENS_OFFICIELS.find((l) => l.cle === "lbr")!.url, rbe: LIENS_OFFICIELS.find((l) => l.cle === "lbr")!.url },
  };
  const fiche = construireFicheKyc(instant);
  if (kycRefus && !dossier) {
    // Refus d'un client sans affaire (SQL 58) : la decision est montree comme refusee.
    const dec = fiche.etapes.find((e) => e.etape === "decision")!.sections.find((s) => s.cle === "decision")!;
    dec.lignes = [{ cle: "decision", etat: "bloquant", detail: { code: "refuse", valeur: kycRefus }, actions: [] }];
    fiche.decisionPossible = false;
  }
  const prenom = societe ? "" : (c.fiche.prenoms?.length ? c.fiche.prenoms.join(" ") : (c.prenom ?? ""));
  return {
    ok: true,
    instant,
    vue: {
      reference: c.reference,
      nom: [societe ? null : c.prenom, c.nom].filter(Boolean).join(" ") || c.reference,
      recherche: { prenom, nom: c.nom ?? "" },
      societe,
      roles: c.roles,
      role_dossier: dossier?.role ?? null,
      affaire: partie?.affaire?.reference ?? null,
      dossier: dossier?.reference ?? null,
      fiche,
      sql58,
      aujourdhui: instant.aujourdhui,
      kyc_refus_motif: kycRefus,
    },
  };
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** « Lancer les controles » : controles du contact puis filtrage du dossier lie (meme moteur). */
export async function lancerTout(svc: SupabaseClient, qui: string, ref: string): Promise<Resultat<true>> {
  const r = await lancerControles(svc, qui, ref, "bouton");
  if (!r.ok) return r;
  const k = await chargerFicheKyc(svc, qui, ref, { journal: false });
  // Dossier illisible : ses personnes n'ont pas ete filtrees, jamais annonce comme fait.
  if (!k.ok) return { ok: false, erreur: k.erreur };
  if (k.instant.dossier) {
    const f = await lancerFiltrage(svc, qui, { dossierId: k.instant.dossier.id });
    if (!f.ok) return { ok: false, erreur: `dossier_${f.erreur}` };
  }
  return { ok: true, valeur: true };
}

export async function reponseManuelle(svc: SupabaseClient, qui: string, ref: string, code: "presse_rien" | "vigilance_pays_fait" | "vigilance_ppe_fait" | "rbe_identique" | "rbe_different"): Promise<Resultat<true>> {
  const m =
    code === "presse_rien"
      ? ({ controle: "presse", resultat: "rien_trouve" } as const)
      : code === "vigilance_pays_fait"
        ? ({ controle: "vigilance_pays", resultat: "fait" } as const)
        : code === "vigilance_ppe_fait"
          ? ({ controle: "vigilance_ppe", resultat: "fait" } as const)
          : ({ controle: "rbe_comparaison", resultat: code === "rbe_identique" ? "rien_trouve" : "a_signaler" } as const);
  const r = await enregistrerManuel(svc, qui, ref, { ...m, note: null });
  return r.ok ? { ok: true, valeur: true } : r;
}

/**
 * Controles d'« Accepter », communs a la fiche KYC et au parcours en
 * questions (refonte KYC, 23 dec. 2026) : controles relances, fiche
 * rechargee, refus si tout n'est pas au vert. Aucune ecriture ici.
 */
export async function verifierAvantAcceptation(svc: SupabaseClient, qui: string, ref: string, maintenant = new Date()): Promise<Resultat<Extract<ChargementKyc, { ok: true }>>> {
  const lc = await lancerControles(svc, qui, ref, "bouton", { maintenant });
  if (!lc.ok) return lc;
  const k = await chargerFicheKyc(svc, qui, ref, { maintenant, journal: false });
  if (!k.ok) return k;
  if (!k.vue.fiche.decisionPossible) return { ok: false, erreur: "pas_tout_vert" };
  return { ok: true, valeur: k };
}

/** Un client refuse n'est plus valide : commun a la fiche KYC et au parcours en questions. Faux : il l'est encore, a dire. */
export async function retirerValidationApresRefus(svc: SupabaseClient, contact: { id: string; valide_le: string | null }, maintenant = new Date()): Promise<boolean> {
  if (!contact.valide_le) return true;
  const { error } = await svc.from("crm_contacts").update({ valide_le: null, valide_par: null, validation_retiree_le: maintenant.toISOString(), validation_retiree_motif: "controle" }).eq("id", contact.id);
  if (error) {
    console.error("[crm/kyc4] validation non retiree apres un refus", { code: error.code });
    return false;
  }
  const { error: eReg } = await svc.from("crm_validations").update({ retire_le: maintenant.toISOString(), retire_motif: "controle" }).eq("contact_id", contact.id).is("retire_le", null);
  if (eReg) console.error("[crm/kyc4] retrait non note au registre", { code: eReg.code });
  return true;
}

/**
 * « Accepter » : seulement quand tout est au vert, verifie a nouveau ici
 * apres de nouveaux controles. Le dossier de conformite est rempli
 * d'apres la fiche (parties au vert seulement), la decision y est
 * enregistree (regles existantes), puis le client est valide.
 */
export async function accepter(svc: SupabaseClient, qui: string, ref: string, par: unknown, validateur: unknown, maintenant = new Date()): Promise<Resultat<true>> {
  if (!dans(PERSONNES_MAPA, par)) return { ok: false, erreur: "valide_par" };
  const verif = await verifierAvantAcceptation(svc, qui, ref, maintenant);
  if (!verif.ok) return verif;
  const k = verif.valeur;
  const d = k.instant.dossier;
  if (d) {
    if (!estDans(VALIDATEURS, validateur)) return { ok: false, erreur: "validateur" };
    const etats = etatsDossierDepuisFiche(k.vue.fiche);
    for (const [lettre, etat] of Object.entries(etats) as [Lettre, string][]) {
      if (d.etats[lettre] === etat) continue;
      const r = await modifierEtatPartie(svc, qui, { dossierId: d.id, lettre, etat });
      if (!r.ok) return { ok: false, erreur: `dossier_${r.erreur}` };
    }
    const r = await enregistrerDecision(svc, qui, { dossierId: d.id, decision: "accepter", validePar: validateur as Validateur, conditions: "" }, maintenant);
    if (!r.ok) return { ok: false, erreur: `dossier_${r.erreur}` };
  }
  const v = await validerClient(svc, qui, ref, par as PersonneMapa, { maintenant });
  return v.ok ? { ok: true, valeur: true } : v;
}

/**
 * « Refuser » : motif de la liste fermee. Avec un dossier : decision
 * « Refuser » enregistree (regles existantes) puis le motif (SQL 58).
 * Sans affaire : motif et date sur le contact (SQL 58).
 */
export async function refuser(svc: SupabaseClient, qui: string, ref: string, motif: unknown, validateur: unknown, maintenant = new Date()): Promise<Resultat<{ motif: MotifRefus }>> {
  if (!estMotifRefus(motif)) return { ok: false, erreur: "motif" };
  if (!(await sql58Present(svc))) return { ok: false, erreur: "sql58" };
  const k = await chargerFicheKyc(svc, qui, ref, { maintenant, journal: false });
  if (!k.ok) return k;
  const d = k.instant.dossier;
  const lecture = await lireContactOuPanne(svc, ref);
  if (!lecture.ok) return lecture;
  const lu = lecture.valeur;
  if (!(await journaliser(svc, { qui, objet: "contact", action: "modification", cible_id: lu.contact.id, cible_reference: ref, detail: `kyc_refus:${motif}` }))) return { ok: false, erreur: "journal" };
  if (d) {
    if (!estDans(VALIDATEURS, validateur)) return { ok: false, erreur: "validateur" };
    const r = await enregistrerDecision(svc, qui, { dossierId: d.id, decision: "refuser", validePar: validateur as Validateur, conditions: "" }, maintenant);
    if (!r.ok) return { ok: false, erreur: `dossier_${r.erreur}` };
    const { error } = await svc.from("kyc_dossiers").update({ motif_refus: motif }).eq("id", d.id);
    if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql58" : "ecriture" };
  } else {
    const { error } = await svc.from("crm_contacts").update({ kyc_refus_motif: motif, kyc_refus_le: maintenant.toISOString() }).eq("id", lu.contact.id);
    if (error) return { ok: false, erreur: sqlAbsent(error) ? "sql58" : "ecriture" };
  }
  // Un client refuse n'est plus valide.
  if (!(await retirerValidationApresRefus(svc, lu.contact, maintenant))) return { ok: false, erreur: "ecriture" };
  return { ok: true, valeur: { motif } };
}

