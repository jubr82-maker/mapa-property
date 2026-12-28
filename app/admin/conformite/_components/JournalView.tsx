// Chantier 2B (dec. 2026) : vue du journal des acces a la conformite
// (lecture seule). Seulement des references, jamais un nom de client.
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { codes, OBJETS_JOURNAL } from "@/lib/conformite/listes";
import { dateHeureCourte } from "./format";
import { BandeauIllisible, BandeauSql, LiensEspace } from "./ui";
import { TexteEntier } from "@/components/ui/NomPropre";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { Retour } from "@/app/admin/_k/Retour";

export type LigneJournalEcran = { id: string; le: string; qui: string; objet: string; action: string; reference: string | null };

const OBJETS = codes(OBJETS_JOURNAL);

export function JournalView({ lignes, objet, sqlManquant, illisible = false }: { lignes: LigneJournalEcran[]; objet: string | null; sqlManquant: boolean; illisible?: boolean }) {
  const t = useTranslations("admin_conformite");
  const tl = useTranslations("admin_listes");
  const locale = useLocale();
  const libelleListe = (liste: "objets_journal" | "actions_journal", code: string) => (tl.has(`${liste}.${code}`) ? tl(`${liste}.${code}`) : code);
  return (
    <div className="k-page">
      <header className="k-stack">
        <Retour parent="/admin/conformite" />
        <p className="k-lbl">
          <Link className="k-a-plain" href="/admin/conformite">
            <TexteEntier texte={t("espace.titre")} />
          </Link>
        </p>
        <h1 className="k-h1">{t("journal.titre")}</h1>
        <p className="k-sub">{t("journal.sous")}</p>
        {sqlManquant && <BandeauSql />}
        {illisible && <BandeauIllisible />}
      </header>
      <div className="k-cols">
        <div className="k-main">
          <section className="k-section">
            <nav className="k-wrap" aria-label={t("journal.filtres")}>
              <Link className={`k-chip${objet ? "" : " k-chip-on"}`} href="/admin/conformite/journal" aria-current={objet ? undefined : "page"}>
                {t("journal.tout")}
              </Link>
              {OBJETS.map((o) => (
                <Link key={o} className={`k-chip${objet === o ? " k-chip-on" : ""}`} href={`/admin/conformite/journal?objet=${o}`} aria-current={objet === o ? "page" : undefined}>
                  {libelleListe("objets_journal", o)}
                </Link>
              ))}
            </nav>
          </section>
          <section className="k-section">
            <h2 className="k-h2">{illisible ? t("illisible.etat") : t("journal.lignes", { n: lignes.length })}</h2>
            {lignes.length === 0 && !illisible && <ListeVide cle={objet ? "conformite.journal_filtre" : "conformite.journal"} />}
            {lignes.map((l) => (
              <div key={l.id} className="k-r">
                <span className="font-mono text-[13px]">{dateHeureCourte(l.le, locale)}</span>
                <span>
                  <strong>
                    {libelleListe("objets_journal", l.objet)} : {libelleListe("actions_journal", l.action).toLowerCase()}
                  </strong>
                  <br />
                  <span className="k-note">{l.qui}</span>
                </span>
                {l.reference ? <span className="k-ref">{l.reference}</span> : <span className="k-note">{t("journal.sans_reference")}</span>}
              </div>
            ))}
          </section>
        </div>
        <aside className="k-side">
          <section className="k-section">
            <h2 className="k-h3">{t("journal.apropos_titre")}</h2>
            <p className="k-note">{t("journal.apropos")}</p>
          </section>
          <LiensEspace courant="journal" />
        </aside>
      </div>
    </div>
  );
}
