"use server";

import { attenteAvantPremiere } from "@/lib/crm/avant-premiere";
import { supabaseService } from "@/lib/supabase-service";
import { safeError } from "@/lib/security/safe-log";

import { checkBanner } from "@/lib/property-banner";
import { revalidatePath, revalidateTag } from "next/cache";
import { cardFieldsChanged, readPropertyRevalRow, revalidateHomePages, revalidatePropertyChange, type PropertyRevalRow } from "@/lib/revalidate-property";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { checkInput, checkLengths, inputMessage } from "@/lib/admin/input-guard";
import { ActionFailure } from "@/lib/admin/action-result";
import { isRowId, isVideoUrl } from "@/lib/validators/input";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { PROPERTIES_LIST_TAG } from "@/lib/data";
import { invalidateArchivedPropertyKeys } from "@/lib/archived-properties";
import { effacerFichiersDuBien, estPhotoDuBien, fichiersDuBien } from "@/lib/admin/property-media";
import { deleteFromR2, isR2Configured, R2_PUBLIC_URL_BASE } from "@/lib/r2";
import {
  PROPERTY_TYPE_FAMILIES,
  PROPERTY_STATES,
  TRANSACTION_TYPES,
  transactionToBase,
} from "@/lib/taxonomy/property-types";
import { assertAdminAction, requireAdmin } from "@/lib/admin/require-admin";
import { dbFailure, runAction, sessionFailure, type ActionResult as AdminActionResult } from "@/lib/admin/action-result";
import { logAdminAction } from "@/lib/pilotage/audit";
import { logSensitive } from "@/lib/security/journal";
import { isEnergyClass, isListingType, isMandateType } from "@/lib/listing/families";
import { emptyListingData, sanitizeListingData, type ListingData, type ListingLang } from "@/lib/listing/listing-data";
import { checkLocation } from "@/lib/admin/property-location";
import { cityPageOptions } from "@/lib/internal-links";
import { checkFields, describeIssues } from "@/lib/listing/writing-check";
import { autoFixHtml, autoFixText, isContentCode } from "@/lib/listing/writing-autofix";
import { contentHits } from "@/lib/listing/writing-suggest";
import { LU_PLACES } from "@/lib/geo/lu-localities";
import { sendAdminAlert } from "@/lib/pilotage/alerts";
import { generateUniquePropertySlug } from "@/lib/admin/property-slug";
import { couperPourMandat } from "@/lib/vendeur/espace";
import { sqlAbsent } from "@/lib/crm/contacts-outils";

/** Libelles des messages renvoyes a l'ecran (admin_properties). */
const tProps = () => getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_properties" });
const tListing = () => getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_listing" });

/** Localites du Luxembourg : noms propres permis en majuscule dans un titre. */
const LU_PLACE_NAMES = [...new Set(LU_PLACES.map((p) => p.name))];

// Textes d'annonce soumis au controle de redaction (oct. 2026).
const LISTING_TEXT_FIELDS: { field: string; lang: ListingLang; title: boolean; label: string }[] = [
  { field: "title_fr", lang: "fr", title: true, label: "f_title_fr" },
  { field: "title_en", lang: "en", title: true, label: "f_title_en" },
  { field: "title_de", lang: "de", title: true, label: "f_title_de" },
  { field: "description_fr", lang: "fr", title: false, label: "f_description_fr" },
  { field: "description_en", lang: "en", title: false, label: "f_description_en" },
  { field: "description_de", lang: "de", title: false, label: "f_description_de" },
  { field: "short_description_fr", lang: "fr", title: false, label: "f_short_fr" },
  { field: "short_description_en", lang: "en", title: false, label: "f_short_en" },
  { field: "short_description_de", lang: "de", title: false, label: "f_short_de" },
];

/**
 * Redaction des textes MODIFIES (nov. 2026) : les regles de FORME sont
 * corrigees automatiquement dans `update` (meme code qu'a l'ecran,
 * lib/listing/writing-autofix.ts) ; seules les regles de FOND (formules
 * interdites, verbe sans complement) bloquent encore. Renvoie le motif
 * detaille, ou null. Un texte deja en base n'est pas touche tant qu'on
 * n'y touche pas.
 */
async function listingWritingFailure(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  id: string,
  update: Record<string, unknown>,
): Promise<string | null> {
  const provided = LISTING_TEXT_FIELDS.filter((f) => typeof update[f.field] === "string");
  if (!provided.length) return null;
  const { data: current } = await supabase
    .from("properties")
    .select(`city, ${provided.map((f) => f.field).join(", ")}`)
    .eq("id", id)
    .maybeSingle();
  const cur = (current ?? {}) as unknown as Record<string, unknown>;
  const changed = provided.filter((f) => cur[f.field] !== update[f.field]);
  // Ville envoyee dans le meme enregistrement, sinon ville enregistree.
  const city = typeof update.city === "string" ? update.city : typeof cur.city === "string" ? cur.city : null;
  const proper = [...(city ? [city] : []), ...LU_PLACE_NAMES];
  for (const f of changed) {
    const value = String(update[f.field]);
    const fixed = f.field.startsWith("description_") ? autoFixHtml(value, f.lang) : autoFixText(value, f.lang, { title: f.title, properNouns: proper });
    if (fixed.changes.length) update[f.field] = fixed.text;
  }
  // Fond : meme recherche que l'ecran (lib/listing/writing-suggest.ts, sur
  // le HTML tel qu'enregistre), pour que tout blocage ait son "Appliquer".
  const issues = changed
    .map((f) => ({ field: f.field, lang: f.lang, issues: contentHits(String(update[f.field]), f.lang).map((h) => ({ code: h.code, excerpt: h.code === "forbidden" ? h.match : h.excerpt })) }))
    .filter((x) => x.issues.length > 0);
  if (!issues.length) return null;
  const [tl, tp] = await Promise.all([tListing(), tProps()]);
  const label = (field: string) => tp(LISTING_TEXT_FIELDS.find((f) => f.field === field)?.label ?? "f_title_fr");
  return [tl("chk_blocked_content"), ...describeIssues(issues, (k, v) => tl(k, v), label)].join("\n");
}

