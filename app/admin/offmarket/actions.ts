"use server";

import { scellerFormulaire } from "@/lib/security/formulaires-crypto";
import { ajouterAuSuivi } from "@/lib/admin/suivi";
import { revalidateSitemaps } from "@/lib/sitemaps";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { supabaseService } from "@/lib/supabase-service";
import { requireAdmin } from "@/lib/admin/require-admin";
import { ActionFailure, dbFailure, runAction, sessionFailure, type ActionResult as AdminActionResult } from "@/lib/admin/action-result";
import { effacerPhotosOffmarket } from "@/lib/admin/offmarket-fichiers";
import {
  generateOffmarketReference,
  isOffmarketType,
  offmarketHasPrice,
  type OffmarketStatus,
  type PropertyType,
  type RequestStatus,
} from "@/lib/admin/offmarket";
// Etape 0 (dec. 2026) : traduction par Claude (claude-sonnet-5-5), Mistral retire.
import { translateFields } from "@/lib/claude/translate-fields";
import { recordClaudeUsage } from "@/lib/claude/record";
import { CLAUDE_MODEL } from "@/lib/claude/pricing";
import { formatPrice as formatPriceShared, parseDecimalInput } from "@/lib/format/numbers";
import { assertAdminAction } from "@/lib/admin/require-admin";
import { getTranslations } from "next-intl/server";
import { checkInput, checkLengths, inputMessage } from "@/lib/admin/input-guard";
import { boundedJson, isHttpsUrl, isRowId, isVideoUrl } from "@/lib/validators/input";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { safeError } from "@/lib/security/safe-log";
import { logSensitive } from "@/lib/security/journal";

// Messages renvoyés à l'écran (next-intl, namespace admin_offmarket).
function adminT() {
  return getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_offmarket" });
}

// Colonnes potentiellement absentes selon l'état d'application des migrations.
// Si Postgres remonte "column does not exist" sur l'une d'elles, on la retire
// du payload et on réessaie : permet au BO de fonctionner même si Julien
// n'a pas encore appliqué les dernières migrations SQL.
const OPTIONAL_OFFMARKET_COLUMNS = [
  // Sprint I18N : colonnes traduites auto (migration 20260526_offmarket_i18n_full).
  // Tolerance retry si la migration n'a pas encore ete appliquee.
  "title_en",
  "title_de",
  "description_en",
  "description_de",
  "short_pitch_en",
  "short_pitch_de",
  "highlights_en",
  "highlights_de",
  "sub_type",
  "surface_utile",
  "surface_ponderee",
  "bureaux",
  "wc",
  "douches",
  "cuisine",
  "cuisine_m2",
  "locaux_stockage",
  "buanderie",
  "dressing",
  "terrasse_m2",
  "balcon_m2",
  "jardin_m2",
  "has_piscine",
  "parking_exterieur",
  "parking_interieur",
  "box",
  "garage",
  "price_mode",
  "price_min",
  "price_max",
  "price_custom_text",
  "price_on_demand",
  "video_url",
  "is_coup_de_coeur",
  "composition_commerces",
  "composition_bureaux",
  "composition_logements",
  "prestations",
  "features",
  "photo_urls",
  "exclusive_until",
  "signed_mandate_url",
  "city_real",
  "region",
  "surface_terrain_ares",
  "transaction",
  "price_estimate",
  "price_label",
  "reference",
  "status",
  "property_type",
  "photos_locked",
];

function extractMissingColumn(err: unknown): string | null {
  // L'erreur de Supabase est un objet simple, pas une Error ; pour une colonne
  // absente d'une ecriture, elle dit « Could not find the 'x' column ».
  const msg = String((err as { message?: unknown } | null)?.message ?? err);
  const m = msg.match(/column "?(?:[a-z_]+\.)?([a-z_]+)"? .*does not exist/i) ?? msg.match(/could not find the '([a-z_]+)' column/i);
  return m?.[1] ?? null;
}

async function insertWithRetry(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  table: string,
  payload: Record<string, unknown>,
) {
  const attempt = { ...payload };
  for (let i = 0; i < 10; i++) {
    const { data, error } = await supabase.from(table).insert(attempt).select("id").single();
    if (!error) return { data, error: null };
    const col = extractMissingColumn(error);
    if (col && OPTIONAL_OFFMARKET_COLUMNS.includes(col)) {
      console.warn(`[insertWithRetry] colonne ${col} absente, nouvel essai sans`);
      delete attempt[col];
      continue;
    }
    return { data: null, error };
  }
  return { data: null, error: new Error("Trop de tentatives") };
}

async function updateWithRetry(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  table: string,
  payload: Record<string, unknown>,
  id: string,
) {
  const attempt = { ...payload };
  for (let i = 0; i < 10; i++) {
    const { data, error } = await supabase.from(table).update(attempt).eq("id", id).select("id");
    // Aucune ligne modifiee (C11) : fiche effacee entre-temps, jamais « enregistre ».
    if (!error) return { error: data?.length ? null : { code: "PGRST116" } };
    const col = extractMissingColumn(error);
    if (col && OPTIONAL_OFFMARKET_COLUMNS.includes(col)) {
      console.warn(`[updateWithRetry] colonne ${col} absente, nouvel essai sans`);
      delete attempt[col];
      continue;
    }
    return { error };
  }
  return { error: new Error("Trop de tentatives") };
}

