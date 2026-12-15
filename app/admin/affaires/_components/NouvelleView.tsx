// Chantier 2B (dec. 2026) : ecran « Nouvelle affaire ».
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { BienChoix } from "@/lib/crm/affaires";
import type { Role } from "@/lib/conformite/listes";
import { NouvelleForm } from "./NouvelleForm";
import { Retour } from "@/app/admin/_k/Retour";

export function NouvelleView({ biens, cle, contact = null }: { biens: BienChoix[]; cle: boolean; contact?: { reference: string; role: Role | null } | null }) {
  const t = useTranslations("admin_affaires");
  return (
    <div className="k-page">
      <header className="k-stack">
        <Retour parent={contact ? `/admin/contacts/${contact.reference}` : "/admin/affaires"} />
        <p className="k-lbl">
          <Link href="/admin/affaires" className="k-a-plain">{t("liste.titre")}</Link> / {t("nouvelle.fil")}
        </p>
        <h1 className="k-h1">{t("nouvelle.titre")}</h1>
        <p className="k-sub">{t("nouvelle.intro")}</p>
      </header>
      <div className="k-cols">
        <div className="k-main">
          <NouvelleForm biens={biens} cle={cle} contact={contact} />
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
