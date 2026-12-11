// Contact complet (dec. 2026) : liste fermee de TOUS les pays (codes ISO
// 3166-1 alpha-2), pour les nationalites, le pays de naissance, le pays de
// delivrance d'une piece, le pays de la banque et le pays d'une adresse.
// lib/countries.ts (65 pays, indicatifs telephoniques) ne suffit pas : une
// nationalite peut etre celle de n'importe quel pays.
// Noms traduits par le navigateur ou Node (Intl.DisplayNames) : aucun texte
// en dur, aucune donnee a telecharger. Fichier sans import serveur.

export const CODES_PAYS = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ " +
  "CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR " +
  "GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP " +
  "KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT " +
  "MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW " +
  "SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG " +
  "UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW"
).split(" ");

const CODES = new Set(CODES_PAYS);
export const estCodePays = (v: unknown): v is string => typeof v === "string" && CODES.has(v);

const noms = new Map<string, Intl.DisplayNames>();
function afficheur(langue: string): Intl.DisplayNames {
  let d = noms.get(langue);
  if (!d) {
    d = new Intl.DisplayNames([langue], { type: "region", fallback: "code" });
    noms.set(langue, d);
  }
  return d;
}

/** Nom du pays dans la langue demandee ; code inconnu : le code. */
export function nomPays(code: string, langue: "fr" | "en" | "de" = "fr"): string {
  try {
    return afficheur(langue).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Pays tries par nom dans la langue, Luxembourg en tete. */
export function paysTries(langue: "fr" | "en" | "de" = "fr"): { code: string; nom: string }[] {
  const l = CODES_PAYS.map((code) => ({ code, nom: nomPays(code, langue) })).sort((a, b) => a.nom.localeCompare(b.nom, langue));
  const lu = l.findIndex((p) => p.code === "LU");
  return lu > 0 ? [l[lu], ...l.slice(0, lu), ...l.slice(lu + 1)] : l;
}

const simple = (s: string) =>
  s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]+/g, " ").trim();

// Noms ecrits autrement dans les listes officielles (ONU en anglais).
const AUTRES_NOMS: Record<string, string> = {
  "DEMOCRATIC PEOPLE S REPUBLIC OF KOREA": "KP",
  "REPUBLIC OF KOREA": "KR",
  "IRAN ISLAMIC REPUBLIC OF": "IR",
  "IRAN": "IR",
  "SYRIAN ARAB REPUBLIC": "SY",
  "RUSSIAN FEDERATION": "RU",
  "LAO PEOPLE S DEMOCRATIC REPUBLIC": "LA",
  "VIET NAM": "VN",
  "UNITED REPUBLIC OF TANZANIA": "TZ",
  "BOLIVIA PLURINATIONAL STATE OF": "BO",
  "VENEZUELA BOLIVARIAN REPUBLIC OF": "VE",
  "REPUBLIC OF MOLDOVA": "MD",
  "UNITED KINGDOM OF GREAT BRITAIN AND NORTHERN IRELAND": "GB",
  "UNITED STATES OF AMERICA": "US",
  "DEMOCRATIC REPUBLIC OF THE CONGO": "CD",
  "CONGO": "CG",
  "STATE OF PALESTINE": "PS",
  "TURKIYE": "TR",
  "TURKEY": "TR",
  "CZECH REPUBLIC": "CZ",
  "BURMA": "MM",
  "IVORY COAST": "CI",
  "COTE D IVOIRE": "CI",
  "NORTH MACEDONIA": "MK",
  "SWAZILAND": "SZ",
};

let index: Map<string, string> | null = null;

/**
 * Code ISO d'un pays ecrit en toutes lettres (anglais, francais ou
 * allemand) ou deja en code. Inconnu : null. Sert a comparer les
 * nationalites des listes de sanctions (l'ONU ecrit « Iraq », l'UE « IQ »).
 */
export function codePaysDepuisNom(v: string | null | undefined): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (/^[A-Za-z]{2}$/.test(s) && CODES.has(s.toUpperCase())) return s.toUpperCase();
  if (!index) {
    index = new Map(Object.entries(AUTRES_NOMS));
    for (const code of CODES_PAYS) for (const l of ["en", "fr", "de"] as const) index.set(simple(nomPays(code, l)), code);
  }
  return index.get(simple(s)) ?? null;
}
