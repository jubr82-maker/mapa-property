// Questionnaire d'estimation (17 dec. 2026) : logique pure, sans React ni
// navigateur, partagee par components/forms/EstimateQuestionnaire.tsx et
// testee sans navigateur (scripts/test-questionnaire-estimation.mts).
//  - parcours (liste des ecrans) selon le type de bien ;
//  - reponse suffisante pour chaque ecran ("Continuer" actif ou non) ;
//  - corps envoye a /api/estimate (aucun champ de l'ancien formulaire perdu).
//  - demande d'estimation sur mesure envoyee a /api/contact depuis le
//    resultat (17 dec. 2026), avec un recapitulatif ecrit par le code.

import { RULES } from "@/lib/validators/input";

// Decision du 17 dec. 2026 : trois types seulement. Le penthouse passe par
// l'ecran etage (FLOORS), le duplex par l'ecran type de logement (ATYPICALS),
// une villa est une maison.
export const PROPERTY_TYPES = ["appartement", "maison", "terrain"] as const;
export type QType = (typeof PROPERTY_TYPES)[number];

export const FLOORS = ["basement", "ground", "first", "middle", "high", "top", "penthouse"] as const;
export type Floor = (typeof FLOORS)[number];

export const ATYPICALS = ["standard", "studio", "duplex", "triplex", "loft"] as const;
export type Atypical = (typeof ATYPICALS)[number];

export const CONDITIONS = ["new", "excellent", "good", "fair", "to_renovate", "major_works"] as const;
export type Condition = (typeof CONDITIONS)[number];

// Classes officielles A+ a I (guichet.lu) ; « A++ » n'existe pas au Luxembourg.
export const ENERGIES = ["A+", "A", "B", "C", "D", "E", "F", "G", "H", "I"] as const;
export type Energy = (typeof ENERGIES)[number];

/** Postes de travaux : categories du moteur (lib/estimation/engine.ts, WorkCategory). */
export const WORK_GROUPS = [
  { key: "structure", level: "gros", items: ["toiture", "facade_isolation", "menuiseries", "pac", "chauffage", "photovoltaique"] },
  { key: "technical", level: "moyens", items: ["electricite", "cuisine", "salle_de_bain", "piscine"] },
  { key: "finishing", level: "petits", items: ["peinture", "sols_revetements", "amenagement_exterieur"] },
] as const;
export type WorkCategory = (typeof WORK_GROUPS)[number]["items"][number];
export const WORK_CATEGORIES: readonly WorkCategory[] = WORK_GROUPS.flatMap((g) => g.items);

/** Projet de vente (25 dec. 2026) : question a reponse fermee, sans effet sur le calcul. */
export const DELAIS_VENTE = ["3_mois", "annee", "plus_tard", "valeur_seule"] as const;
export type DelaiVente = (typeof DELAIS_VENTE)[number];

export type StepId =
  | "type"
  | "lieu"
  | "surface"
  | "maison"
  | "terrain"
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
  | "coordonnees"
  | "resultat";

export const ALL_STEPS: readonly StepId[] = [
  "type", "lieu", "surface", "maison", "terrain", "etage", "logement", "pieces", "annee", "etat",
  "travaux", "aprevoir", "energie", "exterieurs", "parkings", "achat", "vente", "coordonnees", "resultat",
];

export type YesNo = "" | "oui" | "non";

export interface QState {
  type: "" | QType;
  locality: string;
  commune: string;
  quartier: string;
  livingSurface: string;
  surfaceTotal: string;
  landSurface: string;
  basement: string;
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
  /** Rue et numero du bien (obligatoire, jamais garde dans le navigateur). */
  adresse: string;
  /** Accord facultatif pour une relance par e-mail. */
  relance: boolean;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  phoneCountry: string;
  message: string;
  contactConsent: boolean;
  rgpdConsent: boolean;
}

export const INITIAL_STATE: QState = {
  type: "",
  locality: "",
  commune: "",
  quartier: "",
  livingSurface: "",
  surfaceTotal: "",
  landSurface: "",
  basement: "0",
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
  balcony: "0",
  terrace: "0",
  garden: "0",
  parkingIn: "1",
  parkingOut: "0",
  cave: "0",
  prixAchat: "",
  anneeAchat: "",
  delaiVente: "",
  adresse: "",
  relance: false,
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  phoneCountry: "LU",
  message: "",
  contactConsent: false,
  rgpdConsent: false,
};