/**
 * Lecture du slug d'un bien par id, pour le journal admin. L'invalidation
 * des pages publiques ne depend plus du slug (lib/revalidate-property.ts).
 */
async function fetchPropertySlug(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  id: string,
): Promise<string | null> {
  const { data, error } = await supabase
    .from("properties")
    .select("slug")
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.warn("[admin/properties] fetchSlug", safeError(error));
    return null;
  }
  const slug = (data as { slug: string | null } | null)?.slug;
  return typeof slug === "string" && slug.length > 0 ? slug : null;
}

/** Avant-premiere de 24 h (25 dec. 2026) : motif du refus de publier, ou null. */
async function refusAvantPremiere(id: string): Promise<string | null> {
  const a = await attenteAvantPremiere(supabaseService(), id);
  if (a.etat === "libre") return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_avant_premiere" });
  return a.etat === "attente" ? t("refus_attente", { date: formatDateTime(a.jusqua) }) : t(`refus_${a.etat}`);
}

/**
 * Statut et visibilite d'un bien (audit du 28 dec. 2026, IA64) : toujours
 * ecrits ensemble. Avant, depublier et archiver laissaient status a
 * « published », et la fiche remettait le bien en ligne a l'enregistrement.
 */
const publication = (enLigne: boolean) => ({ is_published: enLigne, status: enLigne ? "published" : "draft" });
const tProtection = () => getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_protection" });

/** Un bien archive, ou impossible a relire, ne se publie jamais : motif, ou null. */
async function refusArchive(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, id: string): Promise<string | null> {
  const { data, error } = await supabase.from("properties").select("id, archived_at").eq("id", id).maybeSingle();
  // Colonne absente (SQL d'archivage non passe) : aucun bien n'est archive.
  if (error && /archived_at/.test(error.message)) return null;
  if (error || !data) return (await tProtection())("publish_unreadable");
  return (data as { archived_at: string | null }).archived_at ? (await tProtection())("publish_archived") : null;
}

/** Mot a ecrire pour publier pendant l'avant-premiere (C2, 26 dec. 2026). */
const MOT_PUBLIER_QUAND_MEME = "PUBLIER";

async function setPropertyPublishedImpl(id: string, isPublished: boolean, forcer?: { confirmation: string }) {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user } = await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  let force: { etat: string; jusqua: string | null } | null = null;
  if (isPublished) {
    const archive = await refusArchive(supabase, id);
    if (archive) throw new ActionFailure(archive);
    const refus = await refusAvantPremiere(id);
    if (refus && !forcer) throw new ActionFailure(refus);
    if (refus && forcer) {
      // « Publier quand meme » : confirmation ecrite, puis journal (C2).
      if (String(forcer.confirmation ?? "").trim().toUpperCase() !== MOT_PUBLIER_QUAND_MEME) {
        const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_avant_premiere" });
        throw new ActionFailure(t("forcer_mot_faux", { mot: MOT_PUBLIER_QUAND_MEME }));
      }
      const a = await attenteAvantPremiere(supabaseService(), id);
      force = { etat: a.etat, jusqua: a.etat === "attente" ? a.jusqua : null };
    }
  }
  const slug = await fetchPropertySlug(supabase, id);
  const revalBefore = await readPropertyRevalRow(supabase, id);
  const { error } = await supabase
    .from("properties")
    .update(publication(isPublished))
    .eq("id", id);
  if (error) throw await dbFailure(error, "properties");
  // Avant-premiere de 24 h (SQL 60) : la publication par Julien la clot (sans effet si absente).
  if (isPublished) {
    const ap = await supabase.from("bien_avant_premiere").update({ statut: "publie" }).eq("bien_id", id).eq("statut", "en_attente");
    if (ap.error && !["42P01", "PGRST205"].includes(String(ap.error.code))) console.warn("[admin/properties] avant-premiere", { code: ap.error.code });
  }
  await logAdminAction({
    actorEmail: user.email,
    action: force ? "property_published_forced" : isPublished ? "property_published" : "property_unpublished",
    targetTable: "properties",
    targetId: id,
    diff: force ? { slug, avant_premiere: force.etat, prevue_le: force.jusqua, confirmation: MOT_PUBLIER_QUAND_MEME } : { slug },
  });
  revalidatePath("/admin/properties");
  // Publication : fiche, sa ville (indexable des le premier bien), liste,
  // sitemap, biens similaires (oct. 2026, quotas Vercel).
  await revalidatePropertyChange([revalBefore, await readPropertyRevalRow(supabase, id)], { cards: true });
}

async function setPropertyFeaturedImpl(id: string, isFeatured: boolean) {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user } = await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("properties")
    .update({ is_featured: isFeatured })
    .eq("id", id);
  if (error) throw await dbFailure(error, "properties");
  await logSensitive({ actor: user.email, action: "property", detail: isFeatured ? "property_featured" : "property_unfeatured", target: "properties", id });
  revalidatePath("/admin/properties");
  // Mise en avant : seulement l'accueil (oct. 2026, quotas Vercel).
  revalidateHomePages();
}

/**
 * POL4-A2 (AGENT CAMILLE), Met à jour titre FR, description FR (HTML
 * formaté via RichTextEditor TipTap d'ELISE) et prix d'un bien Apimo.
 * Garde rétrocompat avec updatePropertyVideoUrl (form vidéo séparé).
 *
 * Champ vide ('') → null (respecte les colonnes nullable). Tous les
 * champs sont OPTIONNELS : seul ce qui est passé est mis à jour.
 */
// Sprint badges commerciaux : allowlists strictes. Toute valeur hors
// liste -> null (pas d'erreur, dégradation gracieuse).
const BADGE_LABELS: readonly string[] = [
  "Exclusivité",
  "Nouveau",
  "Nouveau prix",
  "Opportunité",
  "Investissement",
  "À découvrir",
];
const BADGE_SIZES: readonly string[] = ["S", "M", "L"];
const BADGE_POSITIONS: readonly string[] = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
];

