// Statuts affiches par les pages « Biens » et « Site web » : valeurs lues dans
// le code quand la liste existe, pour qu'un statut nouveau fasse echouer le
// controle tant qu'il n'est pas explique.
import { OFFMARKET_STATUSES, REQUEST_STATUSES } from "@/lib/admin/offmarket";
import { STATUS_BANNERS } from "@/lib/property-banner";
import type { LigneVisite } from "@/lib/vendeur/gestion";
import type { SourceDeStatut } from "../types";
import { toutes } from "./valeurs";

export const SOURCES_BIENS_SITE: readonly SourceDeStatut[] = [
  { prefixe: "bien", valeurs: ["draft", "published"], ou: "components/admin/PropertyEditForm.tsx, STATUS_OPTIONS" },
  { prefixe: "bien_bandeau", valeurs: ["available", ...STATUS_BANNERS], ou: "lib/property-banner.ts, STATUS_BANNERS" },
  { prefixe: "visite_vendeur", valeurs: toutes<LigneVisite["statut"]>({ prevue: 1, faite: 1, annulee: 1 }), ou: "lib/vendeur/gestion.ts, LigneVisite" },
  { prefixe: "offmarket", valeurs: OFFMARKET_STATUSES, ou: "lib/admin/offmarket.ts, OFFMARKET_STATUSES" },
  { prefixe: "offmarket_dossier", valeurs: REQUEST_STATUSES, ou: "lib/admin/offmarket.ts, REQUEST_STATUSES" },
  { prefixe: "vente_comparable", valeurs: ["compte", "ignoree", "a_venir"], ou: "app/admin/ventes-realisees/page.tsx" },
  { prefixe: "document", valeurs: ["public", "prive"], ou: "components/admin/DocumentsManager.tsx" },
  { prefixe: "article", valeurs: ["publie", "brouillon"], ou: "app/admin/blog/page.tsx" },
  { prefixe: "page_ville", valeurs: ["unique", "trop_proche", "courte"], ou: "app/admin/pages-villes/page.tsx" },
  { prefixe: "question_site", valeurs: ["visible", "masquee"], ou: "app/admin/faq/page.tsx" },
  { prefixe: "avis_client", valeurs: ["publie", "brouillon", "a_relire"], ou: "app/admin/reviews/page.tsx" },
];
