// Chantier 2B (dec. 2026) : vue d'un registre manuel (saisie et lignes).
import Link from "next/link";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { aTerminer, cleRegistre, COLONNE_FIN, etatVeille, REGISTRES, type EtatPastille, type SlugRegistre } from "@/lib/conformite/ecrans/espace";
import { dateCourte, nombre } from "./format";
import { RegistreForm } from "./RegistreForm";
import { TerminerLigne } from "./TerminerLigne";
import { BandeauIllisible, BandeauSql, LiensEspace, Pastille } from "./ui";
import { TexteEntier, TexteSaisi } from "@/components/ui/NomPropre";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { Retour } from "@/app/admin/_k/Retour";

export type LigneRegistreEcran = { id: string } & Record<string, string | number | boolean | string[] | null>;

/** Couleur de la pastille selon la valeur de la liste fermee. */
const ETAT_VALEUR: Record<string, EtatPastille> = {
  conforme: "ok", corrections_demandees: "warn", non_conforme: "todo",
  grave: "todo", moyenne: "warn", faible: "na",
  complet: "ok", en_cours: "warn", a_reprendre: "todo", impossible: "na",
  premier_dossier: "ok", annuelle: "ok", changement_loi: "ok",
};

export function RegistreView({ slug, lignes, sqlManquant, illisible = false }: { slug: SlugRegistre; lignes: LigneRegistreEcran[]; sqlManquant: boolean; illisible?: boolean }) {
  const t = useTranslations("admin_conformite");
  const tl = useTranslations("admin_listes");
  const locale = useLocale();
  const def = REGISTRES[slug];
  const cle = cleRegistre(slug);
  const affiche = new Set([def.affichage.date, def.affichage.titre, def.affichage.sous, def.affichage.pastille].filter(Boolean) as string[]);

  const valeur = (nom: string, v: LigneRegistreEcran[string]): string => {
    const champ = def.champs.find((c) => c.nom === nom);
    if (v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length)) return "";
    if (Array.isArray(v)) return v.join(", ");
    if (champ?.type === "date") return dateCourte(String(v), locale);
    if (champ?.type === "booleen") return v ? t("registres.oui") : t("registres.non");
    if (champ?.type === "liste" && champ.cleListe) return tl(`${champ.cleListe}.${v}`);
    if (typeof v === "number") return nombre(v, locale, champ?.type === "nombre" ? 2 : 0);
    return String(v);
  };

  return (
    <div className="k-page">
      <header className="k-stack">
        <Retour parent="/admin/conformite" />
        <p className="k-lbl">
          <Link className="k-a-plain" href="/admin/conformite">
            <TexteEntier texte={t("espace.titre")} />
          </Link>
          {" · "}
          {t("registres.titre")}
        </p>
        <h1 className="k-h1">{t(`registres.pages.${cle}.titre`)}</h1>
        <p className="k-sub">{t(`registres.pages.${cle}.sous`)}</p>
        {sqlManquant && <BandeauSql />}
        {illisible && <BandeauIllisible />}
      </header>
      <div className="k-cols">
        <div className="k-main">
          <section className="k-section" id="ajouter">
            <h2 className="k-h2">{t("registres.ajouter")}</h2>
            <RegistreForm slug={slug} />
          </section>
          <section className="k-section">
            <h2 className="k-h2">{illisible ? t("illisible.etat") : t("registres.lignes", { n: lignes.length })}</h2>
            {lignes.length === 0 && !illisible && <ListeVide cle="conformite.registre" />}
            {lignes.map((l) => {
              const titre = valeur(def.affichage.titre, l[def.affichage.titre]) || (typeof l.affaire_reference === "string" ? l.affaire_reference : "") || t("registres.sans_titre");
              const sous = def.affichage.sous ? valeur(def.affichage.sous, l[def.affichage.sous]) : "";
              const details = def.champs
                .filter((c) => !affiche.has(c.nom) && c.type !== "affaire")
                .map((c) => ({ nom: c.nom, v: valeur(c.nom, l[c.nom]) }))
                .filter((d) => d.v !== "");
              if (slug === "reprise-dossiers" && typeof l.affaire_reference === "string" && titre !== l.affaire_reference) details.unshift({ nom: "affaire_reference", v: l.affaire_reference });
              let pastille: ReactNode = null;
              if (slug === "veille") {
                const e = etatVeille({ faite_le: (l.faite_le as string) ?? null, action_prevue: (l.action_prevue as string) ?? null });
                pastille = <StatutExplique statut={`conf_veille.${e.statut}`} compact><Pastille etat={e.etat}>{t(`veille.${e.statut}`)}</Pastille></StatutExplique>;
              } else if (def.affichage.pastille) {
                const code = String(l[def.affichage.pastille] ?? "");
                // Une valeur sans explication (formations, demandes) n'affiche que sa pastille.
                pastille = code ? (
                  <StatutExplique statut={slug === "controles-internes" ? `conf_controle.${code}` : slug === "incidents-donnees" ? `conf_gravite.${code}` : `conf_reprise.${code}`} compact>
                    <Pastille etat={ETAT_VALEUR[code] ?? "na"}>{valeur(def.affichage.pastille, code)}</Pastille>
                  </StatutExplique>
                ) : null;
              }
              return (
                <div key={l.id} className="k-r">
                  <span className="font-mono text-[13px]">{valeur(def.affichage.date, l[def.affichage.date]) || t("registres.sans_date")}</span>
                  <span>
                    <strong><TexteSaisi texte={titre} /></strong>
                    {sous && (
                      <>
                        <br />
                        <span className="k-note"><TexteSaisi texte={sous} /></span>
                      </>
                    )}
                    {details.length > 0 && (
                      <>
                        <br />
                        <span className="k-note"><TexteSaisi texte={details.map((d) => `${t(`registres.champs.${d.nom}`)} : ${d.v}`).join(" · ")} /></span>
                      </>
                    )}
                    {aTerminer(slug, l) && <TerminerLigne slug={slug} id={l.id} champ={COLONNE_FIN[slug]!} />}
                  </span>
                  {pastille ?? <span />}
                </div>
              );
            })}
          </section>
        </div>
        <aside className="k-side">
          <section className="k-section">
            <h2 className="k-h3">{t("registres.apropos_titre")}</h2>
            <p className="k-note">{t(`registres.pages.${cle}.aide`)}</p>
          </section>
          <LiensEspace />
        </aside>
      </div>
    </div>
  );
}
