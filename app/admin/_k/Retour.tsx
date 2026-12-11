"use client";

// Documents exacts (11 dec. 2026) : bouton UNIQUE « Retour a ... » des pages
// de detail de l'admin, en haut a gauche, au-dessus du titre. Il nomme la
// page d'arrivee et ramene a la page parente avec ses filtres et sa
// recherche, ou a la page d'ou Julien vient (historique de l'onglet tenu par
// SuiviPages). Retour par l'historique du navigateur quand c'est possible :
// la position dans la page est conservee. Assez grand pour le pouce.
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { choisirRetour, type CibleRetour } from "@/lib/admin/retour";
import { pagePrecedente } from "./SuiviPages";

export function Retour({ parent, cible }: { parent: string; cible?: CibleRetour }) {
  const t = useTranslations("admin_kit");
  const [choix, setChoix] = useState(() => ({ ...choisirRetour(parent, parent + "/_", null), ...(cible ? { cible } : {}) }));
  useEffect(() => {
    const c = choisirRetour(parent, window.location.pathname, pagePrecedente());
    // Nom impose par la page (ex. reference du contact) quand on revient au parent.
    setChoix(c.href === parent && cible ? { ...c, cible } : c);
  }, [parent, cible]);
  const libelle = t(`retour.${choix.cible.cle}`, { ref: choix.cible.ref ?? "" });
  return (
    <a
      href={choix.href}
      className="k-retour"
      data-retour
      onClick={(e) => {
        if (choix.retourHistorique && window.history.length > 1) {
          e.preventDefault();
          window.history.back();
        }
      }}
    >
      <span aria-hidden="true" className="k-retour-fleche">←</span>
      <span>{libelle}</span>
    </a>
  );
}
