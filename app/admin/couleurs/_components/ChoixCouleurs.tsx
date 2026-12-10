"use client";

// Chantier 2B (dec. 2026) : sept themes en grandes cartes (groupe de
// boutons radio). Clic ou fleches : theme applique tout de suite dans tout
// l'admin (AdminNavProvider.setFond, attribut data-fond), puis enregistre
// pour le compte (admin_nav_prefs.fond). Si l'enregistrement echoue, le
// theme reste pour cette visite et un message le dit.
import { useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { useAdminNav } from "@/components/admin/AdminNavProvider";
import { FONDS, type Fond } from "@/lib/admin/fonds";

type Etat = "repos" | "enregistre" | "non_enregistre";

export function ChoixCouleurs() {
  const t = useTranslations("admin_couleurs");
  const { fond, setFond } = useAdminNav();
  const [etat, setEtat] = useState<Etat>("repos");
  const boutons = useRef<(HTMLButtonElement | null)[]>([]);
  const dernier = useRef(0);

  const choisir = (f: Fond) => {
    const n = ++dernier.current;
    setEtat("repos");
    void setFond(f).then((ok) => {
      if (n === dernier.current) setEtat(ok ? "enregistre" : "non_enregistre");
    });
  };

  // Groupe de boutons radio : les fleches passent au theme voisin et le choisissent.
  const clavier = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const pas = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!pas) return;
    e.preventDefault();
    const j = (i + pas + FONDS.length) % FONDS.length;
    boutons.current[j]?.focus();
    choisir(FONDS[j]);
  };

  return (
    <div className="k-stack">
      <div className="k-themes" role="radiogroup" aria-label={t("groupe")}>
        {FONDS.map((f, i) => {
          const actif = fond === f;
          return (
            <button
              key={f}
              ref={(el) => {
                boutons.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={actif}
              tabIndex={actif ? 0 : -1}
              onClick={() => choisir(f)}
              onKeyDown={(e) => clavier(e, i)}
              className="k-theme"
              data-theme-choix={f}
            >
              <span className="k-theme-apercu" data-apercu={f} aria-hidden="true">
                <span className="k-theme-apercu-menu">
                  <span className="k-theme-apercu-puce" />
                  <span className="k-theme-apercu-puce" />
                  <span className="k-theme-apercu-puce" />
                </span>
                <span className="k-theme-apercu-fond">
                  <span className="k-theme-apercu-texte">{t("apercu_texte")}</span>
                  <span className="k-theme-apercu-pastille">{t("apercu_pastille")}</span>
                </span>
              </span>
              <span className="k-theme-bas">
                <span className="k-theme-nom">{t(`theme_${f}`)}</span>
                {actif ? <span className="k-theme-choisi">{t("choisi")}</span> : null}
              </span>
            </button>
          );
        })}
      </div>
      <p className={etat === "non_enregistre" ? "k-error" : "k-success"} role="status" aria-live="polite">
        {etat === "enregistre" ? t("enregistre") : etat === "non_enregistre" ? t("non_enregistre") : ""}
      </p>
    </div>
  );
}
