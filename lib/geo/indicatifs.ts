// Indicatifs telephoniques internationaux (13 dec. 2026) : liste fermee,
// code ISO 3166-1 alpha-2 vers indicatif, pour TOUS les pays et
// territoires de lib/geo/pays.ts (CODES_PAYS) qui en ont un.
//
// Source : UIT-T, Recommandation E.164, « Liste des indicatifs de pays
// attribues » (annexe au Bulletin d'exploitation de l'UIT), complement de
// l'UIT pour les numeros du plan de numerotage nord-americain (+1 suivi de
// l'indicatif regional). Table etablie le 13/12/2026 SANS telechargement
// (regle du projet : aucune requete reseau automatique) : a comparer une
// fois avec la liste publiee sur itu.int si un indicatif est conteste.
//
// lib/countries.ts (65 pays) reste inchange : il sert ailleurs (pays des
// formulaires, longueurs minimales). Fichier sans import serveur : utilise
// par components/ui/PhoneInput.tsx.
import { CODES_PAYS, nomPays } from "@/lib/geo/pays";
import { phoneMinDigits } from "@/lib/countries";

export type Indicatif = {
  /** Indicatif international affiche et enregistre, ex. « +352 ». */
  indicatif: string;
  /**
   * Debuts du numero national propres a ce pays quand l'indicatif est
   * partage (ex. Kazakhstan : +7 6 et +7 7 ; Antigua-et-Barbuda : +1 268).
   * Servent seulement a reconnaitre le pays d'un ancien numero.
   */
  debuts?: readonly string[];
};

