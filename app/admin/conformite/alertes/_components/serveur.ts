// Chantier 2B (dec. 2026) : lecture et ecriture des alertes internes, cote
// serveur, avec la cle de service. TOUJOURS appele apres la garde
// administrateur (requireAdminPage / requireAdmin) dans la meme fonction.
//   - lecture d'une alerte ou du registre : responsable ou suppleant
//     seulement (controle refait ici, la cle de service ignore la RLS) ; un
//     refus laisse une ligne au journal ;
//   - champs chiffres : sceller avant ecriture, ouvrir apres lecture ;
//   - le dossier client ne pointe jamais vers l'alerte : rien n'est ecrit
//     dans kyc_dossiers.
// Aucun reseau hors Supabase, aucun envoi, aucune IA.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { casDeLaBase } from "@/lib/admin/erreur-page";
import { chargerAnnuaire, nomAdmin } from "@/lib/admin/nom-admin";
import { chargerReglagesAcces, estResponsableConformite, lireReglagesAcces } from "@/lib/conformite/acces";
import { ouvrir, sceller } from "@/lib/conformite/chiffrement";
import { ouvrirAlerte } from "@/lib/conformite/donnees";
import { journaliser } from "@/lib/conformite/journal";
import type { DecisionAlerte, StatutAlerte } from "@/lib/conformite/listes";
import {
  aujourdhuiLuxembourg,
  REF_ALERTE,
  trierRegistre,
  type ContexteSignalement,
  type ErreurAlerte,
  type FicheAlerte,
  type LigneRegistre,
  type PersonneAlerte,
  type Responsables,
  type SaisieAlerte,
  type SaisieSignalement,
  type Verdict,
} from "./regles";

type Ligne = Record<string, unknown>;

function un<T>(v: T | T[] | null | undefined): T | null {
  return Array.isArray(v) ? (v[0] ?? null) : (v ?? null);
}

/**
 * Responsable ou suppleant ? Sinon le refus est journalise (objet alerte,
 * action refus) et la fonction renvoie false. Adresses illisibles, ou journal
 * muet : RefusLecture (voir refusDe), car dire « vous n'etes pas responsable »
 * ou « ce refus est note » serait faux.
 */
export async function controlerResponsable(svc: SupabaseClient, qui: string, cible: { reference?: string | null; detail?: string } = {}): Promise<boolean> {
  const { reglages, illisible } = await lireReglagesAcces(svc);
  if (illisible) throw new RefusLecture("lecture");
  if (estResponsableConformite(qui, reglages)) return true;
  if (!(await journaliser(svc, { qui, objet: "alerte", action: "refus", cible_reference: cible.reference ?? null, detail: cible.detail ?? null }))) throw new RefusLecture("journal");
  return false;
}

/** Code d'un refus du a une panne ; toute autre erreur est celle du site et remonte. */
export function refusDe(e: unknown): ErreurAlerte {
  if (e instanceof RefusLecture) return e.erreur;
  throw e;
}

/** L'adresse est-elle celle du responsable ou du suppleant ? (sans journal) */
export async function estResponsable(svc: SupabaseClient, qui: string): Promise<boolean> {
  return estResponsableConformite(qui, await chargerReglagesAcces(svc));
}

/** Registre des alertes (references, dates, decisions : rien de chiffre). */
export async function lireRegistre(svc: SupabaseClient): Promise<{ lignes: LigneRegistre[]; erreur: boolean }> {
  try {
    const { data, error } = await svc
      .from("kyc_alertes")
      .select("reference,signale_le,decision,declaration_goaml_le,reference_goaml,statut,cloture_le,kyc_dossiers(reference),crm_affaires(reference)")
      .order("signale_le", { ascending: false })
      .limit(500);
    if (error || !data) return { lignes: [], erreur: true };
    const lignes = (data as Ligne[]).map((r) => ({
      reference: String(r.reference),
      signale_le: String(r.signale_le ?? ""),
      affaire_reference: (un(r.crm_affaires as Ligne | Ligne[] | null)?.reference as string | undefined) ?? null,
      dossier_reference: (un(r.kyc_dossiers as Ligne | Ligne[] | null)?.reference as string | undefined) ?? null,
      decision: r.decision as DecisionAlerte,
      declaration_goaml_le: (r.declaration_goaml_le as string | null) ?? null,
      reference_goaml: (r.reference_goaml as string | null) ?? null,
      statut: r.statut as StatutAlerte,
      cloture_le: (r.cloture_le as string | null) ?? null,
    }));
    return { lignes: trierRegistre(lignes), erreur: false };
  } catch {
    return { lignes: [], erreur: true };
  }
}

