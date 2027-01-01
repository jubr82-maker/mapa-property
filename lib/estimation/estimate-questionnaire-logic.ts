// Questionnaire d'estimation (17 dec. 2026) : logique pure, sans React ni
// navigateur, partagee par components/forms/EstimateQuestionnaire.tsx et
// testee sans navigateur (scripts/test-questionnaire-estimation.mts).
//  - parcours (liste des ecrans) selon le type de bien ;
//  - reponse suffisante pour chaque ecran ("Continuer" actif ou non) ;
//  - corps envoye a /api/estimate.
// 27 dec. 2026 (nuit) : plus aucune fourchette de prix affichee au visiteur.
// Le dernier ecran confirme la demande ; Julien etudie le bien et repond sous
// 24 h (48 h le week-end). Coordonnees obligatoires, telephone facultatif.
import { luxembourgIsoDate } from "@/lib/datetime";
import { memeTarif, parcoursDe, RAISONS, tarifVisite, visiteProposee, type Accord, type Tarif, type TarifsVisite } from "@/lib/estimation/tarifs-visite";

// Decision du 17 dec. 2026 : trois types seulement. Le penthouse passe par
// l'ecran etage (FLOORS), le duplex par l'ecran type de logement (ATYPICALS),
// une villa est une maison.
// 27 dec. 2026 : immeuble de rapport et commerce ou bureau ajoutes.
export const PROPERTY_TYPES = ["appartement", "maison", "terrain", "immeuble", "commerce"] as const;
export type QType = (typeof PROPERTY_TYPES)[number];
/** Cartes du questionnaire : l'immeuble de rapport se demande sur sa propre page (27 dec. 2026). */
export const TYPES_QUESTIONNAIRE = PROPERTY_TYPES.filter((p) => p !== "immeuble");

// Listes fermees ajoutees le 27 dec. 2026 (memes valeurs dans le navigateur,
// sur le serveur et dans l'avis de valeur).
export const HOUSE_KINDS = ["isolee", "jumelee", "en_bande"] as const;
export const BASEMENTS = ["aucun", "non_amenage", "amenage"] as const;
export const OUI_NON_NSP = ["oui", "non", "nsp"] as const;
export const OUTDOORS = ["balcon", "terrasse", "jardin"] as const;
export const PARKINGS = ["exterieur", "interieur", "garage"] as const;
/** Langue de la reponse : l'e-mail et l'avis de valeur suivent ce choix. */
export const REPLY_LANGS = ["fr", "en", "de", "lb"] as const;
export type ReplyLang = (typeof REPLY_LANGS)[number];
export type HouseKind = (typeof HOUSE_KINDS)[number];
export type BasementKind = (typeof BASEMENTS)[number];
export type OuiNonNsp = (typeof OUI_NON_NSP)[number];
/** Champ piege : invisible, vide chez une vraie personne. */
export const HONEYPOT = "societeFax";

export const FLOORS = ["basement", "ground", "first", "middle", "high", "top", "penthouse"] as const;
export type Floor = (typeof FLOORS)[number];

export const ATYPICALS = ["standard", "studio", "duplex", "triplex", "loft"] as const;
export type Atypical = (typeof ATYPICALS)[number];

export const CONDITIONS = ["new", "excellent", "good", "fair", "to_renovate", "major_works"] as const;
export type Condition = (typeof CONDITIONS)[number];
/** Etats proposes au visiteur (27 dec. 2026) ; « major_works » reste lu pour les anciennes demandes. */
export const CONDITIONS_PROPOSEES = ["new", "excellent", "good", "fair", "to_renovate"] as const satisfies readonly Condition[];

// Classes officielles A+ a I (guichet.lu) ; « A++ » n'existe pas au Luxembourg.
export const ENERGIES = ["A+", "A", "B", "C", "D", "E", "F", "G", "H", "I"] as const;
export type Energy = (typeof ENERGIES)[number];

/** Postes de travaux : categories du moteur (lib/estimation/engine.ts, WorkCategory), plus « sanitaires »
 *  (27 dec. 2026), garde pour l'avis de valeur et ignore par le moteur. */
