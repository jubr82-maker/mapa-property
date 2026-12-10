"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useTheme } from "next-themes";

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement | string,
        options: {
          sitekey: string;
          callback?: (token: string) => void;
          "error-callback"?: () => void;
          "expired-callback"?: () => void;
          "timeout-callback"?: () => void;
          theme?: "light" | "dark" | "auto";
          size?: "normal" | "compact";
          appearance?: "always" | "interaction-only";
        },
      ) => string;
      reset: (id?: string) => void;
      remove: (id?: string) => void;
    };
    onloadTurnstileCallback?: () => void;
  }
}

interface Props {
  onToken: (token: string) => void;
  // T3 : appelé si Turnstile ne peut PAS aboutir (script bloqué
  // CSP/adblock/réseau, erreur CF, ou pas de token sous 10 s).
  onUnavailable?: () => void;
  className?: string;
  /** Monte seulement apres un clic (revelation du contact) : lance tout de
   *  suite, sans place reservee, visible seulement si Cloudflare demande un
   *  geste au visiteur. */
  quiet?: boolean;
}

// Widget non réinitialisé après un échec (BUG diag contact 2026-09-17) :
// un token Turnstile est à usage unique / expire à 5 min. Sans reset(),
// un formulaire qui échoue puis est resoumis renvoie le même token déjà
// consommé -> Cloudflare répond systématiquement timeout-or-duplicate.
export interface TurnstileHandle {
  reset: () => void;
}

const FALLBACK_MS = 10_000;
// Dimensions natives du widget Turnstile (réservées pour éviter le
// saut de layout / flicker au moment où l'iframe apparaît).
const W = 300;
const H = 65;
// Lancement (dec. 2026) : format compact de Cloudflare (150 x 140) quand
// la place est plus etroite que 300 px (formulaire dans une carte sur un
// telephone de 320 a 390 px). Avant, la place reservee de 300 px faisait
// deborder le formulaire (Contact : 366 px dans 342 ; Mandat de
// recherche : 300 dans 276).
const W_COMPACT = 150;
const H_COMPACT = 140;

// POL1 : un SEUL <script> Turnstile par page (les callbacks onload en
// attente sont mis en file et rejoués une fois l'API prête).
let scriptInjected = false;
const pending: Array<() => void> = [];
function ensureScript(onFail: () => void) {
  if (typeof window === "undefined") return;
  if (window.turnstile) return;
  if (
    scriptInjected ||
    document.querySelector('script[src*="challenges.cloudflare.com/turnstile"]')
  ) {
    scriptInjected = true;
    return;
  }
  scriptInjected = true;
  window.onloadTurnstileCallback = () => {
    pending.splice(0).forEach((fn) => fn());
  };
  const s = document.createElement("script");
  s.src =
    "https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onloadTurnstileCallback";
  s.async = true;
  s.defer = true;
  s.onerror = onFail;
  document.head.appendChild(s);
}

export const Turnstile = forwardRef<TurnstileHandle, Props>(function Turnstile(
  { onToken, onUnavailable, className = "", quiet = false },
  handleRef,
) {
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const settled = useRef(false);
  const [mounted, setMounted] = useState(false);
  // Place disponible mesuree au montage (largeur du parent).
  const [compact, setCompact] = useState(false);
  const { resolvedTheme } = useTheme();

  useImperativeHandle(handleRef, () => ({
    reset: () => {
      if (widgetId.current && window.turnstile) {
        settled.current = false;
        window.turnstile.reset(widgetId.current);
      }
    },
  }));

  // Callbacks figés dans des refs : le widget ne se re-monte JAMAIS
  // quand le parent re-render (cause n°1 du flicker — onUnavailable
  // était une nouvelle fonction à chaque render).
  const onTokenRef = useRef(onToken);
  const onUnavailableRef = useRef(onUnavailable);
  const themeRef = useRef(resolvedTheme);
  onTokenRef.current = onToken;
  onUnavailableRef.current = onUnavailable;
  themeRef.current = resolvedTheme;

  const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

  // Ne rendre le widget qu'APRÈS le mount client (évite le mismatch
  // SSR/hydration et le flicker au premier paint).
  // Perf mobile (oct. 2026) : le script Cloudflare (plus de 100 Ko de
  // JavaScript tiers) n'est plus charge a l'ouverture de la page, mais
  // quand le formulaire approche de l'ecran (300 px avant) ou au premier
  // geste du visiteur. La protection est identique : aucun envoi sans
  // jeton, le delai de secours (FALLBACK_MS) part de l'activation.
  useEffect(() => {
    const parent = ref.current?.parentElement;
    if (parent && parent.clientWidth > 0 && parent.clientWidth < W) setCompact(true);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (quiet || !el || typeof IntersectionObserver === "undefined") {
      setMounted(true);
      return;
    }
    const activate = () => setMounted(true);
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) activate();
      },
      { rootMargin: "300px" },
    );
    io.observe(el);
    const events = ["pointerdown", "keydown", "focusin"] as const;
    events.forEach((ev) => window.addEventListener(ev, activate, { once: true, passive: true }));
    return () => {
      io.disconnect();
      events.forEach((ev) => window.removeEventListener(ev, activate));
    };
  }, [quiet]);

  useEffect(() => {
    if (!sitekey || !mounted || !ref.current) return;
    if (widgetId.current) return; // déjà monté → jamais re-render

    const fail = () => {
      if (settled.current) return;
      settled.current = true;
      onUnavailableRef.current?.();
    };
    const timer = setTimeout(fail, FALLBACK_MS);

    const render = () => {
      if (!window.turnstile || !ref.current || widgetId.current) return;
      widgetId.current = window.turnstile.render(ref.current, {
        sitekey,
        theme: themeRef.current === "dark" ? "dark" : "light",
        ...(quiet ? { appearance: "interaction-only" as const, size: "compact" as const } : compact ? { size: "compact" as const } : {}),
        callback: (token) => {
          settled.current = true;
          clearTimeout(timer);
          onTokenRef.current(token);
        },
        "error-callback": fail,
        "timeout-callback": fail,
        "expired-callback": fail,
      });
    };

    if (window.turnstile) {
      render();
    } else {
      pending.push(render);
      ensureScript(fail);
    }

    return () => {
      clearTimeout(timer);
      if (widgetId.current && window.turnstile) {
        window.turnstile.remove(widgetId.current);
        widgetId.current = null;
      }
    };
    // Déps minimales et stables : un seul montage par instance.
  }, [sitekey, mounted, quiet, compact]);

  if (!sitekey) return null;

  // Placeholder à dimensions fixes -> aucun saut de layout / flicker.
  // Derniers defauts (11 dec. 2026) : largeur 100 % bornee a 300 px (et non
  // plus 300 px bornee a 100 %). Un max-width en pourcentage est ignore quand
  // le navigateur calcule la largeur minimale d'une grille ou d'un flex : la
  // place de 300 px imposait alors sa largeur a la page (Contact : 366 px a
  // 320 px) et le format compact ne se declenchait jamais (parent a 300 px).
  // Une largeur en pourcentage ne compte pas dans ce calcul.
  return (
    <div
      ref={ref}
      className={className}
      style={quiet ? undefined : compact ? { width: "100%", maxWidth: W_COMPACT, minHeight: H_COMPACT } : { width: "100%", maxWidth: W, minHeight: H }}
      aria-busy={!mounted}
    />
  );
});
