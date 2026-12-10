// Chantier 2B (dec. 2026) : onglet « Mes couleurs » pour les captures,
// avec le theme par defaut puis « Creme d'origine » (ancien rendu). Aucune
// donnee : la page ne lit que le choix de l'administrateur. Rendu par
// construire.tsx.
import type { Ecran } from "./construire";
import { CouleursView } from "@/app/admin/couleurs/_components/CouleursView";

export const ecrans: Ecran[] = [
  { nom: "couleurs", chemin: "/admin/couleurs", fond: "gris", rendu: () => <CouleursView /> },
  { nom: "couleurs-creme", chemin: "/admin/couleurs", fond: "creme", rendu: () => <CouleursView /> },
];
