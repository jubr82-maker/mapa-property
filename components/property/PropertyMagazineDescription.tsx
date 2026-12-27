/**
 * PropertyMagazineDescription — POL3-P1-FIX
 *
 * Rendu UNIFORME des descriptions biens (utilisé sur /biens/[slug] ET
 * /off-market/[id]). Revert du wrapper font-serif Georgia, 720 px de large,
 * centre, introduit par c381a78 (cassait le rendu) — retour à la base
 * correcte qui existait sur la prod Vercel :
 *   - Police : héritée du body (Archivo sans-serif).
 *   - Alignement : gauche.
 *   - Largeur : celle du parent, plafonnée à la mesure de lecture du site
 *     (70 caractères, --mesure-lecture, 27 déc. 2026).
 *   - Style : normal (pas d'italique, pas de lettrine).
 *   - Titres internes détectés par highlightTitles wrappés en <strong>
 *     font-semibold (héritage police via le wrapper).
 *
 * Server Component. La prop `parsed` reste acceptée pour rétro-compat
 * (biens/[slug] la passe encore via parseApimoDescription) mais ignorée.
 */
import { highlightTitles } from "@/lib/formatting/highlightTitles";
import { typographie } from "@/lib/format/typographie";

interface Props {
  description?: string | null;
  /** Rétro-compat — ignoré depuis POL3-P1. */
  parsed?: unknown;
}

export function PropertyMagazineDescription({ description }: Props) {
  if (!description || !description.trim()) return null;
  return (
    // POL4-A4 (MARC) : styles sur les balises HTML rendues via Tailwind
    // arbitrary selectors. `[&_em]:italic` redonne l'italique aux <em>
    // malgré `not-italic` parent (sinon TipTap italique invisible côté
    // public).
    <div className="lecture w-full text-left text-[16px] leading-[1.7] not-italic [&_p]:mb-4 [&_strong]:font-semibold [&_em]:italic">
      {highlightTitles(typographie(description))}
    </div>
  );
}