/** Code ISO vers indicatif (UIT-T E.164). */
export const INDICATIFS: Readonly<Record<string, Indicatif>> = {
  AD: { indicatif: "+376" },
  AE: { indicatif: "+971" },
  AF: { indicatif: "+93" },
  AG: { indicatif: "+1", debuts: ["268"] },
  AI: { indicatif: "+1", debuts: ["264"] },
  AL: { indicatif: "+355" },
  AM: { indicatif: "+374" },
  AO: { indicatif: "+244" },
  AR: { indicatif: "+54" },
  AS: { indicatif: "+1", debuts: ["684"] },
  AT: { indicatif: "+43" },
  AU: { indicatif: "+61" },
  AW: { indicatif: "+297" },
  AX: { indicatif: "+358", debuts: ["18"] },
  AZ: { indicatif: "+994" },
  BA: { indicatif: "+387" },
  BB: { indicatif: "+1", debuts: ["246"] },
  BD: { indicatif: "+880" },
  BE: { indicatif: "+32" },
  BF: { indicatif: "+226" },
  BG: { indicatif: "+359" },
  BH: { indicatif: "+973" },
  BI: { indicatif: "+257" },
  BJ: { indicatif: "+229" },
  BL: { indicatif: "+590" },
  BM: { indicatif: "+1", debuts: ["441"] },
  BN: { indicatif: "+673" },
  BO: { indicatif: "+591" },
  BQ: { indicatif: "+599", debuts: ["3", "4", "7"] },
  BR: { indicatif: "+55" },
  BS: { indicatif: "+1", debuts: ["242"] },
  BT: { indicatif: "+975" },
  BW: { indicatif: "+267" },
  BY: { indicatif: "+375" },
  BZ: { indicatif: "+501" },
  CA: { indicatif: "+1" },
  CC: { indicatif: "+61" },
  CD: { indicatif: "+243" },
  CF: { indicatif: "+236" },
  CG: { indicatif: "+242" },
  CH: { indicatif: "+41" },
  CI: { indicatif: "+225" },
  CK: { indicatif: "+682" },
  CL: { indicatif: "+56" },
  CM: { indicatif: "+237" },
  CN: { indicatif: "+86" },
  CO: { indicatif: "+57" },
  CR: { indicatif: "+506" },
  CU: { indicatif: "+53" },
  CV: { indicatif: "+238" },
  CW: { indicatif: "+599", debuts: ["9"] },
  CX: { indicatif: "+61" },
  CY: { indicatif: "+357" },
  CZ: { indicatif: "+420" },
  DE: { indicatif: "+49" },
  DJ: { indicatif: "+253" },
  DK: { indicatif: "+45" },
  DM: { indicatif: "+1", debuts: ["767"] },
  DO: { indicatif: "+1", debuts: ["809", "829", "849"] },
  DZ: { indicatif: "+213" },
  EC: { indicatif: "+593" },
  EE: { indicatif: "+372" },
  EG: { indicatif: "+20" },
  // Sahara occidental : reseau du Maroc (pas d'indicatif propre).
  EH: { indicatif: "+212" },
  ER: { indicatif: "+291" },
  ES: { indicatif: "+34" },
  ET: { indicatif: "+251" },
  FI: { indicatif: "+358" },
  FJ: { indicatif: "+679" },
  FK: { indicatif: "+500" },
  FM: { indicatif: "+691" },
  FO: { indicatif: "+298" },
  FR: { indicatif: "+33" },
  GA: { indicatif: "+241" },
  GB: { indicatif: "+44" },
  GD: { indicatif: "+1", debuts: ["473"] },
  GE: { indicatif: "+995" },
  GF: { indicatif: "+594" },
  GG: { indicatif: "+44" },
  GH: { indicatif: "+233" },
  GI: { indicatif: "+350" },
  GL: { indicatif: "+299" },
  GM: { indicatif: "+220" },
  GN: { indicatif: "+224" },
  GP: { indicatif: "+590" },
  GQ: { indicatif: "+240" },
  GR: { indicatif: "+30" },
  GT: { indicatif: "+502" },
  GU: { indicatif: "+1", debuts: ["671"] },
  GW: { indicatif: "+245" },
  GY: { indicatif: "+592" },
  HK: { indicatif: "+852" },
  HN: { indicatif: "+504" },
  HR: { indicatif: "+385" },
  HT: { indicatif: "+509" },
  HU: { indicatif: "+36" },
  ID: { indicatif: "+62" },
  IE: { indicatif: "+353" },
  IL: { indicatif: "+972" },
  IM: { indicatif: "+44" },
  IN: { indicatif: "+91" },
  // Diego Garcia (Territoire britannique de l'ocean Indien).
  IO: { indicatif: "+246" },
  IQ: { indicatif: "+964" },
  IR: { indicatif: "+98" },
  IS: { indicatif: "+354" },
  IT: { indicatif: "+39" },
  JE: { indicatif: "+44" },
  JM: { indicatif: "+1", debuts: ["876", "658"] },
  JO: { indicatif: "+962" },
  JP: { indicatif: "+81" },
  KE: { indicatif: "+254" },
  KG: { indicatif: "+996" },
  KH: { indicatif: "+855" },
  KI: { indicatif: "+686" },
  KM: { indicatif: "+269" },
  KN: { indicatif: "+1", debuts: ["869"] },
  KP: { indicatif: "+850" },
  KR: { indicatif: "+82" },
  KW: { indicatif: "+965" },
  KY: { indicatif: "+1", debuts: ["345"] },
  KZ: { indicatif: "+7", debuts: ["6", "7"] },
  LA: { indicatif: "+856" },
  LB: { indicatif: "+961" },
  LC: { indicatif: "+1", debuts: ["758"] },
  LI: { indicatif: "+423" },
  LK: { indicatif: "+94" },
  LR: { indicatif: "+231" },
  LS: { indicatif: "+266" },
  LT: { indicatif: "+370" },
  LU: { indicatif: "+352" },
  LV: { indicatif: "+371" },
  LY: { indicatif: "+218" },
  MA: { indicatif: "+212" },
  MC: { indicatif: "+377" },
  MD: { indicatif: "+373" },
  ME: { indicatif: "+382" },
  MF: { indicatif: "+590" },
  MG: { indicatif: "+261" },
  MH: { indicatif: "+692" },
  MK: { indicatif: "+389" },
  ML: { indicatif: "+223" },
  MM: { indicatif: "+95" },
  MN: { indicatif: "+976" },
  MO: { indicatif: "+853" },
  MP: { indicatif: "+1", debuts: ["670"] },
  MQ: { indicatif: "+596" },
  MR: { indicatif: "+222" },
  MS: { indicatif: "+1", debuts: ["664"] },
  MT: { indicatif: "+356" },
  MU: { indicatif: "+230" },
  MV: { indicatif: "+960" },
  MW: { indicatif: "+265" },
  MX: { indicatif: "+52" },
  MY: { indicatif: "+60" },
  MZ: { indicatif: "+258" },
  NA: { indicatif: "+264" },
  NC: { indicatif: "+687" },
  NE: { indicatif: "+227" },
  NF: { indicatif: "+672" },
  NG: { indicatif: "+234" },
  NI: { indicatif: "+505" },
  NL: { indicatif: "+31" },
  NO: { indicatif: "+47" },
  NP: { indicatif: "+977" },
  NR: { indicatif: "+674" },
  NU: { indicatif: "+683" },
  NZ: { indicatif: "+64" },
  PN: { indicatif: "+64" },
  OM: { indicatif: "+968" },
  PA: { indicatif: "+507" },
  PE: { indicatif: "+51" },
  PF: { indicatif: "+689" },
  PG: { indicatif: "+675" },
  PH: { indicatif: "+63" },
  PK: { indicatif: "+92" },
  PL: { indicatif: "+48" },
  PM: { indicatif: "+508" },
  PR: { indicatif: "+1", debuts: ["787", "939"] },
  PS: { indicatif: "+970" },
  PT: { indicatif: "+351" },
  PW: { indicatif: "+680" },
  PY: { indicatif: "+595" },
  QA: { indicatif: "+974" },
  RE: { indicatif: "+262" },
  RO: { indicatif: "+40" },
  RS: { indicatif: "+381" },
  RU: { indicatif: "+7" },
  RW: { indicatif: "+250" },
  SA: { indicatif: "+966" },
  SB: { indicatif: "+677" },
  SC: { indicatif: "+248" },
  SD: { indicatif: "+249" },
  SE: { indicatif: "+46" },
  SG: { indicatif: "+65" },
  SH: { indicatif: "+290" },
  SI: { indicatif: "+386" },
  SJ: { indicatif: "+47" },
  SK: { indicatif: "+421" },
  SL: { indicatif: "+232" },
  SM: { indicatif: "+378" },
  SN: { indicatif: "+221" },
  SO: { indicatif: "+252" },
  SR: { indicatif: "+597" },
  SS: { indicatif: "+211" },
  ST: { indicatif: "+239" },
  SV: { indicatif: "+503" },
  SX: { indicatif: "+1", debuts: ["721"] },
  SY: { indicatif: "+963" },
  SZ: { indicatif: "+268" },
  TC: { indicatif: "+1", debuts: ["649"] },
  TD: { indicatif: "+235" },
  TG: { indicatif: "+228" },
  TH: { indicatif: "+66" },
  TJ: { indicatif: "+992" },
  TK: { indicatif: "+690" },
  TL: { indicatif: "+670" },
  TM: { indicatif: "+993" },
  TN: { indicatif: "+216" },
  TO: { indicatif: "+676" },
  TR: { indicatif: "+90" },
  TT: { indicatif: "+1", debuts: ["868"] },
  TV: { indicatif: "+688" },
  TW: { indicatif: "+886" },
  TZ: { indicatif: "+255" },
  UA: { indicatif: "+380" },
  UG: { indicatif: "+256" },
  US: { indicatif: "+1" },
  UY: { indicatif: "+598" },
  UZ: { indicatif: "+998" },
  // Vatican : +379, attribue par l'UIT (et deja dans lib/countries.ts) ;
  // en pratique les lignes passent par +39 06 698 (Italie).
  VA: { indicatif: "+379" },
  VC: { indicatif: "+1", debuts: ["784"] },
  VE: { indicatif: "+58" },
  VG: { indicatif: "+1", debuts: ["284"] },
  VI: { indicatif: "+1", debuts: ["340"] },
  VN: { indicatif: "+84" },
  VU: { indicatif: "+678" },
  WF: { indicatif: "+681" },
  WS: { indicatif: "+685" },
  XK: { indicatif: "+383" },
  YE: { indicatif: "+967" },
  YT: { indicatif: "+262", debuts: ["269", "639"] },
  ZA: { indicatif: "+27" },
  ZM: { indicatif: "+260" },
  ZW: { indicatif: "+263" },
};

