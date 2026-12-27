// Recherches en cours des clients, sur les pages ou un proprietaire s'informe
// (vendre, estimer, mandat de recherche) : etape 1B, phase 3. Une recherche
// dans une commune sans page ne recevait que 2 liens internes. Toutes les
// recherches ouvertes sont listees ; sans recherche, rien ne s'affiche.
// Rafraichi par l'etiquette property-searches a chaque enregistrement.
import { getTranslations } from "next-intl/server";
import { TexteEntier } from "@/components/ui/NomPropre";
import { Link } from "@/i18n/navigation";
import { fetchPublicSearches } from "@/lib/searches/data";
import { localizedText } from "@/lib/searches/display";

export async function OpenSearches({
  locale,
  className = "mt-16",
  sansCadre = false,
}: {
  locale: string;
  className?: string;
  /** Liste a filets, sans cartes (page du mandat de recherche). */
  sansCadre?: boolean;
}) {
  const open = (await fetchPublicSearches()).filter((s) => s.status === "published");
  if (open.length === 0) return null;
  const t = await getTranslations({ locale, namespace: "searches_page" });
  return (
    <section className={className} data-open-searches>
      <h2 className="t-h2">{t("open_title")}</h2>
      <p className="mt-3 max-w-2xl text-base leading-relaxed text-ink-mid">{t("open_intro")}</p>
      <ul className={`mt-6 grid sm:grid-cols-2 ${sansCadre ? "gap-x-10" : "gap-3"}`}>
        {open.map((s) => (
          <li key={s.id}>
            <Link
              href={`/recherches/${s.reference}`}
              className={`block h-full text-left transition-colors hover:border-gold hover:text-gold-text ${sansCadre ? "border-t border-gold/50 py-4" : "rounded-md border border-line bg-bg p-4"}`}
            >
              <span className="block font-display text-lg font-bold leading-snug text-ink"><TexteEntier texte={localizedText(s, "title", locale) || s.reference} /></span>
              <span className="mt-1 block text-sm text-ink-mid">{s.communes.join(", ")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