// Auto-traduction des champs FR -> EN + DE au save.
// Lecture des champs FR depuis le payload (title, description, short_pitch),
// appel Claude en parallele (2 langues), ajout des 6 colonnes _en/_de dans
// le payload. Si Claude echoue : console.warn + payload non modifie -> les
// anciennes valeurs EN/DE en DB sont preservees (updateWithRetry ne touche
// pas ce qui n'est pas dans le payload). Jamais bloquant pour le save FR.
//
// Pour UPDATE partiel : ne traduit QUE les champs presents dans le payload
// (formData a explicitement envoye ces fields, donc edition delibérée).
// 26 dec. 2026 (defaut 11) : un texte d'annonce ne part vers l'IA qu'avec
// l'accord de Julien (lib/ia/accord.ts) ; ici, aucun : la traduction est
// bloquee. Le resultat est rendu pour afficher un message clair.
// Serie 4 (26 dec.) : le message dit aussi POURQUOI (formule qui presente
// une personne, nom d'un contact, donnee personnelle), sans jamais mettre le
// passage dans l'adresse de la page (il finirait dans les journaux d'acces).
type TraductionOffmarket = "bloquee" | "bloquee_formule" | "bloquee_contact" | "bloquee_donnee" | "indisponible" | null;

// Audit B11 (28 dec.) : la traduction se fait par le bouton de la fiche
// (apercu puis accord), et les textes anglais et allemands se modifient a la
// main. Ici, seul un texte francais CHANGE dont l'anglais ou l'allemand n'a pas
// suivi est signale : une fiche enregistree sans changement ne dit plus rien.
async function attachI18nTranslations(
  payload: Record<string, unknown>,
  avant: Record<string, unknown> | null,
): Promise<TraductionOffmarket> {
  const rempli = (v: unknown) => (Array.isArray(v) ? v.length > 0 : typeof v === "string" && v.trim() !== "");
  const change = (k: string) => JSON.stringify(payload[k] ?? null) !== JSON.stringify(avant?.[k] ?? null);
  const aTraduire = (k: string) => change(k) && !["en", "de"].every((l) => rempli(payload[`${k}_${l}`]) && change(`${k}_${l}`));
  const fr: Record<string, string | null | undefined> = {};
  for (const k of ["title", "description", "short_pitch"]) {
    const v = payload[k];
    if (typeof v === "string" && aTraduire(k)) fr[k] = v;
  }

  // Sprint UI-I18N : highlights traduits par item via translateFields.
  // Encodage via cles hl_0, hl_1, ..., hl_N pour preserver l'ordre.
  // Si highlights est array non vide, on enrichit fr avec ces cles.
  const hlSource =
    Array.isArray(payload.highlights) && aTraduire("highlights")
      ? (payload.highlights as unknown[]).filter(
          (h): h is string => typeof h === "string" && h.trim().length > 0,
        )
      : null;
  if (hlSource && hlSource.length > 0) {
    hlSource.forEach((h, i) => {
      fr[`hl_${i}`] = h;
    });
  }

  if (Object.keys(fr).length === 0) return null;

  try {
    const [enR, deR] = await Promise.all([translateFields(fr, "en"), translateFields(fr, "de")]);
    await Promise.all([recordClaudeUsage("traduction", CLAUDE_MODEL, enR.usage, { champs: enR.champs }), recordClaudeUsage("traduction", CLAUDE_MODEL, deR.usage, { champs: deR.champs })]);
    if (!enR.ok || !deR.ok) {
      // Valeurs anglaises et allemandes deja en base conservees.
      console.warn("[translate] Claude indisponible pour l'off-market, valeurs EN/DE conservees", { code: !enR.ok ? enR.code : (deR as { code: string }).code });
      // Refus de la passerelle (pas d'accord, texte douteux) : « bloquee » ;
      // reseau, cle ou credit : « indisponible ».
      const raison = !enR.ok ? enR.raison : !deR.ok ? deR.raison : undefined;
      const code = !enR.ok ? enR.code : !deR.ok ? deR.code : undefined;
      if (raison === "barriere_formule") return "bloquee_formule";
      if (raison === "barriere_contact") return "bloquee_contact";
      if (raison === "barriere_donnee") return "bloquee_donnee";
      return raison?.startsWith("accord_") || code === "doubt" ? "bloquee" : "indisponible";
    }
    const en = enR.values;
    const de = deR.values;
    for (const key of Object.keys(fr)) {
      // Cles hl_<i> : on reconstruit l'array highlights_<lang> au passage.
      if (key.startsWith("hl_")) continue;
      if (en[key]) payload[`${key}_en`] = en[key];
      if (de[key]) payload[`${key}_de`] = de[key];
    }
    // Reconstruction des arrays highlights_en/_de.
    if (hlSource && hlSource.length > 0) {
      const enArr: string[] = [];
      const deArr: string[] = [];
      for (let i = 0; i < hlSource.length; i++) {
        const key = `hl_${i}`;
        enArr.push(en[key] ?? hlSource[i]);
        deArr.push(de[key] ?? hlSource[i]);
      }
      payload.highlights_en = enArr;
      payload.highlights_de = deArr;
    }
    return null;
  } catch (e) {
    console.warn("[translate] Claude indisponible pour l'off-market, valeurs EN/DE conservees", safeError(e));
    // Pas de modification du payload : les colonnes _en/_de NE sont PAS
    // ajoutees -> updateWithRetry ne les touchera pas, les valeurs DB
    // existantes sont preservees.
  }
  return "indisponible";
}

