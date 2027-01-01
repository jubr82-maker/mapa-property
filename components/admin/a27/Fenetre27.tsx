"use client";

// Fenetre native (<dialog>) du nouvel admin : le curseur reste dedans, Echap
// ou un clic a cote la ferme, et le curseur revient sur le bouton d'origine.
import { useEffect, useRef, type MouseEvent, type ReactNode, type Ref } from "react";
import { useImperativeHandle } from "react";

export type FermerFenetre = { fermer: () => void };

/** Clic sur le voile, en dehors du rectangle de la fenetre. */
const dehors = (e: MouseEvent<HTMLDialogElement>) => {
  const r = e.currentTarget.getBoundingClientRect();
  return e.target === e.currentTarget && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom);
};

export function Fenetre27({ nom, className, surFermeture, ref, children }: { nom: string; className: string; surFermeture: () => void; ref?: Ref<FermerFenetre>; children: ReactNode }) {
  const boite = useRef<HTMLDialogElement | null>(null);
  useImperativeHandle(ref, () => ({ fermer: () => boite.current?.close() }), []);
  useEffect(() => {
    const d = boite.current;
    if (d && !d.open) d.showModal();
    const racine = document.documentElement;
    const avant = racine.style.overflow;
    racine.style.overflow = "hidden";
    return () => {
      racine.style.overflow = avant;
    };
  }, []);
  return (
    <dialog ref={boite} className={className} aria-label={nom} onClose={surFermeture} onClick={(e) => (dehors(e) ? e.currentTarget.close() : undefined)}>
      {children}
    </dialog>
  );
}
