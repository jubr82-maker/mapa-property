"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

const localeLabels: Record<(typeof routing.locales)[number], string> = {
  fr: "FR",
  en: "EN",
  de: "DE",
};

interface Props {
  variant?: "light" | "dark";
  onSwitched?: () => void;
}

export function LanguageSwitcher({ variant = "light", onSwitched }: Props) {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations("nav");
  const [, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const switchLocale = (l: (typeof routing.locales)[number]) => {
    setOpen(false);
    if (l === locale) {
      onSwitched?.();
      return;
    }
    startTransition(() => {
      // Audit J39 : la recherche en cours (?city=...) et l'ancre sont gardees.
      router.replace(`${pathname}${window.location.search}${window.location.hash}`, { locale: l });
      onSwitched?.();
    });
  };

  const isDark = variant === "dark";

  const triggerClass = isDark
    ? `inline-flex h-9 min-w-[3rem] items-center justify-center gap-1.5 rounded-full border px-3 font-mono text-[11px] uppercase tracking-[0.2em] transition-all duration-200 ${
        open
          ? "border-[#e0af6e] bg-[#e0af6e]/10 text-[#e0af6e]"
          : "border-[#e0af6e] text-[#e0af6e] hover:bg-[#e0af6e]/10"
      }`
    : `inline-flex items-center justify-center gap-1 rounded-full px-2 py-1 font-mono text-[11px] uppercase tracking-[0.2em] transition-all duration-200 ${
        open ? "text-gold-text" : "text-ink-soft hover:text-gold-text"
      }`;

  const menuClass = isDark
    ? `absolute right-0 top-full z-50 mt-2 min-w-[5rem] overflow-hidden rounded-xl border border-white/15 bg-bg-contrast/95 shadow-lg backdrop-blur-md transition-all duration-200 ${
        open
          ? "pointer-events-auto translate-y-0 opacity-100"
          : "pointer-events-none -translate-y-1 opacity-0"
      }`
    : `absolute right-0 top-full z-50 mt-1 min-w-[4.5rem] overflow-hidden rounded-xl border border-line bg-bg shadow-lg transition-all duration-200 ${
        open
          ? "pointer-events-auto translate-y-0 opacity-100"
          : "pointer-events-none -translate-y-1 opacity-0"
      }`;

  const itemClass = isDark
    ? "flex w-full items-center justify-center px-3 py-2 font-mono text-[11px] uppercase tracking-[0.2em] text-white/80 transition-colors hover:bg-[#e0af6e]/10 hover:text-[#e0af6e]"
    : "flex w-full items-center justify-center px-3 py-2 font-mono text-[11px] uppercase tracking-[0.2em] text-ink-mid transition-colors hover:bg-bg-soft hover:text-gold";

  const otherLocales = routing.locales.filter((l) => l !== locale);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t("change_language")} (${localeLabels[locale as (typeof routing.locales)[number]]})`}
        onClick={() => setOpen((v) => !v)}
        className={triggerClass}
      >
        <span>{localeLabels[locale as (typeof routing.locales)[number]]}</span>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`transition-transform duration-200 ${open ? "rotate-180" : "rotate-0"}`}
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      <div role="menu" aria-label={t("change_language")} inert={!open} className={menuClass}>
        {otherLocales.map((l) => (
          <button
            key={l}
            type="button"
            role="menuitem"
            onClick={() => switchLocale(l)}
            className={itemClass}
          >
            {localeLabels[l]}
          </button>
        ))}
      </div>
    </div>
  );
}
