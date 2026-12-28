"use client";

// « Notre expérience ici » d'une commune (etape 1B, dec. 2026) : un champ par
// langue, les trois visibles en meme temps. Un champ vide : rien sur le site.
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { saveCityExperience } from "@/app/admin/pages-villes/actions";
import { CITY_LANGS, type CityLang } from "@/lib/city-page-text";

// Meme valeur que CITY_TEXT_MAX (lib/city-experience.ts, module serveur).
const MAX = 6000;

export function CityExperienceForm({ slug, initial }: { slug: string; initial: Record<CityLang, string> }) {
  const t = useTranslations("admin_city_pages");
  const [value, setValue] = useState(initial);
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = () =>
    start(async () => {
      setNotice(null);
      try {
        const r = await saveCityExperience(slug, value);
        setNotice(r.ok ? { ok: true, text: t("saved") } : { ok: false, text: r.error });
      } catch {
        setNotice({ ok: false, text: t("err_network") });
      }
    });

  return (
    <div className="space-y-5" data-city-experience-form>
      {CITY_LANGS.map((l) => (
        <label key={l} className="block">
          <span className="block text-sm font-semibold text-ink">{t("field_text", { lang: t(`lang_${l}`) })}</span>
          <textarea
            rows={8}
            lang={l}
            maxLength={MAX}
            value={value[l]}
            onChange={(e) => setValue((p) => ({ ...p, [l]: e.target.value }))}
            className="mt-2 block w-full rounded-lg border border-ink/30 bg-bg px-3 py-2 text-base leading-relaxed text-ink focus:border-ink focus:outline-none"
          />
          <span className="mt-1 block text-xs text-ink-mid">{value[l].trim() ? t("field_count", { count: value[l].trim().split(/\s+/).length }) : t("field_empty")}</span>
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-4">
        <BoutonFerme enCours={busy}>
          <button type="button" onClick={submit} disabled={busy} className="min-h-11 rounded-full bg-ink px-6 text-sm font-semibold text-bg hover:opacity-90 disabled:opacity-60">
            {busy ? t("saving") : t("save")}
          </button>
        </BoutonFerme>
        <p role="status" className={`text-sm font-semibold ${notice?.ok ? "text-emerald-700" : "text-red-700"}`}>
          {notice?.text}
          {notice && !notice.ok ? <ErreurExpliquee cle="fiches.enregistrement" suite /> : null}
        </p>
      </div>
    </div>
  );
}
