// Noms affiches des sortes et des etats de rendez-vous (SQL 94), les memes au
// Briefing, dans l'agenda et sur les fiches. `t` : textes admin_2027.
import type { EtatRdv, TypeRdv } from "@/lib/crm/rendez-vous";

type T = (cle: string) => string;

export const nomsTypes = (t: T): Record<TypeRdv, string> => ({
  visite_estimation: t("type_visite_estimation"),
  visite_acquereur: t("type_visite_acquereur"),
  signature_mandat: t("type_signature_mandat"),
  compromis: t("type_compromis"),
  acte: t("type_acte"),
  appel: t("type_appel"),
  visioconference: t("type_visioconference"),
  autre: t("type_autre"),
});

export const nomsEtats = (t: T): Record<EtatRdv, string> => ({ prevu: t("etat_prevu"), fait: t("etat_fait"), annule: t("etat_annule"), reporte: t("etat_reporte") });