// Sprint SAISIE-MANUELLE étape B : statut riche, cohabite avec is_published
// (CHECK constraint SQL properties_status_check, cf. migration
// 20260904_properties_saisie_manuelle.sql). Le pont vers is_published se
// fait ICI, jamais côté client : published -> true, tout le reste -> false.
// Etape 0 (dec. 2026) : seuls Brouillon et Publie s'enregistrent depuis le
// formulaire. « Vendu » est le bandeau Vendu d'un bien publie ; les anciennes
// valeurs (sold, withdrawn) restent lisibles en base et sont reprises par le SQL 44.
const PROPERTY_STATUSES = ["draft", "published"] as const;

// Colonnes INTEGER en base (douches/wc/bureaux/locaux_stockage confirmées
// par la migration 20260904_properties_saisie_manuelle.sql ; bedrooms/
// bathrooms/parking/year/year_built préexistantes, traitées pareil par
// prudence). Un décimal saisi par erreur y est arrondi plutôt que de
// planter l'update (invalid input syntax for type integer). Les colonnes
// NUMERIC (surfaces, prix) gardent leurs décimales.
const INTEGER_COLUMNS = new Set([
  "bedrooms",
  "bathrooms",
  "douches",
  "wc",
  "bureaux",
  "locaux_stockage",
  "parking",
  "year",
  "year_built",
]);

/**
 * Point unique de normalisation numérique, NaN/Infinity -> null, arrondi
 * optionnel (colonnes INTEGER). Utilisé par createProperty (num()) et
 * updateProperty (setNum()) pour un comportement identique.
 */
function parseNumOrNull(n: number, round: boolean): number | null {
  if (!Number.isFinite(n)) return null;
  return round ? Math.round(n) : n;
}

// Longueur maximale de chaque texte d'un bien (500 par defaut).
const PROPERTY_LIMITS: Record<string, number> = {
  title_fr: 300, title_en: 300, title_de: 300,
  description_fr: 100000, description_en: 100000, description_de: 100000,
  short_description_fr: 5000, short_description_en: 5000, short_description_de: 5000,
  amenities: 10000, current_use: 5000, potential_use: 5000,
};

/** `liensVendeur` : nombre de liens d'espace vendeur que le changement de mandat couperait (confirmation demandee). */
export type UpdatePropertyResult =
  /** `status` : etat reel du bien, quand il n'est pas celui que l'ecran montrait ; `note` le dit. */
  /** `avertissement` : enregistre, mais une suite n'a pas pu se faire (liens vendeur non coupes). */
  | { ok: true; status?: "draft" | "published"; note?: string; avertissement?: string }
  | { ok: false; error: string; liensVendeur?: number };

/**
 * Liens d'espace vendeur en cours du bien qu'un nouveau type de mandat
 * couperait (mandat du lien different du nouveau). null : lecture
 * impossible. Liste vide : rien a couper (meme mandat ou aucun lien).
 */
async function liensVendeurActifs(bienId: string, nouveau: string | null): Promise<string[] | null> {
  try {
    const { data, error } = await supabaseService()
      .from("vendeur_acces")
      .select("id,mandat")
      .eq("property_id", bienId)
      .is("revoque_le", null)
      .gt("expire_le", new Date().toISOString())
      .limit(200);
    if (error) return sqlAbsent(error) ? [] : null;
    return ((data ?? []) as { id: string; mandat: string | null }[]).filter((l) => l.mandat !== nouveau).map((l) => l.id);
  } catch {
    return null;
  }
}