export const WORK_GROUPS = [
  { key: "structure", level: "gros", items: ["toiture", "facade_isolation", "menuiseries", "pac", "chauffage", "photovoltaique"] },
  { key: "technical", level: "moyens", items: ["electricite", "sanitaires", "cuisine", "salle_de_bain", "piscine"] },
  { key: "finishing", level: "petits", items: ["peinture", "sols_revetements", "amenagement_exterieur"] },
] as const;
export type WorkCategory = (typeof WORK_GROUPS)[number]["items"][number];
export const WORK_CATEGORIES: readonly WorkCategory[] = WORK_GROUPS.flatMap((g) => g.items);

/**
 * « Pourquoi souhaitez-vous une estimation ? » (27 dec. 2026) : huit raisons,
 * qui separent le parcours VENTE du parcours CONVENANCE
 * (lib/estimation/tarifs-visite.ts). Le nom du champ (delaiVente) reste celui
 * de l'ancienne question « projet » ; « plus_tard » reste lu, plus propose.
 */
export const DELAIS_VENTE = [...RAISONS, "plus_tard"] as const;
export type DelaiVente = (typeof DELAIS_VENTE)[number];
export const DELAIS_PROPOSES = RAISONS;

export type StepId =
  | "type"
  | "lieu"
  | "surface"
  | "maison"
  | "terrain"
  | "soussol"
  | "parcelle"
  | "immeuble"
  | "loyers"
  | "etage"
  | "logement"
  | "pieces"
  | "annee"
  | "etat"
  | "travaux"
  | "aprevoir"
  | "energie"
  | "exterieurs"
  | "parkings"
  | "achat"
  | "vente"
  | "visite"
  | "coordonnees"
  | "resultat";

export const ALL_STEPS: readonly StepId[] = [
  "type", "lieu", "surface", "maison", "terrain", "soussol", "parcelle", "immeuble", "loyers", "etage", "logement", "pieces", "annee", "etat",
  "travaux", "aprevoir", "energie", "exterieurs", "parkings", "achat", "vente", "visite", "coordonnees", "resultat",
];

export type YesNo = "" | "oui" | "non";

export interface QState {
  type: "" | QType;
  locality: string;
  commune: string;
  quartier: string;
  livingSurface: string;
  surfaceTotal: string;
  /** Terrain en ares, une decimale permise (« 4,5 »). */
  landAres: string;
  houseKind: "" | HouseKind;
  levels: string;
  basementKind: "" | BasementKind;
  basement: string;
  constructible: "" | OuiNonNsp;
  viabilise: "" | OuiNonNsp;
  pap: "" | OuiNonNsp;
  units: string;
  shops: string;
  rents: string;
  occupancy: string;
  totalFloors: string;
  /** Choix faits, separes par une virgule ; « aucun » ; vide = pas encore repondu. */
  outdoorPick: string;
  parkingPick: string;
  garages: string;
  floorType: "" | Floor;
  lift: boolean | null;
  vefa: boolean | null;
  atypicalType: "" | Atypical;
  bedrooms: string;
  bathrooms: string;
  year: string;
  yearUnknown: boolean;
  condition: "" | Condition;
  worksDone: YesNo;
  works: Partial<Record<WorkCategory, { year: string; amount: string }>>;
  worksFuture: YesNo;
  futureCats: WorkCategory[];
  futureAmount: string;
  energy: "" | Energy | "unknown";
  balcony: string;
  terrace: string;
  garden: string;
  parkingIn: string;
  parkingOut: string;
  cave: string;
  /** Facultatif : prix et annee d'achat, enregistres sans etre utilises dans le calcul. */
  prixAchat: string;
  anneeAchat: string;
  delaiVente: "" | DelaiVente;
  /** Visite souhaitee : gratuite pour une vente, payante avec rapport ecrit sinon. */
  visite: YesNo;
  /** Tarif accepte et texte exact de la case ; il doit rester egal au tarif affiche. Jamais garde dans le navigateur. */
  tarifAccepte: Accord | null;
  /** Rue et numero du bien (obligatoire, jamais garde dans le navigateur). */
  adresse: string;
  /** Langue de la reponse ; vide : celle de la page. */
  replyLang: "" | ReplyLang;
  /** Deux accords facultatifs, separes, jamais coches d'avance. */
  optSixMois: boolean;
  optBarometre: boolean;
  /** Accord facultatif pour une relance par e-mail (27 dec. 2026) : sans lui, jamais de relance. */
  relanceAccord: boolean;
  /** Champ piege (robots) : toujours vide chez une vraie personne. */
  piege: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  phoneCountry: string;
  message: string;
  rgpdConsent: boolean;
}

