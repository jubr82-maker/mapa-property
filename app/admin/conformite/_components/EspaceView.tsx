// Chantier 2B (dec. 2026) : vue de l'espace conformite (maquette 7).
// Composant sans acces a la base : il recoit des chiffres, des dates et des
// etats deja calcules (lib/conformite/ecrans/espace.ts).
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  LIENS_OFFICIELS,
  type ChiffresAnnee, type CleAED, type CompteRegistre, type DocumentReference, type Echeance, type EtatListe, type EtatPoint, type LigneVeille, type PointAED,
  etatVeille,
} from "@/lib/conformite/ecrans/espace";
import { ExportAed } from "./ExportAed";
import { dateCourte, montantCourt, nombre } from "./format";
import { OrganisationForm } from "./OrganisationForm";
import { BandeauSql, EtatListesSanctions, LiensEspace, Pastille } from "./ui";
import { VerifierNom } from "./VerifierNom";
import { TexteEntier, TexteSaisi } from "@/components/ui/NomPropre";

export type EspaceProps = {
  sqlManquant: boolean;
  bilan: { prets: number; total: number; urgent: CleAED | null };
  points: PointAED[];
  organisation: { responsableNom: string | null; responsableFonction: string | null; suppleantNom: string | null; nominationLe: string | null; goamlLe: string | null };
  documents: DocumentReference[];
  chiffres: ChiffresAnnee;
  registres: CompteRegistre[];
  echeances: Echeance[];
  veille: LigneVeille[];
  listes: EtatListe[];
};

const PASTILLE_POINT: Record<EtatPoint, "ok" | "todo" | "warn"> = { pret: "ok", a_faire: "todo", a_verifier: "warn" };

