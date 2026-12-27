"use client";

// Temps restant avant l'echeance d'un avis de valeur (24 h, 48 h le week-end).
// `maintenant` vient du serveur : le premier affichage est le meme des deux cotes.
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { minutesRestantes } from "@/lib/estimation/avis-calcul";

export function CompteARebours({ echeance, maintenant }: { echeance: string; maintenant: string }) {
  const t = useTranslations("admin_avis");
  const [min, setMin] = useState(() => minutesRestantes(echeance, new Date(maintenant)));
  useEffect(() => {
    const id = window.setInterval(() => setMin(minutesRestantes(echeance)), 30_000);
    return () => window.clearInterval(id);
  }, [echeance]);
  const m = Math.abs(min);
  return (
    <span className={`kn-etiquette${min < 240 ? " kn-etiquette-vive" : ""}`} role="timer">
      {t(min < 0 ? "retard" : "reste", { h: Math.floor(m / 60), m: m % 60 })}
    </span>
  );
}
