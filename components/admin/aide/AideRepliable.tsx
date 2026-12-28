"use client";

// Masquer ou afficher l'aide des pages (28 dec. 2026). Le choix est garde sur
// cet appareil et vaut pour toutes les pages ; la phrase « A quoi sert cette
// page » reste toujours visible. Rien n'est envoye au serveur.
import { useId, useSyncExternalStore, type ReactNode } from "react";
import { AIDE } from "@/lib/admin/aide/libelles";

const CLE = "mapa-aide-masquee";
const EVENEMENT = "mapa-aide-change";

const lire = () => {
  try {
    return window.localStorage.getItem(CLE) === "oui";
  } catch {
    return false;
  }
};
const suivre = (f: () => void) => {
  window.addEventListener("storage", f);
  window.addEventListener(EVENEMENT, f);
  return () => {
    window.removeEventListener("storage", f);
    window.removeEventListener(EVENEMENT, f);
  };
};

export function AideRepliable({ but, children }: { but: ReactNode; children: ReactNode }) {
  const id = useId();
  const masquee = useSyncExternalStore(suivre, lire, () => false);
  const basculer = () => {
    try {
      window.localStorage.setItem(CLE, masquee ? "non" : "oui");
    } catch {
      return;
    }
    window.dispatchEvent(new Event(EVENEMENT));
  };
  return (
    <>
      <div className="ka-tete">
        {but}
        <button type="button" className="ka-bouton" aria-expanded={!masquee} aria-controls={id} onClick={basculer}>
          {masquee ? AIDE.afficher : AIDE.masquer}
        </button>
      </div>
      <div id={id} hidden={masquee}>{children}</div>
    </>
  );
}