export function EspaceView(p: EspaceProps) {
  const t = useTranslations("admin_conformite");
  const locale = useLocale();
  const pret = p.bilan.prets === p.bilan.total;
  const pct = (n: number | null) => (n === null ? t("kpi.non_calcule") : t("kpi.pct", { n }));
  const kpis = [
    { v: nombre(p.chiffres.ventes, locale), l: t("kpi.ventes") },
    { v: nombre(p.chiffres.locations, locale), l: t("kpi.locations", { n: p.chiffres.locations10000 }) },
    { v: pct(p.chiffres.pctSocietes), l: t("kpi.societes") },
    { v: pct(p.chiffres.pctNonResidents), l: t("kpi.non_residents") },
    { v: pct(p.chiffres.pctDistance), l: t("kpi.distance") },
    { v: p.chiffres.pays === null ? t("kpi.non_calcule") : nombre(p.chiffres.pays, locale), l: t("kpi.pays") },
    { v: p.chiffres.prixMax === null ? t("kpi.aucun_prix") : montantCourt(p.chiffres.prixMax, locale), l: t("kpi.prix_max") },
    { v: nombre(p.chiffres.declarationsCrf, locale), l: t("kpi.crf") },
  ];

  return (
    <div className="k-page">
      <header className="k-stack">
        <p className="k-lbl"><TexteEntier texte={t("espace.etiquette")} /></p>
        <h1 className="k-h1"><TexteEntier texte={t("espace.titre")} /></h1>
        <div className={`k-band ${pret ? "k-band-vert" : "k-band-orange"}`} role="status">
          <strong><TexteEntier texte={t("espace.bandeau", { n: p.bilan.prets, total: p.bilan.total })} /></strong>
          {p.bilan.urgent && <span>{t("espace.urgent", { action: t(`aed.urgent.${p.bilan.urgent}`) })}</span>}
        </div>
        {p.sqlManquant && <BandeauSql />}
      </header>

      <VerifierNom listes={p.listes.filter((l) => l.active).map((l) => ({ liste: l.liste, telechargeLe: l.telecharge_le }))} />

      <div className="k-cols">
        <div className="k-main">
          <section className="k-section">
            <h2 className="k-h2"><TexteEntier texte={t("aed.titre")} /></h2>
            <p className="k-sub"><TexteEntier texte={t("aed.sous")} /></p>
            {p.points.map((x) => (
              <div key={x.cle} className="k-r k-r2">
                <span>{t(`aed.points.${x.cle}`)}</span>
                <Pastille etat={PASTILLE_POINT[x.etat]}>{t(`aed.statuts.${x.statut}`, { n: x.n ?? 0 })}</Pastille>
              </div>
            ))}
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("org.titre")}</h2>
            <div className="k-r k-r2">
              <span>{t("org.responsable")}</span>
              <strong>{p.organisation.responsableNom ?? t("org.non_renseigne")}</strong>
            </div>
            <div className="k-r k-r2">
              <span>{t("org.suppleant")}</span>
              <strong>{p.organisation.suppleantNom ?? t("org.non_renseigne")}</strong>
            </div>
            <div className="k-r k-r2">
              <span>{t("org.nomination")}</span>
              {p.organisation.nominationLe ? <Pastille etat="ok">{t("org.signee_le", { date: dateCourte(p.organisation.nominationLe, locale) })}</Pastille> : <Pastille etat="todo">{t("org.a_signer")}</Pastille>}
            </div>
            <div className="k-r k-r2">
              <span><TexteEntier texte={t("org.goaml")} /></span>
              {p.organisation.goamlLe ? <Pastille etat="ok">{dateCourte(p.organisation.goamlLe, locale)}</Pastille> : <Pastille etat="todo">{t("org.a_renseigner")}</Pastille>}
            </div>
            <OrganisationForm nominationLe={p.organisation.nominationLe} goamlLe={p.organisation.goamlLe} />
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("docs.titre")}</h2>
            {p.documents.map((d) => (
              <div key={d.cle} className="k-r k-r2">
                <span>
                  <strong>{t(`docs.${d.cle}.titre`)}</strong>
                  <br />
                  <span className="k-note">{t(`docs.${d.cle}.note`)}</span>
                </span>
                <Pastille etat={d.etat}>{t(`docs.statuts.${d.statut}`, { date: dateCourte(d.date ?? null, locale), version: d.version ?? "" })}</Pastille>
              </div>
            ))}
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("kpi.titre")}</h2>
            <p className="k-sub">{t("kpi.sous", { annee: p.chiffres.annee })}</p>
            <div className="k-kpis">
              {kpis.map((k) => (
                <div key={k.l} className="k-kpi">
                  <b>{k.v}</b>
                  <span>{k.l}</span>
                </div>
              ))}
            </div>
            <p className="k-note">{t("kpi.note")}</p>
          </section>

          <section className="k-section">
            <div className="k-head">
              <h2 className="k-h2">{t("registres.titre")}</h2>
              <ExportAed />
            </div>
            <p className="k-sub">{t("registres.sous")}</p>
            {p.registres.map((g) => (
              <div key={g.cle} className="k-r k-r2">
                <span>
                  {g.slug ? (
                    <Link className="k-a" href={`/admin/conformite/registres/${g.slug}`}>
                      {t(`registres.onglets.${g.cle}`)}
                    </Link>
                  ) : (
                    t(`registres.onglets.${g.cle}`)
                  )}
                </span>
                <Pastille etat={g.etat}>{t(`registres.statuts.${g.statut}`, { n: g.statut === "a_regulariser" ? (g.aRegulariser ?? 0) : g.n })}</Pastille>
              </div>
            ))}
          </section>

          <section className="k-section">
            <h2 className="k-h2">{t("echeances.titre")}</h2>
            {p.echeances.map((e) => (
              <div key={e.cle} className="k-r k-r2">
                <span>{t(`echeances.${e.cle}`, { n: e.n ?? 0 })}</span>
                <Pastille etat={e.etat}>{t(`echeances.statuts.${e.statut}`, { n: e.n ?? 0, date: dateCourte(e.date ?? null, locale) })}</Pastille>
              </div>
            ))}
          </section>

          <section className="k-section">
            <div className="k-head">
              <h2 className="k-h2">{t("veille.titre")}</h2>
              <Link className="k-a" href="/admin/conformite/registres/veille">
                {t("veille.ajouter")}
              </Link>
            </div>
            {p.veille.length === 0 && <p className="k-note">{t("veille.vide")}</p>}
            {p.veille.map((v) => {
              const e = etatVeille(v);
              return (
                <div key={v.id} className="k-r k-r2">
                  <span>
                    <strong><TexteSaisi texte={v.texte_reference} /></strong>
                    {v.resume && (
                      <>
                        <br />
                        <span className="k-note"><TexteSaisi texte={v.resume} /></span>
                      </>
                    )}
                  </span>
                  <Pastille etat={e.etat}>{t(`veille.${e.statut}`)}</Pastille>
                </div>
              );
            })}
          </section>
        </div>

        <aside className="k-side">
          <section className="k-section">
            <h2 className="k-h3">{t("liens.titre")}</h2>
            {LIENS_OFFICIELS.map((l) => (
              <a key={l.cle} className="k-lk" href={l.url} target="_blank" rel="noopener noreferrer">
                {t(`liens.${l.cle}`)}
              </a>
            ))}
          </section>
          <EtatListesSanctions listes={p.listes} />
          <LiensEspace courant="espace" />
        </aside>
      </div>
    </div>
  );
}
