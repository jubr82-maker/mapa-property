// Chantier 2B (dec. 2026) : petits morceaux partages des ecrans de l'espace
// conformite (pastilles, etat des listes de sanctions). Sans etat.
import Link from "next/link";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { jourDeVersion, type EtatListe, type EtatPastille } from "@/lib/conformite/ecrans/espace";
import { dateCourte, dateHeure, nombre } from "./format";
import { TexteEntier } from "@/components/ui/NomPropre";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";

export const CLASSE_ETAT: Record<EtatPastille, string> = { ok: "k-ok", todo: "k-todo", warn: "k-warn", na: "k-na" };

export function Pastille({ etat, children }: { etat: EtatPastille; children: ReactNode }) {
  return <span className={CLASSE_ETAT[etat]}>{children}</span>;
}

/** Version active de chaque liste (sinon la plus recente). */
export function listesParSource(listes: EtatListe[]): { liste: "ue" | "onu"; ligne: EtatListe | null }[] {
  return (["ue", "onu"] as const).map((liste) => ({
    liste,
    ligne: listes.find((l) => l.liste === liste && l.active) ?? listes.find((l) => l.liste === liste) ?? null,
  }));
}

/** listes null : lecture impossible, jamais « jamais telechargee » (IA18). */
export function EtatListesSanctions({ listes, bouton }: { listes: EtatListe[] | null; bouton?: ReactNode }) {
  const t = useTranslations("admin_conformite");
  const locale = useLocale();
  return (
    <section className="k-section" id="listes-sanctions">
      <h2 className="k-h3">{t("listes.titre")}</h2>
      <p className="k-note">{t("listes.sous")}</p>
      {!listes && <Pastille etat="warn">{t("illisible.etat")}</Pastille>}
      {(listes ? listesParSource(listes) : []).map(({ liste, ligne }) => (
        <div key={liste} className="k-r k-r2">
          <span>
            <strong>{t(`listes.${liste}`)}</strong>
            <br />
            <span className="k-note">
              {ligne
                ? t("listes.detail", { version: jourDeVersion(ligne.version) ? dateCourte(jourDeVersion(ligne.version), locale) : (ligne.version ?? ""), date: dateHeure(ligne.telecharge_le, locale), n: nombre(ligne.nb_entrees, locale) })
                : t("listes.jamais")}
            </span>
          </span>
          <StatutExplique statut={ligne?.active ? "conf_liste.active" : ligne ? "conf_liste.inactive" : "conf_liste.jamais"} compact>
            {ligne?.active ? <Pastille etat="ok">{t("listes.active")}</Pastille> : <Pastille etat="todo">{ligne ? t("listes.inactive") : t("listes.jamais")}</Pastille>}
          </StatutExplique>
        </div>
      ))}
      {bouton}
    </section>
  );
}

export function LiensEspace({ courant }: { courant?: "reglages" | "journal" | "espace" }) {
  const t = useTranslations("admin_conformite");
  return (
    <section className="k-section">
      <h2 className="k-h3">{t("liens_espace.titre")}</h2>
      {courant !== "espace" && (
        <Link className="k-lk" href="/admin/conformite">
          <TexteEntier texte={t("liens_espace.espace")} />
        </Link>
      )}
      {courant !== "reglages" && (
        <Link className="k-lk" href="/admin/conformite/reglages">
          <TexteEntier texte={t("liens_espace.reglages")} />
        </Link>
      )}
      {courant !== "journal" && (
        <Link className="k-lk" href="/admin/conformite/journal">
          {t("liens_espace.journal")}
        </Link>
      )}
    </section>
  );
}

/** Lecture impossible (IA24) : jamais presentee comme une liste vide. */
export function BandeauIllisible() {
  const t = useTranslations("admin_conformite");
  return (
    <div className="k-band k-band-noir" role="alert" data-lecture-impossible>
      <strong>{t("illisible.etat")}</strong>
      <span><TexteEntier texte={t("illisible.page")} /></span>
    </div>
  );
}

export function BandeauSql() {
  const t = useTranslations("admin_conformite");
  return (
    <div className="k-band k-band-gris" role="status">
      <strong>{t("sql.titre")}</strong>
      <span>{t("sql.texte")}</span>
    </div>
  );
}
