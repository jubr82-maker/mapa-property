// Avis de valeur prepare ligne par ligne (27 dec. 2026). Module pur, partage
// par la reception de la demande, l'ecran de l'admin (recalcul immediat), le
// PDF et les controles. Aucune IA, aucune decision automatique.
//
//   valeur = prix de reference x (1 + ajustement de la commune)
//            x surface x (1 + somme des ponderations) + annexes en euros
//
// Ponderations par defaut : celles que le moteur existant connait deja
// (etage, etat, energie, type de logement, taille) sont reprises de ses
// coefficients ; toutes les autres partent a 0 % et se reglent a la main
// (Pilotage > Reglages des prix).
import { delaiReponseHeures, HOUSE_KINDS, type QType } from "@/components/forms/estimate-questionnaire-logic";
import { ATYPICAL_COEF_C7, CPE_COEF_C7, FLOOR_COEF_C7, STATE_COEF_C7, surfaceClassCoef, vdlQuartierIndex, weightedOutdoorSqm } from "@/lib/estimation/engine";
import { ANNEXE_CAVE_EUR, ANNEXE_PLACE_EXTERIEURE_EUR, ANNEXE_PLACE_INTERIEURE_EUR } from "@/lib/data/observatoire-appartements-affines";
import { INDICE_PRIX } from "@/lib/data/indice-prix";
import { roundDisplayPrice } from "@/lib/estimation/display-price";
import { reperePrix, type NaturePrix, type NoteRepere, type PrixImporte } from "@/lib/estimation/prix-reference";

// ---------------------------------------------------------------------------
// Criteres et options (vocabulaire fige)
// ---------------------------------------------------------------------------
const pct = (coef: number) => Math.round((coef - 1) * 100);
const depuis = (t: Record<string, number>, cles: readonly string[]) => Object.fromEntries(cles.map((k) => [k, pct(t[k] ?? 1)]));
const zeros = (cles: readonly string[]) => Object.fromEntries(cles.map((k) => [k, 0]));

export const RENOVATIONS = ["toiture", "facade_isolation", "menuiseries", "chauffage", "electricite", "sanitaires", "cuisine", "salle_de_bain"] as const;
const AGES = ["recent", "moyen", "ancien"] as const;

/** Ponderation par defaut, en %, de chaque option de chaque critere. */
export const CRITERES: Readonly<Record<string, Readonly<Record<string, number>>>> = {
  taille: zeros(["moins_50", "50_80", "80_120", "plus_120"]),
  etage: depuis(FLOOR_COEF_C7, ["basement", "ground", "first", "middle", "high", "top", "penthouse"]),
  ascenseur: zeros(["oui", "non"]),
  logement: depuis(ATYPICAL_COEF_C7, ["standard", "studio", "duplex", "triplex", "loft"]),
  etat: depuis(STATE_COEF_C7, ["new", "excellent", "good", "fair", "to_renovate", "major_works"]),
  energie: { ...depuis(CPE_COEF_C7, ["A+", "A", "B", "C", "D", "E", "F", "G", "H", "I"]), inconnue: 0 },
  epoque: zeros(["avant_1950", "1950_1979", "1980_1999", "2000_2014", "2015_plus", "inconnue"]),
  chambres: zeros(["0", "1", "2", "3", "4_plus"]),
  salles_de_bain: zeros(["1", "2_plus"]),
  maison: zeros(HOUSE_KINDS),
  niveaux: zeros(["1", "2", "3_plus"]),
  sous_sol: zeros(["aucun", "non_amenage", "amenage"]),
  terrain_maison: zeros(["moins_3", "3_6", "6_10", "plus_10"]),
  exterieur: zeros(["aucun", "present"]),
  stationnement: zeros(["aucun", "exterieur", "interieur", "garage"]),
  constructible: zeros(["oui", "non", "nsp"]),
  viabilise: zeros(["oui", "non", "nsp"]),
  pap: zeros(["oui", "non", "nsp"]),
  occupation: zeros(["pleine", "partielle", "faible"]),
  commerces: zeros(["aucun", "present"]),
  travaux_prevus: zeros(["oui", "non"]),
  ...Object.fromEntries(RENOVATIONS.map((r) => [`renov_${r}`, zeros(AGES)])),
};

/** Valeurs en euros reglables des annexes d'un appartement. */
export const MONTANTS: Readonly<Record<string, number>> = {
  place_interieure: ANNEXE_PLACE_INTERIEURE_EUR,
  place_exterieure: ANNEXE_PLACE_EXTERIEURE_EUR,
  cave: ANNEXE_CAVE_EUR,
  jardin_m2: 800,
  jardin_plafond: 50_000,
};
export const DIVERS = { fourchette: 5, seuil_coherence: 20 } as const;

