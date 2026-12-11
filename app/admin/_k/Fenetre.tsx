"use client";

// Documents exacts (11 dec. 2026) : fenetre UNIQUE de l'admin (champs
// manquants, confirmations, « C'est lui », depot de document...).
//   - bouton « Fermer » visible en haut, touche Echap ;
//   - saisie non enregistree (`modifie`) : confirmation avant de fermer ;
//   - element <dialog> natif (focus piege, fond inerte), plein ecran sur
//     telephone, bouton assez grand pour le pouce.
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslations } from "next-intl";

export function Fenetre({ ouverte, titre, onFermer, modifie = false, children, largeur = 560 }: { ouverte: boolean; titre: string; onFermer: () => void; modifie?: boolean; children: ReactNode; largeur?: number }) {
  const t = useTranslations("admin_kit");
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (ouverte && !d.open) d.showModal();
    if (!ouverte && d.open) d.close();
  }, [ouverte]);

  const fermer = () => {
    if (modifie && !window.confirm(t("fenetre.confirmer_fermeture"))) return;
    onFermer();
  };

  return (
    <dialog
      ref={ref}
      className="k-fenetre"
      aria-labelledby="k-fenetre-titre"
      style={{ maxWidth: largeur }}
      onCancel={(e) => {
        // Echap : meme chemin que « Fermer » (confirmation si saisie en cours).
        e.preventDefault();
        fermer();
      }}
    >
      {ouverte ? (
        <div className="k-fenetre-corps">
          <div className="k-fenetre-tete">
            <h2 id="k-fenetre-titre" className="k-h2" style={{ margin: 0 }}>{titre}</h2>
            <button type="button" className="k-btn k-btn-ghost k-fenetre-fermer" onClick={fermer}>
              {t("fenetre.fermer")}
            </button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