export const INITIAL_STATE: QState = {
  type: "",
  locality: "",
  commune: "",
  quartier: "",
  livingSurface: "",
  surfaceTotal: "",
  landAres: "",
  houseKind: "",
  levels: "2",
  basementKind: "",
  basement: "",
  constructible: "",
  viabilise: "",
  pap: "",
  units: "",
  shops: "0",
  rents: "",
  occupancy: "",
  totalFloors: "",
  outdoorPick: "",
  parkingPick: "",
  garages: "1",
  floorType: "",
  lift: null,
  vefa: null,
  atypicalType: "",
  bedrooms: "2",
  bathrooms: "1",
  year: "",
  yearUnknown: false,
  condition: "",
  worksDone: "",
  works: {},
  worksFuture: "",
  futureCats: [],
  futureAmount: "",
  energy: "",
  balcony: "",
  terrace: "",
  garden: "",
  parkingIn: "1",
  parkingOut: "1",
  cave: "0",
  prixAchat: "",
  anneeAchat: "",
  delaiVente: "",
  visite: "",
  tarifAccepte: null,
  adresse: "",
  replyLang: "",
  optSixMois: false,
  optBarometre: false,
  relanceAccord: false,
  piege: "",
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  phoneCountry: "LU",
  message: "",
  rgpdConsent: false,
};

export const isFlat = (t: QState["type"]) => t === "appartement";
export const isHouse = (t: QState["type"]) => t === "maison";

/** Ecrans du parcours, dans l'ordre, selon le type de bien. « Connaitre la valeur » : aucun ecran de visite. */
export function stepsFor(type: QState["type"], raison: QState["delaiVente"] = ""): StepId[] {
  const fin: StepId[] = visiteProposee(raison, type) ? ["achat", "vente", "visite", "coordonnees", "resultat"] : ["achat", "vente", "coordonnees", "resultat"];
  if (type === "terrain") return ["type", "lieu", "terrain", "parcelle", ...fin];
  if (type === "immeuble") return ["type", "lieu", "immeuble", "loyers", "annee", ...fin];
  if (type === "commerce") return ["type", "lieu", "surface", "annee", "etat", "energie", ...fin];
  const common: StepId[] = ["pieces", "annee", "etat", "travaux", "aprevoir", "energie", "exterieurs", "parkings", ...fin];
  if (isHouse(type)) return ["type", "lieu", "surface", "maison", "terrain", "soussol", ...common];
  if (isFlat(type)) return ["type", "lieu", "surface", "etage", "logement", ...common];
  return ["type", "lieu", "coordonnees", "resultat"];
}

/** Entier positif ou nul tape par le visiteur (chiffres seulement), sinon NaN. */
export function num(v: string): number {
  const s = String(v ?? "").trim();
  return /^\d+$/.test(s) ? Number(s) : NaN;
}

/** Ares tapes par le visiteur, virgule ou point, deux decimales au plus ; sinon NaN. */
export function numAres(v: string): number {
  const s = String(v ?? "").trim().replace(",", ".");
  return /^\d{1,6}(\.\d{1,2})?$/.test(s) ? Number(s) : NaN;
}
export const ARES_MAX = 10_000;
export const RENTS_MAX = 100_000_000;

const listOf = (pick: string): string[] => pick.split(",").filter(Boolean);
/** Choix multiple avec « aucun » : « aucun » retire les autres, un autre choix retire « aucun ». */
export function togglePick(pick: string, key: string): string {
  if (key === "aucun") return pick === "aucun" ? "" : "aucun";
  const now = listOf(pick).filter((x) => x !== "aucun");
  return (now.includes(key) ? now.filter((x) => x !== key) : [...now, key]).join(",");
}
export const picked = (pick: string, key: string): boolean => listOf(pick).includes(key);

export const YEAR_MIN = 1800;
export const WORK_YEAR_MIN = 1900;
export const WORK_AMOUNT_MAX = 1_000_000;
export const FUTURE_AMOUNT_MAX = 2_000_000;
export const BASEMENT_MAX = 1000;
export const CAVE_MAX = 500;
export const PRIX_ACHAT_MAX = 50_000_000;

