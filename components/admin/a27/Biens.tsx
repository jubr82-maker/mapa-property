// Liste des biens du nouvel admin (janv. 2027). Rendu pur : les donnees
// viennent de la page, apres sa garde. Filtres et tri par l'adresse, sans
// script.
import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { TexteEntier } from "@/components/ui/NomPropre";
import { ADRESSE_GESTION_BIENS } from "@/lib/admin2027/menu";
import { ETATS_BIEN, LIGNES_BIEN, TRIS_BIEN, type BienSuivi, type FiltresBiens } from "@/lib/biens/liste";
import { formatPrice, perMonthSuffix, priceOnDemandLabel } from "@/lib/format/numbers";
import { isOptimizedImageSrc } from "@/lib/image-hosts";
import { AideBloc } from "./AideBloc";

type T = ReturnType<typeof useTranslations<"admin_2027">>;
export const adresseSuivi = (id: string) => `/admin/properties/${id}/suivi`;

/** Prix affiche comme sur le site : prix, loyer par mois ou « sur demande ». */
export function prixDuBien(t: T, b: Pick<BienSuivi, "prix" | "surDemande" | "transaction">, langue: string): string {
  if (b.surDemande) return priceOnDemandLabel(langue);
  if (!b.prix || b.prix <= 0) return t("bien_sans_prix");
  return `${formatPrice(b.prix, langue)}${b.transaction === "rent" ? perMonthSuffix(langue) : ""}`;
}
export const nomsEtatsBien = (t: T) => ({ a_vendre: t("bien_a_vendre"), a_louer: t("bien_a_louer"), compromis: t("bien_compromis"), vendu: t("bien_vendu"), loue: t("bien_loue") });

export function PhotoBien({ url }: { url: string | null }) {
  const t = useTranslations("admin_2027");
  return <div className="a27-bien-photo">{url ? <Image src={url} alt="" fill sizes="(max-width: 640px) 100vw, 384px" unoptimized={!isOptimizedImageSrc(url)} /> : <span>{t("bien_sans_photo")}</span>}</div>;
}

export function Biens({ biens, total, filtres: f, aide }: { /** null : lecture impossible. */ biens: BienSuivi[] | null; total: number; filtres: FiltresBiens; aide?: ReactNode }) {
  const t = useTranslations("admin_2027");
  const langue = useLocale();
  const etats = nomsEtatsBien(t);
  const lignes = { en_ligne: t("bien_en_ligne"), brouillon: t("bien_brouillon") };
  const tris = { recent: t("biens_tri_recent"), qualite: t("biens_tri_qualite"), demandes: t("biens_tri_demandes"), compatibles: t("biens_tri_compatibles"), prix: t("biens_tri_prix") };
  return (
    <div className="a27-page" data-a27-page>
      <header className="a27-entete">
        <h1 className="a27-titre">{t("entree_biens")}</h1>
        <p className="a27-actions">
          <Link href="/admin/properties/new" className="a27-btn">{t("action_bien")}</Link>
          <Link href={ADRESSE_GESTION_BIENS} className="a27-btn a27-btn-doux">{t("biens_gestion")}</Link>
        </p>
      </header>
      {!biens ? <p className="a27-vide" role="status" data-biens="lecture"><TexteEntier texte={t("biens_panne")} /></p> : (
        <section className="a27-zone" data-biens="ok">
          <div className="a27-zone-nom"><h2 className="a27-h2">{biens.length === total ? t("biens_nombre", { n: total }) : t("biens_nombre_filtre", { n: biens.length, total })}</h2><AideBloc nom={t("entree_biens")} texte={t("aide_biens")} /></div>
          <form action="/admin/properties" className="a27-formulaire">
            <div className="a27-champs">
              <label>{t("biens_chercher")}<input type="search" name="q" maxLength={120} defaultValue={f.q} className="a27-saisie" /></label>
              <label>{t("biens_etat")}<select name="etat" defaultValue={f.etat ?? ""} className="a27-saisie"><option value="">{t("biens_tous")}</option>{ETATS_BIEN.map((e) => <option key={e} value={e}>{etats[e]}</option>)}</select></label>
              <label>{t("biens_ligne")}<select name="ligne" defaultValue={f.ligne ?? ""} className="a27-saisie"><option value="">{t("biens_tous")}</option>{LIGNES_BIEN.map((l) => <option key={l} value={l}>{lignes[l]}</option>)}</select></label>
              <label>{t("biens_tri")}<select name="tri" defaultValue={f.tri} className="a27-saisie">{TRIS_BIEN.map((x) => <option key={x} value={x}>{tris[x]}</option>)}</select></label>
            </div>
            <p className="a27-actions"><button type="submit" className="a27-btn">{t("biens_appliquer")}</button><Link href="/admin/properties" className="a27-btn a27-btn-doux">{t("biens_effacer")}</Link></p>
          </form>
          {biens.length ? (
            <ul className="a27-biens">
              {biens.map((b) => {
                const href = adresseSuivi(b.id);
                return (
                  <li key={b.id} className="a27-bloc a27-bien" data-bien={b.etat}>
                    <PhotoBien url={b.photo} />
                    <div className="a27-bien-corps">
                      <p className="a27-bien-etats"><span className="a27-etiquette">{etats[b.etat]}</span>{b.enLigne ? null : <span className="a27-ligne-info">{t("bien_brouillon")}</span>}</p>
                      <h3><Link href={href} className="a27-lien a27-bien-titre">{b.titre ?? b.reference ?? t("lien_bien")}</Link></h3>
                      <p className="a27-ligne-info">{[b.ville, b.reference].filter(Boolean).join(", ")}</p>
                      <p className="a27-bien-prix">{prixDuBien(t, b, langue)}</p>
                      <ul className="a27-bien-suivi">
                        <li><Link href={`${href}#qualite`} className="a27-lien">{t("bien_note", { n: b.qualite.remplis, total: b.qualite.demandes })}</Link></li>
                        <li><Link href={`${href}#demandes`} className="a27-lien">{b.demandes === null ? t("bien_demandes_panne") : t("bien_demandes", { n: b.demandes })}</Link></li>
                        {b.compatibles === undefined ? null : <li><Link href={`${href}#recherches`} className="a27-lien">{b.compatibles === null ? t("bien_recherches_panne") : t("bien_recherches", { n: b.compatibles })}</Link></li>}
                      </ul>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <p className="a27-vide">{total ? t("biens_vide_filtre") : t("biens_vide")}</p>}
        </section>
      )}
      {aide}
    </div>
  );
}
