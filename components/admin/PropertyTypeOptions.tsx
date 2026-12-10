"use client";

// Options groupees des types de biens (dec. 2026) pour les listes
// deroulantes de l'admin : une <optgroup> par groupe d'affichage, dans
// l'ordre de la source unique (lib/taxonomy/property-types.ts), titres et
// libelles traduits (namespace property_types).
import { useTranslations } from "next-intl";
import { PROPERTY_TYPE_GROUPS } from "@/lib/taxonomy/property-types";

export function PropertyTypeOptions() {
  const t = useTranslations("property_types");
  return (
    <>
      {PROPERTY_TYPE_GROUPS.map((g) => (
        <optgroup key={g.key} label={t(`group.${g.key}`)}>
          {g.types.map((x) => (
            <option key={x.slug} value={x.slug}>
              {t(`type.${x.slug}`)}
            </option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
