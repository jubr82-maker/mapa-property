// Chantier 2B (dec. 2026) : message d'ecran simple (fiche introuvable,
// journal indisponible, cle absente...), traduit, avec un lien de retour.
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { erreur } from "./format";
import { Retour } from "@/app/admin/_k/Retour";

export function MessageView({ code }: { code: string }) {
  const t = useTranslations("admin_contacts");
  return (
    <div className="k-page">
      <Retour parent="/admin/contacts" />
      <p className="k-lbl">
        <Link href="/admin/contacts" className="k-a-plain">{t("titre")}</Link>
      </p>
      <h1 className="k-h1">{t("message_titre")}</h1>
      <p className={`k-band ${code === "journal" || code === "cle_absente" ? "k-band-orange" : "k-band-gris"}`}>{erreur(t, code)}<ErreurExpliquee cle="contacts.fiche" suite /></p>
      <p><Link href="/admin/contacts" className="k-a">{t("retour_liste")}</Link></p>
    </div>
  );
}