export async function updateProperty(
  id: string,
  data: {
    property_type?: string;
    mandate_type?: string | null;
    /** Serie 4 : confirmation du changement de mandat qui coupe des liens vendeur. */
    confirm_mandate_change?: boolean;
    listing_data?: unknown;
    title_fr?: string | null;
    title_en?: string | null;
    title_de?: string | null;
    description_fr?: string | null;
    description_en?: string | null;
    description_de?: string | null;
    short_description_fr?: string | null;
    short_description_en?: string | null;
    short_description_de?: string | null;
    surface?: number | null;
    living_surface?: number | null;
    usable_surface?: number | null;
    land_surface?: number | null;
    terrace_surface?: number | null;
    balcony_surface?: number | null;
    garden_surface?: number | null;
    kitchen_surface?: number | null;
    area_total?: number | null;
    bedrooms?: number | null;
    bathrooms?: number | null;
    douches?: number | null;
    wc?: number | null;
    bureaux?: number | null;
    locaux_stockage?: number | null;
    floor?: string | null;
    has_laundry?: boolean;
    has_dressing?: boolean;
    has_pool?: boolean;
    parking?: number | null;
    energy?: string | null;
    thermal?: string | null;
    ges?: string | null;
    year?: number | null;
    year_built?: number | null;
    price?: number | null;
    price_on_demand?: boolean;
    price_min?: number | null;
    price_max?: number | null;
    amenities?: string | null;
    current_use?: string | null;
    potential_use?: string | null;
    status?: string;
    /** Statut montre a l'ouverture : sans changement par rapport a lui, le statut n'est jamais ecrit (IA64). */
    status_from?: string;
    badge?: string | null;
    badge_size?: string | null;
    badge_position?: string | null;
    /** Bandeau (SQL 35) : envoye seulement si la colonne existe et qu'il change. */
    banner?: { status_banner: string | null; banner_position: string; banner_color: string };
    /** Pays (code de lib/countries.ts) ; absent = inchange. */
    country?: string;
    /** Ville : au Luxembourg, nom officiel exact (registre CACLR) ; absent = inchangee. */
    city?: string | null;
  },
): Promise<UpdatePropertyResult> {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user: actor } = await assertAdminAction();
  if (!isRowId(id)) return { ok: false, error: await inputMessage("id") };
  const tooLong = await checkLengths(Object.entries(data ?? {}), PROPERTY_LIMITS, 500);
  if (tooLong) return { ok: false, error: tooLong };
  const supabase = await createSupabaseServerClient();
  const update: Record<string, unknown> = {};
  let mandatLiensACouper: string[] = [];

  // --- Titre FR : NOT NULL en base (cf. lib/apimo/mapper.ts), jamais
  // écrasé par null. Bloqué AVANT toute écriture, message clair plutôt
  // qu'une violation de contrainte Postgres masquée en production.
  if (data.title_fr !== undefined) {
    const t = (data.title_fr ?? "").trim();
    if (t.length === 0) {
      return { ok: false, error: (await tProps())("err_title_required") };
    }
    update.title_fr = t;
  }

  // --- Type de bien et mandat (oct. 2026) : listes fermees
  // (lib/listing/families.ts). Le mandat n'est envoye par la fiche que si
  // la colonne existe (SQL 16).
  if (data.property_type !== undefined) {
    if (!isListingType(data.property_type)) {
      return { ok: false, error: (await tProps())("err_listing_type_invalid") };
    }
    update.property_type = data.property_type;
  }
  if (data.mandate_type !== undefined) {
    if (data.mandate_type !== null && !isMandateType(data.mandate_type)) {
      return { ok: false, error: (await tProps())("err_mandate_invalid") };
    }
    update.mandate_type = data.mandate_type;
    // Serie 4 (26/12) : un changement de type de mandat coupe les liens
    // d'espace vendeur en cours (lib/vendeur/espace.ts). Plus jamais en
    // silence : sans confirmation, refus avec le nombre de liens ; avec
    // confirmation, coupure ici meme et trace au journal. Lecture
    // impossible : refus (jamais de coupure dans le doute).
    const liens = await liensVendeurActifs(id, data.mandate_type);
    if (liens === null) return { ok: false, error: (await tProps())("err_mandate_links_unreadable") };
    if (liens.length && data.confirm_mandate_change !== true) {
      return { ok: false, error: (await tProps())("err_mandate_links_confirm", { count: liens.length }), liensVendeur: liens.length };
    }
    mandatLiensACouper = liens;
  }
  // Modele d'annonce (SQL 17) : assaini (forme fermee, longueurs bornees).
  if (data.listing_data !== undefined) {
    const ld = sanitizeListingData(data.listing_data);
    // Description Google saisie : memes regles de redaction que l'annonce
    // (forme corrigee automatiquement, fond bloquant).
    for (const l of ["fr", "en", "de"] as const) {
      const fixed = autoFixText(ld.written[l].seo_description, l);
      if (fixed.changes.length) ld.written[l].seo_description = fixed.text;
    }
    const metaIssues = checkFields((["fr", "en", "de"] as const).map((l) => ({ field: `seo_description_${l}`, lang: l, text: ld.written[l].seo_description })))
      .map((x) => ({ ...x, issues: x.issues.filter((i) => isContentCode(i.code)) }))
      .filter((x) => x.issues.length > 0);
    if (metaIssues.length) {
      const tl = await tListing();
      return { ok: false, error: [tl("chk_blocked_content"), ...describeIssues(metaIssues, (k, v) => tl(k, v), (f) => tl(`seo_meta_label_${f.slice(-2)}`))].join("\n") };
    }
    update.listing_data = ld;
  }
  // Passeport energetique : classe A+ a I ou vide.
  for (const key of ["energy", "thermal"] as const) {
    const v = (data[key] ?? "").trim();
    if (data[key] !== undefined && v !== "" && !isEnergyClass(v)) {
      return { ok: false, error: (await tProps())("err_energy_invalid") };
    }
  }

  const setText = (key: string, value: string | null | undefined) => {
    if (value === undefined) return;
    const t = (value ?? "").trim();
    update[key] = t.length > 0 ? t : null;
  };
  const setNum = (key: string, value: number | null | undefined) => {
    if (value === undefined) return;
    update[key] = value == null ? null : parseNumOrNull(value, INTEGER_COLUMNS.has(key));
  };

  // --- Descriptions ---
  setText("title_en", data.title_en);
  setText("title_de", data.title_de);
  setText("description_fr", data.description_fr);
  setText("description_en", data.description_en);
  setText("description_de", data.description_de);
  setText("short_description_fr", data.short_description_fr);
  setText("short_description_en", data.short_description_en);
  setText("short_description_de", data.short_description_de);

  // --- Surfaces ---
  setNum("surface", data.surface);
  setNum("living_surface", data.living_surface);
  setNum("usable_surface", data.usable_surface);
  setNum("land_surface", data.land_surface);
  setNum("terrace_surface", data.terrace_surface);
  setNum("balcony_surface", data.balcony_surface);
  setNum("garden_surface", data.garden_surface);
  setNum("kitchen_surface", data.kitchen_surface);
  setNum("area_total", data.area_total);

  // --- Pièces ---
  setNum("bedrooms", data.bedrooms);
  setNum("bathrooms", data.bathrooms);
  setNum("douches", data.douches);
  setNum("wc", data.wc);
  setNum("bureaux", data.bureaux);
  setNum("locaux_stockage", data.locaux_stockage);
  setText("floor", data.floor);

  // --- Équipements ---
  if (data.has_laundry !== undefined) update.has_laundry = data.has_laundry;
  if (data.has_dressing !== undefined) update.has_dressing = data.has_dressing;
  if (data.has_pool !== undefined) update.has_pool = data.has_pool;
  setNum("parking", data.parking);

  // --- Énergie ---
  setText("energy", data.energy);
  setText("thermal", data.thermal);
  setText("ges", data.ges);
  setNum("year", data.year);
  setNum("year_built", data.year_built);

  // --- Prix ---
  setNum("price", data.price);
  if (data.price_on_demand !== undefined) {
    update.price_on_demand = data.price_on_demand;
  }
  setNum("price_min", data.price_min);
  setNum("price_max", data.price_max);

  // --- Prestations & usage ---
  setText("amenities", data.amenities);
  setText("current_use", data.current_use);
  setText("potential_use", data.potential_use);

  // --- Statut + pont is_published ---
  // Ecrit seulement si Julien l'a change dans la fiche (IA64) : la fiche
  // renvoie toujours son statut, qui peut dater d'avant une depublication.
  const etatReel: { status?: "draft" | "published"; note?: string } = {};
  if (data.status !== undefined) {
    if (!PROPERTY_STATUSES.includes(data.status as (typeof PROPERTY_STATUSES)[number])) {
      return { ok: false, error: (await tProps())("err_status_invalid") };
    }
    const { data: etat, error: etatErr } = await supabase.from("properties").select("is_published").eq("id", id).maybeSingle();
    const publie = etatErr || !etat ? null : (etat as { is_published: boolean | null }).is_published === true;
    if (data.status_from !== undefined && data.status !== data.status_from) {
      if (data.status === "published") {
        const refus = (await refusArchive(supabase, id)) ?? (publie === true ? null : await refusAvantPremiere(id));
        if (refus) return { ok: false, error: refus };
      }
      Object.assign(update, publication(data.status === "published"));
    } else if (publie !== null && publie !== (data.status === "published")) {
      etatReel.status = publie ? "published" : "draft";
      etatReel.note = (await tProtection())(`status_kept_${etatReel.status}`);
    }
  }

  // --- Badges (existant, inchangé) ---
  if (data.badge !== undefined) {
    const b = (data.badge ?? "").trim();
    update.badge = b.length > 0 && BADGE_LABELS.includes(b) ? b : null;
  }
  if (data.badge_size !== undefined) {
    const s = (data.badge_size ?? "").trim();
    update.badge_size = s.length > 0 && BADGE_SIZES.includes(s) ? s : null;
  }
  if (data.badge_position !== undefined) {
    const p = (data.badge_position ?? "").trim();
    update.badge_position =
      p.length > 0 && BADGE_POSITIONS.includes(p) ? p : null;
  }

  // --- Bandeau (SQL 35, nov. 2026) : trois listes fermees, et combinaison
  // controlee selon la transaction ENREGISTREE du bien (vente : aucun, sous
  // compromis, vendu ; location : aucun, loue). Tout le reste est refuse.
  if (data.banner !== undefined) {
    const b = data.banner;
    const { data: tx } = await supabase.from("properties").select("transaction").eq("id", id).maybeSingle();
    const problem = checkBanner((tx as { transaction?: string | null } | null)?.transaction ?? null, b?.status_banner ?? null, b?.banner_position, b?.banner_color);
    if (!b || problem) return { ok: false, error: (await tProps())(`err_${problem ?? "banner_invalid"}`) };
    update.status_banner = b.status_banner;
    update.banner_position = b.banner_position;
    update.banner_color = b.banner_color;
  }

  // --- Pays et ville (oct. 2026) : modifiables apres la creation. Au
  // Luxembourg, seule une localite du registre officiel est acceptee.
  if (data.country !== undefined || data.city !== undefined) {
    // Commune d'une localite homonyme : celle envoyee avec le modele, sinon
    // celle deja enregistree (listing_data absent ou non envoye).
    const withCommune = await supabase.from("properties").select("country, city, city_commune:listing_data->facts->>city_commune").eq("id", id).maybeSingle();
    const cur = withCommune.error ? (await supabase.from("properties").select("country, city").eq("id", id).maybeSingle()).data : withCommune.data;
    const current = (cur as { country: string | null; city: string | null; city_commune?: string | null } | null) ?? { country: null, city: null };
    const commune = update.listing_data ? (update.listing_data as ListingData).facts.city_commune ?? null : current.city_commune ?? null;
    const location = checkLocation({ country: data.country, city: data.city, commune, currentCountry: current.country, currentCity: current.city });
    if (!location.ok) return { ok: false, error: (await tProps())(`err_${location.code}`) };
    if (location.country !== undefined) update.country = location.country;
    if (location.city !== undefined) update.city = location.city;
  }

  if (Object.keys(update).length === 0) return { ok: true, ...etatReel };
  const writing = await listingWritingFailure(supabase, id, update);
  if (writing) return { ok: false, error: writing };
  const slug = await fetchPropertySlug(supabase, id);
  // Journal (oct. 2026) : ancien et nouveau prix si le prix change.
  const priceKeys = ["price", "price_on_demand", "price_min", "price_max"].filter((k) => k in update);
  let before: Record<string, unknown> | null = null;
  // Statut (etape 1) : publie ou retire depuis la fiche, ecrit au journal.
  const watched = [...priceKeys, ...["is_published", "status_banner"].filter((k) => k in update)];
  if (watched.length) {
    const { data: prev, error: prevErr } = await supabase.from("properties").select(watched.join(",")).eq("id", id).maybeSingle();
    // Anciennes valeurs illisibles (IA75) : la ligne du journal est ecrite
    // quand meme, avec « illisible » a la place, jamais oubliee.
    before = prevErr ? Object.fromEntries(watched.map((k) => [k, "illisible"])) : ((prev as Record<string, unknown> | null) ?? null);
  }
  const revalBefore = await readPropertyRevalRow(supabase, id);
  const { error } = await supabase
    .from("properties")
    .update(update)
    .eq("id", id);
  if (error) {
    console.error("[admin] updateProperty", safeError(error));
    return { ok: false, error: (await dbFailure(error, "updateProperty")).message };
  }
  if (before) {
    const changed = priceKeys.filter((k) => (before as Record<string, unknown>)[k] !== update[k]);
    if (changed.length) {
      await logAdminAction({
        actorEmail: actor.email,
        action: "property_price_changed",
        targetTable: "properties",
        targetId: id,
        diff: {
          slug,
          before: Object.fromEntries(changed.map((k) => [k, (before as Record<string, unknown>)[k] ?? null])),
          after: Object.fromEntries(changed.map((k) => [k, update[k] ?? null])),
        },
      });
    }
  }
  let avertissement: string | undefined;
  if (mandatLiensACouper.length) {
    const coupe = await couperPourMandat(supabaseService(), mandatLiensACouper);
    await logAdminAction({ actorEmail: actor.email, action: "vendeur_acces_coupe_mandat", targetTable: "properties", targetId: id, diff: { slug, liens: mandatLiensACouper.length, mandat: update.mandate_type ?? null, coupe } });
    if (!coupe) avertissement = (await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_complements" }))("liens_non_coupes");
  }
  if (before && "is_published" in update && before.is_published !== update.is_published) {
    await logAdminAction({ actorEmail: actor.email, action: update.is_published ? "property_published" : "property_unpublished", targetTable: "properties", targetId: id, diff: { slug } });
  }
  if (before && "status_banner" in update && (before.status_banner ?? null) !== update.status_banner) {
    await logSensitive({ actor: actor.email, action: "property", detail: "property_banner", target: "properties", id });
  }
  revalidatePath("/admin/properties");
  revalidatePath(`/admin/properties/${id}`);
  // Seulement les pages du bien (oct. 2026, quotas Vercel) : fiche, ville
  // (ancienne et nouvelle), liste, sitemap ; biens similaires si une carte change.
  const revalAfter = await readPropertyRevalRow(supabase, id);
  await revalidatePropertyChange([revalBefore, revalAfter], { cards: cardFieldsChanged(revalBefore, revalAfter) });
  return { ok: true, ...etatReel, ...(avertissement ? { avertissement } : {}) };
}