/** Mot de voie (FR, DE, EN, LU), ou mot qui se termine par une voie (« Wäistrooss »). */
const VOIE = /(?<!\p{L})(?:rue|route|chemin|impasse|all[ée]e|avenue|av\.|boulevard|bd|place|sentier|lieu[- ]dit|cit[ée]|mont[ée]e|quai|square|passage|ruelle|venelle|esplanade|promenade|rond[- ]point|carrefour|val|c[ôo]te|plateau|parc|domaine|street|road|lane|drive|stra(?:ss|ß)e|str\.|weg|gasse|platz|ring|strooss|gaass|wee|pad|\p{L}+(?:stra(?:ss|ß)e|str\.|weg|gasse|platz|strooss|gaass|wee))(?!\p{L})/iu;
/**
 * Voie luxembourgeoise ou allemande courte (« Op der Heed », « Um Bierg »,
 * « An der Uecht ») : seulement en tete d'adresse ou juste apres le numero,
 * sinon « Terrain an Mamer » passerait.
 */
const VOIE_COURTE = /^(?:\d{1,4}\s?[a-z]?\s*,?\s*)?(?:(?:um|op|am|iwwer|[ëe]nner)\s+(?:(?:der|dem|den|de)\s+|d['’]\s*)?|(?:an|in|im)\s+(?:(?:der|dem|den|de)\s+|d['’]\s*))\p{L}{3,}/iu;
/** Voie a la francaise : le nom vient APRES le mot (« rue 12 Luxembourg » refusee). */
const VOIE_NOM_APRES = /^(?:rue|route|chemin|impasse|all[ée]e|avenue|av\.|boulevard|bd|place|sentier|lieu[- ]dit|cit[ée]|mont[ée]e|quai|square|passage|ruelle|venelle|esplanade|promenade|rond[- ]point|carrefour|val|c[ôo]te|plateau|parc|domaine|wee|pad|ring)$/iu;
/** Nom colle au mot de voie, particules permises (« rue de l'Exemple », « Op der Heed »). */
const NOM_JUSTE_APRES = /^\s*(?:(?:de|du|des|la|le|les|der|dem|den|von|of|the)\s+|d['’]\s*|l['’]\s*)*\p{L}{3,}/iu;
/** Numero de rue : 1 a 4 chiffres, pas un code postal (« L-1234 »). */
const NUMERO = /(?<![\dLl]-?)(?<!\d)\d{1,4}(?!\d)(?:\s?(?:bis|ter|[a-z]))?(?!\p{L}{2})/u;

/**
 * Adresse exacte (D1 du 26 dec. 2026), meme regle dans le navigateur et sur
 * le serveur : un mot de voie (rue, route, Strooss, « Op der »...) suivi
 * d'un nom d'au moins trois lettres ET un numero de rue, 200 signes au plus.
 * « Centre », « Belair 2 » ou « L-1234 Centre » sont refuses. Un terrain sans
 * numero est accepte s'il nomme sa voie (« rue des Champs », « Um Bierg »).
 */
export const adresseValide = (v: string, terrain = false): boolean => {
  const x = String(v ?? "").replace(/\s+/g, " ").trim();
  if (x.length < 6 || x.length > 200) return false;
  const sansCodePostal = x.replace(/\bL\s?-?\s?\d{4}\b/gi, " ");
  const voie = VOIE_COURTE.test(sansCodePostal) || (() => {
    const m = VOIE.exec(sansCodePostal);
    if (!m) return false;
    // Un nom d'au moins trois lettres COLLE au mot de voie : juste apres
    // (« rue de l'Exemple ») ou, pour une voie a l'allemande ou a l'anglaise,
    // juste avant (« Luxemburger Strasse », « Main Street »).
    const apres = sansCodePostal.slice((m.index ?? 0) + m[0].length);
    const mot = m[0].length > 6 && !VOIE_NOM_APRES.test(m[0]) && !/^(?:street|road|lane|drive)$/iu.test(m[0]);
    const avant = sansCodePostal.slice(0, m.index ?? 0);
    // « Grand-Rue » : la voie porte son nom.
    if (/grand[- ]$/iu.test(avant) && /^rue$/iu.test(m[0])) return true;
    return mot || NOM_JUSTE_APRES.test(apres) || (!VOIE_NOM_APRES.test(m[0]) && /\p{L}{3,}\s*$/u.test(avant));
  })();
  if (!voie) return false;
  return terrain || NUMERO.test(sansCodePostal);
};

