// Interrupteur de l'admin (seconde passe, oct. 2026). Le bouton exterieur
// porte la zone tactile (44 px sur telephone, admin-mobile.css) ; la piste
// et le curseur, a l'interieur, gardent leur forme : avant, la regle des
// 44 px s'appliquait au bouton dessine lui-meme et deformait la piste.
// Ordinateur : meme dessin qu'avant (piste 40 x 24, curseur 20).
//
// 28 dec. 2026 : ferme, l'interrupteur dit pourquoi. `raison` est la raison
// metier (texte de lib/admin/aide/fermes/) ; sans elle, `disabled` veut dire
// qu'un enregistrement est en cours.
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { FERMES } from "@/lib/admin/aide/fermes";
import type { FermeAide } from "@/lib/admin/aide/types";

export function AdminSwitch({
  checked,
  onChange,
  disabled = false,
  raison,
  label,
  showLabel = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  raison?: FermeAide;
  label: string;
  /** Libelle visible a cote de la piste (cartes du telephone). */
  showLabel?: boolean;
}) {
  // Derniers defauts (11 dec. 2026) : avec son libelle, l'interrupteur
  // peut se resserrer et le libelle passe a la ligne (carte de 320 px :
  // « Ajouter ou retirer des coups de cœur »).
  const texte = raison ?? FERMES["commun.en_cours"];
  return (
    <BoutonFerme ferme={disabled && Boolean(raison)} enCours={disabled && !raison} raison={texte.raison} ouvrir={texte.ouvrir}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={showLabel ? undefined : label}
        title={label}
        onClick={() => onChange(!checked)}
        disabled={disabled}
        data-admin-switch
        className={`inline-flex items-center gap-2 disabled:opacity-50 ${showLabel ? "min-w-0 max-w-full text-left" : "shrink-0"}`}
      >
        <span
          aria-hidden
          data-track
          className={`relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors ${
            checked ? "bg-[#e0af6e]" : "bg-[#3D4F63]/20"
          }`}
        >
          <span
            data-thumb
            className={`inline-block size-5 rounded-full bg-white shadow transition-transform ${
              checked ? "translate-x-4" : "translate-x-0.5"
            }`}
          />
        </span>
        {showLabel ? <span className="min-w-0 text-[14px] text-ink">{label}</span> : null}
      </button>
    </BoutonFerme>
  );
}
