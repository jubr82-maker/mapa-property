import { sanitizeAttribution } from "@/lib/pilotage/attribution";
import { isComparableSale } from "@/lib/estimation/comparable-type";
import { recordFormEvent } from "@/lib/pilotage/form-events";
import { recordEstimationRefusal } from "@/lib/pilotage/estimation-demand";
import { withFormEvents } from "@/lib/pilotage/form-events";
import { NextResponse } from "next/server";
import { safeError } from "@/lib/security/safe-log";
import { rateLimit } from "@/lib/rate-limit";
import { visitorKey } from "@/lib/security/fingerprint";
import { boundedJson, invalidField, readJsonBody, RULES } from "@/lib/validators/input";
import { clientIp } from "@/lib/turnstile";
import { verifyCaptchaIfConfigured } from "@/lib/security/captcha";
import { createClient } from "@supabase/supabase-js";
import { estimateProperty, type EstimateInput, type EstimateResult } from "@/lib/estimate";
import { fetchLatestInterestRates } from "@/lib/data";
import { getRateForDuration } from "@/lib/finance-sim";
import { effectiveRates } from "@/lib/rates";
import { shouldDropTestLead } from "@/lib/test-email";
import { sendEstimationEmails } from "@/lib/email/estimation-emails";
import { insertScelle } from "@/lib/lead-insert";
import { nettoyerProjetVente, signalerVendeurPresse } from "@/lib/crm/vendeurs-projet";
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

