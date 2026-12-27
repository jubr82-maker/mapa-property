// Demande d'estimation du site public. 27 dec. 2026 : la route ne renvoie
// PLUS AUCUN prix. Elle enregistre la demande, prepare l'avis de valeur de
// l'admin (SQL 70), envoie un seul e-mail au client avec les prix officiels
// de sa commune, et repond seulement le delai (24 h, 48 h le week-end).
// Le calcul du moteur reste interne (e-mail a l'agence, fiche de l'admin).
import { sanitizeAttribution } from "@/lib/pilotage/attribution";
import { isComparableSale } from "@/lib/estimation/comparable-type";
import { recordFormEvent, withFormEvents } from "@/lib/pilotage/form-events";
import { recordEstimationRefusal } from "@/lib/pilotage/estimation-demand";
import { NextResponse } from "next/server";
import { safeError } from "@/lib/security/safe-log";
import { rateLimit } from "@/lib/rate-limit";
import { boundedJson, invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { clientIp } from "@/lib/turnstile";
import { verifyCaptchaIfConfigured } from "@/lib/security/captcha";
import { createClient } from "@supabase/supabase-js";
import type { EstimateInput } from "@/lib/estimate";
import { shouldDropTestLead } from "@/lib/test-email";
import { sendEstimationEmails } from "@/lib/email/estimation-emails";
import { insertScelle } from "@/lib/lead-insert";
import { nettoyerFiche, nettoyerProjetVente, signalerVendeurPresse } from "@/lib/crm/vendeurs-projet";
import { delaiReponseHeures, HONEYPOT, PROPERTY_TYPES, type QType, type ReplyLang } from "@/components/forms/estimate-questionnaire-logic";
import { chargerPrixImportes, langueReponse, preparerEtRanger } from "@/lib/estimation/avis-donnees";
import type { PrixImporte } from "@/lib/estimation/prix-reference";
import { lireOrigine } from "@/lib/reseaux/liens";
import { genererRepere } from "@/lib/estimation/repere-pdf";
import { lireVisite, poserVisite } from "@/lib/estimation/tarifs-visite";
import { lireTarifs } from "@/lib/estimation/tarifs-visite-publics";
import {
  estimate as estimateEvs,
  isCountryNotCoveredError,
  isManualEstimate,
  type EstimationInputs,
  type EnergyClass,
  type PropertyState,
  type PropertyType,
  type WorkItem,
  type WorkCategory,
} from "@/lib/estimation/engine";
import {
  validateFirstName,
  validateLastName,
  validateEmail,
  validatePhone,
} from "@/lib/validators/contact";
import {
  resolveLuxembourgLocation,
  normalizeCommune,
  checkEstimateSanity,
} from "@/lib/estimation/coverage";
import { estimateLandPlot } from "@/lib/estimation/land-zones";

const WORK_CATEGORIES: ReadonlySet<string> = new Set([
  "toiture",
  "facade_isolation",
  "pac",
  "chauffage",
  "photovoltaique",
  "electricite",
  "menuiseries",
  "cuisine",
  "salle_de_bain",
  "peinture",
  "sols_revetements",
  "amenagement_exterieur",
  "piscine",
]);

// Sprint C2 : 13 = nb max de categories engine EVS POL3-6 (1 entry par cat
// max). Year clampe [1900, annee courante + 1] pour empecher des saisies
// aberrantes (utilisateur qui tape 2025 par erreur a la place de 1995
// reste accepte ; mais 99999 est rejete via year_max).
const MAX_WORK_ITEMS = 13;
const WORK_YEAR_MIN = 1900;
const WORK_YEAR_MAX = new Date().getFullYear() + 1;
const WORK_AMOUNT_MAX = 1_000_000;

/** Parse + valide les postes de travaux reçus du formulaire (« sanitaires » : inconnu du moteur, ignore ici). */
function parseWorks(raw: unknown): WorkItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: WorkItem[] = [];
  const seenCategories = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    if (items.length >= MAX_WORK_ITEMS) break;
    const o = r as Record<string, unknown>;
    const category = String(o.category ?? "");
    if (!WORK_CATEGORIES.has(category)) continue;
    // Sprint C2 : pas de doublons categorie (UI envoie 1 entry max par cat).
    if (seenCategories.has(category)) continue;
    seenCategories.add(category);
    const year = Number(o.year);
    const amount = Number(o.amount);
    // 16 dec. 2026 : l'annee des travaux pilote la vetuste par poste. Une
    // annee absente ou invalide (le formulaire envoie 0) n'est plus remplacee
    // par 2024 : le poste est ignore pour le calcul (la saisie brute reste
    // dans inputs pour l'avis de valeur).
    if (!(Number.isInteger(year) && year >= WORK_YEAR_MIN && year <= WORK_YEAR_MAX)) continue;
    const clampedAmount =
      Number.isFinite(amount) && amount > 0 && amount <= WORK_AMOUNT_MAX
        ? amount
        : 0;
    items.push({
      category: category as WorkCategory,
      year,
      amount: clampedAmount,
    });
  }
  return items.length > 0 ? items : undefined;
}