/**
 * Met à jour l'URL vidéo de présentation d'un bien (passe ?? null pour vider).
 * Pas d'upload natif dans cette passe, Phase B (Supabase Storage + signed URLs).
 */
async function updatePropertyVideoUrlImpl(
  propertyId: string,
  videoUrl: string | null,
) {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user } = await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const normalized =
    typeof videoUrl === "string" && videoUrl.trim().length > 0
      ? videoUrl.trim()
      : null;
  if (normalized && !isVideoUrl(normalized)) throw new ActionFailure(await inputMessage("value"));
  const { data: avant, error: avantErr } = await supabase.from("properties").select("video_url").eq("id", propertyId).maybeSingle();
  const { error } = await supabase
    .from("properties")
    .update({ video_url: normalized })
    .eq("id", propertyId);
  if (error) throw await dbFailure(error, "properties");
  // E33, C13 : l'ancienne video reste en ligne sur le stockage. Son adresse est
  // gardee au journal, pour pouvoir la retrouver et l'effacer.
  const ancienne = avantErr ? "illisible" : ((avant as { video_url: string | null } | null)?.video_url ?? null);
  if (ancienne !== normalized) {
    await logAdminAction({ actorEmail: user.email, action: "property_video_changed", targetTable: "properties", targetId: propertyId, diff: { before: ancienne, after: normalized } });
  }
  // PAS de revalidatePath sur /admin/properties/{propertyId}, même
  // raison que savePropertyPhotos (photos/actions.ts) : cette page
  // héberge PropertyEditForm, dont la saisie en cours non enregistrée
  // serait effacée à l'affichage par le refresh RSC immédiat.
  // PropertyVideoForm reflète déjà l'URL sauvée localement.
  revalidatePath("/admin/properties");
  // Video : la fiche seule (et sa ville, liste, sitemap ; oct. 2026).
  await revalidatePropertyChange([await readPropertyRevalRow(supabase, propertyId)]);
}

