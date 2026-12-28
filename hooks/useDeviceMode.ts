"use client";

/**
 * STEP3c-1 — Detection device mode pour piloter le rendu/animations.
 *
 * 3 buckets :
 *  - desktop-A     : >= 1280px + pointer fine + pas de touch
 *  - tablet-A-light : >= 1024px + pointer fine ou any-pointer fine
 *  - mobile-B      : tout le reste (defaut)
 *
 * Rendu serveur et hydratation : 'mobile-B' et `mounted` faux (safe
 * defaut). Ensuite, mode reel. `mounted` sert aux composants qui veulent
 * attendre avant d'appliquer un layout dependant du mode (eviter
 * hydration mismatch).
 *
 * Re-detect au resize (orientation change, fenetre redimensionnee).
 */

import { useSyncExternalStore } from "react";

export type DeviceMode = "desktop-A" | "tablet-A-light" | "mobile-B";

function detecter(): DeviceMode {
  const width = window.innerWidth;
  const pointerFine = window.matchMedia("(pointer: fine)").matches;
  const anyPointerFine = window.matchMedia("(any-pointer: fine)").matches;
  if (width >= 1280 && pointerFine && !(navigator.maxTouchPoints > 0)) return "desktop-A";
  if (width >= 1024 && (pointerFine || anyPointerFine)) return "tablet-A-light";
  return "mobile-B";
}

const surTaille = (prevenir: () => void) => {
  window.addEventListener("resize", prevenir);
  return () => window.removeEventListener("resize", prevenir);
};
const jamais = () => () => {};

export function useDeviceMode() {
  const mode = useSyncExternalStore<DeviceMode>(surTaille, detecter, () => "mobile-B");
  const mounted = useSyncExternalStore(jamais, () => true, () => false);
  return { mode, mounted };
}
