// Chantier 2B : en-tete commun des alertes internes (fil, titre, bandeau noir).
import { useTranslations } from "next-intl";
import { TexteEntier } from "@/components/ui/NomPropre";
import { Retour } from "@/app/admin/_k/Retour";

export function BandeauReserve() {
  const t = useTranslations("admin_alertes");
  return (
    <div className="k-band k-band-noir" role="note">
      <strong><TexteEntier texte={t("bandeau_titre")} /></strong>
      <span>{t("bandeau_texte")}</span>
    </div>
  );
}

export function EnteteAlertes({ fil, titre, bandeau = true, retour }: { fil: string; titre: string; bandeau?: boolean; retour?: string }) {
  return (
    <header className="k-stack">
      {retour ? <Retour parent={retour} /> : null}
      <p className="k-lbl">{fil}</p>
      <h1 className="k-h1">{titre}</h1>
      {bandeau ? <BandeauReserve /> : null}
    </header>
  );
}
