// Typographie francaise a l'affichage (27 dec. 2026), en un seul endroit.
// Une espace ordinaire devient insecable :
//  - avant « : », « ; », « ! », « ? » et « » » ; apres « « » ;
//  - entre un nombre et son unite, « % » ou « € » (regles deja en place,
//    lib/format/insecables-regles.mjs).
// La regle REMPLACE une espace qui existe, elle n'en ajoute jamais : une
// adresse (https://...), une heure (18:00), l'anglais et l'allemand, qui
// n'ecrivent pas d'espace avant ces signes, ne changent pas. Les balises,
// donc leurs attributs, ne sont jamais touchees.
// Utilisee par : i18n/request.ts (toutes les traductions francaises),
// components/ui/NomPropre.tsx (textes affiches, base comprise), l'article de
// blog, la description d'un bien et les pages legales.
import { corrigerInsecables } from "@/lib/format/insecables-regles.mjs";

const NB = "\u00a0";
/** Une balise entiere, attributs compris, ou un bloc de style ou de programme. */
const BALISES = /(<(?:style|script)\b[\s\S]*?<\/(?:style|script)>|<!--[\s\S]*?-->|<\/?[a-z][^>]*>)/gi;

const texteSeul = (t: string): string =>
  corrigerInsecables(t)
    .replace(/(\S) +(?=[:;!?»])/g, `$1${NB}`)
    .replace(/« +/g, `«${NB}`);

export function typographie(texte: string): string {
  if (!texte.includes("<")) return texteSeul(texte);
  return texte
    .split(BALISES)
    .map((morceau, i) => (i % 2 ? morceau : texteSeul(morceau)))
    .join("");
}

/**
 * Textes jamais repris : l'admin, les documents et les e-mails (hors du site
 * public), et le modele d'annonce, exporte mot pour mot vers les portails.
 */
const HORS_SITE = /^(?:admin_|listing_model$|value_opinion$|backup_report$|vendeur_relances$)/;

function parcourir(v: unknown): unknown {
  if (typeof v === "string") return typographie(v);
  if (Array.isArray(v)) return v.map(parcourir);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, parcourir(x)]));
  return v;
}

/** Fichier de traductions francais, pret a etre affiche. */
export function typographieMessages<T extends Record<string, unknown>>(messages: T): T {
  return Object.fromEntries(Object.entries(messages).map(([ns, v]) => [ns, HORS_SITE.test(ns) ? v : parcourir(v)])) as T;
}
