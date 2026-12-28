// Listes ecrites ici : leur module de code est reserve au serveur.
import { WORKFLOW_STATUSES } from "@/components/admin/WorkflowBadge";
import { ACCORDS_LISTE, ETAPES_LISTE } from "@/lib/crm/liste-filtres";
import { SEARCH_STATUSES } from "@/lib/searches/search";
import type { SourceDeStatut } from "../types";

export const SOURCES_CLIENTS: readonly SourceDeStatut[] = [
  { prefixe: "suivi", valeurs: WORKFLOW_STATUSES, ou: "WorkflowSelect, leads, liste-attente, arcova" },
  { prefixe: "contacts_etape", valeurs: ETAPES_LISTE, ou: "liste des contacts" },
  { prefixe: "contacts_accord", valeurs: ACCORDS_LISTE, ou: "liste des contacts, fiche contact" },
  { prefixe: "contacts_kyc", valeurs: ["verifie", "en_cours", "refuse", "pas_commence", "sans_objet", "aucun"], ou: "liste des contacts (KycListe), fiche contact" },
  { prefixe: "contacts_controle", valeurs: ["ok", "a_faire", "bloquant"], ou: "ControlesPanel (EtatLigne)" },
  { prefixe: "contacts_validation", valeurs: ["valide", "retiree"], ou: "ControlesPanel" },
  { prefixe: "contacts_import", valeurs: ["en_cours", "termine", "annule"], ou: "ImportView (lots)" },
  { prefixe: "vendeurs", valeurs: ["a_rappeler", "rappele", "parti_ailleurs", "clos"], ou: "Vendeur.tsx (STATUTS_VENDEUR)" },
  { prefixe: "recherches", valeurs: SEARCH_STATUSES, ou: "recherches, SearchForm" },
  { prefixe: "emails_envoi", valeurs: ["brouillon", "en_cours", "termine", "annule"], ou: "emails (StatutEnvoi)" },
  { prefixe: "emails_destinataire", valeurs: ["a_envoyer", "en_cours", "envoye", "echec", "ecarte"], ou: "ListeDestinataires" },
];
