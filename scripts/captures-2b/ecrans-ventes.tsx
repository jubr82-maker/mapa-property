// Confort visuel (dec. 2026) : ecrans de la page Ventes realisees pour les
// captures et le controle visuel hors ligne. Donnees de demonstration
// fictives reprenant le constat de Julien (1440 px) : prix au m² de
// 10 180 €, date avec pastille « À venir », commune Mondorf-les-Bains,
// tableau a 11 colonnes. Aucune vraie vente, aucune vraie adresse.
import { VentesTableau, type VenteLigne } from "@/app/admin/ventes-realisees/VentesTableau";

const lignes: VenteLigne[] = [
  {
    id: "demo-1",
    date_acte: "2027-02-28",
    commune: "Mondorf-les-Bains",
    adresse: "12 rue de l'Exemple",
    typeLabel: "Maison jumelée",
    surface_habitable: 145,
    prix_vente: 1476100,
    agentLabel: "Agent Démo",
    comparable_override: null,
    commission: { ht: 44283, tva: 7528.11, total: 51811.11, taux: 17 },
    aVenir: true,
    effective: true,
    autoEffective: true,
  },
  {
    id: "demo-2",
    date_acte: "2026-11-14",
    commune: "Esch-sur-Alzette",
    adresse: "3 avenue Fictive",
    typeLabel: "Appartement",
    surface_habitable: 835,
    prix_vente: 8500300,
    agentLabel: "Agent Démo",
    comparable_override: true,
    commission: null,
    aVenir: false,
    effective: true,
    autoEffective: true,
  },
  {
    id: "demo-3",
    date_acte: "2025-06-03",
    commune: "Mondorf-les-Bains",
    adresse: "1, rue de l'Exemple, L-0000 Ville-Test",
    typeLabel: "Penthouse",
    surface_habitable: 98.5,
    prix_vente: 1002730,
    agentLabel: "Agent Démo",
    comparable_override: false,
    commission: { ht: 30081.9, tva: 5113.92, total: 35195.82, taux: 17 },
    aVenir: false,
    effective: false,
    autoEffective: false,
  },
];

export const ecrans = [
  { nom: "ventes-liste", chemin: "/admin/ventes-realisees", rendu: () => <VentesTableau vue="liste" lignes={lignes} colonneComparableAbsente={false} /> },
  { nom: "ventes-par-commune", chemin: "/admin/ventes-realisees", rendu: () => <VentesTableau vue="commune" lignes={lignes} colonneComparableAbsente={false} /> },
];