export type ActionResult = { ok: true; id?: string } | { ok: false; error: string };

// Longueur maximale de chaque champ du formulaire (500 par defaut).
const OFFMARKET_LIMITS: Record<string, number> = {
  title: 300,
  short_description: 3000,
  full_description: 50000,
  title_en: 300,
  title_de: 300,
  short_pitch_en: 3000,
  short_pitch_de: 3000,
  description_en: 50000,
  description_de: 50000,
  highlights_en: 10000,
  highlights_de: 10000,
  prestations: 10000,
  video_url: 2000,
  signed_mandate_url: 2000,
  composition_commerces: 50000,
  composition_bureaux: 50000,
  composition_logements: 50000,
};
const PRICE_MODES = ["exact", "range", "custom", "on_request", "on_demand"] as const;

/** Saisie refusee (texte trop long, adresse de video non https), ou null. */
async function offmarketFormIssue(formData: FormData): Promise<string | null> {
  const tooLong = await checkLengths(formData.entries(), OFFMARKET_LIMITS, 500);
  if (tooLong) return tooLong;
  const video = str(formData.get("video_url"));
  if (video && !isVideoUrl(video)) return inputMessage("value");
  const mandat = str(formData.get("signed_mandate_url"));
  return mandat && !isHttpsUrl(mandat) ? (await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_complements" }))("mandat_signe_adresse") : null;
}

const ALLOWED_STATUSES: OffmarketStatus[] = ["draft", "published", "sold", "withdrawn"];

// parseDecimalInput tolere virgule ET point (mission "surfaces decimales,
// formats de nombres...") : necessaire depuis que les champs surface sont
// passes en saisie texte libre pour accepter la virgule au clavier.
function num(value: FormDataEntryValue | null): number | null {
  if (value == null || value instanceof File) return null;
  return parseDecimalInput(value);
}

function str(value: FormDataEntryValue | null): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

function arr(value: FormDataEntryValue | null): string[] {
  if (!value) return [];
  return String(value)
    .split(/[,\n]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

function bool(value: FormDataEntryValue | null): boolean {
  return value === "on" || value === "true";
}

function buildOffmarketPayload(formData: FormData, propertyType: PropertyType, status: OffmarketStatus, reference: string) {
  const surfaceTerrain = num(formData.get("surface_terrain"));
  const rawPriceMode = PRICE_MODES.find((m) => m === str(formData.get("price_mode"))) ?? "exact";
  const priceOnDemandFlag = bool(formData.get("price_on_demand"));
  // POL3-5 : la case « Prix sur demande » prime et synchronise price_mode.
  //   cochée   → price_on_demand=true,  price_mode='on_demand'
  //   décochée → price_on_demand=false, price_mode='exact'
  //              (sauf si déjà 'range' → on conserve 'range')
  const priceMode: "exact" | "range" | "custom" | "on_request" | "on_demand" =
    priceOnDemandFlag
      ? "on_demand"
      : rawPriceMode === "on_demand"
        ? "exact"
        : rawPriceMode;
  const transaction: "sale" | "rent" =
    str(formData.get("transaction")) === "rent" ? "rent" : "sale";
  const priceLabelByMode = computePriceLabel(priceMode, formData, transaction);

  return {
    reference,
    status,
    title: str(formData.get("title")) ?? "Sans titre",
    internal_ref: reference,
    property_type: propertyType,
    type: propertyType,
    transaction,
    sub_type: str(formData.get("sub_type")),
    country: str(formData.get("country")) ?? "LU",
    region: str(formData.get("region")),
    city_label: str(formData.get("city_anonymized")) ?? "Confidentiel",
    city_real: str(formData.get("city_real")),

    // Surfaces
    surface_hab: num(formData.get("surface_habitable")),
    surface_utile: num(formData.get("surface_utile")),
    surface_ponderee: num(formData.get("surface_ponderee")),
    surface_terrain: surfaceTerrain,
    surface_terrain_ares: surfaceTerrain ? surfaceTerrain / 100 : null,

    // Pièces
    bedrooms: num(formData.get("chambres")),
    bureaux: num(formData.get("bureaux")),
    bathrooms: num(formData.get("salles_de_bain")),
    douches: num(formData.get("douches")),
    wc: num(formData.get("wc")),
    locaux_stockage: num(formData.get("locaux_stockage")),
    buanderie: bool(formData.get("buanderie")),
    dressing: bool(formData.get("dressing")),
    cuisine: bool(formData.get("cuisine")),
    cuisine_m2: num(formData.get("cuisine_m2")),

    // Extérieurs
    terrasse_m2: num(formData.get("terrasse_m2")),
    balcon_m2: num(formData.get("balcon_m2")),
    jardin_m2: num(formData.get("jardin_m2")),
    has_piscine: bool(formData.get("has_piscine")),

    // Stationnement
    parking_exterieur: num(formData.get("parking_exterieur")),
    parking_interieur: num(formData.get("parking_interieur")),
    box: num(formData.get("box")),
    garage: num(formData.get("garage")),

    // Énergie + prestations
    energy_class: str(formData.get("classe_energetique")),
    highlights: arr(formData.get("prestations")),
    prestations: arr(formData.get("prestations")),

    // Prix : mode + champs liés
    price_mode: priceMode,
    price_estimate: num(formData.get("price_estimate")),
    price_min: num(formData.get("price_min")),
    price_max: num(formData.get("price_max")),
    price_custom_text: str(formData.get("price_custom_text")),
    // price_label : conservé pour compat back-office / exports, JAMAIS lu
    // par l'affichage public (PropertyPrice ignore price_label).
    price_label: priceLabelByMode,
    // POL3-5 : price_display devient strictement numérique (prix exact)
    // ou null. PropertyPrice ne s'en sert qu'en dernier recours (étape 6)
    // et parse un nombre : plus jamais de libellé legacy stocké ici.
    price_display:
      priceMode === "exact"
        ? (num(formData.get("price_estimate"))?.toString() ?? null)
        : null,
    // POL2-9 / POL3-5 : drapeau "Prix sur demande" (masque le prix
    // public). Décoché par défaut ⇒ false ⇒ prix réel affiché.
    price_on_demand: priceOnDemandFlag,

    // Contenu
    short_pitch: str(formData.get("short_description")),
    description: str(formData.get("full_description")),
    // Textes anglais et allemands, modifiables dans la fiche (audit B11).
    title_en: str(formData.get("title_en")),
    title_de: str(formData.get("title_de")),
    short_pitch_en: str(formData.get("short_pitch_en")),
    short_pitch_de: str(formData.get("short_pitch_de")),
    description_en: str(formData.get("description_en")),
    description_de: str(formData.get("description_de")),
    highlights_en: formData.has("highlights_en") ? arr(formData.get("highlights_en")) : null,
    highlights_de: formData.has("highlights_de") ? arr(formData.get("highlights_de")) : null,
    // POL2-10 : URL vidéo de présentation (colonne optionnelle tolérante).
    video_url: str(formData.get("video_url")),

    // Workflow
    photos_locked: bool(formData.get("photos_locked")),
    is_published: status === "published",
    exclusive_until: str(formData.get("exclusive_until")),
    // Audit IA43 : saisi depuis toujours, jamais enregistre.
    signed_mandate_url: str(formData.get("signed_mandate_url")),
    display_order: num(formData.get("display_order")) ?? 100,
    is_coup_de_coeur: bool(formData.get("is_coup_de_coeur")),
  };
}

/** Cases du formulaire, chacune avec sa sentinelle `<case>_present` (OffmarketForm.tsx). */
const CASES_A_COCHER = ["is_coup_de_coeur", "photos_locked", "buanderie", "dressing", "cuisine", "has_piscine"] as const;

// ─── Update payload (non destructif) ─────────────────────────────────────────
// Construit un payload UPDATE qui ne contient QUE les champs réellement
// présents dans formData. Les onglets démontés ne wipent plus les colonnes
// hors-onglet. La reference est conservée depuis existing, jamais régénérée.
function buildOffmarketUpdatePayload(
  formData: FormData,
  existing: Record<string, unknown>,
  propertyType: PropertyType,
  status: OffmarketStatus,
): Record<string, unknown> {
  // Génère le payload "naïf" (avec fallbacks destructifs)
  const naive: Record<string, unknown> = buildOffmarketPayload(formData, propertyType, status, String(existing.reference ?? ""));

  // Map des colonnes DB qui sont écrites depuis un champ form au nom différent.
  // Sans ça, formData.has(columnKey) renvoie false → la valeur de l'édition
  // est ignorée et on garde stupidement existing.
  const COLUMN_TO_FORM_FIELD: Record<string, string> = {
    city_label: "city_anonymized",
    surface_hab: "surface_habitable",
    bedrooms: "chambres",
    bathrooms: "salles_de_bain",
    energy_class: "classe_energetique",
    highlights: "prestations",
    short_pitch: "short_description",
    description: "full_description",
  };

  // Clés purement calculées (pas de champ form correspondant) : il faut TOUJOURS
  // prendre la valeur recalculée de naive, jamais existing (sinon figées/stale).
  const ALWAYS_FROM_NAIVE = new Set([
    // Calcule depuis surface_terrain : seulement quand ce champ est envoye,
    // sinon un autre onglet le viderait (28 dec. 2026).
    ...(formData.has("surface_terrain") ? ["surface_terrain_ares"] : []),
    // Calcules depuis la partie Prix : gardes tels quels, ils montraient
    // l'ancien prix exact sur le site apres un changement de mode.
    ...(formData.has("price_mode") ? ["price_display", "price_label"] : []),
    "is_published",
    "type",
  ]);

  // Liste des champs qu'on doit comparer entre formData et existing.
  // Pour chaque champ : si la clé n'est PAS présente dans formData, on garde
  // existing[key] au lieu d'écraser avec le fallback.
  const payload: Record<string, unknown> = {};
  for (const key of Object.keys(naive)) {
    // Clés purement calculées : toujours la valeur fraîche de naive.
    if (ALWAYS_FROM_NAIVE.has(key)) {
      payload[key] = naive[key];
      continue;
    }
    // Pour les autres, tester la présence du champ form (avec mapping si besoin).
    const formField = COLUMN_TO_FORM_FIELD[key] ?? key;
    const formHasField = formData.has(formField);
    if (formHasField) {
      payload[key] = naive[key];
    } else if (key in existing) {
      payload[key] = existing[key];
    }
    // sinon : on n'ajoute rien (Supabase ne touche pas la colonne)
  }

  // Ancienne fiche en texte libre dont price_display repete ce meme texte : le
  // site montre son montant aujourd'hui, il reste tant que le texte ne change
  // pas. Meme regle que la vue publique (SQL 80c) et que le SQL 80f.
  const texteLibre = payload.price_mode === "custom" ? payload.price_custom_text : null;
  if (texteLibre && typeof existing.price_display === "string" && existing.price_display.trim() === texteLibre) {
    payload.price_display = existing.price_display;
  }

  // POL2-9 : price_on_demand. Une case décochée n'envoie AUCUNE entrée
  // FormData → la boucle ci-dessus garderait existing. La sentinelle
  // `price_on_demand_present` (hidden, toujours soumise quand l'onglet
  // Prix est monté) permet de distinguer "case décochée" (→ false) d'un
  // onglet jamais affiché (→ valeur DB conservée).
  if (formData.has("price_on_demand_present")) {
    payload.price_on_demand = bool(formData.get("price_on_demand"));
  } else if ("price_on_demand" in existing) {
    payload.price_on_demand = existing.price_on_demand;
  } else {
    delete payload.price_on_demand;
  }

  // Meme regle pour toutes les cases a cocher (28 dec. 2026) : la sentinelle
  // `<case>_present` dit que la case etait a l'ecran ; decochee, elle est
  // enregistree a false. Sans sentinelle, la valeur en base est gardee.
  for (const key of CASES_A_COCHER) {
    if (formData.has(`${key}_present`)) payload[key] = bool(formData.get(key));
  }

  // reference : TOUJOURS utiliser existing.reference en édition
  // (sécurité même si formData.has("reference") par accident)
  if (existing.reference) {
    payload.reference = existing.reference;
    payload.internal_ref = existing.reference;
  }

  // status : toujours utiliser la valeur résolue côté action
  payload.status = status;
  payload.property_type = propertyType;
  payload.type = propertyType;

  return payload;
}

function parseCompositionFromFormData(formData: FormData): {
  composition_commerces: unknown[];
  composition_bureaux: unknown[];
  composition_logements: unknown[];
} {
  const parse = (key: string): unknown[] => {
    const raw = str(formData.get(key));
    if (!raw) return [];
    try {
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? (boundedJson(arr, { maxItems: 500, maxString: 5000 }) as unknown[]) : [];
    } catch {
      return [];
    }
  };
  return {
    composition_commerces: parse("composition_commerces"),
    composition_bureaux: parse("composition_bureaux"),
    composition_logements: parse("composition_logements"),
  };
}

function computePriceLabel(
  mode: "exact" | "range" | "custom" | "on_request" | "on_demand",
  formData: FormData,
  transaction: "sale" | "rent" = "sale",
): string {
  const fmt = (n: number) => formatPriceShared(n, "fr");
  // Aligné sur PropertyCard.formatPrice (circuit classique) : suffixe
  // "/ mois" pour les locations, jamais pour les ventes ni "sur demande".
  const suffix = transaction === "rent" ? " / mois" : "";

  if (mode === "on_demand") {
    return "Prix sur demande";
  }
  if (mode === "exact") {
    const estimate = num(formData.get("price_estimate"));
    return estimate ? fmt(estimate) + suffix : "Prix sur demande";
  }
  if (mode === "range") {
    const min = num(formData.get("price_min"));
    const max = num(formData.get("price_max"));
    if (min && max) return `${fmt(min)} - ${fmt(max)}${suffix}`;
    if (min) return `À partir de ${fmt(min)}${suffix}`;
    if (max) return `Jusqu'à ${fmt(max)}${suffix}`;
    return "Prix sur demande";
  }
  if (mode === "custom") {
    return str(formData.get("price_custom_text")) ?? "Prix sur demande";
  }
  return "Prix sur demande";
}

async function audit(
  propertyId: string | null,
  action: string,
  details?: Record<string, unknown>,
) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    await supabase.from("offmarket_audit_log").insert({
      property_id: propertyId,
      user_id: user?.id ?? null,
      action,
      details: details ?? null,
    });
    // Journal de securite : le bien, jamais les demandes recues.
    if (action.startsWith("offmarket.")) {
      const status = typeof details?.status === "string" ? `_${details.status}` : "";
      await logSensitive({ actor: user?.email, action: action === "offmarket.delete" ? "delete" : "property", detail: `${action.replace(".", "_")}${status}`, target: "properties_offmarket", id: propertyId });
    }
  } catch (error) {
    console.error("[audit] failed", safeError(error));
  }
}

export async function createOffmarket(formData: FormData): Promise<ActionResult> {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/admin/login");
  }
  const issue = await offmarketFormIssue(formData);
  if (issue) return { ok: false, error: issue };

  const propertyType = str(formData.get("property_type")) as PropertyType | null;
  if (!propertyType || !isOffmarketType(propertyType)) {
    return { ok: false, error: (await adminT())("actions.invalidType") };
  }

  const requestedStatus = str(formData.get("status"));
  const status: OffmarketStatus = ALLOWED_STATUSES.includes(
    requestedStatus as OffmarketStatus,
  )
    ? (requestedStatus as OffmarketStatus)
    : "draft";

  const reference = str(formData.get("reference")) ?? generateOffmarketReference();
  const payload: Record<string, unknown> = {
    ...buildOffmarketPayload(formData, propertyType, status, reference),
    created_by: user!.id,
  };

  Object.assign(payload, parseCompositionFromFormData(formData));

  // Sprint I18N (Claude depuis dec. 2026) : auto-traduction des champs FR vers EN+DE
  // avant l'INSERT. Idempotent et tolerant (cf. attachI18nTranslations).
  const traduction = await attachI18nTranslations(payload, null);

  const { data, error } = await insertWithRetry(supabase, "properties_offmarket", payload);

  if (error || !data) {
    return {
      ok: false,
      error: (await dbFailure(error ?? { code: "PGRST116" }, "createOffmarket")).message,
    };
  }

  await audit(data.id, "offmarket.create", { reference, status });
  revalidatePath("/admin/offmarket");
  revalidateOffmarketPublic(data.id);
  redirect(`/admin/offmarket/${data.id}/edit?created=1${traduction ? `&traduction=${traduction}` : ""}`);
}

