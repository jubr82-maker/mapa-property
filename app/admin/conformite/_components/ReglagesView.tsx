// Chantier 2B (dec. 2026) : vue des reglages de la conformite.
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { EtatListe, ReglagesConformite } from "@/lib/conformite/ecrans/espace";
import { ReglagesForm } from "./ReglagesForm";
import { BandeauIllisible, BandeauSql, EtatListesSanctions, LiensEspace, Pastille } from "./ui";
import { TexteEntier } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

/** illisible (IA24) : la base n'a pas repondu, les reglages ne sont pas « absents ». */
export function ReglagesView({ reglages, sqlManquant, illisible = false, listes }: { reglages: ReglagesConformite | null; sqlManquant: boolean; illisible?: boolean; listes: EtatListe[] | null }) {
  const t = useTranslations("admin_conformite");
  const absente = illisible ? <Pastille etat="warn">{t("illisible.etat")}</Pastille> : <Pastille etat="todo">{t("reglages.adresses.absente")}</Pastille>;
  return (
    <div className="k-page">
      <header className="k-stack">
        <Retour parent="/admin/conformite" />
        <p className="k-lbl">
          <Link className="k-a-plain" href="/admin/conformite">
            <TexteEntier texte={t("espace.titre")} />
          </Link>
        </p>
        <h1 className="k-h1"><TexteEntier texte={t("reglages.titre")} /></h1>
        <p className="k-sub">{t("reglages.sous")}</p>
        {sqlManquant && <BandeauSql />}
        {illisible && <BandeauIllisible />}
      </header>
      <div className="k-cols">
        <div className="k-main">
          {reglages ? <ReglagesForm reglages={reglages} /> : !illisible && <p className="k-note">{t("reglages.absents")}</p>}

          <section className="k-section">
            <h2 className="k-h2">{t("reglages.adresses.titre")}</h2>
            <p className="k-sub">{t("reglages.adresses.sous")}</p>
            <div className="k-r k-r2">
              <span><TexteEntier texte={t("reglages.adresses.responsable")} /></span>
              {reglages?.responsable_email ? <strong>{reglages.responsable_email}</strong> : absente}
            </div>
            <div className="k-r k-r2">
              <span><TexteEntier texte={t("reglages.adresses.suppleant")} /></span>
              {reglages?.suppleant_email ? <strong>{reglages.suppleant_email}</strong> : absente}
            </div>
          </section>
        </div>
        <aside className="k-side">
          <EtatListesSanctions listes={listes} />
          <LiensEspace courant="reglages" />
        </aside>
      </div>
    </div>
  );
}