// ============================================================================
// Sprint SAISIE-MANUELLE, Étape A : création d'un bien de zéro (socle).
// Calqué sur createOffmarket (app/admin/offmarket/actions.ts) pour la
// structure : check auth serveur, insert, revalidate, redirect vers l'édition.
// Périmètre volontairement minimal (champs de base), le formulaire
// d'édition sera enrichi dans une étape ultérieure avec les 23 colonnes de
// la migration 20260904_properties_saisie_manuelle.sql.
// ============================================================================

export type PropertyActionResult =
  | { ok: true; id: string; slug: string }
  | { ok: false; error: string };

function str(value: FormDataEntryValue | null): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

// round=true pour les colonnes INTEGER (cf. INTEGER_COLUMNS plus haut) ,
// même logique de normalisation que updateProperty, via parseNumOrNull.
function num(value: FormDataEntryValue | null, round = false): number | null {
  if (value == null || value === "") return null;
  return parseNumOrNull(Number(value), round);
}

export async function createProperty(
  formData: FormData,
): Promise<PropertyActionResult> {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect("/admin/login");
  }

  const tooLong = await checkLengths(formData.entries(), PROPERTY_LIMITS, 500);
  if (tooLong) return { ok: false, error: tooLong };
  const titleFr = str(formData.get("title_fr"));
  if (!titleFr) {
    return { ok: false, error: (await tProps())("err_title_required") };
  }

  const transaction = str(formData.get("transaction"));
  if (!transaction || !TRANSACTION_TYPES.some((t) => t.slug === transaction)) {
    return { ok: false, error: (await tProps())("err_transaction_invalid") };
  }
  // properties.transaction reste le binaire sale/rent (CHECK constraint SQL
  // existante) ; le slug riche choisi (ex. "vente-en-viager") est conservé
  // dans transaction_detail pour l'affichage fiche, jamais à la place.
  const transactionBase = transactionToBase(transaction);
  if (!transactionBase) {
    return { ok: false, error: (await tProps())("err_transaction_invalid") };
  }

  const propertyType = str(formData.get("property_type"));
  const knownType = PROPERTY_TYPE_FAMILIES.some((f) =>
    f.types.some((t) => t.slug === propertyType),
  );
  if (!propertyType || !knownType) {
    return { ok: false, error: (await tProps())("err_type_invalid") };
  }

  const propertyState = str(formData.get("property_state"));
  if (propertyState && !PROPERTY_STATES.some((s) => s.slug === propertyState)) {
    return { ok: false, error: (await tProps())("err_state_invalid") };
  }

  const priceOnDemand = formData.get("price_on_demand") === "on";
  const price = priceOnDemand ? null : num(formData.get("price"));

  // Pays (liste fermee) et ville (Luxembourg : localite officielle).
  const cityCommune = str(formData.get("city_commune"));
  const location = checkLocation({ country: str(formData.get("country")) ?? "LU", city: str(formData.get("city")), commune: cityCommune });
  if (!location.ok) return { ok: false, error: (await tProps())(`err_${location.code}`) };

  const slug = await generateUniquePropertySlug(supabase, titleFr);
  const cityPageRaw = str(formData.get("city_page"));
  const cityPage = cityPageRaw === "none" || (cityPageRaw && cityPageOptions().some((o) => o.slug === cityPageRaw)) ? cityPageRaw : null;

  // status='draft' fixe à la création (jamais choisi par l'utilisateur ici)
  // + is_published=false en miroir : le pont status<->is_published n'est
  // fait qu'au sens "draft => pas publié" pour cette étape ; la logique
  // complète (published/sold/withdrawn => is_published) viendra avec le
  // formulaire d'édition.
  const payload = {
    slug,
    title_fr: titleFr,
    title_en: str(formData.get("title_en")),
    title_de: str(formData.get("title_de")),
    transaction: transactionBase,
    transaction_detail: transaction,
    property_type: propertyType,
    property_state: propertyState,
    country: location.country ?? "LU",
    city: location.city ?? null,
    price,
    price_on_demand: priceOnDemand,
    internal_ref: str(formData.get("internal_ref")),
    status: "draft",
    is_published: false,
    created_by: user!.id,
    // Page de ville choisie a la main (oct. 2026) : enregistree dans
    // listing_data.facts.city_page, avec les reperes "texte suivant le
    // modele" que la fiche admin poserait elle-meme (texte vide = modele).
    // Choix automatique : rien d'enregistre, rattachement par la ville.
    // Commune d'une localite du Luxembourg (deux localites du meme nom).
    ...(cityPage || (cityCommune && location.city)
      ? {
          listing_data: sanitizeListingData({
            ...emptyListingData(),
            facts: { city_page: cityPage, city_commune: location.city ? cityCommune : null },
            auto: {
              title_fr: !titleFr,
              title_en: !str(formData.get("title_en")),
              title_de: !str(formData.get("title_de")),
              description_fr: true,
              description_en: true,
              description_de: true,
            },
          }),
        }
      : {}),
  };

  const { data, error } = await supabase
    .from("properties")
    .insert(payload)
    .select("id, slug")
    .single();

  if (error || !data) {
    return {
      ok: false,
      error: (await dbFailure(error ?? { code: "PGRST116" }, "createProperty")).message,
    };
  }

  await logAdminAction({
    actorEmail: user!.email,
    action: "property_created",
    targetTable: "properties",
    targetId: data.id,
    diff: { slug: data.slug ?? null },
  });
  revalidateTag(PROPERTIES_LIST_TAG, { expire: 0 });
  revalidatePath("/admin/properties");
  redirect(`/admin/properties/${data.id}?created=1`);
}

