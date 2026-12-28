"use client";

import { CONSENT_STORAGE_KEY, CONSENT_VERSION } from "@/lib/consent/decided-script";
import { effacerCookiesSuivi } from "@/lib/tracking/session-cookie";

/**
 * Store de consentement cookies — opt-in strict (RGPD).
 * Pattern calqué sur lib/use-favorites.ts (localStorage + CustomEvent pour
 * synchroniser les composants sans prop-drilling).
 *
 * 2 catégories : necessary (toujours true, non stockée, implicite) et stats
 * (tracking_events, Vercel Analytics, Speed Insights, Cloudflare, GA4).
 * marketing reste dans l'enregistrement, toujours à false : aucun outil
 * marketing n'existe, l'accord n'est donc plus demandé (28 déc. 2026).
 *
 * Tant qu'aucune décision n'est stockée, hasStatsConsent() renvoie false :
 * rien ne se déclenche avant un choix explicite.
 */

export interface ConsentState {
  stats: boolean;
  marketing: boolean;
  timestamp: string;
  version: number;
}

const KEY = CONSENT_STORAGE_KEY;
const CHANGE_EVENT = "mapa-consent-change";
const REOPEN_EVENT = "mapa-consent-reopen";
const VERSION = CONSENT_VERSION;

function read(): ConsentState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.stats === "boolean" &&
      typeof parsed.marketing === "boolean" &&
      parsed.version === VERSION
    ) {
      return parsed as ConsentState;
    }
    return null;
  } catch {
    return null;
  }
}

function write(choices: { stats: boolean; marketing: boolean }): void {
  if (typeof window === "undefined") return;
  const state: ConsentState = {
    stats: choices.stats,
    marketing: choices.marketing,
    timestamp: new Date().toISOString(),
    version: VERSION,
  };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // localStorage indisponible (navigation privée stricte, etc.) — le choix
    // ne sera pas mémorisé, mais on ne casse jamais l'UX.
  }
  // Refus ou retrait de l'accord statistiques (banniere ou « Gerer les
  // cookies ») : les cookies de suivi poses par le site sont effaces.
  if (!choices.stats) effacerCookiesSuivi();
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
}

export function getConsent(): ConsentState | null {
  return read();
}

export function hasConsentDecision(): boolean {
  return read() !== null;
}

export function hasStatsConsent(): boolean {
  return read()?.stats === true;
}

export function acceptAll(): void {
  write({ stats: true, marketing: false });
}

export function rejectAll(): void {
  write({ stats: false, marketing: false });
}

export function saveChoices(choices: { stats: boolean; marketing: boolean }): void {
  write(choices);
}

/** Rouvre la bannière (déclenché par le lien "Gérer les cookies" en footer). */
export function reopenConsentBanner(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(REOPEN_EVENT));
}

export const CONSENT_CHANGE_EVENT = CHANGE_EVENT;
export const CONSENT_REOPEN_EVENT = REOPEN_EVENT;