export interface ReglagesPrix {
  /** Ajustement de la commune en %, cle = nom officiel. */
  communes: Record<string, number>;
  /** « critere.option » -> %. */
  ponderations: Record<string, number>;
  montants: Record<string, number>;
  divers: Record<string, number>;
  /** Propositions d'apprentissage deja refusees : « critere.option » -> % refuse. */
  refus: Record<string, number>;
}
export const REGLAGES_VIDES: ReglagesPrix = { communes: {}, ponderations: {}, montants: {}, divers: {}, refus: {} };

export const clePonderation = (critere: string, option: string) => `${critere}.${option}`;
export const estClePonderation = (cle: string): boolean => {
  const i = cle.indexOf(".");
  return i > 0 && Object.hasOwn(CRITERES, cle.slice(0, i)) && Object.hasOwn(CRITERES[cle.slice(0, i)], cle.slice(i + 1));
};
export const ponderationParDefaut = (critere: string, option: string, r: ReglagesPrix): number =>
  r.ponderations[clePonderation(critere, option)] ?? CRITERES[critere]?.[option] ?? 0;

// ---------------------------------------------------------------------------
// Avis
// ---------------------------------------------------------------------------
export interface LigneAvis {
  critere: string;
  option: string;
  /** Ponderation retenue, en %. */
  pct: number;
  /** Ponderation par defaut le jour ou l'avis a ete prepare (apprentissage). */
  defaut: number;
}
export interface MontantAvis {
  cle: string;
  /** Quantite (places, m2) pour l'affichage. */
  quantite: number;
  /** Surface ponderee x prix au m2 ajuste, si le montant suit le prix. */
  m2?: number;
  montant: number;
  /** Montant change a la main : ne suit plus le prix au m2. */
  manuel?: boolean;
}
export interface Avis {
  version: 1;
  type: QType;
  commune: string;
  quartier: string | null;
  prix: number;
  prixSource: { nature: NaturePrix; genre: string; lieu: string; periode: string; source: string; affiche: number };
  notes: NoteRepere[];
  /** Ajustement de la commune, en %. */
  ajustement: number;
  surface: number;
  lignes: LigneAvis[];
  montants: MontantAvis[];
  fourchettePct: number;
}
export interface ResultatAvis {
  prixAjuste: number;
  base: number;
  totalPct: number;
  apresPonderations: number;
  annexes: number;
  /** Valeur arrondie aux 5 000 euros, bornes de la fourchette arrondies de meme. */
  valeur: number;
  bas: number;
  haut: number;
}

const nombre = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const texte = (v: unknown): string => (typeof v === "string" ? v : "");
const parmi = (critere: string, option: string): string | null => (Object.hasOwn(CRITERES[critere], option) ? option : null);

export const montantDe = (m: MontantAvis, prixAjuste: number): number => (m.m2 !== undefined && !m.manuel ? Math.round(m.m2 * prixAjuste) : m.montant);

/** Calcul complet, rejoue a chaque changement. */
export function calculerAvis(a: Avis): ResultatAvis {
  const prixAjuste = a.prix * (1 + a.ajustement / 100);
  const base = prixAjuste * a.surface;
  const totalPct = a.lignes.reduce((s, l) => s + l.pct, 0);
  const apresPonderations = Math.max(0, base * (1 + totalPct / 100));
  const annexes = a.montants.reduce((s, m) => s + montantDe(m, prixAjuste), 0);
  const brut = Math.max(0, apresPonderations + annexes);
  return {
    prixAjuste: Math.round(prixAjuste * 100) / 100,
    base: Math.round(base),
    totalPct: Math.round(totalPct * 10) / 10,
    apresPonderations: Math.round(apresPonderations),
    annexes: Math.round(annexes),
    valeur: roundDisplayPrice(brut),
    bas: roundDisplayPrice(brut * (1 - a.fourchettePct / 100)),
    haut: roundDisplayPrice(brut * (1 + a.fourchettePct / 100)),
  };
}