/**
 * Pages publiques d'un bien off-market (oct. 2026, quotas Vercel) : liste,
 * page du bien et accueil (coups de coeur) dans les trois langues, sitemap ;
 * depuis nov. 2026 aussi ARCOVA et les autres pages off-market (bloc
 * « Autres opportunites off-market »).
 * Seule source de rafraichissement : la minuterie de secours est de 30 jours.
 */
function revalidateOffmarketPublic(id: string): void {
  for (const locale of ["fr", "en", "de"]) {
    revalidatePath(`/${locale}/off-market`);
    revalidatePath(`/${locale}/off-market/${id}`);
    // Nov. 2026 : bloc « Autres opportunites off-market » sur ARCOVA.
    revalidatePath(`/${locale}/off-market/arcova`);
    revalidatePath(`/${locale}`);
  }
  // Et sur les pages des autres opportunites (peu nombreuses), regenerees
  // a la visite suivante.
  revalidatePath("/[locale]/off-market/[id]", "page");
  revalidateSitemaps(["off-market"]);
}

export async function updateOffmarket(id: string, formData: FormData): Promise<ActionResult> {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  if (!isRowId(id)) return { ok: false, error: await inputMessage("id") };
  const issue = await offmarketFormIssue(formData);
  if (issue) return { ok: false, error: issue };

  const propertyType = str(formData.get("property_type")) as PropertyType | null;
  if (!propertyType || !isOffmarketType(propertyType)) {
    return { ok: false, error: (await adminT())("actions.invalidType") };
  }

  // Lecture de la row existante pour merge non destructif
  const { data: existing, error: fetchErr } = await supabase
    .from("properties_offmarket")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (fetchErr) return { ok: false, error: (await dbFailure(fetchErr, "updateOffmarket")).message };
  if (!existing) {
    return { ok: false, error: (await adminT())("actions.notFound") };
  }
  const avant = existing as Record<string, unknown>;

  // Statut : seul l'onglet Identification l'envoie. Absent du formulaire, le
  // statut en base est garde (28 dec. 2026) ; une valeur inconnue vaut brouillon.
  // Audit IA64 : sans changement par rapport au statut montre a l'ouverture, il
  // n'est pas ecrit non plus (fiche retiree entre-temps depuis un autre onglet).
  const statutEnvoye = formData.has("status") && (!formData.has("status_from") || str(formData.get("status")) !== str(formData.get("status_from")));
  const requestedStatus = statutEnvoye ? str(formData.get("status")) : avant.status;
  const status: OffmarketStatus = ALLOWED_STATUSES.includes(
    requestedStatus as OffmarketStatus,
  )
    ? (requestedStatus as OffmarketStatus)
    : "draft";

  const reference = str(formData.get("reference")) ?? generateOffmarketReference();
  const payload = buildOffmarketUpdatePayload(formData, avant, propertyType, status);
  // Composition de l'immeuble : seulement les listes envoyees par l'onglet affiche.
  for (const [cle, liste] of Object.entries(parseCompositionFromFormData(formData))) {
    if (formData.has(cle)) payload[cle] = liste;
  }

  // Garde serveur : refuse status='published' sans champs critiques.
  // Publication demandee : on juge la fiche telle qu'elle sera enregistree
  // (base completee par le formulaire, qui envoie ses quatre onglets : IA42).
  // Fiche deja publiee, enregistree sans changer le statut : elle le reste,
  // sauf si cet enregistrement retire un champ critique qu'elle avait.
  if (status === "published") {
    const t = await adminT();
    const manquants = (f: Record<string, unknown>): string[] => {
      const missing: string[] = [];
      if (!f.title) missing.push(t("guard.missingTitle"));
      if (!f.country) missing.push(t("guard.missingCountry"));
      if (!f.property_type) missing.push(t("guard.missingType"));
      if (!offmarketHasPrice(f)) missing.push(t("guard.missingPrice"));
      return missing;
    };
    const deja = manquants(avant);
    const apres = manquants({ ...avant, ...payload });
    const missing = statutEnvoye ? apres : apres.filter((m) => !deja.includes(m));
    if (missing.length > 0) {
      return {
        ok: false,
        error: t("actions.publishBlocked", { fields: missing.join(", ") }),
      };
    }
  }

  // Textes anglais et allemands : compares a la fiche en base, donc un texte
  // francais inchange ne demande aucune traduction.
  const traduction = await attachI18nTranslations(payload, avant);

  const { error } = await updateWithRetry(supabase, "properties_offmarket", payload, id);

  if (error) {
    return {
      ok: false,
      error: (await dbFailure(error, "updateOffmarket")).message,
    };
  }

  await audit(id, "offmarket.update", { reference, status });
  revalidatePath("/admin/offmarket");
  revalidatePath(`/admin/offmarket/${id}/edit`);
  revalidateOffmarketPublic(id);
  // Traduction bloquee ou en echec : la page le dit clairement (defaut 11).
  if (traduction) redirect(`/admin/offmarket/${id}/edit?traduction=${traduction}`);
  return { ok: true, id };
}