/** Noms du responsable et du suppleant, date d'acces a goAML. */
export async function lireResponsables(svc: SupabaseClient): Promise<Responsables> {
  try {
    const { data } = await svc.from("conformite_reglages").select("responsable_nom,suppleant_nom,goaml_acces_le").eq("id", 1).maybeSingle();
    const r = (data ?? {}) as Ligne;
    return {
      responsable_nom: (r.responsable_nom as string | null) ?? null,
      suppleant_nom: (r.suppleant_nom as string | null) ?? null,
      goaml_acces_le: (r.goaml_acces_le as string | null) ?? null,
    };
  } catch {
    return { responsable_nom: null, suppleant_nom: null, goaml_acces_le: null };
  }
}

/**
 * Lecture impossible ou nom illisible (audit IA20) : la fiche, le resume goAML
 * et le signalement sont refuses, jamais composes avec une personne en moins.
 */
class RefusLecture extends Error {
  constructor(readonly erreur: "lecture" | "cle_absente" | "journal") {
    super(erreur);
  }
}

/** Avant tout enregistrement : lecture ratee, sinon erreur du site. */
const erreurDe = (e: unknown): ErreurAlerte => (e instanceof RefusLecture ? e.erreur : "site");
/** Pendant un enregistrement : une erreur inconnue, ou une base qui n'a pas repondu, ne dit pas s'il a eu lieu. */
const erreurEcriture = (e: unknown): ErreurAlerte => (e instanceof RefusLecture ? e.erreur : "sans_reponse");
const refusEcriture = (error: unknown): ErreurAlerte => (error && casDeLaBase(error) === "base" ? "sans_reponse" : "base");

function nomComplet(c: Ligne): string | null {
  const o = ouvrir("crm_contacts", c) as Ligne & { illisibles?: string[] };
  if (o.illisibles?.length) throw new RefusLecture("cle_absente");
  return [o.prenom, o.nom].filter((x) => typeof x === "string" && x.trim()).join(" ") || null;
}

/** Parties d'une affaire : contact (id, reference), role. Noms dechiffres sur demande. */
async function partiesAffaire(svc: SupabaseClient, affaireId: string, avecNoms = false): Promise<{ contact_id: string; reference: string; role: string; nom: string | null }[]> {
  const champs = avecNoms ? "id,reference,nom,prenom" : "id,reference";
  const { data, error } = await svc.from("crm_parties").select(`role,contact:crm_contacts!crm_parties_contact_id_fkey(${champs})`).eq("affaire_id", affaireId);
  if (error || !data) throw new RefusLecture("lecture");
  return (data as unknown as Ligne[]).flatMap((p) => {
    const c = un(p.contact as Ligne | Ligne[] | null);
    if (!c) return [];
    return [{ contact_id: String(c.id), reference: String(c.reference), role: String(p.role), nom: avecNoms ? nomComplet(c) : null }];
  });
}

/**
 * Contexte d'un signalement a partir d'une reference de dossier (KYC-) ou
 * d'affaire (A-) : references et roles seulement, jamais de nom.
 */
