// Contenu long et factuel d'une page (etape 0, dec. 2026) : sections
// (titre h2 et paragraphes) lues dans messages, namespace seo_long, cle de
// la page. Textes ecrits uniquement a partir de faits sources dans le depot,
// a relire par Julien (docs/textes-a-valider-etape0.md). Composant serveur.
import { getTranslations } from "next-intl/server";
import { TexteEntier } from "@/components/ui/NomPropre";
import { remplirTarifs } from "@/lib/estimation/tarifs-visite";
import { tarifsPublics } from "@/lib/estimation/tarifs-visite-publics";

type LongSection = { h2: string; p: string[] };

export async function LongContent({ locale, page }: { locale: string; page: "agency" | "city_luxembourg_ville" }) {
  const t = await getTranslations({ locale, namespace: "seo_long" });
  if (!t.has(page)) return null;
  const sections = t.raw(page) as LongSection[];
  if (!Array.isArray(sections) || sections.length === 0) return null;
  const tarifs = await tarifsPublics();
  return (
    <div className={`${page === "agency" ? "mt-16" : "mt-8"} max-w-3xl space-y-12`} data-long-content={page}>
      {sections.map((s, i) => (
        <section key={i}>
          <h2 className="t-h2"><TexteEntier texte={s.h2} /></h2>
          <div className="mt-4 space-y-4 text-base leading-relaxed text-ink-mid sm:text-lg">
            {s.p.map((para, j) => (
              <p key={j}><TexteEntier texte={remplirTarifs(para, tarifs, locale)} /></p>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