async function deleteOffmarketImpl(id: string) {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const { data: fiche, error: lectureErr } = await supabase.from("properties_offmarket").select("*").eq("id", id).maybeSingle();
  if (lectureErr) throw await dbFailure(lectureErr, "deleteOffmarket");
  if (!fiche) throw new ActionFailure((await adminT())("actions.notFound"));
  // E36 : les photos d'abord. Restees en ligne, plus rien ne les retrouverait
  // une fois la fiche effacee.
  if (!(await effacerPhotosOffmarket(supabaseService(), id, fiche))) {
    throw new ActionFailure((await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_complements" }))("medias_restent"));
  }
  const { data: effacees, error } = await supabase
    .from("properties_offmarket")
    .delete()
    .eq("id", id)
    .select("id");
  if (error) throw await dbFailure(error, "deleteOffmarket");
  if (!effacees?.length) throw new ActionFailure((await adminT())("actions.notFound"));
  await audit(id, "offmarket.delete");
  revalidatePath("/admin/offmarket");
  revalidateOffmarketPublic(id);
  redirect("/admin/offmarket");
}

// uploadOffmarketPhotos / reorderOffmarketPhotos retirees (decision Julien,
// 2026-09-18) : un bien off-market n'a jamais de photo, la fiche publique
// affiche toujours le placeholder OFF MARKET. Plus aucune Server Action de
// ce fichier n'ecrit dans le bucket "offmarket-photos". Les colonnes
// cover_image_url / gallery_urls / photo_urls restent en base (non
// supprimees) mais ne sont plus alimentees ni lues cote public.

const ALLOWED_REQUEST_STATUSES: RequestStatus[] = [
  "pending",
  "qualified",
  "nda_sent",
  "nda_signed",
  "dossier_sent",
  "visit_scheduled",
  "rejected",
];

async function updateRequestStatusImpl(
  requestId: string,
  status: string,
  notes: string | null = null,
) {
  if (!ALLOWED_REQUEST_STATUSES.includes(status as RequestStatus)) {
    throw new ActionFailure((await adminT())("actions.invalidStatus"));
  }
  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await adminT())("actions.unauthorized"));
  const supabase = supabaseService();
  const update: Record<string, unknown> = { status };
  if (notes !== null) update.notes_admin = notes;

  const { data, error } = await supabase
    .from("offmarket_requests")
    .update(scellerFormulaire("offmarket_requests", update))
    .eq("id", requestId)
    .select("property_id")
    .single();

  if (error) throw await dbFailure(error, "offmarket_requests");
  await audit(data?.property_id ?? null, "request.status_change", {
    request_id: requestId,
    status,
  });
  revalidatePath("/admin/offmarket/requests");
  if (data?.property_id) {
    revalidatePath(`/admin/offmarket/${data.property_id}/requests`);
  }
}