/** Parse + valide les postes de travaux reçus du formulaire. */
function parseWorks(raw: unknown): WorkItem[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const items: WorkItem[] = [];
  const seenCategories = new Set<string>();
  for (const r of raw.slice(0, MAX_WORK_ITEMS)) {
    if (!r || typeof r !== "object") continue;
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
    const clampedYear = year;
    const clampedAmount =
      Number.isFinite(amount) && amount > 0 && amount <= WORK_AMOUNT_MAX
        ? amount
        : 0;
    items.push({
      category: category as WorkCategory,
      year: clampedYear,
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
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey || !commune) return [];
    const sb = createClient(url, serviceKey, { auth: { persistSession: false } });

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

/** Best-effort persistance dans estimation_requests. Silencieux en cas d'échec. */
/** Enregistre la demande, puis previent si la vente est prevue dans les 3 mois. */
async function persistEstimationRequest(args: Parameters<typeof enregistrerEstimation>[0]) {
  await enregistrerEstimation(args);
  if (!shouldDropTestLead(args.contact_email)) await signalerVendeurPresse(args.inputs);
}

async function enregistrerEstimation(args: {
  inputs: unknown;
  client_output: unknown;
  internal_output: unknown;
  engine: string;
  contact_email?: string;
  contact_phone?: string;
  session_id?: string;
  ip_hash?: string;
  locale?: string;
  rgpd_consent_at?: string;
  // Sprint B1 : nouveaux champs lead qualifie (migration 20260523).
  contact_name?: string;
  // Sprint C10 : separation prenom / nom (migration 20260528).
  first_name?: string;
  last_name?: string;
  surface_total?: number;
  works_level?: string;
  message?: string;
  // Sprint C1 : Travaux detailles (migration 20260525).
  works_details?: unknown;
  works_year?: number;
  works_amount?: number;
  // Sprint C7 : 11 colonnes Observatoire LU (migration 20260525_c7).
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
}) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return;
  // BUG T7 : en prod, ne pas persister les estimations de test E2E
  // (le calcul/résultat est tout de même renvoyé à l'appelant).
  if (shouldDropTestLead(args.contact_email)) return;
  const base = {
    inputs: args.inputs,
    client_output: args.client_output,
    internal_output: args.internal_output,
    engine: args.engine,
    contact_email: args.contact_email ?? null,
    contact_phone: args.contact_phone ?? null,
    session_id: args.session_id ?? null,
    ip_hash: args.ip_hash ?? null,
    locale: args.locale ?? null,
    // Sprint B1 : tentative AVEC les nouvelles colonnes. Fallback ci-dessous
    // si la migration 20260523 n'est pas encore appliquee.
    contact_name: args.contact_name ?? null,
    // Sprint C10 : 2 colonnes prenom / nom (migration 20260528). Si la
    // migration n'est pas appliquee, le fallback baseB1C1 ci-dessous
    // (qui delete ces cles) prend le relais.
    first_name: args.first_name ?? null,
    last_name: args.last_name ?? null,
    surface_total: args.surface_total ?? null,
    works_level: args.works_level ?? null,
    message: args.message ?? null,
    // Sprint C1 : 3 colonnes Travaux detaillees (migration 20260525).
    // Si la migration n'est pas encore appliquee, le fallback cascade
    // ci-dessous (base sans B1 ni C1) sera utilise.
    works_details: args.works_details ?? null,
    works_year: args.works_year ?? null,
    works_amount: args.works_amount ?? null,
    // Sprint C7 : 11 colonnes Observatoire LU (migration 20260525_c7).
    // Defaut FALSE/0 dans la migration → si args absents on n'envoie pas
    // null pour les booleens/numeriques (laisse le default jouer).
    energy_class: args.energy_class ?? null,
    condition: args.condition ?? null,
    floor_type: args.floor_type ?? null,
    atypical_type: args.atypical_type ?? null,
    vefa: args.vefa ?? null,
    parking_indoor: args.parking_indoor ?? null,
    parking_outdoor: args.parking_outdoor ?? null,
    cellar: args.cellar ?? null,
    terrace_area: args.terrace_area ?? null,
    balcony_area: args.balcony_area ?? null,
    garden_area: args.garden_area ?? null,
  };
  // Snapshot SANS les nouvelles colonnes B1 (fallback si migration absente).
  const baseLegacy = {
    inputs: args.inputs,
    client_output: args.client_output,
    internal_output: args.internal_output,
    engine: args.engine,
    contact_email: args.contact_email ?? null,
    contact_phone: args.contact_phone ?? null,
    session_id: args.session_id ?? null,
    ip_hash: args.ip_hash ?? null,
    locale: args.locale ?? null,
  };
  try {
    const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
    // Consentement RGPD (BUG 7) : on tente AVEC les colonnes
    // rgpd_consent_at/consent ; si la migration 20260518_rgpd_consent.sql
    // n'est pas encore appliquée (colonne inconnue), on retente SANS
    // (l'audit trail reste persisté). Jamais d'échec bloquant.
    if (args.rgpd_consent_at) {
      // Barriere IA (15 dec. 2026) : chaque essai passe par insertScelle
      // (coordonnees chiffrees, empreintes de l'e-mail et du telephone).
      const { error } = await insertScelle(supabase, "estimation_requests", {
        ...base,
        consent: true,
        rgpd_consent_at: args.rgpd_consent_at,
      });
      if (!error) return;
      console.warn("[api/estimate] insert dégradé (colonnes B1 ou rgpd absentes)", {
        code: error.code,
      });
    }
    // Premier fallback : avec toutes les colonnes B1+C1+C7 mais sans RGPD.
    const { error: e2 } = await insertScelle(supabase, "estimation_requests", base);
    if (!e2) return;
    // Sprint C7 : 2eme fallback intermediaire avec B1+C1 mais SANS les
    // 11 colonnes C7 (cas migration 20260525_c7 pas encore appliquee).
    // Sprint C10 : on enleve aussi first_name/last_name au cas ou la
    // migration 20260528 ne serait pas encore appliquee.
    const baseB1C1 = { ...base } as Record<string, unknown>;
    delete baseB1C1.energy_class;
    delete baseB1C1.condition;
    delete baseB1C1.floor_type;
    delete baseB1C1.atypical_type;
    delete baseB1C1.vefa;
    delete baseB1C1.parking_indoor;
    delete baseB1C1.parking_outdoor;
    delete baseB1C1.cellar;
    delete baseB1C1.terrace_area;
    delete baseB1C1.balcony_area;
    delete baseB1C1.garden_area;
    delete baseB1C1.first_name;
    delete baseB1C1.last_name;
    const { error: e3 } = await insertScelle(supabase, "estimation_requests", baseB1C1);
    if (!e3) return;
    console.warn("[api/estimate] insert degrade (colonnes B1+C1 absentes)", {
      code: e3.code,
    });
    // Dernier fallback : schema legacy strict (migration B1 non appliquée).
    const { error: e4 } = await insertScelle(supabase, "estimation_requests", baseLegacy);
    if (e4) {
      // Les 3 (ou 4) formats ont tous echoue : la demande d'estimation
      // n'a pas ete enregistree alors que le visiteur a recu un message
      // de succes. Log distinct et explicite pour etre repere facilement.
      console.error("[api/estimate] PERTE ESTIMATION, tous les formats d'insertion ont echoue", {
        code: e4.code,
      });
      // Visible le jour meme dans le tableau de bord (sante des formulaires).
      await recordFormEvent("estimate", "db_error", 500);
    }
  } catch (err) {
    console.error("[api/estimate] persist failed", {
      code: (err as { code?: string })?.code ?? "unknown_error",
    });
  }
}

/**
 * Valeur hors seuil de vraisemblance : aucun chiffre renvoye, le formulaire
 * oriente vers un contact. Rien n'est persiste ni envoye par email (la
 * fourchette serait fausse) ; un log serveur garde la trace pour diagnostic.
 */
function unrealisticResponse(reason: string, commune: string | undefined, mid: number) {
  console.warn("[api/estimate] estimation bloquee (seuil de vraisemblance)", {
    reason,
    commune,
    mid,
  });
  // Valeur nulle = la commune n'a pas de prix de reference pour ce type de
  // bien (ex. appartement a Preizerdaul) : donnee manquante, pas une valeur
  // aberrante. Message distinct cote formulaire.
  if (reason === "non_positive") {
    return NextResponse.json({ error: "NO_MARKET_DATA" }, { status: 422 });
  }
  return NextResponse.json({ error: "UNREALISTIC_ESTIMATE" }, { status: 422 });
}

/**
 * Mapping EstimateInput (legacy, multi-pays) → EstimationInputs (nouveau moteur EVS LU).
 * Le moteur EVS est utilisé UNIQUEMENT pour country='LU'. Pour les autres pays,
 * on retombe sur l'ancien moteur hédoniste (qui couvre 10 pays).
 */
function mapToEvsInputs(
  body: EstimateInput & {
    quartier?: string;
    parkingInterior?: number;
    parkingExterior?: number;
    works?: unknown;
    // Sprint C7 : 11 champs Observatoire (apartment).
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
    asOfYear?: number;
    caveArea?: number;
    poolYear?: number;
    futureWorks?: EstimationInputs["futureWorks"];
    basementFinishedSqm?: number;
  },
): EstimationInputs | null {
  if (body.country !== "LU") return null;
  if (!body.commune || !body.type || !body.state || !body.livingSurface) return null;

  // Mapping types : appartement/maison/penthouse/duplex/villa supportés en EVS.
  // immeuble + terrain : traites avant l'appel (estimateLandPlot ou
  // MANUAL_ESTIMATE), jamais par l'ancien moteur.
  const t = body.type as string;
  if (!["appartement", "maison", "penthouse", "duplex", "villa"].includes(t))
    return null;

  return {
    country: "LU",
    type: t as PropertyType,
    commune: body.commune,
    quartier: body.quartier, // 25 quartiers VDL si commune = Luxembourg
    surfaceLiving: Number(body.livingSurface),
    surfaceLand: body.landSurface ? Number(body.landSurface) : undefined,
    bedrooms: body.bedrooms ? Number(body.bedrooms) : undefined,
    // 16 dec. 2026 : accepte pour tous les types (vetuste par poste), deja
    // valide et borne dans handlePost.
    yearBuilt: typeof body.year === "number" ? body.year : undefined,
    state: body.state as PropertyState,
    energy: body.energy as EnergyClass | undefined,
    terrace: body.terraceSurface ? Number(body.terraceSurface) : undefined,
    parkingInterior:
      body.parkingInterior !== undefined
        ? Number(body.parkingInterior)
        : undefined,
    parkingExterior:
      body.parkingExterior !== undefined
        ? Number(body.parkingExterior)
        : undefined,
    works: parseWorks(body.works),
    // Sprint C7 : champs Observatoire propages au moteur. Tous optionnels,
    // les casts string suffisent (engine valide via les Records typed).
    condition: c7Cast(body as unknown as Record<string, unknown>, "condition") as EstimationInputs["condition"],
    floorType: c7Cast(body as unknown as Record<string, unknown>, "floorType") as EstimationInputs["floorType"],
    atypicalType: c7Cast(body as unknown as Record<string, unknown>, "atypicalType") as EstimationInputs["atypicalType"],
    vefa: typeof body.vefa === "boolean" ? body.vefa : undefined,
    parkingIndoor:
      typeof body.parkingIndoor === "number" ? body.parkingIndoor : undefined,
    parkingOutdoor:
      typeof body.parkingOutdoor === "number" ? body.parkingOutdoor : undefined,
    cellar: typeof body.cellar === "boolean" ? body.cellar : undefined,
    terraceArea:
      typeof body.terraceArea === "number" ? body.terraceArea : undefined,
    balconyArea:
      typeof body.balconyArea === "number" ? body.balconyArea : undefined,
    gardenArea:
      typeof body.gardenArea === "number" ? body.gardenArea : undefined,
    // 16 dec. 2026 : annee de calcul (date du serveur) et champs valides.
    asOfYear: body.asOfYear,
    caveArea: body.caveArea,
    poolYear: body.poolYear,
    futureWorks: body.futureWorks,
    basementFinishedSqm: body.basementFinishedSqm,
  };
}

/** Sprint C7 — string-or-undefined cast pour les champs enumeratif body. */
function c7Cast(body: Record<string, unknown>, key: string): string | undefined {
  const v = body[key];
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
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
  energyClass: RULES.code,
  condition: RULES.code,
  floorType: RULES.code,
  atypicalType: RULES.code,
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

/** Instantane conserve : sans le jeton anti-robots, inutile et a usage unique. */
const storedInputs = (body: unknown) => boundedJson(body, { maxString: RULES.message.max, drop: ["captchaToken"] });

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
  const bad = invalidField(raw, ESTIMATE_RULES);
  if (bad) return NextResponse.json({ error: "invalid_payload", field: bad, reason: "invalid" }, { status: 400 });
  const body = boundedJson(raw, { maxString: RULES.message.max }) as Partial<EstimateInput> & {
    captchaToken?: string;
    quartier?: string;
    // Oct. 2026 : lieu saisi (commune, quartier VDL ou localite) ; `commune`
    // porte alors la commune de rattachement choisie dans le formulaire.
    locality?: string;
    contactEmail?: string;
    contactPhone?: string;
    // Sprint C9 : ISO pays du PhoneInput pour validation libphonenumber.
    contactPhoneCountry?: string;
    sessionId?: string;
    locale?: string;
    rgpdConsent?: boolean;
    attribution?: unknown;
    parkingInterior?: number;
    parkingExterior?: number;
    works?: unknown;
    // Sprint B1 : nouveaux champs lead generator.
    contactName?: string;
    // Sprint C10 : separation prenom / nom (Step 3 EstimateForm).
    contactFirstName?: string;
    contactLastName?: string;
    surfaceTotal?: number;
    worksLevel?: string;
    message?: string;
    // Sprint C1→C2 : detail des travaux. C1 envoyait string[] (cats nues),
    // C2 envoie WorkItem[] enrichi ({category, year, amount}). On accepte
    // les deux formats pour retro-compat (clients caches anciens) ; la
    // persistance JSONB accepte n'importe quoi.
    worksDetails?: unknown;
    worksYear?: number;
    worksAmount?: number;
    // Sprint C7 : 11 champs Observatoire (apartment).
    energyClass?: string;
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
    relanceAccord?: boolean;
    relanceAccordLe?: string;
  };
  nettoyerProjetVente(body);
  // Adresse exacte obligatoire (numero et rue) : meme regle que le formulaire.
  if (!body.adresseBien) return NextResponse.json({ error: "invalid_payload", field: "adresseBien", reason: "invalid" }, { status: 400 });
  // Origine de la visite (apres consentement) : bornee, conservee dans
  // l'instantane inputs de l'estimation.
  body.attribution = sanitizeAttribution(body.attribution);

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

  const rgpdConsentAt =
    body.rgpdConsent === true ? new Date().toISOString() : undefined;

  // BUG T4 : un terrain n'a pas de surface habitable — la surface
  // utile est la surface de terrain. On valide la bonne selon le type.
  const isLand = body.type === "terrain";
  const usefulSurface = isLand
    ? Number(body.landSurface)
    : Number(body.livingSurface);
  if (
    !body.type ||
    !body.state ||
    !usefulSurface ||
    usefulSurface <= 0 ||
    usefulSurface > 10_000_000
  ) {
    return NextResponse.json({ error: "missing_fields" }, { status: 400 });
  }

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
      propertyType: body.type,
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
      propertyType: body.type,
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
  // Emails : lieu saisi + commune de calcul si rattachement (noms seuls).
  const emailPlace = place.attached
    ? `${place.name} / ${place.commune}`
    : place.commune;
  // Base de calcul annoncee au visiteur (jamais une donnee au village pres).
  const basis = {
    locality: place.name,
    commune: place.commune,
    quartier: body.quartier || null,
    attached: place.attached,
  };

  // Sprint C9 + C10 — validation contact server-side avant toute persistance.
  // Doublonne le gating client (Step 3 disabled) pour bloquer les leads
  // forges (DevTools, scripts) qui contourneraient le bouton disabled.
  // Tolerant si les 4 champs sont vides (estimation anonyme possible),
  // mais STRICT si au moins un est renseigne -> les 4 doivent etre valides.
  //
  // Back-compat C10 : si seul contactName arrive (client cache pre-C10),
  // on splitte au premier espace -> first/last. Fallback last_name = ''
  // si pas d'espace (la validation rejettera alors, OK).
  const rawFirst = (body.contactFirstName ?? "").trim();
  const rawLast = (body.contactLastName ?? "").trim();
  const rawName = (body.contactName ?? "").trim();
  let firstName = rawFirst;
  let lastName = rawLast;
  if (!firstName && !lastName && rawName) {
    const parts = rawName.split(/\s+/);
    firstName = parts[0] ?? "";
    lastName = parts.slice(1).join(" ");
  }
  const fullName = `${firstName} ${lastName}`.trim();

  const hasAnyContact = Boolean(
    firstName || lastName || body.contactEmail || body.contactPhone,
  );
  if (hasAnyContact) {
    const firstRes = validateFirstName(firstName);
    const lastRes = validateLastName(lastName);
    const emailRes = validateEmail(body.contactEmail ?? "");
    const phoneRes = validatePhone(
      body.contactPhone ?? "",
      body.contactPhoneCountry ?? "LU",
    );
    if (!firstRes.valid || !lastRes.valid || !emailRes.valid || !phoneRes.valid) {
      const field = !firstRes.valid
        ? "contactFirstName"
        : !lastRes.valid
          ? "contactLastName"
          : !emailRes.valid
            ? "contactEmail"
            : "contactPhone";
      const reason =
        (firstRes.error ??
          lastRes.error ??
          emailRes.error ??
          phoneRes.error) ?? "unknown";
      console.warn(
        `[api/estimate] Validation failed: field=${field} reason=${reason}`,
      );
      return NextResponse.json(
        { error: "invalid_payload", field, reason },
        { status: 400 },
      );
    }
  }

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ??
    "0.0.0.0";
  const ipHash = visitorKey(ip) ?? undefined;

  // Terrains a batir et immeubles (dec. 2026) : plus jamais l'ancien moteur
  // (base fixe sans fondement). Terrain : prix median de la zone (Rapport
  // d'analyse n°26 de l'Observatoire) ; immeuble ou terrain de plus de
  // 2 000 m2 : aucun chiffre, avis de valeur sur visite (MANUAL_ESTIMATE).
  // La demande est enregistree et l'e-mail interne envoye dans tous les cas.
  if (body.type === "terrain" || body.type === "immeuble") {
    const land =
      body.type === "terrain"
        ? estimateLandPlot(body.commune, body.quartier, Number(body.landSurface))
        : null;
    const commun = {
      inputs: storedInputs(body),
      contact_email: body.contactEmail,
      contact_phone: body.contactPhone,
      session_id: body.sessionId,
      ip_hash: ipHash,
      locale: body.locale,
      rgpd_consent_at: rgpdConsentAt,
      contact_name: fullName || body.contactName || undefined,
      first_name: firstName || undefined,
      last_name: lastName || undefined,
      surface_total: typeof body.surfaceTotal === "number" ? body.surfaceTotal : undefined,
      works_level: body.worksLevel,
      message: body.message,
    };
    const mailCommun = {
      contactEmail: body.contactEmail,
      contactName: fullName || body.contactName,
      contactPhone: body.contactPhone,
      message: body.message,
      commune: emailPlace,
      type: body.type,
      surfaceLiving: usefulSurface,
      locale: body.locale,
    };
    if (!land || land.kind === "manual") {
      const zero = { low: 0, mid: 0, high: 0 };
      await persistEstimationRequest({
        ...commun,
        client_output: { price_low: 0, price_mid: 0, price_high: 0, confidence: "LOW" },
        internal_output: { reason: land ? land.reason : "building_manual" },
        engine: "manual_estimate",
      });
      // Fourchette nulle : seul l'e-mail interne part (aucun chiffre au visiteur).
      await sendEstimationEmails({ ...mailCommun, range: zero, engine: "manual_estimate" });
      return NextResponse.json({ error: "MANUAL_ESTIMATE" }, { status: 422 });
    }
    const landResult: EstimateResult = {
      range: { low: land.low, mid: land.mid, high: land.high },
      pricePerSqm: land.pricePerSqm,
      financing: null,
      helps: [],
    };
    const landSanity = checkEstimateSanity({ mid: land.mid, surface: usefulSurface, isLand: true });
    if (!landSanity.ok) return unrealisticResponse(landSanity.reason, body.commune, land.mid);
    await persistEstimationRequest({
      ...commun,
      client_output: { price_low: land.low, price_mid: land.mid, price_high: land.high, confidence: "MEDIUM" },
      internal_output: {
        method: "land_zone_2026",
        zone: land.zone,
        zone_label: land.zoneLabel,
        price_per_sqm: land.pricePerSqm,
        centre_factor: land.centreFactor,
        source: "Observatoire de l'Habitat, Rapport d'analyse n°26 (29 septembre 2026)",
      },
      engine: "land_zone_2026",
    });
    await sendEstimationEmails({ ...mailCommun, range: landResult.range, engine: "land_zone_2026" });
    return NextResponse.json({
      result: landResult,
      rate: null,
      engine: "land_zone_2026",
      confidence: "MEDIUM",
      basis,
      usedComparables: false,
    });
  }

  // Tente le moteur EVS pour LU résidentiel.
  const evsInputs = mapToEvsInputs(
    body as EstimateInput & {
      quartier?: string;
      parkingInterior?: number;
      parkingExterior?: number;
      works?: unknown;
    },
  );
  if (evsInputs) {
    // Sprint 2 : lookup donnees marche commune AVANT estimateEvs (le moteur
    // reste pur, sans I/O DB). Best-effort : toute erreur DB -> rentData
    // {null, null} -> moteur retombe sur son fallback hardcode.
    evsInputs.rentData = await fetchRentDataForCommune(evsInputs.commune);
    // Sprint Comparaison Directe : charge les ventes MAPA comparables (memes
    // commune + famille de type + regle 2 etats) en service_role. Best-effort :
    // si vide, le moteur reste 100% observatoire.
    evsInputs.comparablesPpsqm = await fetchComparablesForCommune(
      evsInputs.commune,
      evsInputs.type,
    );
    try {
      const evs = estimateEvs(evsInputs);
      // GARDE LU-ONLY (POL3-6) : le moteur EVS = Luxembourg uniquement.
      // On renvoie le message + un flag pour que le formulaire affiche le
      // CTA « Contactez-nous » — JAMAIS un nombre pour l'international.
      if (isCountryNotCoveredError(evs)) {
        return NextResponse.json(
          {
            error: "COUNTRY_NOT_COVERED",
            message: evs.message,
            engine: "evs_5_methods",
          },
          { status: 422 },
        );
      }
      // Horodatage du calcul (le moteur, pur, ne lit pas la date systeme).
      evs.internal_output.computed_at = new Date().toISOString();
      // 16 dec. 2026 : aucun chiffre (aucune donnee de prix, travaux a
      // prevoir au-dela du garde-fou, annee de calcul absente) : estimation
      // sur visite, comme les immeubles. Demande enregistree, e-mail interne.
      if (isManualEstimate(evs)) {
        await persistEstimationRequest({
          inputs: storedInputs(body),
          client_output: evs.client_output,
          internal_output: evs.internal_output,
          engine: "manual_estimate",
          contact_email: body.contactEmail,
          contact_phone: body.contactPhone,
          session_id: body.sessionId,
          ip_hash: ipHash,
          locale: body.locale,
          rgpd_consent_at: rgpdConsentAt,
          contact_name: fullName || body.contactName || undefined,
          first_name: firstName || undefined,
          last_name: lastName || undefined,
          surface_total: typeof body.surfaceTotal === "number" ? body.surfaceTotal : undefined,
          works_level: body.worksLevel,
          message: body.message,
        });
        await sendEstimationEmails({
          contactEmail: body.contactEmail,
          contactName: fullName || body.contactName,
          contactPhone: body.contactPhone,
          message: body.message,
          commune: emailPlace,
          type: body.type,
          surfaceLiving: evsInputs.surfaceLiving,
          range: { low: 0, mid: 0, high: 0 },
          engine: "manual_estimate",
          locale: body.locale,
        });
        return NextResponse.json({ error: "MANUAL_ESTIMATE" }, { status: 422 });
      }
      const pricePerSqm = Math.round(
        evs.internal_output.weighted_price / evsInputs.surfaceLiving,
      );
      const result: EstimateResult = {
        range: {
          low: evs.client_output.price_low,
          mid: evs.client_output.price_mid,
          high: evs.client_output.price_high,
        },
        pricePerSqm,
        financing: null,
        helps: [],
      };

      const sanity = checkEstimateSanity({
        mid: result.range.mid,
        surface: evsInputs.surfaceLiving,
        isLand: false,
      });
      if (!sanity.ok) return unrealisticResponse(sanity.reason, body.commune, result.range.mid);

      // Persistance audit trail. Bug C5-bis (juin 2026) : AWAIT obligatoire en
      // serverless Vercel — un `void` fire-and-forget laisse le runtime tuer le
      // process apres response avant que les INSERTs Supabase n'aient le temps
      // de s'executer. persistEstimationRequest a un try/catch interne (best-
      // effort, log + swallow), donc l'await ne propage jamais d'erreur au
      // visiteur. Garantit juste que la cascade des 4 fallbacks INSERT a le
      // temps de tenter sa chance avant le kill.
      await persistEstimationRequest({
        inputs: storedInputs(body),
        client_output: evs.client_output,
        internal_output: evs.internal_output,
        engine: "evs_5_methods",
        contact_email: body.contactEmail,
        contact_phone: body.contactPhone,
        session_id: body.sessionId,
        ip_hash: ipHash,
        locale: body.locale,
        rgpd_consent_at: rgpdConsentAt,
        // Sprint B1 : lead qualifie
        contact_name: fullName || body.contactName || undefined,
        // Sprint C10 : prenom / nom separes (back-compat split fait plus haut).
        first_name: firstName || undefined,
        last_name: lastName || undefined,
        surface_total: typeof body.surfaceTotal === "number" ? body.surfaceTotal : undefined,
        works_level: body.worksLevel,
        message: body.message,
        // Sprint C1 : Travaux detailles (3 colonnes plates pour stats admin).
        works_details: Array.isArray(body.worksDetails) ? body.worksDetails : undefined,
        works_year: typeof body.worksYear === "number" ? body.worksYear : undefined,
        works_amount: typeof body.worksAmount === "number" ? body.worksAmount : undefined,
        // Sprint C7 : 11 colonnes Observatoire (apartment).
        energy_class: typeof body.energy === "string" ? body.energy : undefined,
        condition: typeof body.condition === "string" ? body.condition : undefined,
        floor_type: typeof body.floorType === "string" ? body.floorType : undefined,
        atypical_type: typeof body.atypicalType === "string" ? body.atypicalType : undefined,
        vefa: typeof body.vefa === "boolean" ? body.vefa : undefined,
        parking_indoor: typeof body.parkingIndoor === "number" ? body.parkingIndoor : undefined,
        parking_outdoor: typeof body.parkingOutdoor === "number" ? body.parkingOutdoor : undefined,
        cellar: typeof body.cellar === "boolean" ? body.cellar : undefined,
        terrace_area: typeof body.terraceArea === "number" ? body.terraceArea : undefined,
        balcony_area: typeof body.balconyArea === "number" ? body.balconyArea : undefined,
        garden_area: typeof body.gardenArea === "number" ? body.gardenArea : undefined,
      });

      // Sprint B1 : emails client (confirmation + promesse rapport 48h ouvrees) +
      // interne (notification lead a Julien). Best-effort, jamais bloquant.
      // AWAIT obligatoire (serverless Vercel) : sans await le process est gele
      // apres la reponse et le mail n'est jamais envoye. La fonction a son
      // try/catch interne (Promise.allSettled) → ne throw jamais.
      await sendEstimationEmails({
        contactEmail: body.contactEmail,
        contactName: fullName || body.contactName,
        contactPhone: body.contactPhone,
        message: body.message,
        commune: emailPlace,
        type: body.type,
        surfaceLiving:
          typeof body.livingSurface === "number" ? body.livingSurface : undefined,
        range: result.range,
        engine: "evs_5_methods",
        locale: body.locale,
      });

      return NextResponse.json({
        result,
        rate: null,
        engine: "evs_5_methods",
        confidence: evs.client_output.confidence,
        // Booleen methodo UNIQUEMENT (jamais le nombre ni le detail des
        // ventes) : selectionne la variante de phrase methodo cote client.
        basis,
        usedComparables:
          evs.internal_output.methods.sales_comparison.applicable === true,
      });
    } catch (err) {
      console.error("[api/estimate] moteur 5 methodes en echec, repli sur le modele hedoniste", safeError(err));
      // Fallback gracieux : moteur hédoniste legacy.
    }
  }

  // Fallback : moteur hédoniste legacy (multi-pays + immeuble/terrain).
  // Taux BCE (nov. 2026) : derniere ligne "Statistiques BCE", sinon valeurs
  // de secours datees (lib/rates.ts). Durees proposees 20 a 30 ans : taux
  // moyen des prets a taux fixe de plus de 10 ans.
  const ecb = effectiveRates(await fetchLatestInterestRates());
  const rate = getRateForDuration(25, "fixed", { rates: ecb.rates });

  const result = estimateProperty(body as EstimateInput, rate);
  if (result.financing) result.financing.rateMonth = ecb.month;

  const sanity = checkEstimateSanity({
    mid: result.range.mid,
    surface: usefulSurface,
    isLand,
  });
  if (!sanity.ok) return unrealisticResponse(sanity.reason, body.commune, result.range.mid);

  // Bug C5-bis : AWAIT obligatoire (cf. branche EVS plus haut). Same reason.
  await persistEstimationRequest({
    inputs: storedInputs(body),
    client_output: result.range,
    internal_output: { rate_used: rate, helps: result.helps, financing: result.financing },
    engine: "hedonic_legacy",
    contact_email: body.contactEmail,
    contact_phone: body.contactPhone,
    session_id: body.sessionId,
    ip_hash: ipHash,
    locale: body.locale,
    rgpd_consent_at: rgpdConsentAt,
    // Sprint B1 : lead qualifie
    contact_name: fullName || body.contactName,
    // Sprint C10 : prenom / nom separes.
    first_name: firstName || undefined,
    last_name: lastName || undefined,
    surface_total: typeof body.surfaceTotal === "number" ? body.surfaceTotal : undefined,
    works_level: body.worksLevel,
    message: body.message,
  });

  // Sprint B1 : emails client + interne (cf. branche EVS ci-dessus).
  // AWAIT obligatoire (serverless Vercel) — cf. note branche EVS.
  await sendEstimationEmails({
    contactEmail: body.contactEmail,
    contactName: fullName || body.contactName,
    contactPhone: body.contactPhone,
    message: body.message,
    commune: emailPlace,
    type: body.type,
    surfaceLiving:
      typeof body.livingSurface === "number" ? body.livingSurface : undefined,
    range: result.range,
    engine: "hedonic_legacy",
    locale: body.locale,
  });

  return NextResponse.json({ result, rate, engine: "hedonic_legacy", basis });
}

export const dynamic = "force-dynamic";

// Sante des formulaires (oct. 2026) : chaque envoi est compte par resultat.
export const POST = withFormEvents("estimate", handlePost);