export async function lireContexte(
  svc: SupabaseClient,
  refs: { dossier: string | null; affaire: string | null },
): Promise<Verdict<ContexteSignalement & { dossier_id: string | null; affaire_id: string | null; ids: Record<string, string> }>> {
  try {
    let dossierId: string | null = null;
    let dossierRef: string | null = null;
    let partieAffaireId: string | null = null;
    let partieContactRef: string | null = null;
    if (refs.dossier) {
      const { data, error } = await svc
        .from("kyc_dossiers")
        .select("id,reference,partie:crm_parties(affaire_id,contact:crm_contacts!crm_parties_contact_id_fkey(reference))")
        .eq("reference", refs.dossier)
        .maybeSingle();
      if (error) throw new RefusLecture("lecture");
      if (!data) return { ok: false, erreur: "introuvable" };
      const d = data as Ligne;
      const partie = un(d.partie as Ligne | Ligne[] | null);
      dossierId = String(d.id);
      dossierRef = String(d.reference);
      partieAffaireId = (partie?.affaire_id as string | undefined) ?? null;
      partieContactRef = (un(partie?.contact as Ligne | Ligne[] | null)?.reference as string | undefined) ?? null;
    }
    let affaire: Ligne | null = null;
    if (refs.affaire || partieAffaireId) {
      const q = svc.from("crm_affaires").select("id,reference,prix,date_compromis_prevue");
      const { data, error } = await (refs.affaire ? q.eq("reference", refs.affaire) : q.eq("id", partieAffaireId as string)).maybeSingle();
      if (error) throw new RefusLecture("lecture");
      if (!data) return { ok: false, erreur: "introuvable" };
      affaire = data as Ligne;
      if (partieAffaireId && String(affaire.id) !== partieAffaireId) return { ok: false, erreur: "incoherent" };
    }
    const parties = affaire ? await partiesAffaire(svc, String(affaire.id)) : [];
    const ids: Record<string, string> = {};
    for (const p of parties) ids[p.reference] = p.contact_id;
    return {
      ok: true,
      valeur: {
        dossier_id: dossierId,
        affaire_id: affaire ? String(affaire.id) : null,
        ids,
        dossier_reference: dossierRef,
        affaire_reference: affaire ? String(affaire.reference) : null,
        parties: parties.map((p) => ({ contact_reference: p.reference, role: p.role })),
        partie_dossier_reference: partieContactRef,
        echeance: (affaire?.date_compromis_prevue as string | null | undefined) ?? null,
        prix: affaire?.prix === null || affaire?.prix === undefined ? null : Number(affaire.prix),
      },
    };
  } catch (e) {
    return { ok: false, erreur: erreurDe(e) };
  }
}

/** Identifiant d'une alerte par sa reference. */
async function alerteParReference(svc: SupabaseClient, reference: string): Promise<{ id: string; statut: StatutAlerte; decision: DecisionAlerte } | null> {
  if (!REF_ALERTE.test(reference)) return null;
  const { data, error } = await svc.from("kyc_alertes").select("id,statut,decision").eq("reference", reference).maybeSingle();
  if (error) throw new RefusLecture("lecture");
  if (!data) return null;
  const d = data as Ligne;
  return { id: String(d.id), statut: d.statut as StatutAlerte, decision: d.decision as DecisionAlerte };
}

/**
 * Ouvre une alerte (journal « ouverture » via ouvrirAlerte, refus journalise)
 * et assemble la fiche. Noms des personnes seulement si `avecNoms` (resume
 * goAML) : jamais envoyes a l'ecran autrement.
 */