const inRange = (v: string, min: number, max: number) => {
  const n = num(v);
  return Number.isFinite(n) && n >= min && n <= max;
};
/** Champ facultatif : vide, ou nombre dans les bornes. */
const optional = (v: string, min: number, max: number) => String(v ?? "").trim() === "" || inRange(v, min, max);

/** Erreur d'un poste de travaux realise (annee obligatoire, montant facultatif). */
export function workIssue(entry: { year: string; amount: string } | undefined, currentYear: number): "year" | "amount" | null {
  if (!entry || !inRange(entry.year, WORK_YEAR_MIN, currentYear)) return "year";
  if (!optional(entry.amount, 0, WORK_AMOUNT_MAX)) return "amount";
  return null;
}

export const pickedWorks = (s: QState): WorkCategory[] => WORK_CATEGORIES.filter((c) => s.works[c]);

/** Tarif de la visite payante pour ces reponses ; null : sur devis, ou tarifs illisibles. */
export const tarifDeEtat = (s: QState, tarifs: TarifsVisite | null): Tarif | null => tarifVisite(s.type, num(s.livingSurface), tarifs);

/** Reponse suffisante pour passer a l'ecran suivant. Sans tarif lisible, la visite se demande sans montant a accepter. */
export function stepReady(id: StepId, s: QState, currentYear: number, tarifs: TarifsVisite | null = null): boolean {
  switch (id) {
    case "type":
      return Boolean(s.type);
    case "lieu":
      return Boolean(s.locality && s.commune);
    case "surface":
      return inRange(s.livingSurface, 10, 100_000) && optional(s.surfaceTotal, 1, 1_000_000);
    case "maison":
      return Boolean(s.houseKind) && inRange(s.levels, 1, 10);
    case "terrain":
      return numAres(s.landAres) > 0 && numAres(s.landAres) <= ARES_MAX;
    case "soussol":
      return Boolean(s.basementKind) && (s.basementKind !== "amenage" || inRange(s.basement, 1, BASEMENT_MAX));
    case "parcelle":
      return Boolean(s.constructible && s.viabilise && s.pap);
    case "immeuble":
      return inRange(s.units, 0, 1000) && inRange(s.shops, 0, 200) && num(s.units) + num(s.shops) > 0 && inRange(s.surfaceTotal, 10, 1_000_000);
    case "loyers":
      return optional(s.rents, 0, RENTS_MAX) && inRange(s.occupancy, 0, 100);
    case "etage":
      return Boolean(s.floorType) && inRange(s.totalFloors, 1, 40) && s.lift !== null;
    case "logement":
      return Boolean(s.atypicalType);
    case "pieces":
      return inRange(s.bedrooms, 0, 50) && inRange(s.bathrooms, 0, 20);
    case "annee":
      return s.yearUnknown || inRange(s.year, YEAR_MIN, currentYear + 5);
    case "etat":
      return Boolean(s.condition);
    case "travaux":
      if (s.worksDone === "non") return true;
      if (s.worksDone !== "oui") return false;
      return pickedWorks(s).length > 0 && pickedWorks(s).every((c) => workIssue(s.works[c], currentYear) === null);
    case "aprevoir":
      if (s.worksFuture === "non") return true;
      if (s.worksFuture !== "oui") return false;
      return s.futureCats.length > 0 && optional(s.futureAmount, 0, FUTURE_AMOUNT_MAX);
    case "energie":
      return Boolean(s.energy);
    case "exterieurs":
      if (!s.outdoorPick) return false;
      return (
        (!picked(s.outdoorPick, "balcon") || inRange(s.balcony, 1, 5000)) &&
        (!picked(s.outdoorPick, "terrasse") || inRange(s.terrace, 1, 5000)) &&
        (!picked(s.outdoorPick, "jardin") || inRange(s.garden, 1, 100_000))
      );
    case "parkings":
      if (!s.parkingPick) return false;
      return (
        (!picked(s.parkingPick, "exterieur") || inRange(s.parkingOut, 1, 20)) &&
        (!picked(s.parkingPick, "interieur") || inRange(s.parkingIn, 1, 20)) &&
        (!picked(s.parkingPick, "garage") || inRange(s.garages, 1, 20)) &&
        optional(s.cave, 0, CAVE_MAX)
      );
    case "achat":
      return optional(s.prixAchat, 1, PRIX_ACHAT_MAX) && optional(s.anneeAchat, YEAR_MIN, currentYear);
    case "vente":
      return Boolean(s.delaiVente);
    case "visite": {
      if (!visiteProposee(s.delaiVente, s.type)) return true;
      if (!s.visite) return false;
      if (s.visite === "non" || parcoursDe(s.delaiVente) !== "convenance") return true;
      // Visite payante : le montant accepte est celui affiche maintenant.
      const tarif = tarifDeEtat(s, tarifs);
      return !tarif || (!!s.tarifAccepte && memeTarif(s.tarifAccepte, tarif));
    }
    case "coordonnees":
    case "resultat":
      return true;
  }
}

