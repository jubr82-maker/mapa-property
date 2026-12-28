"use client";

// Sprint C11-bis — Composant <VideoR2> reutilisable pour videos servies
// depuis Cloudflare R2 (egress illimite). Remplace progressivement les
// <video src={sbUrl("Videos", ...)} /> pointant vers Supabase Storage.
//
// Patterns supportes :
//  - filename simple ("mapa-hero-video.mp4") -> URL R2 calculee via
//    NEXT_PUBLIC_R2_PUBLIC_URL (a exposer cote Vercel + .env.local)
//  - 1 ou 2 sources (desktop + mobile) — SELECTION CLIENT-SIDE via
//    matchMedia (Sprint HERO-VIDEO-V3). L'ancien rendu en multiple
//    <source media=...> a ete supprime : Safari iOS ignore l'attribut
//    media= des <source> enfants de <video> et prend systematiquement
//    la PREMIERE source, ce qui faisait charger la version desktop
//    (High Profile L4.0) sur mobile -> refus iOS -> poster fige.
//    Le composant resout maintenant a UNE seule URL via JS au mount,
//    puis re-evalue au resize si plusieurs sources sont fournies.
//  - fallback poster <img> si la balise <video> echoue
//  - preload="metadata" par defaut (reduit egress et bandwidth client)
//
// Cote serveur (RSC), le helper lib/r2.ts::getR2Url marche aussi mais
// utilise R2_PUBLIC_URL non-public. Pour un usage RSC, importer getR2Url.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

const PUBLIC_BASE = (
  process.env.NEXT_PUBLIC_R2_PUBLIC_URL ?? ""
).replace(/\/$/, "");

