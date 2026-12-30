import type { ReactNode } from "react";
import { GrilleTexte } from "@/components/layout/GabaritTexte";
import { BoutonImprimer } from "@/components/legal/BoutonImprimer";
import { typographie } from "@/lib/format/typographie";
import { lignesTarif, type LigneTarif } from "@/lib/legal/tableau-honoraires";
import { ancre } from "@/lib/ui/sommaire";

export interface LegalSection {
  heading?: string;
  paragraphs: string[];
  bullets?: string[];
  /** Rangs des phrases a presenter en tableau de tarifs (page Honoraires). */
  tableau?: readonly number[];
  /** Bloc affiche juste apres la section (tarifs de la page Honoraires). */
  suite?: ReactNode;
  /** Petit texte sous la section (sources des chiffres). */
  note?: string;
}

interface Props {
  eyebrow: string;
  title: string;
  /** Absente de la page « Le marché off-market », qui n'est pas juridique. */
  updatedAt?: string;
  /** Titre du sommaire, dans la langue de la page (messages, gabarit.sommaire). */
  sommaire: string;
  /** Libelle du bouton d'impression (messages, gabarit.imprimer). */
  imprimer: string;
  /** Titre de l'encadre d'avertissement (messages, gabarit.avis). */
  disclaimerTitle?: string;
  disclaimer?: string;
  intro?: string[];
  sections: LegalSection[];
  copyright?: string;
  /** Fin de page, dans la colonne du texte (appel a l'action). */
  children?: ReactNode;
}

/** Tarifs : libelle a gauche, montant a droite, un filet entre les lignes, aucun cadre. */
function TableauTarifs({ lignes }: { lignes: LigneTarif[] }) {
  return (
    <dl className="divide-y divide-line border-y border-line" data-tableau-tarifs>
      {lignes.map((l) => (
        <div key={l.libelle} className="grid gap-x-8 gap-y-1 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-baseline">
          <dt className="font-semibold text-ink">{typographie(l.libelle)}</dt>
          <dd className="font-semibold text-ink sm:text-right">{typographie(l.montant)}</dd>
          {l.note ? <dd className="text-[15px] text-ink-mid sm:col-span-2 sm:max-w-[var(--mesure-lecture)]">{typographie(l.note)}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/** Suites de phrases et de tableaux, dans l'ordre du texte. */
function blocs(section: LegalSection): (string | LigneTarif[])[] {
  const suite: (string | LigneTarif[])[] = [];
  section.paragraphs.forEach((p, i) => {
    if (!section.tableau?.includes(i)) return void suite.push(p);
    const lignes = lignesTarif(p);
    const dernier = suite[suite.length - 1];
    if (Array.isArray(dernier)) dernier.push(...lignes);
    else suite.push(lignes);
  });
  return suite;
}

export function LegalLayout({ eyebrow, title, updatedAt, sommaire, imprimer, disclaimerTitle, disclaimer, intro, sections, copyright, children }: Props) {
  const avecAncre = sections.map((s, i) => ({ ...s, id: ancre(s.heading ?? "", i) }));
  const rubriques = avecAncre.flatMap((s) => (s.heading ? [{ id: s.id, label: typographie(s.heading) }] : []));
  return (
    <article className="page-cadre pt-32 pb-20 lg:pt-40 lg:pb-28" data-page-juridique>
      <header className="mb-10 lg:mb-14" data-entete-juridique>
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-gold-text">{eyebrow}</p>
        <h1 className="mt-2 t-h1">{typographie(title)}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-x-8 gap-y-3">
          {updatedAt ? <p className="text-[15px] text-ink-soft">{typographie(updatedAt)}</p> : null}
          <BoutonImprimer libelle={imprimer} />
        </div>
      </header>

      <GrilleTexte titre={sommaire} rubriques={rubriques}>
        {disclaimer && (
          <aside className="lecture mb-10 text-[17px] leading-relaxed text-ink-mid">
            {disclaimerTitle ? <p className="font-semibold text-ink">{disclaimerTitle}</p> : null}
            <p className="mt-1">{typographie(disclaimer)}</p>
          </aside>
        )}

        {intro && intro.length > 0 && (
          <div className="lecture mb-12 space-y-4 text-lg leading-relaxed text-ink">
            {intro.map((p, i) => (
              <p key={i}>{typographie(p)}</p>
            ))}
          </div>
        )}

        <div className="space-y-12 lg:space-y-14">
          {avecAncre.map((section) => (
            <div key={section.id} className="space-y-12 lg:space-y-14">
              <section id={section.id} className="scroll-mt-32 grid gap-x-12 gap-y-4 text-[17px] leading-relaxed text-ink-mid xl:grid-cols-[15rem_minmax(0,1fr)]">
                {section.heading ? <h2 className="t-h3">{typographie(section.heading)}</h2> : null}
                <div className="min-w-0 space-y-4 xl:col-start-2">
                  {blocs(section).map((b, i) =>
                    typeof b === "string" ? (
                      <p key={i} className="lecture">{typographie(b)}</p>
                    ) : (
                      <TableauTarifs key={i} lignes={b} />
                    ),
                  )}
                  {section.bullets && (
                    <ul className="lecture ml-5 list-disc space-y-1.5">
                      {section.bullets.map((b, i) => (
                        <li key={i}>{typographie(b)}</li>
                      ))}
                    </ul>
                  )}
                  {section.note ? <p className="lecture text-[15px] text-ink-soft">{typographie(section.note)}</p> : null}
                </div>
              </section>
              {section.suite}
            </div>
          ))}
        </div>

        {children}

        {copyright && <p className="lecture mt-14 text-[15px] leading-relaxed text-ink-soft">{typographie(copyright)}</p>}
      </GrilleTexte>
    </article>
  );
}
