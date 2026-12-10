// Chantier 2B (dec. 2026) : raisons de blocage d'une affaire, traduites
// (namespace admin_raisons ; roles, pieces et sources : admin_listes).
// Composant sans etat, utilisable dans une page serveur comme dans un
// composant client (useTranslations). Seulement des references, jamais un nom.
// Les phrases commencent par le role (libelle tel quel, avec sa majuscule) ;
// la piece est en minuscules, sauf en allemand (noms communs en majuscule).
import { useLocale, useTranslations } from "next-intl";
import type { RaisonBlocage } from "@/lib/conformite/regles";

type T = ReturnType<typeof useTranslations>;

/** Texte traduit d'une raison. */
export function texteRaisonTraduit(t: T, tl: T, r: RaisonBlocage, locale = "fr"): string {
  const min = (x: string) => (locale === "de" ? x : x.toLowerCase());
  const v: Record<string, string | number> = {};
  for (const [k, val] of Object.entries(r)) {
    if (k === "cle") continue;
    if (k === "role") v.role = tl(`roles.${val}`);
    else if (k === "piece") v.piece = min(tl(`types_piece.${val}`));
    else if (k === "source") v.source = tl(`sources_filtrage.${val}`);
    else v[k] = val as string | number;
  }
  return t(r.cle, v);
}

/** Liste des raisons (lignes simples, pour un bandeau orange). */
export function RaisonsBlocage({ raisons, className }: { raisons: RaisonBlocage[]; className?: string }) {
  const t = useTranslations("admin_raisons");
  const tl = useTranslations("admin_listes");
  const locale = useLocale();
  if (!raisons.length) return null;
  return (
    <ul className={className}>
      {raisons.map((r, i) => (
        <li key={i}>{texteRaisonTraduit(t, tl, r, locale)}</li>
      ))}
    </ul>
  );
}
