// Finitions (dec. 2026) : regles communes des espaces insecables dans les
// textes traduits. Utilise par scripts/insecables-messages.mjs et
// insecables-textes.mjs (correction), scripts/test-confort-visuel.mts
// (controle), et a l'affichage par les FAQ (textes figes en base,
// components/faq/FaqSection.tsx, components/seo/IntentSections.tsx). Espace normale U+0020
// remplacee par U+00A0 :
//  - entre un nombre (ou un parametre {n}, ou # d'un pluriel) et son unite :
//    %, €, k€, M€, EUR, CHF, USD, m², m2, m³, km, ha, ares, h (heure), min,
//    et les durees (ans, mois, jours, Jahre, Monate, years, months...) ;
//  - entre les groupes de milliers (« 1 600 000 ») ;
//  - dans une date : « 16 juillet 2026 », « 10. Dezember 2026 »,
//    « December 10, 2026 », « 1er janvier 2027 », et l'heure « 6 h 00 ».
const NB = "\u00a0";

// Textes figes, non corriges : intent_pages (FAQ recopiee mot pour mot dans
// la base par les SQL 24 et 36 deja executes, test-faq) et listing_model
// (modele d'annonce : texte genere, exporte vers les portails et compare
// mot pour mot par test-listing).
export const NAMESPACES_FIGES = ["intent_pages", "listing_model"];
const MOIS = "janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre|janv\\.|févr\\.|avr\\.|juil\\.|sept\\.|oct\\.|nov\\.|déc\\.|Januar|Jänner|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember|January|February|March|May|June|July|October|December";
const UNITES = "%|€|k€|M€|EUR\\b|euros?\\b|Euro\\b|CHF\\b|USD\\b|m²|m2\\b|m³|km\\b|ha\\b|ares?\\b|h\\b(?!-)|min\\b(?!-)|ans?\\b|mois\\b|jours?\\b|semaines?\\b|heures?\\b|minutes?\\b|Jahren?\\b|Jahre\\b|Monaten?\\b|Monate\\b|Tagen?\\b|Tage\\b|Wochen?\\b|Stunden?\\b|Minuten?\\b|years?\\b|months?\\b|days?\\b|weeks?\\b|hours?\\b|minutes?\\b";
const NOMBRE_FIN = "(?:\\d|\\}|#)";
// Lancement (dec. 2026) : « min- » et « h- » (classes min-w-0, h-5) et
// « 1 1 480px » (valeur CSS flex) ne sont ni des unites ni des milliers.

export const REGLES = [
  // nombre + unite
  { nom: "nombre et unite", re: new RegExp(`(${NOMBRE_FIN}) (?=(?:${UNITES}))`, "gu"), rempl: `$1${NB}` },
  // € avant le nombre (anglais : « € 1,600,000 »)
  { nom: "symbole € et nombre", re: /€ (?=[\d{])/gu, rempl: `€${NB}` },
  // milliers : « 1 600 000 », « 12 500 »
  { nom: "groupes de milliers", re: /(?<![\d.,])(\d{1,3}) (?=\d{3}(?!\d|px\b|rem\b))/gu, rempl: `$1${NB}`, repeter: true },
  // date : jour + mois (+ annee)
  { nom: "date (jour et mois)", re: new RegExp(`(\\b\\d{1,2}(?:er|\\.)?|\\{[a-z_]+\\}) (?=(?:${MOIS})(?![\\p{L}]))`, "gu"), rempl: `$1${NB}` },
  { nom: "date (mois et annee)", re: new RegExp(`((?:${MOIS})) (?=\\d{4}\\b)`, "gu"), rempl: `$1${NB}` },
  { nom: "date (mois et jour, anglais)", re: new RegExp(`\\b((?:January|February|March|April|May|June|July|August|September|October|November|December)) (?=\\d{1,2}\\b)`, "gu"), rempl: `$1${NB}` },
  { nom: "date (jour, annee, anglais)", re: /(\b\d{1,2},) (?=\d{4}\b)/gu, rempl: `$1${NB}` },
  // heure : « 6 h 00 » (l'espace avant « h » releve de l'unite h)
  { nom: "heure", re: /(\d[ \u00a0]h) (?=\d{2}\b)/gu, rempl: `$1${NB}` },
];

export function corrigerInsecables(texte) {
  let t = texte;
  for (const r of REGLES) {
    let avant;
    do {
      avant = t;
      t = t.replace(r.re, r.rempl);
    } while (r.repeter && t !== avant);
  }
  return t;
}

/** Endroits ou une espace normale reste a corriger (vide si tout est bon). */
export function fautesInsecables(texte) {
  const fautes = [];
  for (const r of REGLES) {
    const re = new RegExp(r.re.source, r.re.flags);
    for (const m of texte.matchAll(re)) {
      const i = m.index ?? 0;
      fautes.push(`${r.nom} : « ${texte.slice(Math.max(0, i - 15), i + m[0].length + 15)} »`);
    }
  }
  return fautes;
}