export const isFlat = (t: QState["type"]) => t === "appartement";
export const isHouse = (t: QState["type"]) => t === "maison";

/** Ecrans du parcours, dans l'ordre, selon le type de bien. */
export function stepsFor(type: QState["type"]): StepId[] {
  if (type === "terrain") return ["type", "lieu", "terrain", "achat", "vente", "coordonnees", "resultat"];
  const common: StepId[] = ["pieces", "annee", "etat", "travaux", "aprevoir", "energie", "exterieurs", "parkings", "achat", "vente", "coordonnees", "resultat"];
  if (isHouse(type)) return ["type", "lieu", "surface", "maison", ...common];
  if (isFlat(type)) return ["type", "lieu", "surface", "etage", "logement", ...common];
  return ["type", "lieu", "coordonnees", "resultat"];
}

/** Entier positif ou nul tape par le visiteur (chiffres seulement), sinon NaN. */
export function num(v: string): number {
  const s = String(v ?? "").trim();
  return /^\d+$/.test(s) ? Number(s) : NaN;
}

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

/** Reponse suffisante pour passer a l'ecran suivant. */
export function stepReady(id: StepId, s: QState, currentYear: number): boolean {
  switch (id) {
    case "type":
      return Boolean(s.type);
    case "lieu":
      return Boolean(s.locality && s.commune);
    case "surface":
      return inRange(s.livingSurface, 10, 100_000) && optional(s.surfaceTotal, 1, 1_000_000);
    case "maison":
      return inRange(s.landSurface, 1, 1_000_000) && optional(s.basement, 0, BASEMENT_MAX);
    case "terrain":
      return inRange(s.landSurface, 1, 1_000_000);
    case "etage":
      return Boolean(s.floorType);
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
      return optional(s.balcony, 0, 5000) && optional(s.terrace, 0, 5000) && (!isFlat(s.type) || optional(s.garden, 0, 100_000));
    case "parkings":
      return optional(s.parkingIn, 0, 20) && optional(s.parkingOut, 0, 20) && optional(s.cave, 0, CAVE_MAX);
    case "achat":
      return optional(s.prixAchat, 1, PRIX_ACHAT_MAX) && optional(s.anneeAchat, YEAR_MIN, currentYear);
    case "vente":
      return Boolean(s.delaiVente);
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
    country: "LU",
    type: s.type,
    locality: s.locality.trim() || undefined,
    commune: s.commune || undefined,
    quartier: s.quartier || undefined,
    // Toujours present : la route le refuse s'il manque.
    state: legacyStateOf(s.condition),
  };

  if (s.type === "terrain") {
    body.landSurface = optNum(s.landSurface);
  } else {
    body.livingSurface = optNum(s.livingSurface);
    body.surfaceTotal = optNum(s.surfaceTotal);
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

    body.balconyArea = optNum(s.balcony);
    body.terraceArea = optNum(s.terrace);
    body.caveArea = optNum(s.cave);
  }

  if (flat) {
    body.floorType = s.floorType || undefined;
    if (s.lift !== null) body.lift = s.lift;
    if (s.vefa !== null) body.vefa = s.vefa;
    body.atypicalType = s.atypicalType || undefined;
    body.gardenArea = optNum(s.garden);
    body.parkingIndoor = optNum(s.parkingIn);
    body.parkingOutdoor = optNum(s.parkingOut);
  }

  if (house) {
    body.landSurface = optNum(s.landSurface);
    body.basementFinishedSqm = optNum(s.basement);
    body.parkingInterior = optNum(s.parkingIn);
    body.parkingExterior = optNum(s.parkingOut);
  }

  const first = s.firstName.trim();
  const last = s.lastName.trim();
  Object.assign(body, {
    delaiVente: s.delaiVente || undefined,
    prixAchat: optNum(s.prixAchat),
    anneeAchat: optNum(s.anneeAchat),
    adresseBien: s.adresse.trim() || undefined,
    relanceAccord: s.relance || undefined,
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
export function stepForRefusal(kind: "country" | "commune" | "unrealistic" | "no_data" | "manual" | "error", type: QState["type"]): StepId {
  if (kind === "country" || kind === "commune" || kind === "no_data") return "lieu";
  if (kind === "unrealistic") return type === "terrain" ? "terrain" : "surface";
  // Avis de valeur sur visite : terrain de plus de 2 000 m2, ou travaux a
  // prevoir au-dela du garde-fou du moteur.
  if (kind === "manual") return type === "terrain" ? "terrain" : "aprevoir";
  return "coordonnees";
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
  if (!(DELAIS_VENTE as readonly string[]).includes(out.delaiVente as string)) out.delaiVente = "";
  return out as unknown as QState;
}

// ---- Demande d'estimation sur mesure depuis le resultat (17 dec. 2026) ----

/** Longueur maximale du message accepte par /api/contact (RULES.message). */
export const REQUEST_MESSAGE_MAX = RULES.message.max;

export interface RecapLine {
  label: string;
  value: string;
}

export interface EstimateRequestBody {
  name: string;
  email: string;
  phone?: string;
  subject: "estimation";
  message: string;
  lang: string;
  captchaToken?: string;
}

/** Etat du bouton du resultat : un seul envoi reussi par resultat. */
export type RequestStatus = "idle" | "sending" | "sent" | "error";

/** Envoi permis : jamais pendant un envoi ni apres un envoi reussi. */
export function canSendRequest(status: RequestStatus, captchaReady: boolean): boolean {
  return (status === "idle" || status === "error") && captchaReady;
}

/**
 * Corps envoye a /api/contact par le bouton du resultat. Coordonnees reprises
 * du questionnaire (rien a retaper) ; message ecrit par le code, sans IA :
 * titre, reponses en lignes courtes, resultat en ligne, mention d'origine.
 * Si le message depasse la limite de la route, le message libre du client
 * est raccourci, puis les dernieres reponses sont retirees (jamais le type,
 * le lieu, le resultat ni les coordonnees).
 */
export function buildEstimateRequest(args: {
  s: QState;
  title: string;
  answers: RecapLine[];
  note?: RecapLine;
  result: RecapLine;
  footer: string;
  locale: string;
  captchaToken: string | null;
}): EstimateRequestBody {
  const { s, locale } = args;
  // Francais : espace insecable devant les deux-points (typographie du site).
  const sep = locale === "fr" ? "\u00a0: " : ": ";
  const line = (r: RecapLine) => `${r.label}${sep}${r.value}`.replace(/\s*[\r\n]+\s*/g, " ").trim();
  const answers = args.answers.filter((r) => r.value.trim()).map(line);
  const head = [args.title, ""];
  const tail = ["", line(args.result), "", args.footer];
  let note = args.note && args.note.value.trim() ? line(args.note) : "";
  const compose = () => [...head, ...answers, ...(note ? [note] : []), ...tail].join("\n");
  let message = compose();
  if (message.length > REQUEST_MESSAGE_MAX && note) {
    const over = message.length - REQUEST_MESSAGE_MAX;
    note = note.length - over - 1 > 40 ? `${note.slice(0, note.length - over - 1)}…` : "";
    message = compose();
  }
  while (message.length > REQUEST_MESSAGE_MAX && answers.length > 2) {
    answers.pop();
    message = compose();
  }
  const phone = s.phone.trim();
  const body: EstimateRequestBody = {
    name: `${s.firstName.trim()} ${s.lastName.trim()}`.trim(),
    email: s.email.trim(),
    phone: phone || undefined,
    subject: "estimation",
    message,
    lang: locale,
    captchaToken: args.captchaToken ?? undefined,
  };
  if (!body.phone) delete body.phone;
  if (!body.captchaToken) delete body.captchaToken;
  return body;
}

/**
 * Serie 4 (26/12, decision de Julien) : coordonnees commencees ? La
 * fourchette de prix s'affiche sans coordonnees ; des qu'un champ est
 * rempli, les quatre doivent etre valides (meme regle que le serveur), et
 * l'avis de valeur detaille n'est envoye qu'avec elles.
 */
export function contactTypedIn(s: Pick<QState, "firstName" | "lastName" | "email" | "phone">): boolean {
  return Boolean(s.firstName.trim() || s.lastName.trim() || s.email.trim() || s.phone.trim());
}
