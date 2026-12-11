// Chantier 2B (dec. 2026) : ecran « Nouvelle affaire ».
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { BienChoix } from "@/lib/crm/affaires";
import { NouvelleForm } from "./NouvelleForm";
import { Retour } from "@/app/admin/_k/Retour";

export function NouvelleView({ biens, cle }: { biens: BienChoix[]; cle: boolean }) {
  const t = useTranslations("admin_affaires");
  return (
    <div className="k-page">
      <header className="k-stack">
        <Retour parent="/admin/affaires" />
        <p className="k-lbl">
          <Link href="/admin/affaires" className="k-a-plain">{t("liste.titre")}</Link> / {t("nouvelle.fil")}
        </p>
        <h1 className="k-h1">{t("nouvelle.titre")}</h1>
        <p className="k-sub">{t("nouvelle.intro")}</p>
      </header>
      <div className="k-cols">
        <div className="k-main">
          <NouvelleForm biens={biens} cle={cle} />
        </div>
        <aside className="k-side">
          <section className="k-section">
            <h2 className="k-h2">{t("fiche.seuil.titre")}</h2>
            <p className="k-sub">{t("fiche.seuil.texte")}</p>
          </section>
        </aside>
      </div>
    </div>
  );
}