/**
 * Territoires de lib/geo/pays.ts SANS indicatif dans la liste de l'UIT
 * (aucune population permanente, ou joignables seulement par satellite) :
 *   AQ Antarctique, BV ile Bouvet, GS Georgie du Sud-et-iles Sandwich du Sud,
 *   HM iles Heard-et-MacDonald, TF Terres australes francaises,
 *   UM iles mineures eloignees des Etats-Unis.
 * Ils ne sont pas proposes dans le champ telephone.
 */
export const SANS_INDICATIF: readonly string[] = ["AQ", "BV", "GS", "HM", "TF", "UM"];

/**
 * Pays principal d'un indicatif partage : celui que prend un ancien numero
 * enregistre sans pays (+1 Etats-Unis, +7 Russie, +44 Royaume-Uni...).
 */
export const PAYS_PRINCIPAL: Readonly<Record<string, string>> = {
  "+1": "US",
  "+7": "RU",
  "+44": "GB",
  "+47": "NO",
  "+61": "AU",
  "+64": "NZ",
  "+212": "MA",
  "+262": "RE",
  "+358": "FI",
  "+590": "GP",
  "+599": "CW",
};

/** Ordre de tete : Luxembourg, puis les pays voisins. */
export const PAYS_EN_TETE: readonly string[] = ["LU", "FR", "BE", "DE"];

