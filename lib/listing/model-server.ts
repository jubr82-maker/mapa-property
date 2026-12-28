// Modeles d'annonces cote serveur (oct. 2026) : modeles par defaut des
// messages (namespace listing_model, lus en brut) et modifications de
// Julien (table listing_templates, SQL 17, admin seulement). Table absente :
// modeles par defaut. Table illisible : modeles par defaut aussi, avec
// `illisible`, pour que l'ecran ne les prenne pas pour ceux de Julien (I133).
import "server-only";
import { getTranslations } from "next-intl/server";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { isTemplatePart, type TemplateBlock, type TemplatePart } from "@/lib/listing/families";
import { LISTING_LANGS, type ListingLang } from "@/lib/listing/listing-data";
import type { ListingTemplates, ListingVocab } from "@/lib/listing/generate";
import type { SearchTemplates, SearchVocab } from "@/lib/searches/search";
import { isMissingRelation } from "@/lib/pilotage/controle-core";
import { safeError } from "@/lib/security/safe-log";

export type ListingSample = { city: string; qualifier: string; ambiance: string; highlights: string; rooms_ground: string; rooms_floor: string; search_communes: string; search_criteria: string };

export type LangModel = {
  templates: ListingTemplates;
  defaults: ListingTemplates;
  vocab: ListingVocab;
  sample: ListingSample;
  /** Modele des recherches en cours (titre et texte). */
  search: { templates: SearchTemplates; defaults: SearchTemplates; vocab: SearchVocab };
  /** Pieces modifiees par Julien (ecart au modele par defaut). */
  overridden: TemplatePart[];
  /** Vrai si les modifications de Julien n'ont pas pu etre lues. */
  illisible?: boolean;
};

export type ListingModels = Record<ListingLang, LangModel>;

async function defaultsFor(lang: ListingLang): Promise<Omit<LangModel, "templates" | "overridden">> {
  const t = await getTranslations({ locale: lang, namespace: "listing_model" });
  const blocks = t.raw("blocks") as Record<TemplateBlock, string>;
  const search = t.raw("search") as { title: string; body: string; vocab: SearchVocab };
  const searchDefaults = { title: search.title, body: search.body };
  const vocab = t.raw("vocab") as ListingVocab;
  // Types precis sans mot propre aux recherches : celui des annonces (tous
  // les types de la taxonomie y ont leur nom, dec. 2026).
  const searchVocab: SearchVocab = { ...search.vocab, types: { ...vocab.types, ...search.vocab.types } };
  return {
    search: { templates: { ...searchDefaults }, defaults: searchDefaults, vocab: searchVocab },
    defaults: { title: t.raw("title") as string, tronc: t.raw("tronc") as string, blocks },
    vocab,
    sample: t.raw("sample") as ListingSample,
  };
}

/** Modeles des trois langues, modifications de Julien comprises. */
export async function loadListingModels(): Promise<ListingModels> {
  const base = await Promise.all(LISTING_LANGS.map((l) => defaultsFor(l)));
  let rows: { lang: string; part: string; body: string }[] = [];
  let illisible = false;
  try {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.from("listing_templates").select("lang, part, body");
    if (error) {
      illisible = !isMissingRelation(error.code);
      console.error("[listing] modeles : lecture impossible, modeles par defaut", { code: error.code ?? null });
    } else rows = (data as typeof rows | null) ?? [];
  } catch (e) {
    illisible = true;
    console.error("[listing] modeles : lecture impossible", safeError(e));
  }
  const out = {} as ListingModels;
  LISTING_LANGS.forEach((lang, i) => {
    const d = base[i];
    const templates: ListingTemplates = { title: d.defaults.title, tronc: d.defaults.tronc, blocks: { ...d.defaults.blocks } };
    const overridden: TemplatePart[] = [];
    const search = { ...d.search, templates: { ...d.search.defaults } };
    for (const r of rows) {
      if (r.lang !== lang || !isTemplatePart(r.part) || typeof r.body !== "string" || !r.body.trim()) continue;
      overridden.push(r.part);
      if (r.part === "title") templates.title = r.body;
      else if (r.part === "tronc") templates.tronc = r.body;
      else if (r.part === "search_title") search.templates.title = r.body;
      else if (r.part === "search") search.templates.body = r.body;
      else templates.blocks[r.part] = r.body;
    }
    out[lang] = { ...d, templates, search, overridden, ...(illisible ? { illisible } : {}) };
  });
  return out;
}
