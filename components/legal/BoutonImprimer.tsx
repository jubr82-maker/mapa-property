"use client";

/** Impression de la page en cours : le navigateur propose aussi « Enregistrer en PDF ». Absent de la feuille imprimee. */
export function BoutonImprimer({ libelle }: { libelle: string }) {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="inline-flex min-h-11 items-center gap-2 text-[15px] font-semibold text-gold-text underline underline-offset-4 hover:text-ink print:hidden"
    >
      {libelle}
    </button>
  );
}
