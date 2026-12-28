// Chantier 2B (dec. 2026) : ecran « Envoi des documents » (maquette 8).
// Sans partie choisie : liste des parties de l'affaire.
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { FicheAffaire, TitreAffaire } from "@/lib/crm/affaires";
import { ManquantsAvantEnvoi } from "./BienSection";
import { jour } from "./commun";
import { EnvoiForm, type EnvoiFormProps } from "./EnvoiForm";
import { Retour } from "@/app/admin/_k/Retour";
import { ListeVide } from "@/components/admin/aide/ListeVide";

export type EnvoiViewProps = {
  reference: string;
  titre: TitreAffaire;
  bienRef: string | null;
  dateCompromis: string | null;
  /** Compromis (ou bail) deja signe : « signe le » au lieu de « prevu le ». */
  compromisSigne?: boolean;
  parties: { id: string; role: string; nom: string | null; contactRef: string }[];
  partie: { role: string; nom: string | null; contactRef: string; societe: boolean } | null;
  form: Omit<EnvoiFormProps, "roleLibelle"> | null;
  /** Documents exacts : champs utiles manquants (fenetre avant de creer les documents). */
  bien?: FicheAffaire["bien"];
};

export function EnvoiView({ reference, titre, bienRef, dateCompromis, compromisSigne, parties, partie, form, bien: detailsBien }: EnvoiViewProps) {
  const t = useTranslations("admin_affaires");
  const tl = useTranslations("admin_listes");
  const fil = (
    <>
    <Retour parent={`/admin/affaires/${reference}`} />
    <p className="k-lbl">
      <Link href={`/admin/affaires/${reference}`} className="k-a-plain">{t("envoi.fil_affaire", { ref: reference })}</Link> / {t("envoi.fil")}
    </p>
    </>
  );
  if (!partie || !form) {
    return (
      <div className="k-page">
        <header className="k-stack">
          {fil}
          <h1 className="k-h1">{t("envoi.choisir_titre")}</h1>
          <p className="k-sub">{t("envoi.choisir_aide")}</p>
        </header>
        <section className="k-section">
          {parties.length === 0 ? <ListeVide cle="affaires.parties" /> : null}
          {parties.map((p) => (
            <div key={p.id} className="k-r k-r2">
              <span>
                <strong>{tl(`roles.${p.role}`)}</strong> · {p.nom ?? t("commun.nom_illisible", { ref: p.contactRef })} · <span className="k-ref">{p.contactRef}</span>
              </span>
              <Link href={`/admin/affaires/${reference}/envoi?partie=${p.id}`} className="k-btn k-btn-sm">
                {t("envoi.choisir")}
              </Link>
            </div>
          ))}
        </section>
      </div>
    );
  }
  const roleLibelle = tl(`roles.${partie.role}`);
  const bien = bienRef
    ? titre.commune
      ? t("envoi.bien_commune", { bien: titre.typeBien ?? "autre", ref: bienRef, commune: titre.commune })
      : t("envoi.bien", { bien: titre.typeBien ?? "autre", ref: bienRef })
    : null;
  const ligne = [
    roleLibelle,
    tl(`types_contact.${partie.societe ? "societe" : "personne_physique"}`).toLowerCase(),
    bien,
    dateCompromis ? t(titre.type === "vente" ? (compromisSigne ? "liste.compromis_signe" : "liste.compromis_prevu") : compromisSigne ? "liste.bail_signe" : "liste.bail_prevu", { date: jour(dateCompromis) }).toLowerCase() : null,
  ].filter(Boolean);
  return (
    <div className="k-page" style={{ gap: 32 }}>
      <header className="k-stack">
        {fil}
        <h1 className="k-h1">{t("envoi.titre", { nom: partie.nom ?? partie.contactRef })}</h1>
        <p style={{ margin: 0, fontSize: 15 }} className="k-aff-meta">{ligne.join(" · ")}</p>
      </header>
      {detailsBien && detailsBien.sql55 && detailsBien.manquants.length ? <ManquantsAvantEnvoi affaireId={form.affaireId} bien={detailsBien} /> : <EnvoiForm {...form} roleLibelle={roleLibelle} />}
    </div>
  );
}
