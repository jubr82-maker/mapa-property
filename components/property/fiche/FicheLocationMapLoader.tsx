"use client";

// POL3-3 — Wrapper client : Next 16 interdit `dynamic(..., {ssr:false})`
// dans un Server Component. FicheLocation (Server Component) délègue donc
// le rendu de la carte à ce loader client, qui importe FicheLocationMap
// dynamiquement (pas de SSR : Leaflet a besoin de `window`).
//
// Audit du 28 déc. 2026 (J28, B18) : les images de la carte viennent du
// serveur d'OpenStreetMap, qui reçoit l'adresse IP du visiteur. Rien n'est
// chargé avant le clic sur « Afficher la carte ».

import dynamic from "next/dynamic";
import { useState } from "react";
import type { GeoResolution } from "@/lib/communes-lu-centroids";

const FicheLocationMap = dynamic(() => import("./FicheLocationMap"), {
  ssr: false,
  loading: () => (
    <div
      className="overflow-hidden rounded-xl border border-line bg-bg-soft"
      style={{ height: "var(--fiche-map-h, 320px)" }}
    />
  ),
});

export type LibellesCarte = { show: string; notice: string; more: string; aria: string };

export default function FicheLocationMapLoader({
  geo,
  labels,
}: {
  geo: GeoResolution;
  labels: LibellesCarte;
}) {
  const [affichee, setAffichee] = useState(false);
  if (affichee) return <FicheLocationMap geo={geo} expandLabel={labels.more} ariaLabel={labels.aria} />;
  return (
    <div
      className="flex flex-col items-center justify-center gap-4 rounded-xl border border-line bg-bg-soft p-6 text-center"
      style={{ minHeight: "var(--fiche-map-h, 320px)" }}
    >
      <p className="max-w-md text-sm leading-relaxed text-ink-mid">{labels.notice}</p>
      <button
        type="button"
        onClick={() => setAffichee(true)}
        className="rounded-full border border-line-strong bg-bg px-5 py-3 font-mono text-xs uppercase tracking-[0.2em] text-gold-text transition-colors hover:border-gold"
      >
        {labels.show}
      </button>
    </div>
  );
}
