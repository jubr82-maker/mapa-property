"use client";

// Feuille « Tout piloter » : toutes les entrees et toutes les pages de
// l'admin. Ouverte par « Tout » sur telephone, et par la barre repliee.
import { useRef } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { Fenetre27, type FermerFenetre } from "./Fenetre27";
import { MenuA27 } from "./MenuA27";

export function ToutPiloter({ surFermeture }: { surFermeture: () => void }) {
  const t = useTranslations("admin_2027");
  const fenetre = useRef<FermerFenetre | null>(null);
  return (
    <Fenetre27 ref={fenetre} nom={t("tout_piloter")} className="a27-tout" surFermeture={surFermeture}>
      <div className="a27-tout-tete">
        <p className="a27-tout-titre">{t("tout_piloter")}</p>
        <button type="button" className="a27-rond" onClick={() => fenetre.current?.fermer()} aria-label={t("fermer")}>
          <X className="a27-icone" aria-hidden />
        </button>
      </div>
      <MenuA27 surChoix={() => fenetre.current?.fermer()} />
    </Fenetre27>
  );
}
