// Confort visuel (dec. 2026) : modele UNIQUE des tableaux de l'admin.
// Toute balise <table> de app/admin et components/admin passe par ce
// composant (verifie par scripts/test-confort-visuel.mts). Regles CSS dans
// app/admin/admin-theme.css (section 5, classes k-tab-cadre et k-tab) :
//  - chaque colonne au moins aussi large que son contenu le plus long sur
//    une ligne (cellules et titres sans retour a la ligne) ;
//  - ecran trop etroit : le tableau defile en largeur dans son cadre,
//    premiere colonne fixe (position sticky, fond opaque du theme) ;
//  - cellule de texte long : classe k-tab-texte (retour a la ligne entre
//    les mots seulement) ; colonne de chiffres : classe k-num (alignee a
//    droite, chiffres a chasse fixe) ;
//  - sous 768 px : fiches (intitule au-dessus de la valeur), systeme
//    existant AdminTableCards + app/admin/admin-mobile.css.
// Les attributs data-card-* et data-no-cards passent a la balise <table>.
// Composant sans etat ni hook : utilisable en serveur comme en client.
import type { ReactNode, TableHTMLAttributes } from "react";

type AdminTableProps = TableHTMLAttributes<HTMLTableElement> & {
  /** Classes du cadre qui defile (bordure, fond, coins, masquage md). */
  cadre?: string;
  children: ReactNode;
};

export function AdminTable({ cadre = "", className = "", children, ...table }: AdminTableProps) {
  return (
    <div className={cadre ? `k-tab-cadre ${cadre}` : "k-tab-cadre"}>
      <table {...table} className={className ? `k-tab ${className}` : "k-tab"}>
        {children}
      </table>
    </div>
  );
}
