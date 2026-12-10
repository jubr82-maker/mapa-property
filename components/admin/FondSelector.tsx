"use client";

// Chantier 2B (dec. 2026) : « Fond de l'ecran », en bas du menu de
// l'ordinateur (jamais sur telephone : la barre laterale n'y est pas
// affichee). Six pastilles ; celle choisie est entouree de noir et son nom
// est ecrit dessous. Enregistre par administrateur (admin_nav_prefs.fond,
// SQL 50) ; sans le SQL 50, le choix vaut pour la page ouverte seulement.
import { useTranslations } from "next-intl";
import { useAdminNav } from "@/components/admin/AdminNavProvider";
import { FONDS } from "@/lib/admin/fonds";

export function FondSelector() {
  const t = useTranslations("admin_nav");
  const { fond, setFond } = useAdminNav();
  return (
    <div className="k-fondsel" data-fond-selector>
      <p className="k-lbl">{t("fond_title")}</p>
      <div className="k-fondsel-grid" role="radiogroup" aria-label={t("fond_title")}>
        {FONDS.map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={fond === f}
            aria-label={t("fond_choose", { name: t(`fond_${f}`) })}
            title={t(`fond_${f}`)}
            onClick={() => setFond(f)}
            className="k-fondsel-dot"
            data-dot={f}
          />
        ))}
      </div>
      <p className="k-fondsel-name">{t(`fond_${fond}`)}</p>
    </div>
  );
}
