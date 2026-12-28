"use client";

// Bouton « Demander a Google ». Un clic fait trois choses : il copie l'adresse
// de la page, ouvre Search Console dans un nouvel onglet et enregistre la
// demande avec sa date. Search Console n'a pas d'adresse directe documentee
// vers l'inspection d'une page : l'onglet s'ouvre sur la propriete et
// l'adresse se colle dans la barre du haut.
// C'est un vrai lien (target _blank) : l'ouverture n'est pas bloquee sur
// telephone. A 10 demandes dans la journee, le bouton est grise.
import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { markIndexRequested } from "@/app/admin/controle-google/actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { SEARCH_CONSOLE_HOME } from "@/lib/pilotage/config";
import { copyText, legacyCopyInDocument } from "@/lib/pilotage/copy-address";

const BUTTON = "inline-flex min-h-11 w-full shrink-0 items-center justify-center rounded-md px-4 py-2 text-center text-sm font-semibold sm:w-auto";

export function RequestIndexButton({ url, limitReached }: { url: string; limitReached: boolean }) {
  const t = useTranslations("admin_controle");
  const [copy, setCopy] = useState<"idle" | "copied" | "failed">("idle");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (copy === "failed") field.current?.select();
  }, [copy]);

  const onClick = () => {
    setError(null);
    // La copie se fait pendant le clic, avant que le nouvel onglet ne prenne
    // la main ; la demande est enregistree aussitot apres.
    void copyText(url, {
      clipboard: typeof navigator !== "undefined" ? navigator.clipboard : null,
      legacyCopy: legacyCopyInDocument,
    }).then((ok) => {
      setCopy(ok ? "copied" : "failed");
      start(async () => {
        // Copie refusee : la ligne reste a l'ecran avec l'adresse a copier.
        const r = await markIndexRequested(url, true, ok).catch(() => null);
        if (!r) setError(t("requested_err"));
        else if (!r.ok) setError(r.error);
      });
    });
  };

  return (
    <div className="flex min-w-0 flex-col gap-2 sm:max-w-80 sm:items-end">
      <BoutonFerme ferme={limitReached} cle="google.pause" className="w-full sm:w-auto">
      {limitReached ? (
        <button type="button" disabled className={`${BUTTON} cursor-not-allowed bg-ink/10 text-ink-mid`}>
          {t("submit_button")}
        </button>
      ) : (
        <a href={SEARCH_CONSOLE_HOME} target="_blank" rel="noopener noreferrer" onClick={onClick} onAuxClick={(e) => e.button === 1 && onClick()} className={`${BUTTON} bg-gold text-bg-contrast transition-opacity hover:opacity-85`}>
          {t("submit_button")}
        </a>
      )}
      </BoutonFerme>
      <p role="status" aria-live="polite" className="text-xs text-ink-mid empty:hidden sm:text-right">
        {pending ? t("requested_saving") : copy === "copied" ? t("submit_copied") : copy === "failed" ? t("submit_copy_failed") : null}
      </p>
      {copy === "failed" ? (
        <input
          ref={field}
          type="text"
          readOnly
          value={url}
          aria-label={t("submit_copy_field")}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full min-w-0 rounded-md border border-gold bg-bg px-3 py-2 font-mono text-xs text-ink"
        />
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