function resolve(filename: string): string {
  if (/^https?:\/\//.test(filename)) return filename;
  const key = filename.startsWith("/") ? filename.slice(1) : filename;
  return PUBLIC_BASE ? `${PUBLIC_BASE}/${key}` : `/${key}`;
}

type Source = { filename: string; media?: string; type?: string };

type VideoR2Props = {
  /** Soit 1 filename simple, soit un array de sources (desktop/mobile). */
  filename?: string;
  sources?: Source[];
  posterUrl?: string;
  autoPlay?: boolean;
  loop?: boolean;
  muted?: boolean;
  controls?: boolean;
  className?: string;
  ariaHidden?: boolean;
  /** preload : 'none' | 'metadata' | 'auto'. Defaut 'metadata' (egress-friendly). */
  preload?: "none" | "metadata" | "auto";
  /** alt pour le fallback <img> si la video echoue. */
  alt?: string;
  /**
   * Chargement differe (perf oct. 2026, hero accueil) : aucune requete
   * video avant l'evenement load + un temps idle, pour ne plus concurrencer
   * l'affichage principal. Le poster est alors rendu par le parent (image
   * optimisee prioritaire) : pas d'attribut poster ici, la video apparait
   * en fondu des la premiere frame jouee. Ignore si Save-Data, reseau 2G
   * ou prefers-reduced-motion : seul le poster reste affiche.
   */
  deferLoad?: boolean;
};

const DEFER_FALLBACK_MS = 2500;

function canLoadDeferredVideo(): boolean {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  const conn = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  if (conn?.saveData) return false;
  if (conn?.effectiveType && /(^|-)2g$/.test(conn.effectiveType)) return false;
  return true;
}

/**
 * Premiere source dont la media query convient a l'ecran, sinon `repli`.
 * Relue quand la fenetre change (ordinateur <-> telephone). `cle` : liste des
 * sources avec media query, en JSON (valeur stable d'un rendu a l'autre).
 */
function useSourceActive(cle: string, repli: string): string {
  const abonner = useCallback(
    (prevenir: () => void) => {
      const listes = (JSON.parse(cle) as Source[]).map((s) => window.matchMedia(s.media!));
      listes.forEach((m) => m.addEventListener("change", prevenir));
      return () => listes.forEach((m) => m.removeEventListener("change", prevenir));
    },
    [cle],
  );
  return useSyncExternalStore(
    abonner,
    () => (JSON.parse(cle) as Source[]).find((s) => window.matchMedia(s.media!).matches)?.filename ?? repli,
    () => repli,
  );
}

export function VideoR2({
  filename,
  sources,
  posterUrl,
  autoPlay = true,
  loop = true,
  muted = true,
  controls = false,
  className,
  ariaHidden,
  preload = "metadata",
  alt,
  deferLoad = false,
}: VideoR2Props) {
  const [hasError, setHasError] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  // deferLoad : false tant que la page n'a pas fini de charger.
  const [loadAllowed, setLoadAllowed] = useState(!deferLoad);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!deferLoad) return;
    if (!canLoadDeferredVideo()) return;
    let idleId: number | undefined;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const allow = () => setLoadAllowed(true);
    const schedule = () => {
      if ("requestIdleCallback" in window) {
        idleId = window.requestIdleCallback(allow, { timeout: DEFER_FALLBACK_MS });
      } else {
        timeoutId = setTimeout(allow, 200);
      }
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (idleId !== undefined) window.cancelIdleCallback(idleId);
      if (timeoutId !== undefined) clearTimeout(timeoutId);
    };
  }, [deferLoad]);

  const resolvedSources: Source[] = sources
    ? sources.map((s) => ({ ...s, filename: resolve(s.filename) }))
    : filename
      ? [{ filename: resolve(filename), type: "video/mp4" }]
      : [];

  // Fallback SSR + premier paint client (avant matchMedia useEffect) :
  // la source SANS media query (typiquement mobile) — plus safe pour iOS.
  // Si toutes ont media, on prend la premiere (fallback de derniere ligne).
  const fallbackSrc =
    resolvedSources.find((s) => !s.media)?.filename ??
    resolvedSources[0]?.filename ??
    "";

  // ──────────────────────────────────────────────────────────────────
  // Sprint HERO-VIDEO-V3 : selection client-side via matchMedia.
  // Bug constate : Safari iOS ignore media= des <source> enfants de
  // <video> et charge systematiquement la PREMIERE source. La source
  // desktop (High Profile Level 4.0) etait alors selectionnee meme
  // sur mobile, et iOS refuse la lecture -> poster fige.
  //
  // Solution : ne plus utiliser <source media=...>. A la place, un seul
  // attribut src calcule au mount via window.matchMedia. Re-evaluation
  // au resize (changement viewport desktop<->mobile).
  // ──────────────────────────────────────────────────────────────────
  const activeSrc = useSourceActive(JSON.stringify(resolvedSources.filter((s) => s.media)), fallbackSrc);

  // Source effective rendue dans <video src=...> : fallbackSrc au rendu
  // serveur et au premier affichage, puis celle qui convient a l'ecran.
  const effectiveSrc = loadAllowed ? activeSrc : "";

  // ──────────────────────────────────────────────────────────────────
  // Sprint HERO-VIDEO-V2 : fix autoplay iOS Safari. Les props React
  // `muted` et `playsInline` peuvent etre appliquees apres l'hydratation,
  // mais iOS lit ces attributs des le premier rendu HTML et bloque
  // l'autoplay si elles ne sont pas "vraies" au bon moment. Forcer
  // videoRef.muted = true et appeler play() explicitement au mount
  // garantit le demarrage sur mobile (Safari iOS + Chrome mobile).
  //
  // Sprint HERO-VIDEO-V3 : si effectiveSrc change (passage desktop<->
  // mobile au resize), il faut appeler load() pour que Safari iOS prenne
  // en compte la nouvelle source, puis play().
  // ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !effectiveSrc) return;
    if (muted) {
      el.muted = true;
      el.defaultMuted = true;
    }

    // Si la balise a deja une src DIFFERENTE de effectiveSrc, reload.
    // (Cas : changement de viewport post-mount.)
    if (el.currentSrc && !el.currentSrc.endsWith(effectiveSrc.split("/").pop() ?? "")) {
      el.load();
    }

    if (autoPlay) {
      const tryPlay = () => {
        el.play().catch(() => {
          // Silent : iOS peut refuser sans interaction user. Le poster
          // reste visible. La video reprendra au prochain user gesture.
        });
      };
      tryPlay();
      el.addEventListener("canplay", tryPlay, { once: true });
      return () => {
        el.removeEventListener("canplay", tryPlay);
      };
    }
  }, [autoPlay, muted, effectiveSrc]);

  // deferLoad : le poster vit sous la video (rendu par le parent).
  if (hasError && deferLoad) return null;

  if (hasError && posterUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={posterUrl}
        alt={alt ?? ""}
        className={className}
        aria-hidden={ariaHidden}
      />
    );
  }

  return (
    <video
      ref={videoRef}
      // Une seule source via attribut src (vs <source> enfants). Resout
      // le bug Safari iOS qui ignorait media= des <source>.
      src={effectiveSrc || undefined}
      poster={deferLoad ? undefined : posterUrl}
      autoPlay={autoPlay}
      loop={loop}
      muted={muted}
      controls={controls}
      playsInline
      preload={deferLoad && !loadAllowed ? "none" : preload}
      className={
        deferLoad
          ? `${className ?? ""} transition-opacity duration-700 ${playing ? "opacity-100" : "opacity-0"}`
          : className
      }
      aria-hidden={ariaHidden}
      onPlaying={deferLoad ? () => setPlaying(true) : undefined}
      onError={() => {
        // Sans src (chargement differe pas encore autorise), pas d'erreur reelle.
        if (effectiveSrc) setHasError(true);
      }}
    />
  );
}
