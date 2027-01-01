"use client";

// Reglages du nouvel admin (janv. 2027) : theme, nombre de jours avant une
// relance, retour a l'ancien tableau de bord. N'existe pas dans l'ancien admin.
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { changerSeuilRelanceAction } from "@/app/admin/briefing-actions";
import { RELANCE_BORNES, seuilValable } from "@/lib/admin2027/briefing";
import { THEMES } from "@/lib/admin2027/themes";
import { TexteEntier } from "@/components/ui/NomPropre";
import { BasculerA27 } from "./BasculerA27";
import { useA27 } from "./contexte";

/** `seuil` null : reglages illisibles, aucune valeur n'est montree a la place. */
export function ReglagesA27({ seuil }: { seuil: number | null }) {
  const t = useTranslations("admin_2027");
  const a27 = useA27();
  const [message, setMessage] = useState<string | null>(null);
  const [themeGarde, setThemeGarde] = useState(true);
  if (!a27) return null;
  const textes = { sapin: [t("theme_sapin"), t("theme_sapin_aide")], chaux: [t("theme_chaux"), t("theme_chaux_aide")], gris: [t("theme_gris"), t("theme_gris_aide")] };

  const enregistrer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const jours = Number(new FormData(e.currentTarget).get("jours"));
    if (!seuilValable(jours)) return setMessage(t("seuil_bornes", RELANCE_BORNES));
    const r = await changerSeuilRelanceAction(jours).catch(() => ({ ok: false, erreur: "enregistrement" }) as const);
    setMessage(r.ok ? t("seuil_garde") : r.erreur === "session" ? t("remise_session") : r.erreur === "sql70" ? t("seuil_sql") : t("remise_echec"));
  };

  return (
    <section id="a27-reglages" className="a27-reglages" aria-labelledby="a27-reglages-titre">
      <h2 id="a27-reglages-titre">{t("reglages_titre")}</h2>
      <div className="a27-reglage">
        <h3>{t("theme_titre")}</h3>
        <p>{t("theme_aide")}</p>
        <div className="a27-themes" role="group" aria-label={t("theme_titre")}>
          {THEMES.map((x) => (
            <button key={x} type="button" className="a27-theme" data-a27-theme={x} aria-pressed={a27.theme === x} onClick={() => setThemeGarde(a27.choisirTheme(x))}>
              <span aria-hidden><i /><i /><i /></span>
              <span>{textes[x][0]}</span>
              <small>{a27.theme === x ? t("theme_choisi") : textes[x][1]}</small>
            </button>
          ))}
        </div>
        {themeGarde ? null : <p role="status">{t("theme_pas_garde")}</p>}
      </div>
      <div className="a27-reglage">
        <h3>{t("seuil_titre")}</h3>
        <p><TexteEntier texte={t("seuil_aide")} /></p>
        {seuil === null ? <p role="status">{t("seuil_illisible")}</p> : (
          <form className="a27-nombre" onSubmit={(e) => void enregistrer(e)}>
            <label htmlFor="a27-jours">{t("seuil_champ")}</label>
            <input id="a27-jours" name="jours" type="number" inputMode="numeric" min={RELANCE_BORNES.min} max={RELANCE_BORNES.max} step={1} required defaultValue={seuil} />
            <button type="submit" className="a27-btn">{t("enregistrer")}</button>
          </form>
        )}
        {message ? <p role="status">{message}</p> : null}
      </div>
      <div className="a27-reglage">
        <h3>{t("retour_titre")}</h3>
        <p><TexteEntier texte={t("retour_aide")} /></p>
        <BasculerA27 actif />
      </div>
    </section>
  );
}