/** Options de la fiche, une par critere connu ; un critere sans reponse n'a pas de ligne. */
export function optionsDuBien(i: Record<string, unknown>, anneeCourante: number): [string, string][] {
  const type = texte(i.type) as QType;
  const out: [string, string][] = [];
  const add = (critere: string, option: string | null) => {
    if (option !== null && parmi(critere, option) !== null) out.push([critere, option]);
  };
  const an = nombre(i.year);
  const epoque = !an ? "inconnue" : an < 1950 ? "avant_1950" : an < 1980 ? "1950_1979" : an < 2000 ? "1980_1999" : an < 2015 ? "2000_2014" : "2015_plus";
  if (type === "terrain") {
    add("constructible", texte(i.constructible));
    add("viabilise", texte(i.viabilise));
    add("pap", texte(i.papApprouve));
    return out;
  }
  if (type === "immeuble") {
    if (typeof i.occupancyPct === "number") add("occupation", i.occupancyPct >= 95 ? "pleine" : i.occupancyPct >= 70 ? "partielle" : "faible");
    add("commerces", nombre(i.shopsCount) > 0 ? "present" : "aucun");
    add("epoque", epoque);
    return out;
  }
  const surface = nombre(i.livingSurface);
  if (type === "appartement") {
    if (surface) add("taille", surface < 50 ? "moins_50" : surface < 80 ? "50_80" : surface < 120 ? "80_120" : "plus_120");
    add("etage", texte(i.floorType));
    if (typeof i.lift === "boolean") add("ascenseur", i.lift ? "oui" : "non");
    add("logement", texte(i.atypicalType));
  }
  if (type === "maison") {
    add("maison", texte(i.houseKind));
    const n = nombre(i.levels);
    if (n) add("niveaux", n >= 3 ? "3_plus" : String(n));
    add("sous_sol", texte(i.basementKind));
    const ares = nombre(i.landSurface) / 100;
    if (ares) add("terrain_maison", ares < 3 ? "moins_3" : ares < 6 ? "3_6" : ares < 10 ? "6_10" : "plus_10");
  }
  add("etat", texte(i.condition));
  add("energie", texte(i.energy) || "inconnue");
  add("epoque", epoque);
  if (type === "commerce") return out;
  if (typeof i.bedrooms === "number") add("chambres", i.bedrooms >= 4 ? "4_plus" : String(i.bedrooms));
  if (nombre(i.bathrooms)) add("salles_de_bain", nombre(i.bathrooms) >= 2 ? "2_plus" : "1");
  const ext = nombre(i.balconyArea) + nombre(i.terraceArea) + nombre(i.gardenArea);
  add("exterieur", ext > 0 ? "present" : "aucun");
  const dedans = nombre(i.parkingIndoor) + nombre(i.parkingInterior);
  const dehors = nombre(i.parkingOutdoor) + nombre(i.parkingExterior);
  add("stationnement", nombre(i.closedGarages) > 0 ? "garage" : dedans > 0 ? "interieur" : dehors > 0 ? "exterieur" : "aucun");
  for (const w of Array.isArray(i.works) ? (i.works as { category?: unknown; year?: unknown }[]) : []) {
    const annee = nombre(w?.year);
    if ((RENOVATIONS as readonly unknown[]).includes(w?.category) && annee) {
      const age = anneeCourante - annee;
      add(`renov_${String(w.category)}`, age <= 10 ? "recent" : age <= 20 ? "moyen" : "ancien");
    }
  }
  if (type === "appartement" || type === "maison") add("travaux_prevus", i.futureWorks && typeof i.futureWorks === "object" ? "oui" : "non");
  return out;
}

/** Ajustement propose pour la commune : reglage, ou 0. */
export const ajustementCommune = (commune: string, r: ReglagesPrix): number => r.communes[commune] ?? 0;