async function updateRequestNotesImpl(requestId: string, notes: string) {
  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await adminT())("actions.unauthorized"));
  const supabase = supabaseService();
  const { data, error } = await supabase
    .from("offmarket_requests")
    .update(scellerFormulaire("offmarket_requests", { notes_admin: notes }))
    .eq("id", requestId)
    .select("property_id")
    .single();
  if (error) throw await dbFailure(error, "offmarket_requests");
  await audit(data?.property_id ?? null, "request.notes_update", { request_id: requestId });
  if (data?.property_id) {
    revalidatePath(`/admin/offmarket/${data.property_id}/requests`);
  }
  revalidatePath("/admin/offmarket/requests");
}

// ============================================================================
// Workflow admin générique sur la table `offmarket_requests`.
// Aligné EXACTEMENT sur app/admin/leads/actions.ts (Agent 13, Phase A-quater).
// COHABITATION : `workflow_status` est ajouté en parallèle de `status` (métier
// off-market : pending, qualified, nda_sent, …) sans le remplacer. Idem pour
// `admin_notes` qui coexiste avec `notes_admin`.
// Dégrade gracieusement si la migration 20260512_admin_workflow_offmarket.sql
// n'est pas encore appliquée : remonte l'erreur Supabase telle quelle.
// ============================================================================