// ---------------------------------------------------------------------------
// Archivage et suppression des biens (oct. 2026)
// ---------------------------------------------------------------------------
// Archiver = depublier (is_published = false) + horodater archived_at : le
// site public ne lit que les biens publies (lib/data.ts), le bien disparait
// donc partout ; sa fiche repond 410 (proxy.ts + app/api/property-gone).
// Restaurer = rendre le bien a la liste, en brouillon (IA64, 28 dec. 2026) :
// il n'est remis en ligne que par l'action volontaire « Publier ».
// Supprimer = UNIQUEMENT un bien deja archive, apres saisie de sa reference
// (slug, sinon id), verifiee ICI cote serveur, et une fois ses fichiers
// (photos du bucket property-images, video R2) effaces par l'action separee
// purgePropertyMedia, declenchee explicitement (E12, 28 dec. 2026).

export type PropertyLifecycleResult =
  | { ok: true; media?: string[]; purged?: number }
  | { ok: false; error: string };

/** Archivage, restauration, suppression : pages du bien avant et apres, biens similaires. */
async function revalidatePropertyPaths(rows: (PropertyRevalRow | null)[]) {
  revalidatePath("/admin/properties");
  await revalidatePropertyChange(rows, { cards: true });
  invalidateArchivedPropertyKeys();
}

async function readLifecycleRow(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  id: string,
) {
  if (!isRowId(id)) return { row: null, error: await inputMessage("id") };
  const { data, error } = await supabase
    .from("properties")
    .select("id,slug,archived_at,video_url")
    .eq("id", id)
    .maybeSingle();
  if (error) return { row: null, error: (await dbFailure(error, "properties")).message };
  return {
    row: data as { id: string; slug: string | null; archived_at: string | null; video_url: string | null } | null,
    error: null,
  };
}

export async function archiveProperty(id: string): Promise<PropertyLifecycleResult> {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user } = await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const { row, error } = await readLifecycleRow(supabase, id);
  if (error || !row) return { ok: false, error: error ?? "not_found" };
  const revalBefore = await readPropertyRevalRow(supabase, id);
  const { error: upErr } = await supabase
    .from("properties")
    .update({ ...publication(false), archived_at: new Date().toISOString() })
    .eq("id", id);
  if (upErr) return { ok: false, error: (await dbFailure(upErr, "properties")).message };
  await logAdminAction({ actorEmail: user.email, action: "property_archived", targetTable: "properties", targetId: id, diff: { slug: row.slug } });
  await revalidatePropertyPaths([revalBefore, await readPropertyRevalRow(supabase, id)]);
  return { ok: true };
}

export async function restoreProperty(id: string): Promise<PropertyLifecycleResult> {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user } = await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const { row, error } = await readLifecycleRow(supabase, id);
  if (error || !row) return { ok: false, error: error ?? "not_found" };
  // Restaurer rend le bien en BROUILLON (IA64) : seule l'action « Publier » le
  // met en ligne. L'attente d'avant-premiere reste verifiee ici, comme avant.
  const refus = await refusAvantPremiere(id);
  if (refus) return { ok: false, error: refus };
  const revalBefore = await readPropertyRevalRow(supabase, id);
  const { error: upErr } = await supabase
    .from("properties")
    .update({ ...publication(false), archived_at: null })
    .eq("id", id);
  if (upErr) return { ok: false, error: (await dbFailure(upErr, "properties")).message };
  await logAdminAction({ actorEmail: user.email, action: "property_restored", targetTable: "properties", targetId: id, diff: { slug: row.slug } });
  await revalidatePropertyPaths([revalBefore, await readPropertyRevalRow(supabase, id)]);
  return { ok: true };
}

/** Fichiers du bien : chemins du bucket property-images et video R2. */
async function listPropertyMedia(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  id: string,
  videoUrl: string | null,
): Promise<string[] | null> {
  const { data, error } = await supabase.from("property_images").select("url").eq("property_id", id);
  // Liste illisible (IA74) : jamais « aucun fichier ».
  if (error) return null;
  const urls = ((data ?? []) as { url: string }[]).map((r) => r.url);
  if (videoUrl) urls.push(videoUrl);
  return urls;
}