/** Drapeau d'un code ISO (symboles regionaux Unicode). */
export function drapeau(code: string): string {
  return /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : "";
}

export type PaysIndicatif = { code: string; nom: string; indicatif: string; drapeau: string };

/**
 * Pays du champ telephone, dans la langue de l'ecran : Luxembourg, France,
 * Belgique, Allemagne, puis tous les autres par ordre alphabetique.
 */
export function paysIndicatifs(langue: "fr" | "en" | "de" = "fr"): PaysIndicatif[] {
  const tous = Object.keys(INDICATIFS).map((code) => ({ code, nom: nomPays(code, langue), indicatif: INDICATIFS[code].indicatif, drapeau: drapeau(code) }));
  const tete = PAYS_EN_TETE.map((c) => tous.find((p) => p.code === c)).filter((p): p is PaysIndicatif => !!p);
  const reste = tous.filter((p) => !PAYS_EN_TETE.includes(p.code)).sort((a, b) => a.nom.localeCompare(b.nom, langue));
  return [...tete, ...reste];
}

const simple = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9+]+/g, " ").trim();

/** Recherche dans la liste, par nom (sans accents) ou par indicatif (« 352 », « +44 »). */
export function filtrerPays(liste: readonly PaysIndicatif[], recherche: string): PaysIndicatif[] {
  const q = simple(recherche);
  if (!q) return [...liste];
  const chiffres = q.replace(/[^0-9]/g, "");
  if (chiffres && /^[+0-9 ]+$/.test(q)) return liste.filter((p) => p.indicatif.slice(1).startsWith(chiffres));
  return liste.filter((p) => simple(p.nom).split(" ").some((m) => m.startsWith(q)) || simple(p.nom).startsWith(q) || p.code.toLowerCase() === q);
}

