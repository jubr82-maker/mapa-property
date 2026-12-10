"use server";

// Chantier 2B (dec. 2026) : actions serveur des alertes internes (modele 06).
// Chaque action verifie d'abord l'administrateur (liste autorisee + session
// aal2), puis, sauf le signalement, le responsable ou le suppleant (refus
// journalise). Aucun envoi, aucun appel reseau hors Supabase, aucune IA.
import { getTranslations } from "next-intl/server";
import { requireAdmin } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import type { DecisionAlerte } from "@/lib/conformite/listes";
import { supabaseService } from "@/lib/supabase-service";
import { construireResume, REF_ALERTE, validerSaisieAlerte, validerSignalement, type ErreurAlerte } from "./_components/regles";
import { chargerFiche, creerSignalement, enregistrerAlerte } from "./_components/serveur";

export type ResultatAlerte = { ok: true } | { ok: false; erreur: ErreurAlerte };
export type ResultatSignalement = { ok: true; reference: string | null } | { ok: false; erreur: ErreurAlerte };
export type ResultatResume = { ok: true; texte: string } | { ok: false; erreur: ErreurAlerte };

/** Signaler un fait : ouvert a tout administrateur connecte. */
export async function signalerAlerteAction(input: unknown): Promise<ResultatSignalement> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const v = validerSignalement(input);
  if (!v.ok) return v;
  const svc = supabaseService();
  return creerSignalement(svc, admin.user.email ?? "inconnu", v.valeur);
}

/** Analyse, decision, motifs, goAML, suite, cloture : responsable ou suppleant. */
export async function enregistrerAlerteAction(input: unknown): Promise<ResultatAlerte> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const v = validerSaisieAlerte(input);
  if (!v.ok) return v;
  const svc = supabaseService();
  return enregistrerAlerte(svc, admin.user.email ?? "inconnu", v.valeur);
}

/**
 * Resume a recopier dans goAML : un texte rendu a l'ecran, rien n'est
 * envoye. Responsable ou suppleant ; l'ouverture est journalisee.
 */
export async function preparerResumeGoamlAction(reference: unknown): Promise<ResultatResume> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  if (typeof reference !== "string" || !REF_ALERTE.test(reference)) return { ok: false, erreur: "saisie" };
  const svc = supabaseService();
  const f = await chargerFiche(svc, admin.user.email ?? "inconnu", reference, { avecNoms: true });
  if (!f.ok) return f;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_alertes" });
  const tl = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_listes" });
  const texte = construireResume(f.valeur, {
    titre: (ref) => t("r_titre", { ref }),
    signale: (date, qui) => t("r_signale", { date, qui }),
    affaire: (ref) => t("r_affaire", { ref }),
    dossier: (ref) => t("r_dossier", { ref }),
    personnes: t("r_personnes"),
    personne: (role, ref, nom) => t("r_personne", { role, ref, nom }),
    aucune_personne: t("r_aucune_personne"),
    operation: (v) => t("r_operation", { v }),
    suspendue: (v) => t("r_suspendue", { v }),
    echeance: (v) => t("r_echeance", { v }),
    faits: t("r_faits"),
    analyse: t("r_analyse"),
    decision: (v) => t("r_decision", { v }),
    motifs: t("r_motifs"),
    goaml: (date, ref) => t("r_goaml", { date, ref }),
    oui: t("oui"),
    non: t("non"),
    vide: t("non_renseigne"),
    role: (code) => (code ? tl(`roles.${code}`) : t("r_role_inconnu")),
    decisionLibelle: (code: DecisionAlerte) => t(`decision.${code}`),
  });
  return { ok: true, texte };
}
