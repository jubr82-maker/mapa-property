"use client";

// Sommaire des pages de texte (27 dec. 2026) : liste collante a gauche a
// partir de 1024 px, volet repliable au-dessus du texte en dessous. La
// rubrique lue est soulignee en cuivre. Les liens fonctionnent sans
// JavaScript ; une rubrique absente de la page (FAQ sans question publiee)
// quitte la liste apres l'affichage.
import { useEffect, useState } from "react";
import { rubriqueActive, type Rubrique } from "@/lib/ui/sommaire";

export function Sommaire({ titre, rubriques }: { titre: string; rubriques: Rubrique[] }) {
  const [active, setActive] = useState(rubriques[0]?.id ?? "");
  const [absentes, setAbsentes] = useState<string[]>([]);

  useEffect(() => {
    let demande = 0;
    const lire = () => {
      demande = 0;
      const hauts = rubriques.flatMap(({ id }) => {
        const el = document.getElementById(id);
        return el ? [{ id, haut: el.getBoundingClientRect().top }] : [];
      });
      const presentes = new Set(hauts.map((h) => h.id));
      const manque = rubriques.filter((r) => !presentes.has(r.id)).map((r) => r.id);
      setAbsentes((a) => (a.join() === manque.join() ? a : manque));
      const enBas = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      setActive(rubriqueActive(hauts, enBas));
    };
    const planifier = () => {
      if (!demande) demande = window.requestAnimationFrame(lire);
    };
    planifier();
    window.addEventListener("scroll", planifier, { passive: true });
    window.addEventListener("resize", planifier, { passive: true });
    return () => {
      if (demande) window.cancelAnimationFrame(demande);
      window.removeEventListener("scroll", planifier);
      window.removeEventListener("resize", planifier);
    };
  }, [rubriques]);

  const visibles = rubriques.filter((r) => !absentes.includes(r.id));
  if (visibles.length < 2) return null;

  const liens = (
    <ol className="space-y-1">
      {visibles.map((r) => (
        <li key={r.id}>
          <a
            href={`#${r.id}`}
            aria-current={active === r.id ? "location" : undefined}
            className={`block py-2 text-[15px] leading-snug underline-offset-[6px] transition-colors hover:text-ink ${
              active === r.id ? "font-semibold text-ink underline decoration-gold decoration-2" : "text-ink-mid"
            }`}
          >
            {r.label}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <div className="min-w-0 print:hidden" data-sommaire>
      <details className="group border-b border-line pb-2 lg:hidden">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 text-base font-semibold text-ink [&::-webkit-details-marker]:hidden">
          {titre}
          <span aria-hidden className="text-2xl leading-none text-gold-text transition-transform group-open:rotate-45">
            +
          </span>
        </summary>
        <nav aria-label={titre} className="pt-1 pb-3">
          {liens}
        </nav>
      </details>
      <nav aria-label={titre} className="sticky top-36 hidden max-h-[calc(100dvh-10rem)] overflow-y-auto pb-4 lg:block">
        <p className="mb-3 text-[15px] font-semibold text-gold-text">{titre}</p>
        {liens}
      </nav>
    </div>
  );
}