/**
 * Decoupe un numero enregistre (« +352 621 000 000 », « +16135550101 »,
 * « 00352... ») en pays et numero national. Regles :
 *   - l'indicatif le plus long qui correspond l'emporte (+352 avant +35) ;
 *   - indicatif partage : le pays enregistre avec le numero s'il convient,
 *     sinon le pays dont le debut du numero national est propre (+7 7..
 *     Kazakhstan), sinon le pays principal (+1 Etats-Unis, +7 Russie...).
 * Numero sans « + » ou indicatif inconnu : pays par defaut, numero tel quel.
 */
export function decouperNumero(v: string | null | undefined, paysEnregistre?: string | null, parDefaut = "LU"): { code: string; national: string } {
  const brut = String(v ?? "").trim();
  if (!brut) return { code: paysEnregistre && INDICATIFS[paysEnregistre] ? paysEnregistre : parDefaut, national: "" };
  const compact = brut.replace(/[\s.()/-]/g, "").replace(/^00/, "+");
  if (!/^\+\d+$/.test(compact)) return { code: parDefaut, national: brut };
  const indicatifs = [...new Set(Object.values(INDICATIFS).map((i) => i.indicatif))].sort((a, b) => b.length - a.length);
  const ind = indicatifs.find((i) => compact.startsWith(i));
  if (!ind) return { code: parDefaut, national: brut };
  const reste = compact.slice(ind.length);
  const candidats = Object.keys(INDICATIFS).filter((c) => INDICATIFS[c].indicatif === ind);
  let code: string;
  if (paysEnregistre && candidats.includes(paysEnregistre)) code = paysEnregistre;
  else {
    // Debut propre le plus long, sinon pays principal, sinon le seul pays.
    const propre = candidats
      .flatMap((c) => (INDICATIFS[c].debuts ?? []).filter((d) => reste.startsWith(d)).map((d) => ({ c, n: d.length })))
      .sort((a, b) => b.n - a.n)[0];
    code = propre?.c ?? PAYS_PRINCIPAL[ind] ?? candidats[0];
  }
  // Partie nationale telle que saisie (espaces gardes) apres l'indicatif.
  const apres = brut.replace(/^00/, "+");
  const i = apres.replace(/\s/g, "").startsWith(ind) ? positionApres(apres, ind) : -1;
  return { code, national: i >= 0 ? apres.slice(i).trim() : reste };
}

/** Position, dans le texte saisi, juste apres les chiffres de l'indicatif. */
function positionApres(texte: string, ind: string): number {
  let vus = 0;
  for (let i = 0; i < texte.length; i++) {
    if (/[+\d]/.test(texte[i])) vus++;
    if (vus === ind.length) return i + 1;
  }
  return -1;
}

/**
 * Numero combine au format enregistre : « +352 621 000 000 ». Vide si aucun
 * chiffre. Une saisie qui commence par « + » ou « 00 » est deja un numero
 * complet (F10, 28 dec. 2026) : l'indicatif choisi n'est pas ajoute devant.
 */
export function combinerNumero(code: string, national: string): string {
  const saisi = national.trim();
  if (!/\d/.test(saisi)) return "";
  if (/^(\+|00)/.test(saisi)) return saisi.replace(/^00/, "+");
  return `${INDICATIFS[code]?.indicatif ?? INDICATIFS.LU.indicatif} ${saisi}`;
}

/**
 * Controle leger cote serveur (formulaires publics) : indicatif connu et
 * assez de chiffres apres (memes longueurs minimales qu'avant, 6 par defaut).
 */
export function numeroPlausible(combine: string): boolean {
  const s = String(combine ?? "").trim();
  if (!s.startsWith("+")) return false;
  const d = decouperNumero(s, null, "");
  if (!d.code) return false;
  return d.national.replace(/\D/g, "").length >= phoneMinDigits(d.code);
}

/** Codes de lib/geo/pays.ts, pour les tests : chacun a un indicatif ou est liste sans. */
export const TOUS_LES_CODES: readonly string[] = CODES_PAYS;