const WORKFLOW_TABLE = "offmarket_requests";
const WORKFLOW_LIST_ROUTE = "/admin/offmarket/requests";

async function updateRequestWorkflowStatusImpl(
  id: string,
  newStatus: string,
  reason?: string,
) {
  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await adminT())("actions.unauthorized"));
  const lue = await ajouterAuSuivi(supabaseService(), WORKFLOW_TABLE, id, { statut: newStatus, raison: reason }, { colonnes: ["property_id"] });

  const propertyId = lue.property_id as string | null;
  revalidatePath(WORKFLOW_LIST_ROUTE);
  revalidatePath(`${WORKFLOW_LIST_ROUTE}/${id}`);
  if (propertyId) {
    revalidatePath(`/admin/offmarket/${propertyId}/requests`);
  }
}

async function addRequestAdminNoteImpl(id: string, noteText: string) {
  const trimmed = noteText.trim();
  if (!trimmed) return;

  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await adminT())("actions.unauthorized"));
  const lue = await ajouterAuSuivi(supabaseService(), WORKFLOW_TABLE, id, { note: trimmed }, { colonnes: ["property_id"] });

  const propertyId = lue.property_id as string | null;
  revalidatePath(`${WORKFLOW_LIST_ROUTE}/${id}`);
  if (propertyId) {
    revalidatePath(`/admin/offmarket/${propertyId}/requests`);
  }
}