// 16 dec. 2026 : champs de la vetuste par poste et des travaux a prevoir.
// Valides et bornes ici ; une valeur invalide est ignoree (jamais d'erreur).
const CAVE_AREA_MAX = 500;
// 17 dec. 2026 : sous-sol amenage des maisons (questionnaire), 0 a 1 000 m2.
const BASEMENT_FINISHED_MAX = 1000;
const POOL_YEAR_MIN = 1950;
const FUTURE_WORKS_AMOUNT_MAX = 2_000_000;
// Annee de construction : un logement neuf (VEFA) peut etre livre plus tard.
const YEAR_BUILT_MIN = 1000;
const YEAR_BUILT_AHEAD = 5;

function validCaveArea(raw: unknown): number | undefined {
  const n = Number(raw);
  return raw !== undefined && raw !== null && raw !== "" && Number.isFinite(n) && n >= 0 && n <= CAVE_AREA_MAX ? n : undefined;
}

function validBasementFinished(raw: unknown): number | undefined {
  const n = Number(raw);
  return raw !== undefined && raw !== null && raw !== "" && Number.isFinite(n) && n >= 0 && n <= BASEMENT_FINISHED_MAX ? n : undefined;
}

function validPoolYear(raw: unknown, asOfYear: number): number | undefined {
  const n = Number(raw);
  return Number.isInteger(n) && n >= POOL_YEAR_MIN && n <= asOfYear ? n : undefined;
}

function validYearBuilt(raw: unknown, asOfYear: number): number | undefined {
  const n = Number(raw);
  return Number.isInteger(n) && n >= YEAR_BUILT_MIN && n <= asOfYear + YEAR_BUILT_AHEAD ? n : undefined;
}

function validFutureWorks(raw: unknown): EstimationInputs["futureWorks"] | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const categories = Array.isArray(o.categories)
    ? [...new Set(o.categories.filter((c): c is string => typeof c === "string" && WORK_CATEGORIES.has(c)))] as WorkCategory[]
    : [];
  const a = Number(o.amount);
  const amount = Number.isFinite(a) && a >= 0 && a <= FUTURE_WORKS_AMOUNT_MAX ? a : undefined;
  if (categories.length === 0 && amount === undefined) return undefined;
  return { categories, ...(amount !== undefined ? { amount } : {}) };
}

/** Client service_role, ou null si les variables manquent (jamais d'erreur). */
function clientService() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && serviceKey ? createClient(url, serviceKey, { auth: { persistSession: false } }) : null;
}

/**
 * Sprint 2 estimations — Lookup donnees marche commune pour la methode
 * capitalisation locative. Lecture seule sur lu_market_prices_by_commune,
 * client Supabase anon (policy public_read).
 *
 * Normalisation : trim + lowercase + tirets -> espaces, cote SQL aussi
 * (lower(replace(commune, '-', ' '))) pour matcher "Esch-sur-Alzette" avec
 * "esch sur alzette" ou "ESCH-SUR-ALZETTE". Si plusieurs trimestres pour
 * la meme commune, on prend le plus recent (ORDER BY trimestre DESC).
 *
 * Best-effort : toute erreur DB -> {null, null}, le moteur fallback dessus.
 * Jamais de throw, jamais de blocage de l'estimation.
 *
 * Conversion : rendement_locatif en base est en POURCENTAGE (ex 3.49) ->
 * on divise par 100 pour fournir le DECIMAL attendu par le moteur (0.0349).
 */
async function fetchRentDataForCommune(
  commune: string,
): Promise<{ rentPerM2Month: number | null; yieldRate: number | null }> {
  const empty = { rentPerM2Month: null, yieldRate: null };
  if (!commune || typeof commune !== "string") return empty;
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return empty;
    const sb = createClient(url, key);
    // Recupere toutes les rows segment='global' puis matche cote JS avec
    // la meme normalisation que le moteur (normCommune) — evite la
    // dependance a une fonction SQL custom et reste tolerant aux
    // variations de casse/tirets.
    const norm = commune.trim().toLowerCase().replace(/-/g, " ");
    const { data, error } = await sb
      .from("lu_market_prices_by_commune")
      .select("commune,loyer_median_m2_mensuel,rendement_locatif,trimestre")
      .eq("segment", "global")
      .order("trimestre", { ascending: false });
    if (error || !data) return empty;
    const row = (data as Array<{
      commune: string;
      loyer_median_m2_mensuel: number | null;
      rendement_locatif: number | null;
      trimestre: string;
    }>).find(
      (r) => r.commune.trim().toLowerCase().replace(/-/g, " ") === norm,
    );
    if (!row) return empty;
    return {
      rentPerM2Month: row.loyer_median_m2_mensuel,
      yieldRate:
        row.rendement_locatif != null ? row.rendement_locatif / 100 : null,
    };
  } catch {
    return empty;
  }
}

