import { codes, STATUTS_AFFAIRE } from "@/lib/conformite/listes";
import { PAS_FACTURATION } from "@/lib/estimation/facturation";
import { PARAMS_2026_LIST } from "@/lib/payroll/lu-parametres-2026";
import { WORKFLOW_STATUSES } from "@/components/admin/WorkflowBadge";
import type { Cellule, Etat } from "@/lib/crm/affaires-calculs";
import type { Statut } from "@/lib/reseaux/publications";
import type { Etape } from "@/lib/reseaux/semaine";
import type { SourceDeStatut } from "../types";
import { toutes } from "./valeurs";

export const SOURCES_ESTIMATIONS: readonly SourceDeStatut[] = [
  { prefixe: "estimations", valeurs: ["new", "in_progress", "avis_sent", "mandate_signed", "closed"], ou: "app/admin/estimations/[id]/EstimationDetailClient.tsx" },
  { prefixe: "estimations_parcours", valeurs: ["vente", "convenance", "inconnu"], ou: "app/admin/estimations/[id]/VisiteEtRapport.tsx" },
  { prefixe: "estimations_avis", valeurs: ["a_faire", "brouillon_outlook", "envoye"], ou: "app/admin/estimations/[id]/AvisDeValeur.tsx" },
  { prefixe: "estimations_visite", valeurs: ["a_planifier", "planifiee", "refusee", "tarif_a_confirmer", "devis_a_envoyer"], ou: "app/admin/estimations/[id]/VisiteEtRapport.tsx" },
  { prefixe: "estimations_facturation", valeurs: Object.keys(PAS_FACTURATION), ou: "lib/estimation/facturation.ts" },
  { prefixe: "mandats_suivi", valeurs: WORKFLOW_STATUSES, ou: "components/admin/WorkflowBadge.tsx" },
  { prefixe: "mandats", valeurs: ["actif", "vendu", "loue", "expire", "resilie"], ou: "components/admin/EditMandatForm.tsx" },
  { prefixe: "affaires", valeurs: codes(STATUTS_AFFAIRE), ou: "lib/conformite/listes.ts" },
  { prefixe: "affaires_signature", valeurs: ["possible", "bloquee"], ou: "app/admin/affaires/_components/ListeView.tsx" },
  { prefixe: "affaires_controle", valeurs: toutes<Etat>({ fait: 1, a_faire: 1, sans_objet: 1 }), ou: "lib/crm/affaires-calculs.ts" },
  { prefixe: "affaires_piece", valeurs: toutes<Exclude<Cellule, "non_concernee">>({ recue: 1, manque: 1, selon: 1, sans_objet: 1 }), ou: "lib/crm/affaires-calculs.ts" },
  { prefixe: "affaires_document", valeurs: ["envoye", "recu", "remis", "pas_envoye", "sans_objet"], ou: "lib/crm/affaires.ts" },
  { prefixe: "remuneration", valeurs: [...new Set(PARAMS_2026_LIST.map((p) => p.status))], ou: "lib/payroll/lu-parametres-2026.ts" },
  { prefixe: "reseaux", valeurs: toutes<Statut>({ a_valider: 1, validee: 1, publiee: 1 }), ou: "lib/reseaux/publications.ts" },
  { prefixe: "reseaux_quiz", valeurs: ["brouillon", "valide", "exemple"], ou: "lib/quiz/donnees.ts" },
  { prefixe: "reseaux_etape", valeurs: toutes<Etape>({ telecharger: 1, copier: 1, publier: 1 }), ou: "lib/reseaux/semaine.ts" },
  { prefixe: "reseaux_liaison", valeurs: ["eteint"], ou: "app/admin/reseaux-leads/page.tsx" },
];
