// Bloc « Avis de valeur sans projet de vente » de la page Honoraires (27 dec.
// 2026). Les montants viennent de Pilotage > Reglages des prix, ecrits
// « 350 € HT + TVA 17 % ». Aucun montant dans les textes. Pas de hook : rendu par
// le serveur. Textes : messages/estimation/<langue>.json (fr, en, de, lb).
import type { ReplyLang } from "@/components/forms/estimate-questionnaire-logic";
import { textesEstimation } from "@/lib/estimation/avis-textes";
import { prixHt, SEUILS_M2, tarifDe, type TarifsVisite as Tarifs } from "@/lib/estimation/tarifs-visite";
import { formatWithUnit } from "@/lib/format/numbers";
import { typographie } from "@/lib/format/typographie";

/** `tarifs` null : illisibles, chaque ligne dit « Tarif communique sur demande ». */
export function TarifsVisite({ langue, tarifs }: { langue: ReplyLang; tarifs: Tarifs | null }) {
  const m = textesEstimation(langue).tarifs_visite;
  const surface = (texte: string, m2: number) => texte.replace(/\{m2\}\s?m²/, formatWithUnit(m2, "m²", langue));
  const lignes: [string, number | undefined][] = [
    [surface(m.appartement, SEUILS_M2.appartement), tarifs?.appartement],
    [surface(m.maison, SEUILS_M2.maison), tarifs?.maison],
    [m.grand, tarifs?.grand],
  ];
  return (
    <section className="grid gap-x-12 gap-y-4 text-[17px] leading-relaxed text-ink-mid xl:grid-cols-[15rem_minmax(0,1fr)]" aria-labelledby="tarifs-visite" data-tarifs-visite>
      <h2 id="tarifs-visite" className="t-h3 scroll-mt-32">{typographie(m.titre)}</h2>
      <div className="min-w-0 space-y-4">
      <p className="lecture">{typographie(m.intro)}</p>
      <dl className="divide-y divide-gold/40 border-y border-gold/40">
        {lignes.map(([bien, ht]) => (
          <div key={bien} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
            <dt className="text-base text-ink">{bien}</dt>
            <dd className="font-display text-2xl font-bold text-ink sm:text-right">{tarifs && ht !== undefined ? prixHt(tarifDe(ht, tarifs.tva), langue) : m.sur_demande}</dd>
          </div>
        ))}
        <div className="flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
          <dt className="text-base text-ink">{m.autres}</dt>
          <dd className="font-display text-2xl font-bold text-ink sm:text-right">{m.sur_devis}</dd>
        </div>
      </dl>
      </div>
    </section>
  );
}