// Comparables : meme groupe de type, jamais une vente non residentielle
// pour un logement (lib/estimation/comparable-type.ts).

/**
 * Sprint Comparaison Directe — charge les prix/m² des ventes MAPA comparables
 * pour une commune + famille de type. Lecture en SERVICE_ROLE (la table
 * mapa_historical_sales a une RLS confidentielle admin-only ; cf. migration
 * 20260524:15 qui prevoit le bypass service_role cote serveur).
 *
 * "est comparable" (deux etats) : comparable_override = true, OU
 * (comparable_override IS NULL ET date_acte >= aujourd'hui - 12 mois).
 * Exclut les override = false et les ventes auto de plus de 12 mois.
 *
 * Best-effort : ne throw JAMAIS. Toute erreur (clé absente, colonne
 * comparable_override pas encore migree, RLS, réseau) -> [] -> le moteur
 * reste en 100% observatoire. Ne renvoie que des prix/m² (aucune donnee
 * confidentielle ne quitte le serveur au-dela de l'agregat median).
 */
async function fetchComparablesForCommune(
  commune: string,
  estimType: PropertyType,
): Promise<number[]> {
  try {
    const sb = clientService();
    if (!sb || !commune) return [];

    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - 12);
    const cutoffIso = cutoff.toISOString().slice(0, 10);

    const { data, error } = await sb
      .from("mapa_historical_sales")
      .select("prix_vente, surface_habitable, commune, property_type, date_acte, comparable_override")
      .or(
        `comparable_override.eq.true,and(comparable_override.is.null,date_acte.gte.${cutoffIso})`,
      )
      .limit(2000);
    if (error || !data) return [];

    const norm = (s: string) => s.trim().toLowerCase().replace(/-/g, " ");
    const target = norm(commune);
    const out: number[] = [];
    for (const r of data as Array<{
      prix_vente: number;
      surface_habitable: number;
      commune: string;
      property_type: string;
    }>) {
      if (norm(r.commune) !== target) continue;
      if (!isComparableSale(estimType, r.property_type)) continue;
      if (!r.surface_habitable || r.surface_habitable <= 0) continue;
      const ppsqm = Number(r.prix_vente) / Number(r.surface_habitable);
      if (Number.isFinite(ppsqm) && ppsqm > 0) out.push(ppsqm);
    }
    return out;
  } catch {
    return [];
  }
}

type LigneDemande = {
  inputs: Record<string, unknown>;
  client_output: unknown;
  internal_output: unknown;
  engine: string;
  contact_email: string;
  contact_phone?: string;
  session_id?: string;
  locale?: string;
  rgpd_consent_at: string;
  contact_name: string;
  first_name: string;
  last_name: string;
  surface_total?: number;
  works_level?: string;
  message?: string;
  works_details?: unknown;
  works_year?: number;
  works_amount?: number;
  energy_class?: string;
  condition?: string;
  floor_type?: string;
  atypical_type?: string;
  vefa?: boolean;
  parking_indoor?: number;
  parking_outdoor?: number;
  cellar?: boolean;
  terrace_area?: number;
  balcony_area?: number;
  garden_area?: number;
};
// Colonnes ajoutees par des migrations successives : si l'une manque, on
// retente sans elles, jamais de demande perdue.
const COLONNES_C7 = ["energy_class", "condition", "floor_type", "atypical_type", "vefa", "parking_indoor", "parking_outdoor", "cellar", "terrace_area", "balcony_area", "garden_area", "first_name", "last_name"];
const COLONNES_B1 = ["contact_name", "surface_total", "works_level", "message", "works_details", "works_year", "works_amount"];

/**
 * Enregistre la demande (coordonnees et adresse chiffrees par insertScelle)
 * et renvoie son identifiant ; null si rien n'a ete enregistre. Aucune
 * adresse IP, meme en empreinte. Best effort : ne throw jamais.
 */
