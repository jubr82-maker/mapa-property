// Chantier 2B (dec. 2026) : reprise des demandes existantes (demandes du
// site, estimations, mandats) dans les contacts. Apercu en comptes
// seulement, puis confirmation. Vue sans acces a la base.
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { RepriseBouton } from "./RepriseBouton";
import { erreur, lib } from "./format";
import { TexteEntier } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

export type ComptesReprise = Record<"leads" | "estimations" | "mandats", { nouveau: number; rattache: number; deja: number; efface?: number; a_verifier?: number }>;

export function RepriseView({ comptes, erreurCode }: { comptes: ComptesReprise | null; erreurCode: string | null }) {
  const t = useTranslations("admin_contacts");
  const tl = useTranslations("admin_listes");
  const te = useTranslations("admin_effacement");
  const origines = ["leads", "estimations", "mandats"] as const;
  const total = comptes ? origines.reduce((s, o) => s + comptes[o].nouveau + comptes[o].rattache, 0) : 0;
  return (
    <div className="k-page">
      <Retour parent="/admin/contacts" />
      <p className="k-lbl">
        <Link href="/admin/contacts" className="k-a-plain">{t("titre")}</Link> / {t("fil_reprise")}
      </p>
      <header className="k-head k-head-rule">
        <div className="k-stack">
          <h1 className="k-h1">{t("reprise_titre")}</h1>
          <p className="k-sub" style={{ maxWidth: 760 }}><TexteEntier texte={t("reprise_intro")} /></p>
        </div>
      </header>
      {erreurCode ? <p className={`k-band ${erreurCode === "sql50" ? "k-band-jaune" : "k-band-orange"}`}>{erreurCode === "sql78b" ? te("sql78b") : erreur(t, erreurCode)}<ErreurExpliquee cle="commun.lecture" suite /></p> : null}
      {comptes ? (
        <section className="k-section">
          <h2 className="k-h2" style={{ marginBottom: 12 }}>{t("reprise_apercu")}</h2>
          <div className="k-r k-hide-sm" style={{ borderTop: 0, paddingBottom: 6 }}>
            <span className="k-lbl">{t("reprise_col_origine")}</span>
            <span className="k-lbl">{t("reprise_col_detail")}</span>
            <span />
          </div>
          {origines.map((o) => (
            <div key={o} className="k-r">
              <span style={{ fontWeight: 600 }}>{lib(tl, "origines_reprise", o)}</span>
              <span>{t("reprise_ligne", { nouveau: comptes[o].nouveau, rattache: comptes[o].rattache, deja: comptes[o].deja })}{comptes[o].efface ? `, ${te("reprise_effaces", { n: comptes[o].efface })}` : null}{comptes[o].a_verifier ? `, ${te("reprise_a_verifier", { n: comptes[o].a_verifier })}` : null}</span>
              <span className={comptes[o].nouveau + comptes[o].rattache ? "k-todo" : "k-ok"}>
                {comptes[o].nouveau + comptes[o].rattache ? t("reprise_a_faire", { n: comptes[o].nouveau + comptes[o].rattache }) : t("reprise_rien")}
              </span>
            </div>
          ))}
          <p className="k-note" style={{ marginTop: 12 }}>{t("reprise_regles")}</p>
        </section>
      ) : null}
      <RepriseBouton aFaire={total} desactive={!comptes} />
    </div>
  );
}
