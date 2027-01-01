"use client";

/**
 * PropertyEditForm : formulaire complet de la fiche d'un bien.
 *
 * Édite l'intégralité des champs de contenu/caractéristiques d'un bien
 * classique (hors transaction/état, fixés à la création, cf.
 * PropertyCreateForm, et hors vidéo/photos, gérées par leurs propres
 * sections sur la page d'édition). Le type de bien se choisit en premier
 * (oct. 2026) : la fiche n'affiche ensuite que les champs utiles à sa
 * famille (lib/listing/families.ts, fieldVisible) ; un champ masqué garde
 * sa valeur. Sections/Field calqués sur
 * OffmarketForm.tsx / PropertyCreateForm.tsx pour une UI cohérente,
 * lisible par un utilisateur non technique.
 *
 * Server Action : updateProperty (cf. app/admin/properties/actions.ts).
 * Un seul objet form state ; l'enregistrement envoie tous les champs en
 * une fois (pas de sauvegarde partielle par section).
 */

import { createContext, useContext, useMemo, useState, useTransition, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";
import { RichTextEditor } from "@/components/admin/RichTextEditor";
import { updateProperty } from "@/app/admin/properties/actions";
import { parseDecimalInput } from "@/lib/format/numbers";
import {
  ENERGY_CLASSES,
  MANDATE_TYPES,
  familyOf,
  fieldVisible,
  isEnergyClass,
  templateBlockOf,
  type ListingFamily,
} from "@/lib/listing/families";
import { ListingModelEditor } from "@/components/admin/ListingModelEditor";
import { PropertyTypeOptions } from "@/components/admin/PropertyTypeOptions";
import { checkFields, describeIssues, type FieldIssues } from "@/lib/listing/writing-check";
import { autoFixHtml, autoFixText, isContentCode } from "@/lib/listing/writing-autofix";
import { applyAllHits, applyHit, contentHits } from "@/lib/listing/writing-suggest";
import { WritingFixPanel, type ContentItem, type FixLogEntry } from "@/components/admin/WritingFixPanel";
import { ClaudeTranslateButton } from "@/components/admin/ClaudeTranslateButton";
import type { ClaudeUsageSummary } from "@/lib/claude/usage";
import type { ListingTranslation } from "@/lib/claude/translate-listing";
import { htmlToText } from "@/lib/listing/template-engine";
import { META_MAX, ownTextWords, propertyPath, seoMetaDescription, seoTitle, type ListingSeoVocab } from "@/lib/listing/listing-seo";
import { CityPageSelect, type CityPageOption } from "@/components/admin/CityPageSelect";
import { CitySuggestInput } from "@/components/admin/CitySuggestInput";
import { LuLocalityCombobox } from "@/components/admin/LuLocalityCombobox";
import { COUNTRIES } from "@/lib/countries";
import { BannerFields, PropertyCardPreview } from "@/components/admin/BannerFields";
import { mainSurfaceField } from "@/lib/listing/main-surface";
import { toFormState, type FormState, type PropertyEditFormInitial } from "@/components/admin/property-form-state";
import { isLuCountry, placeKey, resolveLuPlace, type LuPlace } from "@/lib/geo/lu-place-match";
import { generateListing, type GeneratedListing, type ListingColumns, type ListingTemplates, type ListingVocab } from "@/lib/listing/generate";
import {
  AUTO_KEYS,
  LISTING_LANGS,
  listingEngaged,
  sanitizeListingData,
  type AutoKey,
  type ListingData,
  type ListingLang,
} from "@/lib/listing/listing-data";
import { TexteEntier } from "@/components/ui/NomPropre";

// Valeurs enregistrees en base (inchangees, cf. allowlists de
// app/admin/properties/actions.ts) ; libelles : cles admin_properties.
// Etape 0 (dec. 2026) : « Exclusivite » retiree de la liste (le mandat
// exclusif pose deja l'etiquette sur le site). Une valeur deja enregistree
// reste affichee comme ancienne valeur, jamais effacee.
const BADGE_OPTIONS = [
  { value: "Nouveau", key: "badge_new" },
  { value: "Nouveau prix", key: "badge_new_price" },
  { value: "Opportunité", key: "badge_opportunity" },
  { value: "Investissement", key: "badge_investment" },
  { value: "À découvrir", key: "badge_discover" },
] as const;
const BADGE_SIZE_OPTIONS = ["S", "M", "L"] as const;
const BADGE_POSITION_OPTIONS = [
  { value: "top-left", key: "pos_top_left" },
  { value: "top-right", key: "pos_top_right" },
  { value: "bottom-left", key: "pos_bottom_left" },
  { value: "bottom-right", key: "pos_bottom_right" },
] as const;
// Etape 0 (dec. 2026) : statut reduit a Brouillon ou Publie. « Vendu »
// devient le bandeau Vendu sur un bien publie (reste affiche jusqu'a ce que
// Julien le retire) ; « Retire » devient Brouillon (toujours masque).
const STATUS_OPTIONS = ["draft", "published"] as const;
/** Etage : liste fermee (sous-sol 2 a 30e etage) ; 0 = rez-de-chaussee. */
const FLOOR_OPTIONS = Array.from({ length: 33 }, (_, i) => String(i - 2));

/** Champs du formulaire saisis en texte et enregistres en nombre. */
type NumericKey = Extract<
  keyof FormState,
  | "surface"
  | "living_surface"
  | "usable_surface"
  | "land_surface"
  | "terrace_surface"
  | "balcony_surface"
  | "garden_surface"
  | "kitchen_surface"
  | "area_total"
  | "bedrooms"
  | "bathrooms"
  | "douches"
  | "wc"
  | "bureaux"
  | "locaux_stockage"
  | "parking"
  | "year"
  | "year_built"
  | "price"
  | "price_min"
  | "price_max"
>;

// Ceinture-bretelles : même si les actions sœurs (photos/vidéo) ne
// rafraîchissent plus cette page (cf. photos/actions.ts et
// updatePropertyVideoUrl), une saisie non envoyée reste fragile face à
// toute navigation. Comparaison superficielle suffit : FormState n'a que
// des valeurs primitives (string/boolean).
function isDirty(a: FormState, b: FormState): boolean {
  return (Object.keys(a) as (keyof FormState)[]).some((k) => a[k] !== b[k]);
}

const SEO_META_LABEL: Record<string, string> = { seo_description_fr: "seo_meta_label_fr", seo_description_en: "seo_meta_label_en", seo_description_de: "seo_meta_label_de" };

// Etape 0 : l'accroche (short_description) est retiree du formulaire ; ses
// valeurs restent en base, elle n'est plus traduite (economie de credits).
const CLAUDE_TARGETS = ["title_en", "description_en", "title_de", "description_de"] as const;

const TEXT_FIELDS: { field: "title_fr" | "title_en" | "title_de" | "description_fr" | "description_en" | "description_de" | "short_description_fr" | "short_description_en" | "short_description_de"; lang: ListingLang; title: boolean; label: string }[] = [
  { field: "title_fr", lang: "fr", title: true, label: "f_title_fr" },
  { field: "title_en", lang: "en", title: true, label: "f_title_en" },
  { field: "title_de", lang: "de", title: true, label: "f_title_de" },
  { field: "description_fr", lang: "fr", title: false, label: "f_description_fr" },
  { field: "description_en", lang: "en", title: false, label: "f_description_en" },
  { field: "description_de", lang: "de", title: false, label: "f_description_de" },
];

interface Props {
  propertyId: string;
  /** Consommation Claude (bouton "Traduire maintenant avec Claude API"). */
  claudeUsage: ClaudeUsageSummary;
  initial: PropertyEditFormInitial;
  /** Colonne properties.mandate_type presente (SQL 16 execute). */
  mandateAvailable: boolean;
  /** Colonnes des bandeaux presentes (SQL 35 execute) et premiere photo (apercu). */
  banner: { available: boolean; coverUrl: string | null };
  /** Modele d'annonce : colonne listing_data (SQL 17), modeles des 3 langues. */
  listing: {
    available: boolean;
    initialData: unknown;
    models: Record<ListingLang, { templates: ListingTemplates; vocab: ListingVocab }>;
    transaction: string | null;
    city: string | null;
    /** Pages de ville (referentiel lib/cities.ts) pour le choix "Page de ville". */
    cityPages: CityPageOption[];
  };
  /** Referencement : apercu Google en direct et indicateurs (jamais bloquants). */
  seo: { slug: string; ctx: Record<ListingLang, SeoLangCtx>; photosWithoutAlt: number | null };
  /**
   * Pays et ville (oct. 2026), modifiables apres la creation : valeurs
   * enregistrees, localites officielles du Luxembourg (registre CACLR) et
   * villes des pages pour les autres pays.
   */
  location: { country: string | null; city: string | null; luPlaces: LuPlace[]; foreignSuggestions: Record<string, string[]> };
  /** Import d'une annonce (nov. 2026) : champs a completer, surlignes. */
  todo?: string[];
}

/** Code pays d'une valeur enregistree : code de la liste, ou nom (biens importes : "Luxembourg"). */
function countryCodeOf(value: string | null): string | null {
  if (!value) return null;
  if (COUNTRIES.some((c) => c.code === value)) return value;
  const k = placeKey(value);
  return COUNTRIES.find((c) => [c.name_fr, c.name_en, c.name_de].some((n) => placeKey(n) === k))?.code ?? null;
}

type SeoLangCtx = { types: Record<string, string>; titleTx: { sale: string; rent: string }; seo: ListingSeoVocab; subtypes: Record<string, string> };

/** Donnees du modele a l'ouverture : textes deja ecrits jamais remplaces. */
function initialListing(raw: unknown, form: FormState): ListingData {
  const d = sanitizeListingData(raw);
  if (raw == null) for (const k of AUTO_KEYS) d.auto[k] = form[k].trim() === "";
  return d;
}

// Famille du type choisi : Field et Section masquent les champs inutiles.
const FamilyContext = createContext<ListingFamily | null>(null);
// Import d'une annonce (nov. 2026) : champs a completer, surlignes.
const TodoContext = createContext<ReadonlySet<string>>(new Set());

const inputCls =
  "block w-full rounded-md border border-[#3D4F63]/20 bg-white px-3 py-2 font-mono text-sm text-[#1A1F2A] focus:border-[#e0af6e] focus:outline-none";

function Section({
  title,
  hint,
  fields,
  children,
}: {
  title: string;
  hint?: string;
  /** Champs de la section : sans aucun champ visible, la section disparait. */
  fields?: string[];
  children: React.ReactNode;
}) {
  const family = useContext(FamilyContext);
  if (fields && !fields.some((f) => fieldVisible(f, family))) return null;
  // Section repliable (oct. 2026) : ouverte par defaut ; sur telephone,
  // l'admin ouvre seulement celle qu'il modifie. Une colonne sous 768 px.
  return (
    <details open data-admin-section className="group rounded-xl border border-[#3D4F63]/10 bg-[#F5EFE1]/30 p-5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <h3 className="font-display text-base font-bold text-[#3D4F63]">
          {title}
        </h3>
        <ChevronDown aria-hidden className="size-5 shrink-0 text-[#3D4F63] transition-transform group-open:rotate-180" />
      </summary>
      {hint && <p className="mt-1 text-xs text-[#3D4F63]/60">{hint}</p>}
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </details>
  );
}

/** Options avancees : partie repliee par defaut (etape 0). */
function AdvancedSection({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <details data-admin-section data-advanced className="group rounded-xl border border-[#3D4F63]/10 bg-[#F5EFE1]/30 p-5">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <h3 className="font-display text-base font-bold text-[#3D4F63]">{title}</h3>
        <ChevronDown aria-hidden className="size-5 shrink-0 text-[#3D4F63] transition-transform group-open:rotate-180" />
      </summary>
      {hint && <p className="mt-1 text-xs text-[#3D4F63]/60">{hint}</p>}
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </details>
  );
}

function Field({
  label,
  hint,
  full,
  field,
  mark,
  children,
}: {
  label: string;
  hint?: string;
  full?: boolean;
  /** Colonne du champ, pour l'afficher seulement si la famille l'utilise. */
  field?: string;
  /** Cle "a completer" de l'import d'annonce (sinon `field`). */
  mark?: string;
  children: React.ReactNode;
}) {
  const family = useContext(FamilyContext);
  const todo = useContext(TodoContext);
  const t = useTranslations("admin_properties");
  if (field && !fieldVisible(field, family)) return null;
  const toFill = todo.has(mark ?? field ?? "");
  return (
    <label id={mark || field ? `champ-${mark ?? field}` : undefined} className={`block scroll-mt-24 ${full ? "md:col-span-2" : ""} ${toFill ? "-m-2 rounded-lg bg-gold/10 p-2 ring-1 ring-gold" : ""}`} data-import-todo={toFill ? "" : undefined}>
      <span className="block font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/70">
        {label}
        {toFill && <span className="ml-2 rounded-full bg-gold px-2 py-0.5 text-[9px] tracking-[0.15em] text-ink">{t("import_todo_badge")}</span>}
      </span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-[#3D4F63]/60">{hint}</span>}
    </label>
  );
}

function CheckboxField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 rounded border-[#3D4F63]/30 accent-[#e0af6e]"
      />
      <span className="text-sm text-[#3D4F63]/80">{label}</span>
    </label>
  );
}

// Classe du passeport : liste A+ a I ; une ancienne valeur hors liste reste
// affichee (et n'est pas envoyee tant qu'elle n'est pas changee).
function EnergySelect({ value, onChange, labelNone, labelLegacy }: { value: string; onChange: (v: string) => void; labelNone: string; labelLegacy: string }) {
  const legacy = value !== "" && !isEnergyClass(value);
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      <option value="">{labelNone}</option>
      {legacy && <option value={value}>{labelLegacy}</option>}
      {ENERGY_CLASSES.map((c) => (
        <option key={c} value={c}>
          {c}
        </option>
      ))}
    </select>
  );
}

export function PropertyEditForm({ propertyId, initial, mandateAvailable, banner, listing, seo, location, todo, claudeUsage }: Props) {
  const todoSet = useMemo(() => new Set(todo ?? []), [todo]);
  const t = useTranslations("admin_properties");
  // Saisie brute ; "form" (plus bas) y ajoute les textes tires du modele.
  const [rawForm, setForm] = useState<FormState>(() => toFormState(initial));
  const [baseline, setBaseline] = useState<FormState>(() => toFormState(initial));
  const [listingData, setListingData] = useState<ListingData>(() => initialListing(listing.initialData, toFormState(initial)));
  const [listingBaseline, setListingBaseline] = useState<string>(() => JSON.stringify(listingData));
  const [listingLang, setListingLang] = useState<ListingLang>("fr");
  const [busy, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Pays et ville (oct. 2026). Luxembourg : localite officielle preremplie
  // depuis la ville enregistree si la correspondance est sure ("Mondorf les
  // bains" -> "Mondorf-les-Bains"), sinon champ vide et message, rien de
  // devine. Rien n'est ecrit en base avant "Enregistrer".
  const [saved, setSaved] = useState(() => ({ country: location.country, city: location.city }));
  const savedCode = countryCodeOf(saved.country);
  const [country, setCountry] = useState<string>(() => countryCodeOf(location.country) ?? "");
  const [locationTouched, setLocationTouched] = useState(false);
  const lu = isLuCountry(country);
  const prefill = useMemo(
    () => (isLuCountry(countryCodeOf(location.country)) ? resolveLuPlace(location.luPlaces, location.city, sanitizeListingData(listing.initialData).facts.city_commune) : null),
    [], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [luPlace, setLuPlace] = useState<LuPlace | null>(() => (prefill?.status === "ok" ? prefill.place : null));
  const [foreignCity, setForeignCity] = useState<string>(() => (isLuCountry(countryCodeOf(location.country)) ? "" : location.city ?? ""));
  const liveCity: string | null = lu ? (luPlace?.name ?? (locationTouched ? null : saved.city)) : foreignCity.trim() || null;
  // Un type hors liste (ancien import) n'a pas de famille : tous les champs
  // restent affiches.
  // Etape 0 : la famille se deduit du type (une seule liste groupee).
  const typeFamily = familyOf(rawForm.property_type);
  const legacyType = rawForm.property_type !== "" && !typeFamily ? rawForm.property_type : null;

  // Annonce tiree du modele, en direct, pour les trois langues.
  const listingCols: ListingColumns = {
    property_type: rawForm.property_type || null,
    transaction: listing.transaction,
    mandate_type: rawForm.mandate_type || null,
    city: liveCity,
    year_built: parseDecimalInput(rawForm.year) ?? parseDecimalInput(rawForm.year_built),
    surface: parseDecimalInput(rawForm.surface),
    living_surface: parseDecimalInput(rawForm.living_surface),
    usable_surface: parseDecimalInput(rawForm.usable_surface),
    land_surface: parseDecimalInput(rawForm.land_surface),
    terrace_surface: parseDecimalInput(rawForm.terrace_surface),
    balcony_surface: parseDecimalInput(rawForm.balcony_surface),
    garden_surface: parseDecimalInput(rawForm.garden_surface),
    bedrooms: parseDecimalInput(rawForm.bedrooms),
    parking: parseDecimalInput(rawForm.parking),
    has_pool: rawForm.has_pool,
    floor: rawForm.floor || null,
    price: parseDecimalInput(rawForm.price),
    price_on_demand: rawForm.price_on_demand,
    current_use: rawForm.current_use || null,
  };
  const colsKey = JSON.stringify(listingCols);
  const generated = useMemo(() => {
    const out = {} as Record<ListingLang, GeneratedListing>;
    for (const l of LISTING_LANGS) out[l] = generateListing(JSON.parse(colsKey) as ListingColumns, listingData, l, listing.models[l].templates, listing.models[l].vocab);
    return out;
  }, [colsKey, listingData, listing.models]);
  const engaged = listing.available && listingEngaged(listingData);

  // Tant qu'un texte n'a pas ete modifie a la main, il suit le modele :
  // la valeur affichee et enregistree est celle du modele.
  const form = useMemo<FormState>(() => {
    if (!engaged) return rawForm;
    let next = rawForm;
    for (const l of LISTING_LANGS) {
      const pairs: [AutoKey, string][] = [
        [`title_${l}` as AutoKey, generated[l].title],
        [`description_${l}` as AutoKey, generated[l].html],
      ];
      for (const [k, v] of pairs) if (listingData.auto[k] && next[k] !== v) next = { ...next, [k]: v };
    }
    return next;
  }, [engaged, generated, listingData.auto, rawForm]);
  const dirty = isDirty(form, baseline) || (listing.available && JSON.stringify(listingData) !== listingBaseline) || locationTouched;

  // Controle de redaction (meme code que l'action serveur, qui bloque) :
  // affiche en direct pour tous les textes, bloquant pour ceux modifies.
  const tl = useTranslations("admin_listing");
  const textChecks = useMemo(() => {
    const items = TEXT_FIELDS.map((f) => ({
      field: f.field,
      lang: f.lang,
      title: f.title,
      text: f.field.startsWith("description_") ? htmlToText(form[f.field]) : form[f.field],
    }));
    // Description Google saisie (facultative) : memes regles de redaction.
    const metaItems = LISTING_LANGS.map((l) => ({ field: `seo_description_${l}`, lang: l, title: false, text: listingData.written[l].seo_description }));
    return checkFields([...items, ...metaItems], liveCity ? [liveCity] : []);
  }, [form, liveCity, listingData.written]);
  // Apercu Google et indicateurs de referencement, en direct.
  const seoPreview = LISTING_LANGS.map((l) => {
    const c = seo.ctx[l];
    const sp = {
      slug: seo.slug,
      property_type: form.property_type || null,
      transaction: listing.transaction,
      bedrooms: parseDecimalInput(form.bedrooms),
      surface: parseDecimalInput(form.surface),
      living_surface: parseDecimalInput(form.living_surface),
      city: liveCity,
      price: parseDecimalInput(form.price),
      price_on_demand: form.price_on_demand,
    };
    const fallbackType = c.subtypes[sp.property_type ?? ""];
    const words = ownTextWords([
      listingData.written[l].ambiance,
      listingData.written[l].highlights,
      ...listingData.levels.flatMap((lv) => lv.rooms.map((r) => r.text[l])),
    ]);
    return {
      lang: l,
      title: seoTitle(sp, l, { ...c, fallbackType }),
      url: `mapaproperty.lu/${l}${propertyPath(sp, l, c.types, c.seo, fallbackType)}`,
      description: seoMetaDescription(JSON.parse(colsKey) as ListingColumns, listingData, l, { vocab: listing.models[l].vocab, seo: c.seo, fallbackType }),
      manual: listingData.written[l].seo_description.trim().length > 0,
      words,
    };
  });

  // Regles de fond (bloquantes) et de forme (corrigees a l'enregistrement).
  const splitChecks = (keep: (content: boolean) => boolean) =>
    textChecks.map((c) => ({ ...c, issues: c.issues.filter((i) => keep(isContentCode(i.code))) })).filter((c) => c.issues.length > 0);
  const liveContent = splitChecks((c) => c);
  // Seulement ce que la correction automatique changera vraiment.
  const autoCodes = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const f of TEXT_FIELDS) {
      const r = f.field.startsWith("description_") ? autoFixHtml(form[f.field], f.lang) : autoFixText(form[f.field], f.lang, { title: f.title });
      m.set(f.field, new Set(r.changes.map((c) => c.code)));
    }
    for (const l of LISTING_LANGS) m.set(`seo_description_${l}`, new Set(autoFixText(listingData.written[l].seo_description, l).changes.map((c) => c.code)));
    return m;
  }, [form, listingData.written]);
  const liveForm = splitChecks((c) => !c)
    .map((c) => ({ ...c, issues: c.issues.filter((i) => autoCodes.get(c.field)?.has(i.code)) }))
    .filter((c) => c.issues.length > 0);
  const describe = (list: FieldIssues[]) =>
    describeIssues(list, (k, v) => tl(k, v), (field) => (SEO_META_LABEL[field] ? tl(SEO_META_LABEL[field]) : t(TEXT_FIELDS.find((f) => f.field === field)?.label ?? "f_title_fr")), 50);

  function markManual(k: AutoKey) {
    setListingData((d) => (d.auto[k] === false ? d : { ...d, auto: { ...d.auto, [k]: false } }));
  }
  // Etape 0 : un seul bouton « Regenerer depuis le modele » pour les trois langues.
  function regenerateAll() {
    if (!window.confirm(t("regen_confirm_all"))) return;
    for (const l of LISTING_LANGS) {
      set(`title_${l}` as keyof FormState, generated[l].title as never);
      set(`description_${l}` as keyof FormState, generated[l].html as never);
    }
    setListingData((d) => ({ ...d, auto: { ...d.auto, title_fr: true, title_en: true, title_de: true, description_fr: true, description_en: true, description_de: true } }));
  }

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // Traduction Claude : confirmation deja demandee avant l'appel, les
  // textes recus remplacent les champs (relecture, puis Enregistrer).
  function applyClaude(en: ListingTranslation, de: ListingTranslation): number {
    const map: [(typeof CLAUDE_TARGETS)[number], string][] = [
      ["title_en", en.title], ["description_en", en.description],
      ["title_de", de.title], ["description_de", de.description],
    ];
    let applied = 0;
    for (const [k, v] of map) {
      if (!v.trim()) continue;
      set(k, v);
      if ((AUTO_KEYS as readonly string[]).includes(k)) markManual(k as AutoKey);
      applied++;
    }
    return applied;
  }

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  /**
   * Champs du modele. IA67 (28 dec. 2026) : un champ rempli puis vide par
   * Julien vide aussi l'ancienne colonne qui le recopie (Prestations, Usage
   * actuel, stationnement). Un champ jamais rempli n'y touche pas.
   */
  function changerModele(next: ListingData) {
    const vide = (k: "highlights" | "affectation") => listingData.written.fr[k].trim() !== "" && next.written.fr[k].trim() === "";
    const places = (d: ListingData) => d.facts.parking_indoor ?? d.facts.garage_spaces ?? d.facts.parking_outdoor ?? null;
    if (vide("highlights")) set("amenities", "");
    if (vide("affectation")) set("current_use", "");
    if (places(listingData) !== null && places(next) === null) set("parking", "");
    setListingData(next);
  }

  // Champs surface (mission "surfaces decimales...") : type="number" natif
  // rejette la virgule au clavier sur la plupart des navigateurs/claviers
  // (le separateur decimal HTML5 est toujours le point, quelle que soit la
  // locale de saisie). Passage en saisie texte libre + filtrage manuel :
  // chiffres uniquement, un seul separateur (virgule OU point), 2
  // decimales maximum. La conversion finale (numOrNull) tolere les deux.
  function setDecimal(key: keyof FormState, raw: string) {
    const digitsAndSep = raw.replace(/[^\d,.]/g, "");
    const sepIdx = digitsAndSep.search(/[,.]/);
    const cleaned =
      sepIdx === -1
        ? digitsAndSep
        : digitsAndSep.slice(0, sepIdx) +
          digitsAndSep[sepIdx] +
          digitsAndSep.slice(sepIdx + 1).replace(/[,.]/g, "").slice(0, 2);
    set(key, cleaned);
  }

  // parseDecimalInput tolere la virgule ET le point comme separateur
  // decimal (mission "surfaces decimales, formats de nombres..."),
  // necessaire des que les champs surface passent en saisie texte libre
  // pour accepter la virgule au clavier (type="number" natif la rejette).
  function numOrNull(key: NumericKey): number | null {
    return parseDecimalInput(form[key]);
  }

  // Telephone : seule la premiere section reste ouverte au chargement.
  const formRef = useRef<HTMLFormElement | null>(null);
  useEffect(() => {
    if (!window.matchMedia("(max-width: 767.98px)").matches) return;
    formRef.current
      ?.querySelectorAll<HTMLDetailsElement>("details[data-admin-section]")
      .forEach((d, i) => {
        if (i > 0) d.open = false;
      });
  }, []);

  // Redaction a l'enregistrement (nov. 2026) : la forme est corrigee
  // automatiquement (message vert, detail depliable), seules les formules
  // interdites bloquent encore, avec un remplacement pret a appliquer.
  const [fixLog, setFixLog] = useState<FixLogEntry[]>([]);
  const [showContent, setShowContent] = useState(false);
  const properNouns = useMemo(() => [...(liveCity ? [liveCity] : []), ...location.luPlaces.map((p) => p.name)], [liveCity, location.luPlaces]);
  const textLabel = (field: string) => (SEO_META_LABEL[field] ? tl(SEO_META_LABEL[field]) : t(TEXT_FIELDS.find((f) => f.field === field)?.label ?? "f_title_fr"));
  /** Formules interdites des textes modifies (texte et description Google). */
  function contentItems(src: FormState, ld: ListingData): ContentItem[] {
    const savedListing = JSON.parse(listingBaseline) as ListingData;
    const out: ContentItem[] = [];
    for (const f of TEXT_FIELDS) {
      if (src[f.field] === baseline[f.field]) continue;
      for (const hit of contentHits(src[f.field], f.lang)) out.push({ key: f.field, label: textLabel(f.field), hit });
    }
    for (const l of LISTING_LANGS) {
      const v = ld.written[l].seo_description;
      if (v === (savedListing.written?.[l]?.seo_description ?? "")) continue;
      for (const hit of contentHits(v, l)) out.push({ key: `seo_description_${l}`, label: textLabel(`seo_description_${l}`), hit });
    }
    return out;
  }
  const pendingContent = showContent ? contentItems(form, listingData) : [];
  function applyContent(item: ContentItem) {
    if (item.key.startsWith("seo_description_")) {
      const l = item.key.slice(-2) as ListingLang;
      setListingData((d) => ({ ...d, written: { ...d.written, [l]: { ...d.written[l], seo_description: applyHit(d.written[l].seo_description, item.hit) } } }));
      return;
    }
    const k = item.key as (typeof TEXT_FIELDS)[number]["field"];
    set(k, applyHit(form[k], item.hit));
    if ((AUTO_KEYS as readonly string[]).includes(k)) markManual(k as AutoKey);
  }
  function applyAllContent() {
    let next = form;
    let ld = listingData;
    for (const f of TEXT_FIELDS) {
      if (form[f.field] === baseline[f.field]) continue;
      const v = applyAllHits(form[f.field], f.lang);
      if (v === form[f.field]) continue;
      next = { ...next, [f.field]: v };
      if ((AUTO_KEYS as readonly string[]).includes(f.field)) ld = { ...ld, auto: { ...ld.auto, [f.field]: false } };
    }
    for (const l of LISTING_LANGS) {
      const v = applyAllHits(ld.written[l].seo_description, l);
      if (v !== ld.written[l].seo_description) ld = { ...ld, written: { ...ld.written, [l]: { ...ld.written[l], seo_description: v } } };
    }
    setForm(next);
    setListingData(ld);
    save(next, ld);
  }

  const onSave = (e: React.FormEvent) => {
    e.preventDefault();
    save(form, listingData);
  };

  function save(src: FormState, srcListing: ListingData) {
    setFeedback(null);
    setError(null);
    const savedListing = JSON.parse(listingBaseline) as ListingData;
    // 1. Forme : corrigee dans les textes modifies (un texte qui suit le
    // modele est corrige par le serveur, l'ecran le garde lie au modele).
    const log: FixLogEntry[] = [];
    let form = src;
    for (const f of TEXT_FIELDS) {
      if (src[f.field] === baseline[f.field] || (engaged && srcListing.auto[f.field as AutoKey])) continue;
      const r = f.field.startsWith("description_") ? autoFixHtml(src[f.field], f.lang) : autoFixText(src[f.field], f.lang, { title: f.title, properNouns });
      if (!r.changes.length) continue;
      form = { ...form, [f.field]: r.text };
      log.push({ label: textLabel(f.field), changes: r.changes });
    }
    let listingData = srcListing;
    for (const l of LISTING_LANGS) {
      const v = srcListing.written[l].seo_description;
      if (v === (savedListing.written?.[l]?.seo_description ?? "")) continue;
      const r = autoFixText(v, l);
      if (!r.changes.length) continue;
      listingData = { ...listingData, written: { ...listingData.written, [l]: { ...listingData.written[l], seo_description: r.text } } };
      log.push({ label: textLabel(`seo_description_${l}`), changes: r.changes });
    }
    setFixLog(log);
    if (log.length) {
      setForm(form);
      setListingData(listingData);
    }
    // 2. Fond : seules les formules interdites bloquent.
    if (contentItems(form, listingData).length) {
      setShowContent(true);
      setError(tl("chk_blocked_content_screen"));
      return;
    }
    setShowContent(false);
    // Pays et ville : envoyes seulement s'ils changent. Luxembourg : nom
    // officiel exact (une ville enregistree "Mondorf les bains" devient
    // "Mondorf-les-Bains" a l'enregistrement) ; sans localite choisie, la
    // ville enregistree reste telle quelle, sauf si on l'a modifiee.
    const countryOut = country && country !== savedCode ? country : undefined;
    if (lu && !luPlace && (locationTouched || countryOut !== undefined)) {
      setError(t("err_city_not_official"));
      return;
    }
    const cityOut = lu ? (luPlace && luPlace.name !== saved.city ? luPlace.name : undefined) : (foreignCity.trim() || null) !== (saved.city ?? null) ? foreignCity.trim() || null : undefined;
    startTransition(async () => {
      try {
        // Type, mandat et classes : envoyes seulement s'ils changent (un
        // ancien type ou une ancienne classe hors liste n'est pas rejete ; le
        // mandat n'est jamais envoye tant que la colonne manque).
        const changed = (k: keyof FormState) => form[k] !== baseline[k];
        // Etape 0 : surface principale du type, recopiee dans `surface`
        // (cartes, recherche, donnees Google) ; stationnement = interieurs +
        // exterieurs ; Prestations et Usage actuel repris des Atouts et de
        // l'Affectation (francais). Les anciennes valeurs restent si vide.
        const main = mainSurfaceField(typeFamily);
        const mainValue = parseDecimalInput(form[main]);
        const facts = listingData.facts;
        const indoor = facts.parking_indoor ?? facts.garage_spaces ?? null;
        const outdoor = facts.parking_outdoor ?? null;
        const parkingTotal = listing.available && (indoor != null || outdoor != null) ? (indoor ?? 0) + (outdoor ?? 0) : numOrNull("parking");
        const highlightsFr = listingData.written.fr.highlights.trim();
        const affectationFr = listingData.written.fr.affectation.trim();
        const payload: Parameters<typeof updateProperty>[1] = {
          property_type: changed("property_type") ? form.property_type : undefined,
          mandate_type: mandateAvailable && changed("mandate_type") ? form.mandate_type || null : undefined,
          listing_data: listing.available ? listingData : undefined,
          title_fr: form.title_fr,
          title_en: form.title_en,
          title_de: form.title_de,
          description_fr: form.description_fr,
          description_en: form.description_en,
          description_de: form.description_de,
          short_description_fr: form.short_description_fr,
          short_description_en: form.short_description_en,
          short_description_de: form.short_description_de,
          surface: mainValue ?? numOrNull("surface"),
          living_surface: numOrNull("living_surface"),
          usable_surface: numOrNull("usable_surface"),
          land_surface: numOrNull("land_surface"),
          terrace_surface: numOrNull("terrace_surface"),
          balcony_surface: numOrNull("balcony_surface"),
          garden_surface: numOrNull("garden_surface"),
          kitchen_surface: numOrNull("kitchen_surface"),
          area_total: numOrNull("area_total"),
          bedrooms: numOrNull("bedrooms"),
          bathrooms: numOrNull("bathrooms"),
          douches: numOrNull("douches"),
          wc: numOrNull("wc"),
          bureaux: numOrNull("bureaux"),
          locaux_stockage: numOrNull("locaux_stockage"),
          floor: form.floor,
          has_laundry: form.has_laundry,
          has_dressing: form.has_dressing,
          has_pool: form.has_pool,
          parking: parkingTotal,
          energy: changed("energy") ? form.energy : undefined,
          thermal: changed("thermal") ? form.thermal : undefined,
          ges: form.ges,
          year: numOrNull("year"),
          year_built: numOrNull("year_built"),
          price: numOrNull("price"),
          price_on_demand: form.price_on_demand,
          price_min: numOrNull("price_min"),
          price_max: numOrNull("price_max"),
          amenities: highlightsFr || form.amenities,
          current_use: affectationFr || form.current_use,
          potential_use: form.potential_use,
          status: form.status,
          status_from: baseline.status,
          badge: form.badge.length > 0 ? form.badge : null,
          badge_size: form.badge.length > 0 ? form.badge_size : null,
          badge_position: form.badge.length > 0 ? form.badge_position : null,
          // Bandeau (SQL 35) : envoye seulement si la colonne existe et qu'il change.
          banner:
            banner.available && (changed("status_banner") || changed("banner_position") || changed("banner_color"))
              ? { status_banner: form.status_banner || null, banner_position: form.banner_position, banner_color: form.banner_color }
              : undefined,
          country: countryOut,
          city: cityOut,
        };
        let result = await updateProperty(propertyId, payload);
        // Serie 4 (26/12) : le changement de type de mandat couperait des
        // liens d'espace vendeur en cours. Le serveur refuse et dit combien ;
        // l'ecran avertit et n'envoie la confirmation que si on accepte.
        if (!result.ok && result.liensVendeur) {
          if (!window.confirm(result.error)) {
            setError(t("mandate_change_cancelled"));
            return;
          }
          result = await updateProperty(propertyId, { ...payload, confirm_mandate_change: true });
        }
        if (result.ok) {
          setFeedback(t("saved"));
          if (result.avertissement) setError(result.avertissement);
          setForm(form);
          setBaseline(form);
          setListingBaseline(JSON.stringify(listingData));
          setSaved({ country: countryOut ?? saved.country, city: cityOut !== undefined ? cityOut : saved.city });
          setLocationTouched(false);
          // IA64 (28/12) : statut change ailleurs depuis l'ouverture de la
          // fiche. Il n'est pas touche ; l'ecran montre l'etat reel et le dit.
          const reel = result.status;
          if (reel) {
            setFeedback(result.note ?? t("saved"));
            set("status", reel);
            setBaseline({ ...form, status: reel });
          }
        } else {
          setError(result.error);
        }
      } catch {
        setError(t("err_network_unknown"));
      }
    });
  }

  return (
    <FamilyContext.Provider value={typeFamily}>
    <TodoContext.Provider value={todoSet}>
    <form ref={formRef} onSubmit={onSave} className="space-y-5">
      {dirty && (
        <div className="sticky top-16 z-10 md:top-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900 shadow-sm">
          {t("unsaved_banner")}
        </div>
      )}

      {/* IA66 (28 dec. 2026) : champs fermes pendant l'enregistrement. La
          reponse remet la version envoyee : une saisie faite entre-temps serait perdue. */}
      <div inert={busy} className="space-y-5" data-champs-fiche>

      {/* Etape 0 (dec. 2026), revu a l'etape 1C : formulaire trie en six parties, un seul
          bouton Enregistrer (decisions de Julien, docs/tri-formulaire-annonce.md). */}
      <Section title={t("part_essential")} hint={t("hint_part_essential")}>
        <Field label={t("f_listing_type")} mark="property_type">
          {/* Liste unique des types (dec. 2026), groupee par groupe d'affichage. */}
          <select value={form.property_type} onChange={(e) => set("property_type", e.target.value)} className={inputCls} data-type-select>
            <option value="">{t("choose_type")}</option>
            {legacyType && <option value={legacyType}>{t("type_legacy", { value: legacyType })}</option>}
            <PropertyTypeOptions />
          </select>
        </Field>
        <Field label={t("f_mandate")} full>
          <div role="radiogroup" aria-label={t("f_mandate")} className="flex flex-wrap gap-2" data-mandate-buttons>
            {MANDATE_TYPES.map((m) => {
              const active = form.mandate_type === m;
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={!mandateAvailable}
                  aria-describedby="raison-mandat"
                  data-raison-ecrite
                  onClick={() => set("mandate_type", active ? "" : m)}
                  className={`rounded-full border px-4 py-2 font-mono text-[11px] uppercase tracking-[0.2em] transition-colors disabled:opacity-50 ${
                    active ? "border-[#3D4F63] bg-[#3D4F63] text-[#F5EFE1]" : "border-[#3D4F63]/30 text-[#3D4F63] hover:border-[#e0af6e]"
                  }`}
                >
                  {t(`mandate_${m}`)}
                </button>
              );
            })}
          </div>
          <span id="raison-mandat" className="mt-1 block text-xs text-[#3D4F63]/60">{mandateAvailable ? t("hint_mandate") : t("mandate_unavailable")}</span>
        </Field>
        <Field label={t("field_country")} mark="country">
          <select
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              setLuPlace(null);
              setForeignCity("");
              setLocationTouched(true);
              setListingData((d) => ({ ...d, facts: { ...d.facts, city_commune: null } }));
            }}
            className={inputCls}
            data-country-select
          >
            {!countryCodeOf(location.country) && (
              <option value="">{location.country ? t("city_country_unknown", { value: location.country }) : t("choose")}</option>
            )}
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name_fr}
              </option>
            ))}
          </select>
        </Field>
        <Field
          mark="city"
          label={t("field_city")}
          hint={
            lu && !luPlace && !locationTouched && saved.city && prefill && prefill.status !== "ok"
              ? t(prefill.status === "ambiguous" ? "city_prefill_ambiguous" : "city_prefill_none", { city: saved.city })
              : lu
                ? t("city_lu_hint")
                : t("city_free_hint")
          }
        >
          {lu ? (
            <LuLocalityCombobox
              key={`lu-${country}`}
              places={location.luPlaces}
              value={luPlace}
              onChange={(p) => {
                setLuPlace(p);
                setLocationTouched(true);
                setListingData((d) => ({ ...d, facts: { ...d.facts, city_commune: p?.commune ?? null } }));
              }}
              className={inputCls}
            />
          ) : (
            <CitySuggestInput
              key={`free-${country}`}
              name="city_free"
              defaultValue={foreignCity}
              suggestions={location.foreignSuggestions[country] ?? []}
              className={inputCls}
              onValueChange={(v) => {
                setForeignCity(v);
                setLocationTouched(true);
              }}
            />
          )}
        </Field>
        {/* Etape 1D (dec. 2026) : page de ville puis formule de situation, juste sous la ville. */}
        {listing.available ? (
          <Field label={t("f_city_page")} full>
            <CityPageSelect
              options={listing.cityPages}
              place={liveCity}
              value={listingData.facts.city_page ?? ""}
              onChange={(v) => setListingData((d) => ({ ...d, facts: { ...d.facts, city_page: v || null } }))}
              className={inputCls}
              country={country || saved.country}
              commune={luPlace?.commune ?? listingData.facts.city_commune ?? null}
              luPlaces={location.luPlaces}
            />
          </Field>
        ) : null}
        {listing.available && (
          <ListingModelEditor
            part="situation"
            data={listingData}
            onChange={changerModele}
            family={typeFamily}
            block={templateBlockOf(form.property_type)}
            rent={listing.transaction === "rent"}
            lang={listingLang}
            onLang={setListingLang}
          />
        )}
        <Field label={t("field_price")} mark="price">
          <input
            type="number"
            min="0"
            step="any"
            value={form.price}
            onChange={(e) => set("price", e.target.value)}
            disabled={form.price_on_demand}
            className={`${inputCls} disabled:opacity-50`}
          />
        </Field>
        <Field label={t("field_display")}>
          <CheckboxField label={t("price_on_demand")} checked={form.price_on_demand} onChange={(v) => set("price_on_demand", v)} />
        </Field>
      </Section>

      {/* Etape 1C (dec. 2026) : statut, bandeau et etiquette commerciale reunis,
          dans cet ordre, avec un seul apercu de la carte du bien en dessous. */}
      <Section title={t("part_status")} hint={t("hint_part_status")}>
        <Field label={t("field_status")} full>
          <div role="radiogroup" aria-label={t("field_status")} className="flex flex-wrap gap-2" data-status-buttons>
            {STATUS_OPTIONS.map((st) => {
              const active = form.status === st;
              return (
                <button
                  key={st}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => set("status", st)}
                  className={`rounded-full border px-4 py-2 font-mono text-[11px] uppercase tracking-[0.2em] transition-colors ${
                    active ? "border-[#3D4F63] bg-[#3D4F63] text-[#F5EFE1]" : "border-[#3D4F63]/30 text-[#3D4F63] hover:border-[#e0af6e]"
                  }`}
                >
                  {t(`status_${st}`)}
                </button>
              );
            })}
          </div>
          {initial.status === "sold" && baseline.status === "published" && <span className="mt-2 block text-sm font-semibold text-[#7A5428]">{t("status_was_sold")}</span>}
          {initial.status === "withdrawn" && <span className="mt-2 block text-sm text-[#3D4F63]/80">{t("status_was_withdrawn")}</span>}
          <span className="mt-1 block text-xs text-[#3D4F63]/60">{t("hint_status_two")}</span>
        </Field>
        {/* Etape 1D (dec. 2026) : disponibilite d'une location, juste sous le statut. */}
        {listing.available && (
          <ListingModelEditor
            part="availability"
            data={listingData}
            onChange={changerModele}
            family={typeFamily}
            block={templateBlockOf(form.property_type)}
            rent={listing.transaction === "rent"}
            lang={listingLang}
            onLang={setListingLang}
          />
        )}
        <BannerFields
          available={banner.available}
          transaction={listing.transaction}
          value={{ kind: form.status_banner, position: form.banner_position, color: form.banner_color }}
          onChange={(k, v) => set(k, v)}
        />
        <div className="space-y-4 md:col-span-2" data-admin-badge>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Field label={t("f_badge")}>
              <select value={form.badge} onChange={(e) => set("badge", e.target.value)} className={inputCls}>
                <option value="">{t("badge_none")}</option>
                {form.badge && !BADGE_OPTIONS.some((o) => o.value === form.badge) && <option value={form.badge}>{t("badge_legacy", { value: form.badge })}</option>}
                {BADGE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.key)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("f_badge_size")}>
              <select
                value={form.badge_size}
                onChange={(e) => set("badge_size", e.target.value)}
                disabled={form.badge.length === 0}
                className={`${inputCls} disabled:opacity-50`}
              >
                {BADGE_SIZE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {t(`size_${opt}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("f_badge_position")}>
              <select
                value={form.badge_position}
                onChange={(e) => set("badge_position", e.target.value)}
                disabled={form.badge.length === 0}
                className={`${inputCls} disabled:opacity-50`}
              >
                {BADGE_POSITION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.key)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <p className="text-xs text-[#3D4F63]/60">{t("hint_badge_exclusive")}</p>
        </div>
        <PropertyCardPreview
          banner={{ kind: form.status_banner, position: form.banner_position, color: form.banner_color, transaction: listing.transaction }}
          badge={{ label: form.badge, size: form.badge_size, position: form.badge_position }}
          mandateType={mandateAvailable ? form.mandate_type : ""}
          card={{
            coverUrl: banner.coverUrl,
            title: form.title_fr,
            place: [saved.country, saved.city].filter(Boolean).join(" · "),
            price: form.price,
            transaction: listing.transaction,
          }}
        />
      </Section>

      <Section title={t("part_figures")} hint={t("hint_part_figures")}>
        <Field label={t(`main_surface_${mainSurfaceField(typeFamily)}`)} hint={t("hint_main_surface")} mark="surface">
          <input
            type="text"
            inputMode="decimal"
            value={form[mainSurfaceField(typeFamily)]}
            onChange={(e) => {
              setDecimal(mainSurfaceField(typeFamily), e.target.value);
              // IA67 : surface de reference (cartes, recherche) = meme saisie ; videe, elle ne revient plus.
              setDecimal("surface", e.target.value);
            }}
            className={inputCls}
            data-main-surface
          />
        </Field>
        {mainSurfaceField(typeFamily) !== "land_surface" && (
          <Field field="land_surface" label={t("f_land_surface")}>
            <input type="text" inputMode="decimal" value={form.land_surface} onChange={(e) => setDecimal("land_surface", e.target.value)} className={inputCls} />
          </Field>
        )}
        <Field field="terrace_surface" label={t("f_terrace")}>
          <input type="text" inputMode="decimal" value={form.terrace_surface} onChange={(e) => setDecimal("terrace_surface", e.target.value)} className={inputCls} />
        </Field>
        <Field field="balcony_surface" label={t("f_balcony")}>
          <input type="text" inputMode="decimal" value={form.balcony_surface} onChange={(e) => setDecimal("balcony_surface", e.target.value)} className={inputCls} />
        </Field>
        <Field field="garden_surface" label={t("f_garden")}>
          <input type="text" inputMode="decimal" value={form.garden_surface} onChange={(e) => setDecimal("garden_surface", e.target.value)} className={inputCls} />
        </Field>
        <Field field="bedrooms" label={t("f_bedrooms")}>
          <input type="number" min="0" step="1" value={form.bedrooms} onChange={(e) => set("bedrooms", e.target.value)} className={inputCls} />
        </Field>
        <Field field="bathrooms" label={t("f_bathrooms")}>
          <input type="number" min="0" step="1" value={form.bathrooms} onChange={(e) => set("bathrooms", e.target.value)} className={inputCls} />
        </Field>
        <Field field="floor" label={t("f_floor")}>
          {/* Etape 0 : liste fermee ; une ancienne saisie libre reste visible. */}
          <select value={form.floor} onChange={(e) => set("floor", e.target.value)} className={inputCls} data-floor-select>
            <option value="">{t("floor_none")}</option>
            {form.floor !== "" && !FLOOR_OPTIONS.includes(form.floor) && <option value={form.floor}>{t("floor_legacy", { value: form.floor })}</option>}
            {FLOOR_OPTIONS.map((f) => (
              <option key={f} value={f}>
                {Number(f) < 0 ? t("floor_basement", { n: -Number(f) }) : Number(f) === 0 ? t("floor_ground") : t("floor_n", { n: Number(f) })}
              </option>
            ))}
          </select>
        </Field>
        <Field field="has_pool" label={t("f_pool")}>
          <CheckboxField label={t("present_f")} checked={form.has_pool} onChange={(v) => set("has_pool", v)} />
        </Field>
        <Field field="energy" label={t("f_energy")} hint={t("hint_energy")}>
          <EnergySelect value={form.energy} onChange={(v) => set("energy", v)} labelNone={t("energy_none")} labelLegacy={t("energy_legacy", { value: form.energy })} />
        </Field>
        <Field field="thermal" label={t("f_thermal")} hint={t("hint_thermal_public")}>
          <EnergySelect value={form.thermal} onChange={(v) => set("thermal", v)} labelNone={t("energy_none")} labelLegacy={t("energy_legacy", { value: form.thermal })} />
        </Field>
        <Field field="year" label={t("f_year")}>
          <input type="number" min="1800" max="2100" step="1" value={form.year} onChange={(e) => set("year", e.target.value)} className={inputCls} />
        </Field>
        {listing.available ? (
          <ListingModelEditor
            part="figures"
            data={listingData}
            onChange={changerModele}
            family={typeFamily}
            block={templateBlockOf(form.property_type)}
            rent={listing.transaction === "rent"}
            lang={listingLang}
            onLang={setListingLang}
          />
        ) : (
          <Field field="parking" label={t("f_parking")}>
            <input type="number" min="0" step="1" value={form.parking} onChange={(e) => set("parking", e.target.value)} className={inputCls} />
          </Field>
        )}
      </Section>

      <Section title={t("part_texts")} hint={listing.available ? t("hint_listing") : t("listing_unavailable")}>
        {listing.available && (
          <ListingModelEditor
            part="texts"
            data={listingData}
            onChange={changerModele}
            family={typeFamily}
            block={templateBlockOf(form.property_type)}
            rent={listing.transaction === "rent"}
            lang={listingLang}
            onLang={setListingLang}
          />
        )}
        <Field label={t("f_title_fr")} mark="title_fr">
          <input
            value={form.title_fr}
            onChange={(e) => {
              set("title_fr", e.target.value);
              markManual("title_fr");
            }}
            className={inputCls}
          />
        </Field>
        <Field
          mark="description_fr"
          label={t("f_description_fr")}
          hint={t("hint_description")}
          full
        >
          <RichTextEditor
            value={form.description_fr}
            onChange={(v) => {
              set("description_fr", v);
              markManual("description_fr");
            }}
            placeholder={t("ph_description_fr")}
          />
        </Field>
        <div className="md:col-span-2">
          <div className="rounded-md border border-[#3D4F63]/15 bg-white px-3 py-2" data-writing-check role="status">
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/70">{tl("chk_live_title")}</p>
            {textChecks.length === 0 ? (
              <p className="mt-1 text-sm text-emerald-800">{tl("chk_live_ok")}</p>
            ) : (
              <>
                {liveContent.length > 0 && (
                  <ul className="mt-1 space-y-1 text-sm text-red-700">
                    {describe(liveContent).map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                )}
                {liveForm.length > 0 && (
                  <>
                    <p className="mt-1 text-xs text-emerald-800">{tl("chk_live_autofix")}</p>
                    <ul className="mt-1 space-y-1 text-xs text-[#3D4F63]/80">
                      {describe(liveForm).map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </div>
        </div>
        <div className="md:col-span-2 border-t border-[#3D4F63]/15 pt-4" data-admin-translate>
          <h4 className="font-display text-sm font-bold text-[#3D4F63]">{t("sub_translations")}</h4>
          <ClaudeTranslateButton
            source={{ title: form.title_fr, description: form.description_fr, short: "" }}
            filledCount={CLAUDE_TARGETS.filter((k) => String(form[k] ?? "").trim()).length}
            usage={claudeUsage}
            propertyId={propertyId}
            onTranslated={applyClaude}
          />
        </div>
        <Field label={t("f_title_en")} mark="title_en">
          <input
            value={form.title_en}
            onChange={(e) => {
              set("title_en", e.target.value);
              markManual("title_en");
            }}
            className={inputCls}
          />
        </Field>
        <Field label={t("f_title_de")} mark="title_de" full>
          <input
            value={form.title_de}
            onChange={(e) => {
              set("title_de", e.target.value);
              markManual("title_de");
            }}
            className={inputCls}
          />
        </Field>

        <Field label={t("f_description_en")} mark="description_en" full>
          <RichTextEditor
            value={form.description_en}
            onChange={(v) => {
              set("description_en", v);
              markManual("description_en");
            }}
            placeholder={t("ph_description_en")}
          />
        </Field>
        <Field label={t("f_description_de")} mark="description_de" full>
          <RichTextEditor
            value={form.description_de}
            onChange={(v) => {
              set("description_de", v);
              markManual("description_de");
            }}
            placeholder={t("ph_description_de")}
          />
        </Field>

      </Section>

      <Section title={t("part_media")}>
        <p className="text-sm text-[#3D4F63]/80 md:col-span-2" data-part-media>{t("hint_part_media")}</p>
      </Section>


      <AdvancedSection title={t("part_advanced")} hint={t("hint_part_advanced")}>
        <div className="md:col-span-2">
          <div className="rounded-md border border-[#3D4F63]/15 bg-white px-3 py-2" data-seo-preview>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/70"><TexteEntier texte={tl("seo_preview_title")} /></p>
            <ul className="mt-2 space-y-3">
              {seoPreview.map((p) => (
                <li key={p.lang} className="text-sm">
                  <span className="font-mono text-[10px] text-[#3D4F63]/60">{p.lang.toUpperCase()}</span>
                  <p className="break-all text-xs text-emerald-800">{p.url}</p>
                  <p className="text-base text-[#1a0dab]">{p.title}</p>
                  <p className="text-xs text-[#3D4F63]/80">{p.description}</p>
                  <p className="text-[11px] text-[#3D4F63]/60">{tl("seo_lengths", { title: p.title.length, desc: p.description.length })}</p>
                  {listing.available && (
                    <label className="mt-1 block">
                      <span className="block font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/70"><TexteEntier texte={tl("seo_meta_field", { lang: p.lang.toUpperCase() })} /></span>
                      <textarea
                        rows={2}
                        maxLength={300}
                        value={listingData.written[p.lang].seo_description}
                        placeholder={tl("seo_meta_placeholder")}
                        onChange={(e) => setListingData((d) => ({ ...d, written: { ...d.written, [p.lang]: { ...d.written[p.lang], seo_description: e.target.value } } }))}
                        className="mt-1 block w-full rounded-md border border-[#3D4F63]/20 bg-white px-3 py-2 text-sm text-[#1A1F2A] focus:border-[#e0af6e] focus:outline-none"
                        data-seo-meta-field
                      />
                      <span className="mt-1 block text-[11px] text-[#3D4F63]/60">{p.manual ? tl("seo_meta_manual") : tl("seo_meta_built")}</span>
                    </label>
                  )}
                  {listing.available && p.description.length > META_MAX && (
                    <p className="text-xs text-amber-800" role="status" data-seo-meta-long>{tl("seo_meta_long", { count: p.description.length, max: META_MAX })}</p>
                  )}
                  {listing.available && p.words < 150 && <p className="text-xs text-amber-800">{tl("seo_words_low", { count: p.words })}</p>}
                </li>
              ))}
            </ul>
            {seo.photosWithoutAlt !== null && seo.photosWithoutAlt > 0 && <p className="mt-2 text-xs text-amber-800">{tl("seo_photos_no_alt", { count: seo.photosWithoutAlt })}</p>}
            <p className="mt-2 text-[11px] text-[#3D4F63]/60">{tl("seo_never_blocks")}</p>
          </div>
        </div>
        {listing.available && (
          <ListingModelEditor
            part="advanced"
            data={listingData}
            onChange={changerModele}
            family={typeFamily}
            block={templateBlockOf(form.property_type)}
            rent={listing.transaction === "rent"}
            lang={listingLang}
            onLang={setListingLang}
            regen={{
              onClick: regenerateAll,
              ferme: !engaged,
              bouton: t("regen_button_all"),
              etat: LISTING_LANGS.map((l) => t(listingData.auto[`description_${l}`] ? "auto_live" : "auto_manual", { lang: l.toUpperCase() })).join(" "),
            }}
          />
        )}
      </AdvancedSection>
      </div>

      {/* Telephone : barre d'enregistrement collee en bas de l'ecran, au-dessus
          de la navigation (admin-mobile.css, data-admin-sticky-save). */}
      <div
        data-admin-sticky-save
        className="flex flex-wrap items-center gap-3 border-t border-[#3D4F63]/15 bg-bg pt-5 max-md:-mx-4 max-md:px-4 max-md:pb-3 max-md:pt-3 max-md:shadow-[0_-6px_16px_-10px_var(--color-ink)]"
      >
        <button
          type="submit"
          disabled={busy}
          aria-describedby="raison-enregistrer"
          data-raison-ecrite
          className="rounded-full bg-[#3D4F63] max-md:w-full max-md:py-3.5 px-6 py-2.5 font-mono text-xs uppercase tracking-[0.2em] text-[#F5EFE1] transition-colors hover:bg-[#e0af6e] disabled:opacity-50"
        >
          <span id="raison-enregistrer">{busy ? t("saving") : t("save")}</span>
        </button>
        {feedback && <span className="text-sm text-emerald-700">{feedback}</span>}
        {error && <span role="alert" className="whitespace-pre-line text-sm text-red-700">{t("error_prefix", { message: error })}</span>}
        <div className="w-full">
          <WritingFixPanel fixes={fixLog} content={pendingContent} onApply={applyContent} onApplyAll={applyAllContent} busy={busy} />
        </div>
      </div>
    </form>
    </TodoContext.Provider>
    </FamilyContext.Provider>
  );
}