async function persistEstimationRequest(ligne: LigneDemande): Promise<string | null> {
  const supabase = clientService();
  if (!supabase) return null;
  // BUG T7 : en prod, ne pas persister les estimations de test E2E.
  if (shouldDropTestLead(ligne.contact_email)) return null;
  const { rgpd_consent_at, ...reste } = ligne;
  const base = Object.fromEntries(Object.entries(reste).map(([k, v]) => [k, v ?? null]));
  const sans = (o: Record<string, unknown>, cles: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !cles.includes(k)));
  const baseB1C1 = sans(base, COLONNES_C7);
  const essais: Record<string, unknown>[] = [{ ...base, consent: true, rgpd_consent_at }, base, baseB1C1, sans(baseB1C1, COLONNES_B1)];
  let code: string | undefined;
  try {
    for (const [k, essai] of essais.entries()) {
      const { data, error } = await insertScelle(supabase, "estimation_requests", essai, "id");
      if (!error) {
        const id = (data as { id?: unknown } | null)?.id;
        return typeof id === "string" || typeof id === "number" ? String(id) : null;
      }
      code = error.code;
      console.warn("[api/estimate] insert degrade", { essai: k + 1, code });
    }
    // Tous les formats ont echoue : log distinct, facile a reperer.
    console.error("[api/estimate] PERTE ESTIMATION, tous les formats d'insertion ont echoue", { code });
    // Visible le jour meme dans le tableau de bord (sante des formulaires).
    await recordFormEvent("estimate", "db_error", 500);
  } catch (err) {
    console.error("[api/estimate] persist failed", { code: (err as { code?: string })?.code ?? "unknown_error" });
  }
  return null;
}

type Corps = Partial<Omit<EstimateInput, "type">> & {
  type?: string;
  captchaToken?: string;
  quartier?: string;
  // Oct. 2026 : lieu saisi (commune, quartier VDL ou localite) ; `commune`
  // porte alors la commune de rattachement choisie dans le formulaire.
  locality?: string;
  contactEmail?: string;
  contactPhone?: string;
  // Sprint C9 : ISO pays du PhoneInput pour validation libphonenumber.
  contactPhoneCountry?: string;
  contactFirstName?: string;
  contactLastName?: string;
  sessionId?: string;
  locale?: string;
  rgpdConsent?: boolean;
  attribution?: unknown;
  origine?: unknown;
  parkingInterior?: number;
  parkingExterior?: number;
  works?: unknown;
  surfaceTotal?: number;
  worksLevel?: string;
  message?: string;
  worksYear?: number;
  worksAmount?: number;
  // Sprint C7 : champs Observatoire (apartment).
  condition?: string;
  floorType?: string;
  atypicalType?: string;
  vefa?: boolean;
  parkingIndoor?: number;
  parkingOutdoor?: number;
  cellar?: boolean;
  terraceArea?: number;
  balconyArea?: number;
  gardenArea?: number;
  // 16 dec. 2026 : vetuste par poste, cave, piscine, travaux a prevoir.
  asOfYear?: number;
  caveArea?: number;
  poolYear?: number;
  futureWorks?: EstimationInputs["futureWorks"];
  basementFinishedSqm?: number;
  // 25 dec. 2026 : projet de vente, sans effet sur le calcul.
  delaiVente?: string;
  prixAchat?: number;
  anneeAchat?: number;
  adresseBien?: string;
  // 27 dec. 2026 : langue de la reponse (e-mail et avis de valeur).
  replyLang?: ReplyLang;
  // 27 dec. 2026 : immeuble de rapport estime sur dossier (page dediee).
  dossier?: boolean;
  unitsCount?: number;
};

const nombreOuRien = (v: unknown): number | undefined => (typeof v === "number" ? v : undefined);
const texteOuRien = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const boolOuRien = (v: unknown): boolean | undefined => (typeof v === "boolean" ? v : undefined);

/** Corps du formulaire -> entrees du moteur EVS (appartement et maison). */
function mapToEvsInputs(body: Corps): EstimationInputs | null {
  if (!body.commune || !body.state || !body.livingSurface) return null;
  // Terrain, immeuble et commerce : jamais le moteur (calculInterne).
  if (body.type !== "appartement" && body.type !== "maison") return null;
  return {
    country: "LU",
    type: body.type as PropertyType,
    commune: body.commune,
    quartier: body.quartier, // 25 quartiers VDL si commune = Luxembourg
    surfaceLiving: Number(body.livingSurface),
    surfaceLand: body.landSurface ? Number(body.landSurface) : undefined,
    bedrooms: body.bedrooms ? Number(body.bedrooms) : undefined,
    // 16 dec. 2026 : accepte pour tous les types (vetuste par poste), deja
    // valide et borne dans handlePost.
    yearBuilt: nombreOuRien(body.year),
    state: body.state as PropertyState,
    energy: body.energy as EnergyClass | undefined,
    terrace: body.terraceSurface ? Number(body.terraceSurface) : undefined,
    parkingInterior: nombreOuRien(body.parkingInterior),
    parkingExterior: nombreOuRien(body.parkingExterior),
    works: parseWorks(body.works),
    condition: texteOuRien(body.condition) as EstimationInputs["condition"],
    floorType: texteOuRien(body.floorType) as EstimationInputs["floorType"],
    atypicalType: texteOuRien(body.atypicalType) as EstimationInputs["atypicalType"],
    vefa: boolOuRien(body.vefa),
    parkingIndoor: nombreOuRien(body.parkingIndoor),
    parkingOutdoor: nombreOuRien(body.parkingOutdoor),
    cellar: boolOuRien(body.cellar),
    terraceArea: nombreOuRien(body.terraceArea),
    balconyArea: nombreOuRien(body.balconyArea),
    gardenArea: nombreOuRien(body.gardenArea),
    // 16 dec. 2026 : annee de calcul (date du serveur) et champs valides.
    asOfYear: body.asOfYear,
    caveArea: body.caveArea,
    poolYear: body.poolYear,
    futureWorks: body.futureWorks,
    basementFinishedSqm: body.basementFinishedSqm,
  };
}

