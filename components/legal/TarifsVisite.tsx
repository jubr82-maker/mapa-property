// Bloc « Avis de valeur sans projet de vente » de la page Honoraires (27 dec.
// 2026). Les montants viennent de Pilotage > Reglages des prix ; le TTC est
// calcule par le code. Aucun montant dans les textes. Pas de hook : rendu par
// le serveur. Textes : messages/estimation/<langue>.json (fr, en, de, lb).
import type { ReplyLang } from "@/components/forms/estimate-questionnaire-logic";
import { textesEstimation } from "@/lib/estimation/avis-textes";
import { ecrireTarif, SEUILS_M2, tarifDe, type TarifsVisite as Tarifs } from "@/lib/estimation/tarifs-visite";
import { formatWithUnit } from "@/lib/format/numbers";

/** `tarifs` null : illisibles, chaque ligne dit « Tarif communique sur demande ». */
export function TarifsVisite({ langue, tarifs }: { langue: ReplyLang; tarifs: Tarifs | null }) {
  const m = textesEstimation(langue).tarifs_visite;
  const surface = (texte: string, m2: number) => texte.replace("{m2} m²", formatWithUnit(m2, "m²", langue));
  const lignes: [string, number | undefined][] = [
    [surface(m.appartement, SEUILS_M2.appartement), tarifs?.appartement],
    [surface(m.maison, SEUILS_M2.maison), tarifs?.maison],
    [m.grand, tarifs?.grand],
  ];
  return (
    <section className="space-y-3 text-sm leading-relaxed text-ink-mid" aria-labelledby="tarifs-visite" data-tarifs-visite>
      <h2 id="tarifs-visite" className="font-display text-xl font-bold text-ink">{m.titre}</h2>
      <p>{m.intro}</p>
      <dl className="divide-y divide-gold/40 border-y border-gold/40">
        {lignes.map(([bien, ht]) => {
          const t = tarifs && ht !== undefined ? ecrireTarif(tarifDe(ht, tarifs.tva), langue) : null;
          return (
            <div key={bien} className="flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
              <dt className="text-base text-ink">{bien}</dt>
              <dd className="sm:text-right">
                <span className="block font-display text-2xl font-bold text-ink">{t ? m.ttc.replace("{ttc}", t.ttc) : m.sur_demande}</span>
                {t ? <span className="block">{m.ht.replace("{ht}", t.ht).replace("{tva}", t.tva)}</span> : null}
              </dd>
            </div>
          );
        })}
        <div className="flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6">
          <dt className="text-base text-ink">{m.autres}</dt>
          <dd className="font-display text-2xl font-bold text-ink sm:text-right">{m.sur_devis}</dd>
        </div>
      </dl>
    </section>
  );
}
