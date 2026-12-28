"use client";

// Arret et reprise d'un carrousel qui avance seul (audit du 28 dec. 2026).
// Cache quand le visiteur a demande moins d'animations : rien ne bouge alors.

/** Lecture automatique Embla, arretee pour qui demande moins d'animations. */
export const optionsLecture = (delay: number, pause: boolean) => ({
  delay,
  stopOnInteraction: false,
  active: !pause,
  breakpoints: { "(prefers-reduced-motion: reduce)": { active: false } },
});

export function PauseDefilement({ pause, onChange, libelle }: { pause: boolean; onChange: (pause: boolean) => void; libelle: string }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!pause)}
      className="inline-flex min-h-[2.75rem] items-center gap-2 px-2 text-xs text-ink-mid transition-colors hover:text-gold-text motion-reduce:hidden"
    >
      <svg viewBox="0 0 16 16" className="size-3.5" fill="currentColor" aria-hidden>
        <path d={pause ? "M4 2l10 6-10 6z" : "M3 2h4v12H3zM9 2h4v12H9z"} />
      </svg>
      {libelle}
    </button>
  );
}