/** Avis prepare des la reception de la demande. `null` : type ou surface inexploitable. */
export function preparerAvis(i: Record<string, unknown>, r: ReglagesPrix, options: { annee: number; imports?: readonly PrixImporte[] }): Avis | null {
  const type = texte(i.type) as QType;
  if (!["appartement", "maison", "terrain", "immeuble", "commerce"].includes(type)) return null;
  const surface = type === "terrain" ? nombre(i.landSurface) : nombre(i.livingSurface);
  const commune = texte(i.commune);
  if (!(surface > 0) || !commune) return null;
  const quartier = texte(i.quartier) || null;
  const vefa = i.vefa === true;
  const { principal, notes } = reperePrix(type, commune, quartier ?? undefined, { vefa, imports: options.imports });

  const lignes: LigneAvis[] = optionsDuBien(i, options.annee).map(([critere, option]) => {
    // Neuf vendu sur plan : le prix de reference est deja celui d'un neuf.
    const dejaCompte = vefa && principal.genre === "vefa" && (critere === "etat" || critere === "energie");
    let defaut = dejaCompte ? 0 : ponderationParDefaut(critere, option, r);
    // Taille : coefficient officiel de la classe de surface, sauf reglage de Julien.
    if (critere === "taille" && r.ponderations[clePonderation(critere, option)] === undefined) defaut = pct(surfaceClassCoef(surface, vefa ? "vefa" : "existant"));
    return { critere, option, pct: defaut, defaut };
  });
  // Quartier de la capitale : ecart des annonces du quartier avec la moyenne de la ville.
  if (type === "appartement" && quartier && (principal.nature === "vente" || principal.nature === "importe")) {
    const defaut = pct(vdlQuartierIndex(quartier));
    if (defaut !== 0) lignes.unshift({ critere: "quartier", option: quartier, pct: defaut, defaut });
  }

  const eur = (k: keyof typeof MONTANTS) => r.montants[k] ?? MONTANTS[k];
  const montants: MontantAvis[] = [];
  if (type === "appartement") {
    const dedans = nombre(i.parkingIndoor);
    const dehors = nombre(i.parkingOutdoor);
    if (dedans) montants.push({ cle: "place_interieure", quantite: dedans, montant: dedans * eur("place_interieure") });
    if (dehors) montants.push({ cle: "place_exterieure", quantite: dehors, montant: dehors * eur("place_exterieure") });
    if (nombre(i.caveArea)) montants.push({ cle: "cave", quantite: nombre(i.caveArea), montant: eur("cave") });
    for (const [cle, champ] of [["balcon", "balconyArea"], ["terrasse", "terraceArea"]] as const) {
      const m = nombre(i[champ]);
      if (m) montants.push({ cle, quantite: m, m2: Math.round(weightedOutdoorSqm(m) * 100) / 100, montant: 0 });
    }
    const jardin = nombre(i.gardenArea);
    if (jardin) montants.push({ cle: "jardin", quantite: jardin, montant: Math.min(jardin * eur("jardin_m2"), eur("jardin_plafond")) });
  }
  const devis = nombre((i.futureWorks as { amount?: unknown } | undefined)?.amount);
  if (devis) montants.push({ cle: "travaux_prevus", quantite: 1, montant: -devis });
  // Ligne libre : 0 tant que Julien n'y met rien.
  montants.push({ cle: "autre", quantite: 1, montant: 0 });

  return {
    version: 1,
    type,
    commune,
    quartier,
    prix: Math.round(principal.prixCalcul * 100) / 100,
    prixSource: { nature: principal.nature, genre: principal.genre, lieu: principal.lieu, periode: principal.periode, source: principal.source, affiche: principal.prix },
    notes,
    ajustement: ajustementCommune(commune, r),
    surface,
    lignes,
    montants,
    fourchettePct: r.divers.fourchette ?? DIVERS.fourchette,
  };
}

const borne = (v: unknown, min: number, max: number): number | null => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v * 100) / 100 : null);

/**
 * Changements recus de l'ecran, appliques a l'avis garde en base : seuls le
 * prix, l'ajustement, la surface, les ponderations, les montants et la
 * fourchette changent. Une valeur hors bornes : null (rien n'est enregistre).
 */
export function appliquerChangements(a: Avis, c: unknown): Avis | null {
  if (!c || typeof c !== "object") return null;
  const o = c as { prix?: unknown; ajustement?: unknown; surface?: unknown; fourchettePct?: unknown; pcts?: unknown; montants?: unknown };
  const prix = borne(o.prix, 1, 100_000);
  const ajustement = borne(o.ajustement, -50, 50);
  const surface = borne(o.surface, 1, 10_000_000);
  const fourchettePct = borne(o.fourchettePct, 0, 30);
  if (prix === null || ajustement === null || surface === null || fourchettePct === null) return null;
  if (!Array.isArray(o.pcts) || o.pcts.length !== a.lignes.length || !Array.isArray(o.montants) || o.montants.length !== a.montants.length) return null;
  const pcts = o.pcts.map((v) => borne(v, -90, 100));
  if (pcts.some((v) => v === null)) return null;
  const montants: MontantAvis[] = [];
  for (const [k, v] of (o.montants as unknown[]).entries()) {
    const m = v as { montant?: unknown; manuel?: unknown };
    const montant = borne(m?.montant, -20_000_000, 20_000_000);
    if (montant === null) return null;
    montants.push({ ...a.montants[k], montant, ...(a.montants[k].m2 !== undefined ? { manuel: m.manuel === true } : {}) });
  }
  return { ...a, prix, ajustement, surface, fourchettePct, lignes: a.lignes.map((l, k) => ({ ...l, pct: pcts[k]! })), montants };
}

