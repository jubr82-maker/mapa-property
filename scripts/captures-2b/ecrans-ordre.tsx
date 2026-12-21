// Ordre d'affichage (21 dec. 2026) : ecran admin avec des biens FICTIFS
// uniquement (« Bien Exemple N », « Ville Exemple », « 000 000 € »).
import type { Ecran } from "./construire";
import { OrdreView, type LigneVue } from "@/app/admin/properties/ordre/_components/OrdreView";
import type { LigneOrdre } from "@/lib/ordre-affichage";

const ligne = (n: number, o: Partial<LigneVue> = {}): LigneVue => ({
  cle: `bien:exemple-${n}`,
  source: "bien",
  item_id: `exemple-${n}`,
  titre: `Bien Exemple ${n}`,
  ville: "Ville Exemple",
  transaction: "Vente",
  prix: "000 000 €",
  banner: null,
  badge: null,
  photo: null,
  ...o,
});
const off = (n: number, o: Partial<LigneVue> = {}): LigneVue => ligne(n, { cle: `offmarket:exemple-${n}`, source: "offmarket", prix: "Prix sur demande", ...o });

// Memes noms de ville difficiles dans les trois listes : un nom long a traits
// d'union, puis un mot sans espace de 20 caracteres au plus.
const VILLE_TRAITS = "Ville-Exemple-sur-Rivière-les-Bains";
const VILLE_MOT = "Villeexemplelongnom";

const accueil = [
  ligne(1, { badge: "Nouveau prix" }),
  off(2, { titre: "Bien Exemple 2, titre volontairement très long pour vérifier que rien n'est coupé, avec terrasse, jardin et garage", ville: VILLE_TRAITS }),
  ligne(3, { photo: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='72'%3E%3Crect width='96' height='72' fill='gray'/%3E%3C/svg%3E" }),
  ligne(4, { banner: { kind: "under_compromise" }, badge: "Investissement" }),
  ligne(5, { transaction: "Location", prix: "0 000 € / mois" }),
  ligne(6, { titre: "Bienexempleavecunmotextremementlongsansaucuneespacepourletest" }),
  off(7, { ville: VILLE_MOT }),
  ligne(8, { banner: { kind: "sold" }, badge: "Exclusivité" }),
  ligne(9, { transaction: "Location", prix: "0 000 € / mois", banner: { kind: "rented" } }),
];
const placer = (l: LigneVue[]): LigneOrdre[] => l.map((x, i) => ({ source: x.source, item_id: x.item_id, position: i + 1 }));
const chemin = "/admin/properties/ordre";
const biens = [ligne(1), ligne(2, { ville: VILLE_TRAITS }), ligne(3, { ville: VILLE_MOT })];
const offs = [off(1, { ville: VILLE_TRAITS }), off(2, { ville: VILLE_MOT })];

export const ecrans: Ecran[] = [
  { nom: "ordre-accueil", chemin, rendu: () => <OrdreView liste="accueil" etat="pret" lignes={accueil} automatique={accueil.map((l) => l.cle)} positions={placer(accueil.slice(1))} /> },
  { nom: "ordre-biens", chemin, rendu: () => <OrdreView liste="biens" etat="pret" lignes={biens} automatique={biens.map((l) => l.cle)} positions={[]} /> },
  { nom: "ordre-offmarket", chemin, fond: "creme", rendu: () => <OrdreView liste="offmarket" etat="pret" lignes={offs} automatique={offs.map((l) => l.cle)} positions={placer(offs)} /> },
  { nom: "ordre-inactif", chemin, rendu: () => <OrdreView liste="accueil" etat="inactif" /> },
];