/** Ampleur des travaux realises, deduite des postes ("Non" = aucun). */
export function worksLevelOf(s: QState): "gros" | "moyens" | "petits" | "aucun" | undefined {
  if (s.worksDone === "non") return "aucun";
  if (s.worksDone !== "oui") return undefined;
  const picked = new Set(pickedWorks(s));
  for (const g of WORK_GROUPS) if (g.items.some((c) => picked.has(c))) return g.level;
  return undefined;
}

/** Etat attendu par la route (champ obligatoire, calcul des maisons). */
export function legacyStateOf(c: QState["condition"]): "new" | "renovated" | "good" | "to_renovate" {
  if (c === "new") return "new";
  if (c === "excellent") return "renovated";
  if (c === "fair" || c === "to_renovate" || c === "major_works") return "to_renovate";
  return "good";
}

const optNum = (v: string): number | undefined => {
  const n = num(v);
  return Number.isFinite(n) ? n : undefined;
};

export interface PayloadContext {
  attribution: unknown;
  sessionId: string;
  locale: string;
  captchaToken: string | null;
  /** Campagne lue dans l'adresse de la page seulement (liens suivis) ; aucun cookie. */
  origine?: string;
}

/**
 * Corps envoye a /api/estimate. Chaque champ correspond a un champ lu par la
 * route ; un champ sans reponse n'est pas envoye (jamais de valeur par
 * defaut inventee : classe energetique inconnue = aucun champ energy).
 */