type Calcul = { engine: string; client_output: { price_low: number; price_mid: number; price_high: number; confidence: string }; internal_output: Record<string, unknown> };
/** Aucun chiffre automatique : la demande est quand meme enregistree et etudiee. */
const sansChiffre = (reason: string, detail: Record<string, unknown> = {}): Calcul => ({
  engine: "manual_estimate",
  client_output: { price_low: 0, price_mid: 0, price_high: 0, confidence: "LOW" },
  internal_output: { reason, ...detail },
});

/** Calcul interne, jamais renvoye au visiteur. Ne throw jamais. */
async function calculInterne(body: Corps, surface: number): Promise<Calcul> {
  if (body.type === "immeuble") return sansChiffre("building_manual");
  if (body.type === "commerce") return sansChiffre("commerce_manual");
  if (body.type === "terrain") {
    // Prix median de la zone (Rapport d'analyse n°26 de l'Observatoire) ;
    // plus de 2 000 m2 : aucun chiffre.
    const land = estimateLandPlot(body.commune ?? "", body.quartier, surface);
    if (!land || land.kind === "manual") return sansChiffre(land ? land.reason : "land_manual");
    const sanity = checkEstimateSanity({ mid: land.mid, surface, isLand: true });
    if (!sanity.ok) return sansChiffre(`sanity_${sanity.reason}`, { mid: land.mid });
    return {
      engine: "land_zone_2026",
      client_output: { price_low: land.low, price_mid: land.mid, price_high: land.high, confidence: "MEDIUM" },
      internal_output: {
        method: "land_zone_2026",
        zone: land.zone,
        zone_label: land.zoneLabel,
        price_per_sqm: land.pricePerSqm,
        centre_factor: land.centreFactor,
        source: "Observatoire de l'Habitat, Rapport d'analyse n°26 (29 septembre 2026)",
      },
    };
  }
  const evsInputs = mapToEvsInputs(body);
  if (!evsInputs) return sansChiffre("inputs_incomplete");
  // Donnees de marche et ventes comparables lues AVANT le moteur, qui reste
  // pur. Sans base : le moteur utilise ses propres references.
  [evsInputs.rentData, evsInputs.comparablesPpsqm] = await Promise.all([
    fetchRentDataForCommune(evsInputs.commune),
    fetchComparablesForCommune(evsInputs.commune, evsInputs.type),
  ]);
  try {
    const evs = estimateEvs(evsInputs);
    if (isCountryNotCoveredError(evs)) return sansChiffre("country_not_covered");
    // Horodatage du calcul (le moteur, pur, ne lit pas la date systeme).
    evs.internal_output.computed_at = new Date().toISOString();
    const interne = evs.internal_output as unknown as Record<string, unknown>;
    // Aucune donnee de prix, travaux a prevoir au-dela du garde-fou, annee
    // de calcul absente : aucun chiffre automatique.
    if (isManualEstimate(evs)) {
      return { engine: "manual_estimate", client_output: evs.client_output, internal_output: interne };
    }
    const sanity = checkEstimateSanity({ mid: evs.client_output.price_mid, surface, isLand: false });
    if (!sanity.ok) {
      console.warn("[api/estimate] calcul interne ecarte (seuil de vraisemblance)", { reason: sanity.reason, commune: body.commune });
      return sansChiffre(`sanity_${sanity.reason}`, { mid: evs.client_output.price_mid });
    }
    return { engine: "evs_5_methods", client_output: evs.client_output, internal_output: interne };
  } catch (err) {
    console.error("[api/estimate] moteur en echec, demande enregistree sans chiffre", safeError(err));
    return sansChiffre("engine_error");
  }
}

