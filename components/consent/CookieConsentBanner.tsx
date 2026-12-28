"use client";

import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useBottomSheet } from "@/lib/ui/bottom-sheet";
import { usePiegeFocus } from "@/lib/ui/piege-focus";
import {
  acceptAll,
  CONSENT_CHANGE_EVENT,
  CONSENT_REOPEN_EVENT,
  getConsent,
  hasConsentDecision,
  rejectAll,
  saveChoices,
} from "@/lib/consent/store";
import { TexteEntier } from "@/components/ui/NomPropre";

const BOUTON =
  "rounded-full bg-gold px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-bg-contrast transition-opacity hover:opacity-90";

/**
 * Bannière de consentement cookies (RGPD, opt-in strict).
 *
 * - 1ère visite (aucune décision stockée) : bandeau bloquant, non
 *   fermable sans choix (pas d'Échap/clic extérieur).
 * - Réouverture via "Gérer les cookies" (footer, événement
 *   mapa-consent-reopen) : préremplit les choix existants, fermable
 *   (Échap/clic extérieur) puisqu'une décision existe déjà.
 */
// Perf mobile (oct. 2026) : la banniere est rendue dans le HTML servi
// (visible par defaut, comme pour une premiere visite) au lieu d'apparaitre
// apres le chargement du JavaScript. Elle s'affiche donc des le premier
// rendu, au lieu de devenir l'element le plus tardif de la page sur
// telephone. Un visiteur ayant deja choisi ne la voit pas : un script
// avant l'affichage pose la classe "consent-decided" sur <html>
// (lib/consent/decided-script.ts, app/[locale]/layout.tsx), qui la masque en CSS,
// puis le composant la retire a l'hydratation.
const suivreChoix = (relire: () => void) => {
  window.addEventListener(CONSENT_CHANGE_EVENT, relire);
  window.addEventListener("storage", relire);
  return () => {
    window.removeEventListener(CONSENT_CHANGE_EVENT, relire);
    window.removeEventListener("storage", relire);
  };
};

export function CookieConsentBanner() {
  const t = useTranslations("cookies");
  // Choix deja enregistre : « non » dans la page servie, relu au navigateur.
  const choixFait = useSyncExternalStore(suivreChoix, hasConsentDecision, () => false);
  const [rouverte, setRouverte] = useState(false);
  // Fermee par un bouton : reste fermee meme si le navigateur refuse
  // d'enregistrer le choix.
  const [fermee, setFermee] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [stats, setStats] = useState(false);
  const visible = rouverte || (!choixFait && !fermee);
  const dismissable = choixFait;
  // Bulle d'Elena masquee tant que la banniere est affichee (nov. 2026).
  useBottomSheet(visible);
  const fenetre = useRef<HTMLDivElement>(null);
  usePiegeFocus(fenetre, visible);

  const close = useCallback(() => {
    setRouverte(false);
    setFermee(true);
  }, []);

  useEffect(() => {
    // La classe d'avant affichage n'est plus utile une fois hydrate ; la
    // retirer permet de rouvrir la banniere ("Gerer les cookies").
    document.documentElement.classList.remove("consent-decided");

    const reopen = () => {
      setStats(getConsent()?.stats ?? false);
      setExpanded(true);
      setRouverte(true);
    };
    window.addEventListener(CONSENT_REOPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_REOPEN_EVENT, reopen);
  }, []);

  useEffect(() => {
    if (!visible || !dismissable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [visible, dismissable, close]);

  if (!visible) return null;

  const onAcceptAll = () => {
    acceptAll();
    close();
  };
  const onRejectAll = () => {
    rejectAll();
    close();
  };
  const onSave = () => {
    saveChoices({ stats, marketing: false });
    close();
  };

  return (
    <div data-consent-banner className="fixed inset-0 z-[9997] flex items-end justify-center">
      <div
        className="absolute inset-0 bg-bg-contrast/25"
        aria-hidden="true"
        onClick={dismissable ? close : undefined}
      />
      <div
        ref={fenetre}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cookie-consent-title"
        className="relative z-[9998] mb-4 outline-none w-full max-w-3xl px-4 sm:mb-6 sm:px-6"
      >
        <div className="rounded-2xl border border-line bg-bg shadow-2xl">
          <div className="p-6 sm:p-8">
            <p
              id="cookie-consent-title"
              className="font-mono text-[11px] uppercase tracking-[0.3em] text-gold"
            >
              {t("eyebrow")}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink-mid">
              <TexteEntier texte={t("description")} />{" "}
              <Link
                href="/legal/rgpd"
                className="underline decoration-gold underline-offset-2 hover:text-gold"
              >
                {t("privacy_link")}
              </Link>
            </p>

            {expanded && (
              <div className="mt-6 space-y-4 border-t border-line pt-6">
                <CategoryRow
                  title={t("necessary_title")}
                  description={t("necessary_description")}
                  checked
                  disabled
                />
                <CategoryRow
                  title={t("stats_title")}
                  description={t("stats_description")}
                  checked={stats}
                  onChange={setStats}
                />
                {/* 28 dec. 2026 : pas de categorie marketing tant qu'aucun
                    outil n'est branche. Le jour venu, l'ajouter ici et
                    augmenter CONSENT_VERSION pour redemander l'accord. */}
              </div>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              {/* Refuser se voit autant qu'accepter, dans les deux vues. */}
              <button type="button" onClick={expanded ? onSave : onAcceptAll} className={BOUTON}>
                {t(expanded ? "save" : "accept_all")}
              </button>
              <button type="button" onClick={onRejectAll} className={BOUTON}>
                {t("reject_all")}
              </button>
              {expanded ? null : (
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="font-mono text-xs uppercase tracking-[0.2em] text-ink-mid underline decoration-line underline-offset-4 transition-colors hover:text-gold"
                >
                  {t("customize")}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CategoryRow({
  title,
  description,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (value: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p id={`${id}-titre`} className="text-sm font-semibold text-ink">{title}</p>
        <p id={`${id}-texte`} className="mt-1 text-xs leading-relaxed text-ink-mid"><TexteEntier texte={description} /></p>
      </div>
      <Toggle id={id} checked={checked} disabled={disabled} onChange={onChange} />
    </div>
  );
}

function Toggle({
  id,
  checked,
  disabled,
  onChange,
}: {
  /** Prefixe des identifiants du titre et de la description. */
  id: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={`${id}-titre`}
      aria-describedby={`${id}-texte`}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
        checked ? "border-ink bg-gold" : "border-transparent bg-line-strong"
      } ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
    >
      <span
        aria-hidden
        className={`inline-block size-4 transform rounded-full shadow transition-transform ${
          checked ? "translate-x-6 bg-bg-contrast" : "translate-x-1 bg-bg"
        }`}
      />
    </button>
  );
}

