import { useTranslations } from "next-intl";
import { PropertyCard } from "./PropertyCard";
import type { PropertyWithCover } from "@/lib/data";
import type { Locale } from "@/lib/types";
import { availableFirst } from "@/lib/property-banner";

export function PropertyGrid({
  properties,
  locale,
}: {
  properties: PropertyWithCover[];
  locale: Locale;
}) {
  const t = useTranslations("property_list");
  if (properties.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-bg-soft px-6 py-16 text-center">
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-ink-soft">
          {t("grid_empty")}
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {/* Vendu et Loue apres les biens disponibles (ordre des autres inchange). */}
      {availableFirst(properties).map((p, i) => (
        <PropertyCard key={p.id} property={p} locale={locale} priority={i === 0} />
      ))}
    </div>
  );
}