// Textes du formulaire : longueur maximale de chacun (etape 1). Le reste de
// la demande est borne par boundedJson (nombre de cles, textes, profondeur).
const ESTIMATE_RULES = {
  type: RULES.code,
  state: RULES.code,
  country: RULES.code,
  commune: RULES.name,
  locality: RULES.name,
  quartier: RULES.name,
  energy: RULES.code,
  condition: RULES.code,
  floorType: RULES.code,
  atypicalType: RULES.code,
  houseKind: RULES.code,
  basementKind: RULES.code,
  constructible: RULES.code,
  viabilise: RULES.code,
  papApprouve: RULES.code,
  replyLang: RULES.code,
  worksLevel: RULES.code,
  contactEmail: RULES.email,
  contactPhone: RULES.phone,
  contactPhoneCountry: RULES.code,
  contactName: { max: 240, pattern: RULES.name.pattern },
  contactFirstName: RULES.name,
  contactLastName: RULES.name,
  message: RULES.message,
  sessionId: RULES.subject,
  locale: RULES.lang,
  captchaToken: RULES.token,
};

// Champs gardes dans l'instantane `inputs` : ceux du formulaire, rien d'autre.
// Les coordonnees ont leurs colonnes chiffrees, jamais une copie ici.
const CHAMPS_FICHE = [
  "attribution", "origine", "country", "type", "locality", "commune", "quartier", "state", "landSurface", "livingSurface", "surfaceTotal", "constructible", "viabilise",
  "papApprouve", "unitsCount", "shopsCount", "annualRent", "occupancyPct", "year", "condition", "energy", "bedrooms", "bathrooms", "worksLevel", "works",
  "worksYear", "worksAmount", "poolYear", "futureWorks", "balconyArea", "terraceArea", "gardenArea", "caveArea", "cellar", "closedGarages", "floorType", "lift", "vefa",
  "atypicalType", "totalFloors", "parkingIndoor", "parkingOutdoor", "parkingInterior", "parkingExterior", "houseKind", "levels", "basementKind",
  "basementFinishedSqm", "delaiVente", "visiteDemandee", "visiteSurDevis", "visiteTarif", "visiteTarifTexte", "visiteTarifAccepteLe", "visiteTarifEcart", "prixAchat", "anneeAchat", "adresseBien", "relanceAccord", "relanceAccordLe", "replyLang", "optSixMois", "optSixMoisLe",
  "optBarometre", "optBarometreLe", "locale", "asOfYear",
] as const;
const storedInputs = (body: Record<string, unknown>): Record<string, unknown> =>
  boundedJson(Object.fromEntries(CHAMPS_FICHE.filter((k) => body[k] !== undefined).map((k) => [k, body[k]])), { maxString: RULES.message.max }) as Record<string, unknown>;

const invalide = (field: string, reason: string) => NextResponse.json({ error: "invalid_payload", field, reason }, { status: 400 });