export async function chargerFiche(svc: SupabaseClient, qui: string, reference: string, opts: { avecNoms?: boolean } = {}): Promise<Verdict<FicheAlerte>> {
  try {
    if (!(await controlerResponsable(svc, qui, { reference, detail: "fiche" }))) return { ok: false, erreur: "reserve" };
    const a = await alerteParReference(svc, reference);
    if (!a) return { ok: false, erreur: "introuvable" };
    const o = await ouvrirAlerte(svc, qui, a.id);
    if (!o.ok) return { ok: false, erreur: o.erreur === "journal" ? "journal" : o.erreur === "reserve_responsables" ? "reserve" : o.erreur === "introuvable" ? "introuvable" : "lecture" };
    const al = o.valeur as Ligne & { illisibles?: string[] };

    let dossierRef: string | null = null;
    let partieDossier: PersonneAlerte | null = null;
    if (al.dossier_id) {
      const { data, error } = await svc
        .from("kyc_dossiers")
        .select("reference,partie:crm_parties(role,contact:crm_contacts!crm_parties_contact_id_fkey(reference))")
        .eq("id", al.dossier_id as string)
        .maybeSingle();
      if (error) throw new RefusLecture("lecture");
      if (data) {
        const d = data as Ligne;
        dossierRef = String(d.reference);
        const p = un(d.partie as Ligne | Ligne[] | null);
        const c = un(p?.contact as Ligne | Ligne[] | null);
        if (p && c) partieDossier = { reference: String(c.reference), role: String(p.role) };
      }
    }
    let affaireRef: string | null = null;
    let parties: Awaited<ReturnType<typeof partiesAffaire>> = [];
    if (al.affaire_id) {
      const { data, error } = await svc.from("crm_affaires").select("reference").eq("id", al.affaire_id as string).maybeSingle();
      if (error) throw new RefusLecture("lecture");
      affaireRef = data ? String((data as Ligne).reference) : null;
      parties = await partiesAffaire(svc, al.affaire_id as string, opts.avecNoms === true);
    }
    const idsPersonnes = Array.isArray(al.personnes_concernees) ? (al.personnes_concernees as string[]) : [];
    const personnes: PersonneAlerte[] = [];
    const inconnus: string[] = [];
    for (const id of idsPersonnes) {
      const p = parties.find((x) => x.contact_id === id);
      if (p) personnes.push({ reference: p.reference, role: p.role, ...(opts.avecNoms ? { nom: p.nom } : {}) });
      else inconnus.push(id);
    }
    if (inconnus.length) {
      const champs = opts.avecNoms ? "id,reference,nom,prenom" : "id,reference";
      const { data, error } = await svc.from("crm_contacts").select(champs).in("id", inconnus);
      if (error || !data) throw new RefusLecture("lecture");
      const lus = new Map((data as unknown as Ligne[]).map((c) => [String(c.id), c]));
      for (const id of inconnus) {
        const c = lus.get(id);
        // Fiche de contact absente : la personne reste citee, par son numero.
        personnes.push({ reference: c ? String(c.reference) : id, role: null, ...(opts.avecNoms ? { nom: c ? nomComplet(c) : null } : {}) });
      }
    }
    if (partieDossier && opts.avecNoms) {
      const p = parties.find((x) => x.reference === partieDossier?.reference);
      partieDossier = { ...partieDossier, nom: p?.nom ?? null };
    }
    const txt = (k: string) => (typeof al[k] === "string" ? (al[k] as string) : null);
    return {
      ok: true,
      valeur: {
        reference: String(al.reference),
        signale_le: String(al.signale_le ?? ""),
        signale_par: String(al.signale_par ?? ""),
        signale_par_nom: nomAdmin(String(al.signale_par ?? ""), await chargerAnnuaire(svc)),
        faits: txt("faits"),
        operation_montant: txt("operation_montant"),
        operation_suspendue: al.operation_suspendue === true,
        echeance_operation: txt("echeance_operation"),
        analyse: txt("analyse"),
        decision: al.decision as DecisionAlerte,
        motifs: txt("motifs"),
        declaration_goaml_le: txt("declaration_goaml_le"),
        reference_goaml: txt("reference_goaml"),
        instructions_crf: txt("instructions_crf"),
        suite: txt("suite"),
        statut: al.statut as StatutAlerte,
        cloture_le: txt("cloture_le"),
        illisible: Array.isArray(al.illisibles) && al.illisibles.length > 0,
        affaire_reference: affaireRef,
        dossier_reference: dossierRef,
        partie_dossier: partieDossier,
        personnes,
      },
    };
  } catch (e) {
    return { ok: false, erreur: erreurDe(e) };
  }
}

/**
 * Analyse, decision, motifs, goAML, suite, cloture. Responsable ou suppleant
 * seulement. Journal « modification » AVANT l'ecriture : sans trace, rien
 * n'est ecrit.
 */