export async function deleteProperty(
  id: string,
  typedReference: string,
): Promise<PropertyLifecycleResult> {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user } = await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const { row, error } = await readLifecycleRow(supabase, id);
  if (error || !row) return { ok: false, error: error ?? "not_found" };
  // Garde serveur : jamais depuis la liste active, jamais sans la reference.
  if (!row.archived_at) return { ok: false, error: "not_archived" };
  const expected = row.slug || row.id;
  if (typedReference.trim() !== expected) return { ok: false, error: "reference_mismatch" };
  const revalBefore = await readPropertyRevalRow(supabase, id);

  const media = await listPropertyMedia(supabase, id, row.video_url);
  const fichiers = await fichiersDuBien(supabase, id);
  if (!media || !fichiers) return { ok: false, error: (await dbFailure({ code: "57014" }, "property_images")).message };
  // E12 : plus aucun moyen d'effacer les fichiers une fois le bien supprime.
  // Ils partent donc avant, par « Supprimer les medias » (geste separe, voulu).
  if (fichiers.length || cleVideo(row.video_url)) return { ok: false, error: "media_remaining" };
  const { error: imgErr } = await supabase.from("property_images").delete().eq("property_id", id);
  if (imgErr) return { ok: false, error: (await dbFailure(imgErr, "properties")).message };
  const { error: delErr } = await supabase.from("properties").delete().eq("id", id);
  if (delErr) return { ok: false, error: (await dbFailure(delErr, "properties")).message };
  await logAdminAction({ actorEmail: user.email, action: "property_deleted", targetTable: "properties", targetId: id, diff: { slug: row.slug, files: media.length } });
  await sendAdminAlert("property_deleted", { reference: row.slug || row.id, actor: user.email });
  await revalidatePropertyPaths([revalBefore]);
  return { ok: true, media };
}

/**
 * ACTION SEPAREE, jamais appelee par deleteProperty : supprime les fichiers
 * d'un bien ARCHIVE (photos du bucket property-images, video sur R2). Les
 * photos hebergees ailleurs (media.apimo.pro) ne sont pas touchees.
 */
export async function purgePropertyMedia(id: string): Promise<PropertyLifecycleResult> {
  // Garde serveur (oct. 2026) : admin de la liste en session aal2.
  const { user } = await assertAdminAction();
  const supabase = await createSupabaseServerClient();
  const { row, error } = await readLifecycleRow(supabase, id);
  if (error || !row) return { ok: false, error: error ?? "not_found" };
  if (!row.archived_at) return { ok: false, error: "not_archived" };
  const media = await listPropertyMedia(supabase, id, row.video_url);
  // Tout le dossier du bien, et lui seul (E12, C16) : versions d'origine et
  // fichiers sans ligne compris.
  const fichiers = await fichiersDuBien(supabase, id);
  if (!media || !fichiers) return { ok: false, error: (await dbFailure({ code: "57014" }, "property_images")).message };
  const tc = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_complements" });
  let purged = 0;
  const journal = () => logSensitive({ actor: user.email, action: "delete", detail: "property_media", target: "properties", id, count: purged });
  if (fichiers.length) {
    const reste = await effacerFichiersDuBien(supabase, id, fichiers);
    purged = reste === null ? 0 : fichiers.length - reste;
    if (reste !== 0) {
      console.error("[admin/properties] medias encore en ligne", { id, reste });
      if (purged) await journal();
      return { ok: false, error: tc("medias_restent") };
    }
  }
  // Lignes des photos retirees (IA74) : un bien restaure ne montre pas d'image cassee.
  const lignes = media.filter((u) => estPhotoDuBien(id, u));
  if (lignes.length) {
    const { error: lignesErr } = await supabase.from("property_images").delete().eq("property_id", id).in("url", lignes);
    if (lignesErr) {
      await journal();
      return { ok: false, error: (await dbFailure(lignesErr, "property_images")).message };
    }
  }
  const cle = cleVideo(row.video_url);
  if (cle) {
    const { data: autres, error: autresErr } = await supabase.from("properties").select("id").eq("video_url", row.video_url as string).neq("id", id).limit(1);
    let efface = !autresErr;
    // Video montree aussi par un autre bien : seule l'adresse quitte celui-ci.
    if (efface && !autres?.length) {
      efface = await deleteFromR2(cle).then(() => true, () => false);
      if (efface) purged += 1;
    }
    if (efface) efface = !(await supabase.from("properties").update({ video_url: null }).eq("id", id)).error;
    if (!efface) {
      console.error("[admin/properties] video encore en ligne", { id });
      if (purged) await journal();
      return { ok: false, error: tc("video_reste") };
    }
  }
  await journal();
  return { ok: true, purged };
}

/** Nom de la video dans le stockage du site, ou null (aucune, ou hebergee ailleurs). */
function cleVideo(url: string | null): string | null {
  const base = R2_PUBLIC_URL_BASE;
  return url && base && isR2Configured() && url.startsWith(`${base}/`) ? decodeURIComponent(url.slice(base.length + 1)) : null;
}

// Actions exportees : resultat { ok, error } avec le motif reel, jamais une
// exception (dont Next.js masque le texte en production).
export async function setPropertyPublished(id: string, isPublished: boolean): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id });
    await setPropertyPublishedImpl(id, isPublished === true);
  });
}

/**
 * « Publier quand meme » pendant l'avant-premiere (C2, 26 dec. 2026) :
 * seulement avec le mot ecrit par Julien ; inscrit au journal.
 */
export async function publierQuandMeme(id: string, confirmation: string): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id });
    await setPropertyPublishedImpl(id, true, { confirmation: String(confirmation ?? "") });
  });
}

export async function setPropertyFeatured(id: string, isFeatured: boolean): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id });
    await setPropertyFeaturedImpl(id, isFeatured === true);
  });
}

export async function updatePropertyVideoUrl(propertyId: string, videoUrl: string | null): Promise<AdminActionResult> {
  const admin = await requireAdmin();
  if (!admin.ok) return sessionFailure();
  return runAction(async () => {
    await checkInput({ id: propertyId });
    await updatePropertyVideoUrlImpl(propertyId, videoUrl);
  });
}
