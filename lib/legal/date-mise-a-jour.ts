// Date « Mise a jour » des pages juridiques (30 dec. 2026). Elle est calculee au
// build, a partir de git (lib/legal/dates-git.ts, appele par next.config.ts), et
// arrive ici par process.env.LEGAL_DATES. Sans git, la page garde la date fixe
// ecrite dans son fichier de contenu.
import { formatDateOnly } from "../datetime";

export type PageJuridique =
  | "mentions"
  | "cgu"
  | "cgv"
  | "rgpd"
  | "honoraires"
  | "intelligence-artificielle"
  | "mentions-acquisition";

type Langue = "fr" | "en" | "de";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const REGION: Record<Langue, string> = { fr: "fr-FR", en: "en-GB", de: "de-DE" };
const LIBELLE: Record<Langue, string> = { fr: "Mise à jour : ", en: "Updated: ", de: "Aktualisiert: " };

/** « 2026-12-30 » : « 30 décembre 2026 », « 30 December 2026 », « 30. Dezember 2026 ». */
export function dateEnLettres(iso: string, langue: Langue): string {
  const texte = formatDateOnly(`${iso}T12:00:00Z`, REGION[langue]);
  return langue === "fr" ? texte.replace(/^1 /, "1er ") : texte;
}

function datesDuBuild(): Partial<Record<PageJuridique, string>> {
  try {
    return JSON.parse(process.env.LEGAL_DATES || "{}") as Partial<Record<PageJuridique, string>>;
  } catch {
    return {};
  }
}

/** Phrase complete affichee en haut de la page. dateFixe : date du fichier de contenu, au format 2026-12-30. */
export function miseAJour(page: PageJuridique, langue: Langue, dateFixe: string): string {
  const duBuild = datesDuBuild()[page];
  return LIBELLE[langue] + dateEnLettres(duBuild && ISO.test(duBuild) ? duBuild : dateFixe, langue);
}
