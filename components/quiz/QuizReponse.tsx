"use client";

// Reponse au quiz en un geste (27 dec. 2026) : coche ou croix, puis
// l'explication. Rien n'est envoye ni enregistre. Le bon et le mauvais sont
// toujours ecrits en toutes lettres, jamais dits par la couleur seule.
import { useState } from "react";
import { useTranslations } from "next-intl";

const LETTRES = ["A", "B", "C", "D"];

export function QuizReponse({ reponses, bonne, explication, source, choixInitial = null }: { reponses: string[]; bonne: number; explication: string; source: string; choixInitial?: number | null }) {
  const t = useTranslations("quiz_page");
  const [choix, setChoix] = useState<number | null>(choixInitial);
  const fini = choix !== null;
  return (
    <div className="mt-8">
      <div role="group" aria-label={t("choisir")} className="flex flex-col gap-3">
        {reponses.map((r, i) => {
          const juste = fini && i === bonne;
          const faux = fini && i === choix && i !== bonne;
          return (
            <button
              key={i}
              type="button"
              // aria-disabled et non disabled : le clavier garde sa place.
              aria-disabled={fini}
              aria-pressed={choix === i}
              onClick={() => {
                if (!fini) setChoix(i);
              }}
              className={`grid min-h-[64px] w-full grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 rounded-[32px] border-2 px-5 py-3 text-left text-lg font-semibold transition-colors motion-reduce:transition-none ${juste ? "border-gold bg-gold text-[var(--bg-contrast)]" : "border-ink text-ink"}`}
            >
              <span aria-hidden="true" className="font-display text-2xl font-bold">{LETTRES[i]}</span>
              <span className="min-w-0 break-words">{r}</span>
              {juste || faux ? (
                <span className="flex items-center gap-2 text-base">
                  <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <path d={juste ? "M4 12.5l5.2 5.2L20 7" : "M6 6l12 12M18 6L6 18"} />
                  </svg>
                  {t(juste ? "juste" : "faux")}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div role="status" className="mt-7">
        {fini ? (
          <>
            <p className="font-display text-2xl font-bold text-ink">{t(choix === bonne ? "bravo" : "rate")}</p>
            <p className="mt-3 text-[17px] leading-relaxed text-ink">{explication}</p>
            {source ? <p className="mt-3 text-base text-ink-mid">{t("source", { source })}</p> : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
