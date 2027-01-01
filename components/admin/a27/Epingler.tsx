"use client";

// Bouton « Epingler » d'une fiche de bien ou de contact. Visible seulement
// dans le nouvel admin. Garde sur l'appareil : l'adresse et la reference,
// jamais un nom de client.
import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Pin, PinOff } from "lucide-react";
import { basculerEpingle, epingleValide, lireEpingles, type Epingle } from "@/lib/admin2027/menu";
import { useA27 } from "./contexte";
import { CLE_EPINGLES, ecrireStockage, useStockage } from "./stockage";

export function Epingler({ href, reference }: Epingle) {
  const t = useTranslations("admin_2027");
  const actif = useA27() !== null;
  const brut = useStockage(CLE_EPINGLES);
  const epingles = useMemo(() => lireEpingles(brut), [brut]);
  if (!actif || !epingleValide({ href, reference })) return null;
  const la = epingles.some((x) => x.href === href);
  const Icone = la ? PinOff : Pin;
  return (
    <p>
      <button type="button" className="a27-epingler" aria-pressed={la} onClick={() => ecrireStockage(CLE_EPINGLES, JSON.stringify(basculerEpingle(epingles, { href, reference })))}>
        <Icone className="a27-icone" aria-hidden />
        {t(la ? "desepingler" : "epingler")}
      </button>
    </p>
  );
}
