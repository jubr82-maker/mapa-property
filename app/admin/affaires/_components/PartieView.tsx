// Chantier 2B (dec. 2026) : ecran « Ajouter une partie ou un mandataire ».
// Recherche d'un contact par nom (dechiffre cote serveur) ou par reference.
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ContactChoix, TitreAffaire } from "@/lib/crm/affaires";
import { titreAffaire } from "./commun";
import { PartieForm } from "./PartieForm";
import { Retour } from "@/app/admin/_k/Retour";

export type PartieProps = { affaireId: string; reference: string; titre: TitreAffaire; q: string; resultats: ContactChoix[]; societes: ContactChoix[]; cle: boolean };

export function PartieView({ affaireId, reference, titre, q, resultats, societes, cle }: PartieProps) {
  const t = useTranslations("admin_affaires");
  const retour = `/admin/affaires/${reference}/partie`;
  return (
    <div className="k-page">
      <header className="k-stack">
        <Retour parent={`/admin/affaires/${reference}`} />
        <p className="k-lbl">
          <Link href={`/admin/affaires/${reference}`} className="k-a-plain">{t("envoi.fil_affaire", { ref: reference })}</Link> / {t("partie.fil")}
        </p>
        <h1 className="k-h1">{t("partie.titre")}</h1>
        <p className="k-sub">{titreAffaire(t, titre)}</p>
      </header>
      {!cle ? <p className="k-error">{t("erreurs.cle_absente")}</p> : null}
      <div className="k-cols">
        <div className="k-main">
          <form method="get" className="k-wrap-lg" role="search">
            <label className="k-field" style={{ flex: "1 1 280px" }}>
              <span className="k-lbl">{t("partie.chercher")}</span>
              <input name="q" className="k-input" defaultValue={q} maxLength={80} placeholder={t("partie.chercher_aide")} autoComplete="off" />
            </label>
            <button type="submit" className="k-btn" style={{ alignSelf: "flex-end" }}>
              {t("partie.chercher_bouton")}
            </button>
          </form>
          <PartieForm affaireId={affaireId} reference={reference} resultats={resultats} societes={societes} />
        </div>
        <aside className="k-side">
          <section className="k-section">
            <h2 className="k-h2" style={{ fontSize: 24 }}>{t("partie.nouveau_titre")}</h2>
            <p className="k-sub">{t("partie.nouveau_texte")}</p>
            <Link href={`/admin/contacts/nouveau?retour=${encodeURIComponent(retour)}`} className="k-btn k-btn-ghost" style={{ alignSelf: "flex-start" }}>
              {t("partie.nouveau_contact")}
            </Link>
          </section>
          <section className="k-section">
            <h2 className="k-h2" style={{ fontSize: 22 }}>{t("fiche.seuil.titre")}</h2>
            <p className="k-sub">{t("fiche.seuil.texte")}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