async function setRequestNextFollowUpImpl(
  id: string,
  date: string | null,
) {
  const admin = await requireAdmin();
  if (!admin.ok) throw new ActionFailure((await adminT())("actions.unauthorized"));
  const sb = supabaseService();
  const { data, error } = await sb
    .from(WORKFLOW_TABLE)
    .update({ next_follow_up: date })
    .eq("id", id)
    .select("property_id")
    .maybeSingle();
  if (error) throw await dbFailure(error, "offmarket_requests");
  if (!data) throw new ActionFailure((await adminT())("actions.requestNotFound"));
  revalidatePath(`${WORKFLOW_LIST_ROUTE}/${id}`);
  revalidatePath(WORKFLOW_LIST_ROUTE);
  const propertyId = (data as { property_id?: string } | null)?.property_id;
  if (propertyId) {
    revalidatePath(`/admin/offmarket/${propertyId}/requests`);
  }
}

// Actions exportees : resultat { ok, error } avec le motif reel, jamais une
// exception (dont Next.js masque le texte en production).
export async function deleteOffmarket(id: string): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id });
    await deleteOffmarketImpl(id);
  });
}

export async function updateRequestStatus(requestId: string, status: string, notes: string | null = null): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id: requestId, note: notes });
    await updateRequestStatusImpl(requestId, status, notes);
  });
}

export async function updateRequestNotes(requestId: string, notes: string): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id: requestId, note: notes });
    await updateRequestNotesImpl(requestId, notes);
  });
}

export async function updateRequestWorkflowStatus(id: string, newStatus: string, reason?: string): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id, status: newStatus ?? null, reason });
    await updateRequestWorkflowStatusImpl(id, newStatus, reason);
  });
}

export async function addRequestAdminNote(id: string, noteText: string): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id, note: noteText });
    await addRequestAdminNoteImpl(id, noteText);
  });
}

export async function setRequestNextFollowUp(id: string, date: string | null): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id, date });
    await setRequestNextFollowUpImpl(id, date || null);
  });
}