// ---------------------------------------------------------------------------
// Coherence avec le prix d'achat
// ---------------------------------------------------------------------------
export type Coherence =
  | { etat: "sans_achat" }
  | { etat: "sans_indice"; prixAchat: number; annee: number | null }
  | { etat: "ok" | "alerte"; prixAchat: number; annee: number; actualise: number; ecartPct: number; seuil: number };

/** Prix d'achat remis a jour avec l'indice officiel ; sans serie dans le projet : « sans_indice ». */
export function coherenceAchat(i: Record<string, unknown>, valeur: number, r: ReglagesPrix, indice: Readonly<Record<number, number>> = INDICE_PRIX): Coherence {
  const prixAchat = nombre(i.prixAchat);
  const annee = nombre(i.anneeAchat) || null;
  if (!prixAchat) return { etat: "sans_achat" };
  const derniere = Math.max(0, ...Object.keys(indice).map(Number));
  if (!annee || !indice[annee] || !indice[derniere]) return { etat: "sans_indice", prixAchat, annee };
  const actualise = Math.round((prixAchat * indice[derniere]) / indice[annee]);
  const ecartPct = Math.round(((valeur - actualise) / actualise) * 1000) / 10;
  const seuil = r.divers.seuil_coherence ?? DIVERS.seuil_coherence;
  return { etat: Math.abs(ecartPct) > seuil ? "alerte" : "ok", prixAchat, annee, actualise, ecartPct, seuil };
}

// ---------------------------------------------------------------------------
// Delai : 24 h, 48 h si la demande arrive le week-end
// ---------------------------------------------------------------------------
export const echeanceAvis = (recuLe: string | Date): Date => {
  const d = new Date(recuLe);
  return new Date(d.getTime() + delaiReponseHeures(d) * 3_600_000);
};
/** Minutes restantes, negatives si le delai est passe. */
export const minutesRestantes = (echeance: string | Date, maintenant: Date = new Date()): number => Math.floor((new Date(echeance).getTime() - maintenant.getTime()) / 60_000);

// ---------------------------------------------------------------------------
// Apprentissage : une proposition, jamais une decision
// ---------------------------------------------------------------------------
export interface Proposition {
  critere: string;
  option: string;
  actuel: number;
  propose: number;
  changements: number;
  sur: number;
}
export const APPRENTISSAGE = { derniers: 5, minimum: 3 } as const;

/**
 * Meme ponderation changee dans le meme sens sur au moins 3 des 5 derniers
 * avis valides : « Mettre X % par defaut ? ». X est la mediane des valeurs
 * choisies. Rien n'est enregistre ici : seul le clic de Julien change un
 * reglage. `derniersAvis` : avis valides, du plus recent au plus ancien.
 */
export function propositionsApprentissage(derniersAvis: readonly Pick<Avis, "lignes">[], r: ReglagesPrix): Proposition[] {
  const recents = derniersAvis.slice(0, APPRENTISSAGE.derniers);
  const parCle = new Map<string, { critere: string; option: string; choisis: number[] }>();
  for (const a of recents) {
    for (const l of a.lignes) {
      if (!estClePonderation(clePonderation(l.critere, l.option))) continue;
      // Un avis prepare avec un ancien reglage ne compte plus, sinon la meme
      // proposition reviendrait juste apres avoir ete acceptee.
      const calcule = l.critere === "taille" && r.ponderations[clePonderation(l.critere, l.option)] === undefined;
      if (!calcule && l.defaut !== ponderationParDefaut(l.critere, l.option, r)) continue;
      if (l.pct === l.defaut) continue;
      const k = clePonderation(l.critere, l.option);
      const e = parCle.get(k) ?? { critere: l.critere, option: l.option, choisis: [] };
      e.choisis.push(l.pct > l.defaut ? l.pct : -1000 + l.pct);
      parCle.set(k, e);
    }
  }
  const out: Proposition[] = [];
  for (const [k, e] of parCle) {
    // Sens garde dans la valeur : les baisses sont decalees de -1000.
    for (const sens of [e.choisis.filter((v) => v > -500), e.choisis.filter((v) => v <= -500).map((v) => v + 1000)]) {
      if (sens.length < APPRENTISSAGE.minimum) continue;
      const tri = [...sens].sort((x, y) => x - y);
      const propose = Math.round(tri[Math.floor(tri.length / 2)]);
      const actuel = ponderationParDefaut(e.critere, e.option, r);
      if (propose === actuel || r.refus[k] === propose) continue;
      out.push({ critere: e.critere, option: e.option, actuel, propose, changements: sens.length, sur: recents.length });
    }
  }
  return out.sort((a, b) => b.changements - a.changements || clePonderation(a.critere, a.option).localeCompare(clePonderation(b.critere, b.option)));
}