export async function enregistrerAlerte(svc: SupabaseClient, qui: string, s: SaisieAlerte): Promise<{ ok: true } | { ok: false; erreur: ErreurAlerte }> {
  try {
    if (!(await controlerResponsable(svc, qui, { reference: s.reference, detail: "modification" }))) return { ok: false, erreur: "reserve" };
    const a = await alerteParReference(svc, s.reference);
    if (!a) return { ok: false, erreur: "introuvable" };
    if (s.decision !== "en_analyse" && !s.motifs) return { ok: false, erreur: "motifs" };
    const close = a.statut === "close" || s.cloturer;
    if (close && s.decision === "en_analyse") return { ok: false, erreur: "cloture" };
    let ligne: Ligne;
    try {
      ligne = sceller("kyc_alertes", {
        operation_suspendue: s.operation_suspendue,
        analyse: s.analyse,
        decision: s.decision,
        motifs: s.motifs,
        declaration_goaml_le: s.declaration_goaml_le,
        reference_goaml: s.reference_goaml || null,
        instructions_crf: s.instructions_crf,
        suite: s.suite,
        ...(s.cloturer && a.statut !== "close" ? { statut: "close", cloture_le: aujourdhuiLuxembourg() } : {}),
      });
    } catch {
      return { ok: false, erreur: "cle_absente" };
    }
    if (!(await journaliser(svc, { qui, objet: "alerte", action: "modification", cible_id: a.id, cible_reference: s.reference, detail: s.cloturer ? "cloture" : null }))) return { ok: false, erreur: "journal" };
    const { error } = await svc.from("kyc_alertes").update(ligne).eq("id", a.id);
    if (error) return { ok: false, erreur: refusEcriture(error) };
    return { ok: true };
  } catch (e) {
    return { ok: false, erreur: erreurEcriture(e) };
  }
}

/**
 * Signalement d'un fait par tout administrateur. Reference AL- attribuee par
 * la base. La reference n'est rendue qu'au responsable ou au suppleant : un
 * autre administrateur ne peut pas relire l'alerte.
 */
export async function creerSignalement(svc: SupabaseClient, qui: string, s: SaisieSignalement): Promise<{ ok: true; reference: string | null } | { ok: false; erreur: ErreurAlerte }> {
  try {
    let dossierId: string | null = null;
    let affaireId: string | null = null;
    const personnes: string[] = [];
    if (s.dossier || s.affaire) {
      const c = await lireContexte(svc, { dossier: s.dossier, affaire: s.affaire });
      if (!c.ok) return c;
      dossierId = c.valeur.dossier_id;
      affaireId = c.valeur.affaire_id;
      for (const ref of s.personnes) {
        const id = c.valeur.ids[ref];
        if (!id) return { ok: false, erreur: "personne" };
        personnes.push(id);
      }
    } else if (s.personnes.length) {
      return { ok: false, erreur: "personne" };
    }
    // Numero choisi ici : la trace part AVANT l'ecriture (audit C18). La
    // reference AL- est attribuee ensuite par la base.
    const id = randomUUID();
    let ligne: Ligne;
    try {
      ligne = sceller("kyc_alertes", {
        id,
        signale_par: String(qui).trim().toLowerCase().slice(0, 200) || "inconnu",
        dossier_id: dossierId,
        affaire_id: affaireId,
        personnes_concernees: personnes,
        faits: s.faits,
        operation_montant: s.operation_montant,
        operation_suspendue: s.operation_suspendue,
        echeance_operation: s.echeance_operation,
      });
    } catch {
      return { ok: false, erreur: "cle_absente" };
    }
    if (!(await journaliser(svc, { qui, objet: "alerte", action: "creation", cible_id: id }))) return { ok: false, erreur: "journal" };
    const { data, error } = await svc.from("kyc_alertes").insert(ligne).select("id,reference").single();
    if (error || !data) return { ok: false, erreur: refusEcriture(error) };
    const cree = data as Ligne;
    return { ok: true, reference: (await estResponsable(svc, qui)) ? String(cree.reference) : null };
  } catch (e) {
    return { ok: false, erreur: erreurEcriture(e) };
  }
}
