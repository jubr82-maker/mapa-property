// La vraie liste du code quand elle existe (CATEGORIES) ; ailleurs, le code ne
// connait que des types : les valeurs sont recopiees et verifiees par le type.
import type { ConnectionResult } from "@/lib/admin/connections";
import { CATEGORIES } from "@/lib/pilotage/controle-core";
import type { TrackStep } from "@/lib/pilotage/index-requests";
import type { FollowUpState } from "@/lib/pilotage/leads-control";
import type { Etat } from "@/lib/security/rapport-quotidien";
import type { SourceDeStatut } from "../types";

export const SOURCES_PILOTAGE: readonly SourceDeStatut[] = [
  { prefixe: "priorite", valeurs: ["critical", "warning", "info"], ou: "tableau de bord, app/admin/page.tsx" },
  { prefixe: "voyant", valeurs: ["vert", "orange", "rouge"] satisfies Etat[], ou: "rapport du jour et controle de fuite" },
  { prefixe: "suivi_demande", valeurs: ["waiting", "late24", "late48", "handled"] satisfies FollowUpState[], ou: "activite, FollowUpState" },
  { prefixe: "connexion", valeurs: ["ok", "partial", "refused", "blocked"] satisfies ConnectionResult[], ou: "connexions, ConnectionResult" },
  { prefixe: "controle_google", valeurs: CATEGORIES, ou: "controle-google, CATEGORIES" },
  { prefixe: "indexation", valeurs: ["waiting", "crawled", "again", "indexed"] satisfies TrackStep[], ou: "IndexTracking, TrackStep" },
  { prefixe: "alerte_securite", valeurs: ["a_voir", "a_resoudre", "terminees"], ou: "alertes-securite" },
  { prefixe: "resultat", valeurs: ["ok", "failed"], ou: "journal, sante (tache de la nuit, e-mails)" },
  { prefixe: "modeles", valeurs: ["origine", "modifie"], ou: "ListingTemplatesEditor" },
];
