// Petit « ? » d'un bloc du briefing (janv. 2027) : ce qu'il montre et comment
// c'est calcule. Meme fenetre native que les statuts expliques de l'admin
// (attribut popover) : au-dessus de tout, fermee par Echap ou un clic a cote.
import { useId } from "react";
import { useTranslations } from "next-intl";
import { TexteEntier } from "@/components/ui/NomPropre";

export function AideBloc({ nom, texte }: { nom: string; texte: string }) {
  const t = useTranslations("admin_2027");
  const id = `a27-aide-${useId().replace(/[^\w-]/g, "")}`;
  return (
    <span className="a27-aide">
      <button type="button" className="a27-aide-bouton" popoverTarget={id} aria-label={t("aide_nom", { nom })}>
        <span aria-hidden>?</span>
      </button>
      <span id={id} popover="auto" className="a27-aide-fenetre" role="dialog" aria-label={nom}>
        <strong>{nom}</strong>
        <span><TexteEntier texte={texte} /></span>
        <button type="button" className="a27-btn a27-btn-sapin" popoverTarget={id} popoverTargetAction="hide">{t("fermer")}</button>
      </span>
    </span>
  );
}