export function buildPayload(s: QState, ctx: PayloadContext): Record<string, unknown> {
  const flat = isFlat(s.type);
  const house = isHouse(s.type);
  const residential = flat || house;
  const body: Record<string, unknown> = {
    attribution: ctx.attribution ?? undefined,
    origine: ctx.origine || undefined,
    country: "LU",
    type: s.type,
    locality: s.locality.trim() || undefined,
    commune: s.commune || undefined,
    quartier: s.quartier || undefined,
    // Toujours present : la route le refuse s'il manque.
    state: legacyStateOf(s.condition),
  };

  const ares = numAres(s.landAres);
  // La route et le moteur comptent en m2 ; 1 are = 100 m2.
  const landSqm = Number.isFinite(ares) ? Math.round(ares * 100) : undefined;
  const built = s.type === "immeuble" || s.type === "commerce";
  if (s.type === "terrain") {
    Object.assign(body, { landSurface: landSqm, constructible: s.constructible || undefined, viabilise: s.viabilise || undefined, papApprouve: s.pap || undefined });
  } else if (s.type === "immeuble") {
    Object.assign(body, {
      livingSurface: optNum(s.surfaceTotal),
      surfaceTotal: optNum(s.surfaceTotal),
      unitsCount: optNum(s.units),
      shopsCount: optNum(s.shops),
      annualRent: optNum(s.rents),
      occupancyPct: optNum(s.occupancy),
    });
  } else {
    body.livingSurface = optNum(s.livingSurface);
    body.surfaceTotal = optNum(s.surfaceTotal);
  }
  if (built) {
    body.year = s.yearUnknown ? undefined : optNum(s.year);
    if (s.type === "commerce") {
      body.condition = s.condition || undefined;
      if (s.energy && s.energy !== "unknown") body.energy = s.energy;
    }
  }

  if (residential) {
    body.bedrooms = optNum(s.bedrooms);
    body.bathrooms = optNum(s.bathrooms);
    body.year = s.yearUnknown ? undefined : optNum(s.year);
    body.condition = s.condition || undefined;
    if (s.energy && s.energy !== "unknown") body.energy = s.energy;

    // Travaux realises : annee et montant par poste, et totaux derives
    // (colonnes plates des statistiques), comme l'ancien formulaire.
    const works = s.worksDone === "oui"
      ? pickedWorks(s).map((c) => ({ category: c, year: optNum(s.works[c]?.year ?? "") ?? 0, amount: optNum(s.works[c]?.amount ?? "") ?? 0 }))
      : [];
    body.worksLevel = worksLevelOf(s);
    if (works.length > 0) {
      body.works = works;
      body.worksDetails = works;
      body.worksYear = works.reduce((mx, w) => (w.year > mx ? w.year : mx), 0) || undefined;
      body.worksAmount = works.reduce((sum, w) => sum + w.amount, 0) || undefined;
      const pool = works.find((w) => w.category === "piscine");
      if (pool && pool.year > 0) body.poolYear = pool.year;
    }

    if (s.worksFuture === "oui" && s.futureCats.length > 0) {
      const amount = optNum(s.futureAmount);
      body.futureWorks = { categories: WORK_CATEGORIES.filter((c) => s.futureCats.includes(c)), ...(amount !== undefined ? { amount } : {}) };
    }

    body.balconyArea = picked(s.outdoorPick, "balcon") ? optNum(s.balcony) : 0;
    body.terraceArea = picked(s.outdoorPick, "terrasse") ? optNum(s.terrace) : 0;
    body.caveArea = optNum(s.cave);
  }
  const placesOut = picked(s.parkingPick, "exterieur") ? (optNum(s.parkingOut) ?? 0) : 0;
  const garages = picked(s.parkingPick, "garage") ? (optNum(s.garages) ?? 0) : 0;
  // Garage ferme : place interieure pour le moteur, compte a part pour l'avis.
  const placesIn = (picked(s.parkingPick, "interieur") ? (optNum(s.parkingIn) ?? 0) : 0) + garages;
  if (residential && garages > 0) body.closedGarages = garages;

  if (flat) {
    body.floorType = s.floorType || undefined;
    if (s.lift !== null) body.lift = s.lift;
    if (s.vefa !== null) body.vefa = s.vefa;
    body.atypicalType = s.atypicalType || undefined;
    body.totalFloors = optNum(s.totalFloors);
    body.gardenArea = picked(s.outdoorPick, "jardin") ? optNum(s.garden) : 0;
    body.parkingIndoor = placesIn;
    body.parkingOutdoor = placesOut;
  }

  if (house) {
    // Le jardin d'une maison fait partie du terrain, deja demande en ares.
    body.landSurface = landSqm;
    body.houseKind = s.houseKind || undefined;
    body.levels = optNum(s.levels);
    body.basementKind = s.basementKind || undefined;
    body.basementFinishedSqm = s.basementKind === "amenage" ? optNum(s.basement) : 0;
    body.parkingInterior = placesIn;
    body.parkingExterior = placesOut;
  }

  const first = s.firstName.trim();
  const last = s.lastName.trim();
  Object.assign(body, {
    delaiVente: s.delaiVente || undefined,
    visiteDemandee: s.visite === "oui" && visiteProposee(s.delaiVente, s.type),
    tarifAccepte: s.visite === "oui" && visiteProposee(s.delaiVente, s.type) && parcoursDe(s.delaiVente) === "convenance" ? (s.tarifAccepte ?? undefined) : undefined,
    prixAchat: optNum(s.prixAchat),
    anneeAchat: optNum(s.anneeAchat),
    adresseBien: s.adresse.trim() || undefined,
    replyLang: s.replyLang || (REPLY_LANGS as readonly string[]).find((l) => l === ctx.locale) || "fr",
    optSixMois: s.optSixMois || undefined,
    optBarometre: s.optBarometre || undefined,
    relanceAccord: s.relanceAccord || undefined,
    [HONEYPOT]: s.piege || undefined,
    contactFirstName: first || undefined,
    contactLastName: last || undefined,
    contactName: `${first} ${last}`.trim() || undefined,
    contactEmail: s.email.trim() || undefined,
    contactPhone: s.phone || undefined,
    contactPhoneCountry: s.phoneCountry || undefined,
    message: s.message.trim() || undefined,
    rgpdConsent: s.rgpdConsent,
    captchaToken: ctx.captchaToken ?? undefined,
    sessionId: ctx.sessionId || undefined,
    locale: ctx.locale,
  });

  // Aucun champ undefined dans le JSON (meme resultat que JSON.stringify).
  for (const k of Object.keys(body)) if (body[k] === undefined) delete body[k];
  return body;
}