async function handlePost(req: Request) {
  // Audit de securite (oct. 2026) : cette route ecrit en base et envoie un
  // e-mail a l'adresse saisie. Limite de debit (OWASP ASVS 11.1.4) et
  // anti-robots (Turnstile, exige si configure) contre l'abus et les couts.
  const limit = await rateLimit(req, { windowMs: 10 * 60_000, max: 10, namespace: "estimate" });
  if (!limit.ok) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }
  const raw = await readJsonBody(req);
  if (!raw) return NextResponse.json({ error: "too_large" }, { status: 413 });
  const recuLe = new Date();
  const delaiHeures = delaiReponseHeures(recuLe);
  // Champ piege rempli : un robot. Reponse normale, rien n'est enregistre ni envoye.
  if (raw[HONEYPOT]) return NextResponse.json({ ok: true, delaiHeures });
  const bad = invalidField(raw, ESTIMATE_RULES);
  if (bad) return invalide(bad, "invalid");
  const body = boundedJson(raw, { maxString: RULES.message.max }) as Corps;
  // Accord obligatoire pour traiter la demande, avant tout enregistrement.
  if (body.rgpdConsent !== true) return NextResponse.json({ error: "consent_required", field: "rgpdConsent" }, { status: 400 });
  nettoyerProjetVente(body);
  // Immeuble de rapport, sur dossier (27 dec. 2026) : la page dediee demande la
  // commune et le nombre de lots ; l'adresse, la surface et l'etat arrivent
  // avec les documents. Ces trois controles restent pour toutes les autres demandes.
  const surDossier = body.type === "immeuble" && body.dossier === true;
  // Adresse exacte obligatoire (numero et rue) : meme regle que le formulaire.
  if (!surDossier && !body.adresseBien) return NextResponse.json({ error: "invalid_payload", field: "adresseBien", reason: "invalid" }, { status: 400 });
  nettoyerFiche(body as Record<string, unknown>, recuLe);
  // Origine de la visite (apres consentement) : bornee, conservee dans
  // l'instantane inputs de l'estimation.
  body.attribution = sanitizeAttribution(body.attribution);
  // Publication d'ou vient la demande (E, 27 dec. 2026) : lue dans l'adresse
  // de la page, sans cookie ; une campagne inconnue est ignoree.
  const origine = lireOrigine(body.origine);
  if (origine) body.origine = origine;
  else delete body.origine;

  // 16 dec. 2026 : annee de calcul = annee de la date du serveur (le moteur
  // ne lit jamais la date systeme). Les nouveaux champs sont valides et
  // bornes ici, sinon ignores ; enregistres tels quels dans inputs.
  const asOfYear = new Date().getFullYear();
  body.asOfYear = asOfYear;
  const yearBuilt = validYearBuilt(body.year, asOfYear);
  if (yearBuilt === undefined) delete body.year;
  else body.year = yearBuilt;
  const caveArea = validCaveArea(body.caveArea);
  if (caveArea === undefined) delete body.caveArea;
  else body.caveArea = caveArea;
  const poolYear = validPoolYear(body.poolYear, asOfYear);
  if (poolYear === undefined) delete body.poolYear;
  else body.poolYear = poolYear;
  const basementFinished = validBasementFinished(body.basementFinishedSqm);
  if (basementFinished === undefined) delete body.basementFinishedSqm;
  else body.basementFinishedSqm = basementFinished;
  const futureWorks = validFutureWorks(body.futureWorks);
  if (futureWorks === undefined) delete body.futureWorks;
  else body.futureWorks = futureWorks;

  const captcha = await verifyCaptchaIfConfigured(body.captchaToken, clientIp(req));
  if (!captcha.ok) {
    return NextResponse.json({ error: "captcha_failed" }, { status: 403 });
  }

  // BUG T4 : un terrain n'a pas de surface habitable : la surface utile est
  // celle du terrain. On valide la bonne selon le type.
  const usefulSurface = Number(body.type === "terrain" ? body.landSurface : body.livingSurface);
  const lots = Number(body.unitsCount);
  if (
    !(PROPERTY_TYPES as readonly unknown[]).includes(body.type) ||
    (surDossier
      ? !Number.isInteger(lots) || lots < 1 || lots > 1000
      : !body.state || !usefulSurface || usefulSurface <= 0 || usefulSurface > 10_000_000)
  ) {
    return NextResponse.json({ error: "missing_fields" }, { status: 400 });
  }
  const type = body.type as QType;

  // Raison de la demande et visite (27 dec. 2026) : parcours VENTE (visite
  // gratuite) ou CONVENANCE (visite et rapport payants). L'accord du
  // client est toujours garde ; si le tarif en vigueur differe ou ne se lit
  // pas, la demande porte « tarif a confirmer ». Refus seulement quand un
  // tarif existe et que le client n'a rien accepte.
  const tarifs = await lireTarifs();
  const visite = poserVisite(body as Record<string, unknown>, tarifs, recuLe);
  if (visite === "raison") return invalide("delaiVente", "invalid");
  if (visite === "tarif") return NextResponse.json({ error: "tarif_change", tarifs }, { status: 409 });

  // Garde couverture (oct. 2026) : estimation publique LUXEMBOURG UNIQUEMENT.
  // Le formulaire ne propose plus de pays (Luxembourg implicite), mais la
  // route peut etre appelee directement : un pays explicite != LU est
  // refuse, et le lieu doit etre une commune, un quartier VDL ou une
  // localite luxembourgeoise du registre officiel. Une orthographe
  // approchee renvoie des suggestions a confirmer, jamais une correction
  // silencieuse. Une localite est rattachee a sa commune officielle pour le
  // calcul (cf. lib/estimation/coverage.ts).
  if (body.country && String(body.country).trim().toUpperCase() !== "LU") {
    await recordEstimationRefusal({
      reason: "country",
      country: body.country,
      place: body.locality || body.commune,
      propertyType: type,
      locale: body.locale,
    });
    return NextResponse.json(
      { error: "OUT_OF_COVERAGE", reason: "country" },
      { status: 422 },
    );
  }
  // La commune officielle du registre fait foi ; la commune envoyee ne sert
  // qu'a departager deux localites homonymes.
  const placeRes = resolveLuxembourgLocation(
    body.locality || body.commune,
    body.commune,
  );
  if (placeRes.status !== "exact") {
    await recordEstimationRefusal({
      reason: placeRes.status === "suggest" ? "place_approximate" : "place_unknown",
      country: body.country,
      place: body.locality || body.commune,
      propertyType: type,
      locale: body.locale,
    });
    return NextResponse.json(
      {
        error: "OUT_OF_COVERAGE",
        reason: "commune",
        suggestions:
          placeRes.status === "suggest" ? placeRes.suggestions : [],
      },
      { status: 422 },
    );
  }
  const place = placeRes.place;
  body.country = "LU";
  body.locality = place.name;
  body.commune = place.commune;
  // Quartier VDL : celui du lieu saisi prime ; sinon celui choisi dans le
  // formulaire, uniquement si la commune est Luxembourg-Ville.
  body.quartier =
    place.quartier ??
    (normalizeCommune(place.commune).startsWith("luxembourg")
      ? body.quartier
      : undefined);
  // E-mail interne : lieu saisi + commune de calcul si rattachement (noms seuls).
  const emailPlace = place.attached
    ? `${place.name} / ${place.commune}`
    : place.commune;

  // Coordonnees (27 dec. 2026) : nom et e-mail obligatoires, telephone
  // facultatif mais valable s'il est donne. Memes regles que le formulaire.
  const firstName = (body.contactFirstName ?? "").trim();
  const lastName = (body.contactLastName ?? "").trim();
  const email = (body.contactEmail ?? "").trim();
  const phone = (body.contactPhone ?? "").trim();
  const controles = [
    ["contactFirstName", validateFirstName(firstName)],
    ["contactLastName", validateLastName(lastName)],
    ["contactEmail", validateEmail(email)],
    ...(phone ? [["contactPhone", validatePhone(phone, body.contactPhoneCountry ?? "LU")] as const] : []),
  ] as const;
  for (const [field, res] of controles) {
    if (!res.valid) {
      console.warn(`[api/estimate] Validation failed: field=${field} reason=${res.error ?? "unknown"}`);
      return invalide(field, res.error ?? "unknown");
    }
  }
  const fullName = `${firstName} ${lastName}`.trim();
  const langue = langueReponse(body.replyLang, body.locale);

  const calcul = await calculInterne(body, usefulSurface);
  const inputs = storedInputs(body as Record<string, unknown>);

  // AWAIT obligatoires (serverless Vercel) : sans eux le processus est gele
  // apres la reponse. Chaque etape a son propre garde-fou et ne throw pas.
  const estimationId = await persistEstimationRequest({
    inputs,
    client_output: calcul.client_output,
    internal_output: calcul.internal_output,
    engine: calcul.engine,
    contact_email: email,
    contact_phone: phone || undefined,
    session_id: body.sessionId,
    locale: body.locale,
    rgpd_consent_at: recuLe.toISOString(),
    contact_name: fullName,
    first_name: firstName,
    last_name: lastName,
    surface_total: nombreOuRien(body.surfaceTotal),
    works_level: body.worksLevel,
    message: body.message,
    // Travaux detailles (3 colonnes plates pour les statistiques).
    works_details: Array.isArray(body.works) && body.works.length ? body.works : undefined,
    works_year: nombreOuRien(body.worksYear),
    works_amount: nombreOuRien(body.worksAmount),
    energy_class: texteOuRien(body.energy),
    condition: texteOuRien(body.condition),
    floor_type: texteOuRien(body.floorType),
    atypical_type: texteOuRien(body.atypicalType),
    vefa: boolOuRien(body.vefa),
    parking_indoor: nombreOuRien(body.parkingIndoor),
    parking_outdoor: nombreOuRien(body.parkingOutdoor),
    cellar: boolOuRien(body.cellar),
    terrace_area: nombreOuRien(body.terraceArea),
    balcony_area: nombreOuRien(body.balconyArea),
    garden_area: nombreOuRien(body.gardenArea),
  });

  const sb = clientService();
  let imports: PrixImporte[] = [];
  if (sb) {
    imports = await chargerPrixImportes(sb).catch(() => []);
    // Avis de valeur prepare et rattache a la demande des sa reception.
    if (estimationId) await preparerEtRanger(sb, estimationId, inputs, langue, recuLe);
  }
  if (!shouldDropTestLead(email)) await signalerVendeurPresse(inputs);

  // Immeuble de rapport : son propre e-mail, sans le PDF de la commune (lib/email/estimation-emails.ts).
  const repere =
    type === "immeuble"
      ? null
      : await genererRepere({ type, commune: place.commune, quartier: body.quartier, vefa: body.vefa === true, langue, imports, maintenant: recuLe }).catch((err) => {
          console.error("[api/estimate] repere de la commune non genere", safeError(err));
          return null;
        });
  await sendEstimationEmails({
    contactEmail: email,
    contactName: fullName,
    contactPhone: phone,
    message: body.message,
    commune: emailPlace,
    type,
    surfaceLiving: usefulSurface,
    range: { low: calcul.client_output.price_low, mid: calcul.client_output.price_mid, high: calcul.client_output.price_high },
    engine: calcul.engine,
    locale: body.locale,
    langue,
    repere,
    estimationId,
    raison: typeof inputs.delaiVente === "string" ? inputs.delaiVente : null,
    visite: lireVisite(inputs),
  });

  // Aucun prix, aucune fiabilite, aucune methode : seulement le delai, et si le tarif de la visite reste a confirmer.
  return NextResponse.json({ ok: true, delaiHeures, ...(lireVisite(inputs).aConfirmer ? { tarifAConfirmer: true } : {}) });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("estimate", handlePost);