/** Ecran a revoir apres un refus de la route. */
export function stepForRefusal(kind: "country" | "commune" | "error"): StepId {
  return kind === "error" ? "coordonnees" : "lieu";
}

/** Delai annonce, en heures : 48 si la demande arrive un samedi ou un dimanche (jour de Luxembourg), sinon 24. */
export function delaiReponseHeures(recu: Date): 24 | 48 {
  const jour = new Date(`${luxembourgIsoDate(recu)}T12:00:00Z`).getUTCDay();
  return jour === 6 || jour === 0 ? 48 : 24;
}

/** Lecture prudente d'un etat sauvegarde (sessionStorage) : champs connus seulement. */
export function restoreState(raw: unknown): QState {
  if (!raw || typeof raw !== "object") return INITIAL_STATE;
  const o = raw as Record<string, unknown>;
  const out = { ...INITIAL_STATE } as Record<string, unknown>;
  for (const [k, v] of Object.entries(INITIAL_STATE)) {
    const r = o[k];
    if (r === undefined) continue;
    if (typeof v === "string" && typeof r === "string") out[k] = r.slice(0, 5000);
    else if (typeof v === "boolean" && typeof r === "boolean") out[k] = r;
    else if (v === null && (r === null || typeof r === "boolean")) out[k] = r;
    else if (k === "futureCats" && Array.isArray(r)) out[k] = r.filter((c): c is WorkCategory => (WORK_CATEGORIES as readonly string[]).includes(c as string));
    else if (k === "works" && r && typeof r === "object" && !Array.isArray(r)) {
      const w: QState["works"] = {};
      for (const c of WORK_CATEGORIES) {
        const e = (r as Record<string, unknown>)[c] as { year?: unknown; amount?: unknown } | undefined;
        if (e && typeof e === "object") w[c] = { year: String(e.year ?? "").slice(0, 4), amount: String(e.amount ?? "").slice(0, 7) };
      }
      out[k] = w;
    }
  }
  // Anciennes valeurs (questionnaire a six types) : penthouse et duplex
  // deviennent appartement, villa devient maison ; toute autre valeur
  // inconnue renvoie a l'ecran du type.
  const LEGACY_TYPES: Record<string, QType> = { penthouse: "appartement", duplex: "appartement", villa: "maison" };
  if (typeof out.type === "string" && Object.hasOwn(LEGACY_TYPES, out.type)) out.type = LEGACY_TYPES[out.type];
  if (!(PROPERTY_TYPES as readonly string[]).includes(out.type as string)) out.type = "";
  // Listes fermees : une valeur inconnue du navigateur redevient « pas repondu ».
  const LISTES: Partial<Record<keyof QState, readonly string[]>> = {
    delaiVente: DELAIS_PROPOSES, visite: ["oui", "non"], houseKind: HOUSE_KINDS, basementKind: BASEMENTS, constructible: OUI_NON_NSP, viabilise: OUI_NON_NSP, pap: OUI_NON_NSP, replyLang: REPLY_LANGS, condition: CONDITIONS_PROPOSEES,
  };
  for (const [k, l] of Object.entries(LISTES)) if (!l.includes(out[k] as string)) out[k] = "";
  const propre = (v: unknown, l: readonly string[]) => (v === "aucun" ? "aucun" : listOf(String(v ?? "")).filter((x) => l.includes(x)).join(","));
  out.outdoorPick = propre(out.outdoorPick, OUTDOORS);
  out.parkingPick = propre(out.parkingPick, PARKINGS);
  return out as unknown as QState;
}
