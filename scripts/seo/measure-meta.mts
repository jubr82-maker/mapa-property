// Longueur des titres et descriptions Google de chaque page statique, dans
// les 3 langues (etape 0, dec. 2026). Sans build et sans reseau : appelle
// generateMetadata de chaque page avec un faux next-intl/server.
// Lancement : TSX_TSCONFIG_PATH=scripts/seo/stubs/tsconfig.measure.json node --import tsx scripts/seo/measure-meta.mts [--json fichier]
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";


process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:9";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "x";
globalThis.fetch = (async () => { throw new Error("reseau refuse"); }) as typeof fetch;
const root = join(import.meta.dirname, "..", "..");
const base = join(root, "app", "[locale]");
const pages: string[] = [];
const walk = (d: string) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) { if (!f.startsWith("[") || f === "[locale]") walk(p); }
    else if (f === "page.tsx") pages.push(p);
  }
};
walk(base);
export const TITLE_MIN = 30, TITLE_MAX = 60, DESC_MIN = 70, DESC_MAX = 155;
const rows: { path: string; locale: string; title: string; description: string; tl: number; dl: number; flag: string }[] = [];
// Accueil : metadonnees du layout (meta.default_title, meta.default_description).
for (const locale of ["fr", "en", "de"]) {
  const m = JSON.parse(readFileSync(join(root, "messages", `${locale}.json`), "utf8")).meta;
  const tl = [...m.default_title].length, dl = [...m.default_description].length;
  const flag = [tl > TITLE_MAX ? "titre long" : tl < TITLE_MIN ? "titre court" : "", dl > DESC_MAX ? "description longue" : dl < DESC_MIN ? "description courte" : ""].filter(Boolean).join(", ");
  rows.push({ path: "/", locale, title: m.default_title, description: m.default_description, tl, dl, flag });
}
// Villes : meme formule que la page (seo_pages.city, ", MAPA Property"),
// sans lecture de la base (cf. scripts/seo/test-titles.mts).
const { cities, isAgencyCity } = await import("../../lib/cities");
for (const locale of ["fr", "en", "de"] as const) {
  const c = JSON.parse(readFileSync(join(root, "messages", `${locale}.json`), "utf8")).seo_pages.city;
  const fill = (x: string, v: Record<string, string>) => x.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");
  for (const city of cities) {
    const lu = isAgencyCity(city);
    const title = `${fill(lu ? c.title : c.title_intl, { city: city.name[locale] })}, MAPA Property`;
    const description = fill(lu ? c.description : c.description_intl, { city: city.name[locale] });
    const tl = [...title].length, dl = [...description].length;
    const flag = [tl > TITLE_MAX ? "titre long" : tl < TITLE_MIN ? "titre court" : "", dl > DESC_MAX ? "description longue" : dl < DESC_MIN ? "description courte" : ""].filter(Boolean).join(", ");
    rows.push({ path: `/villes/${city.slug}`, locale, title, description, tl, dl, flag });
  }
}
const origError = console.error;
console.error = () => {};
// Pages a parametres : mandats (5 types) et villes (toutes les pages de ville).
const { ALL_MANDATE_SLUGS } = await import("../../lib/mandates");
const { getCitySlugs } = await import("../../lib/cities");
const dynamic: { file: string; rel: string; param: Record<string, string> }[] = [
  ...(ALL_MANDATE_SLUGS as readonly string[]).map((type) => ({ file: join(base, "mandats", "[type]", "page.tsx"), rel: `/mandats/${type}`, param: { type } })),
];
void getCitySlugs;
const targets = [
  ...pages.sort().map((file) => ({ file, rel: "/" + relative(base, file).replace(/\/?page\.tsx$/, ""), param: {} as Record<string, string> })),
  ...dynamic,
];
for (const { file, rel, param } of targets) {
  if (/test-|\[\.\.\.rest\]|adresse-introuvable/.test(rel) || rel === "/" + "page" || (rel === "" )) continue;
  // Alias qui redirigent (aucune page affichee) : ignores.
  const src = readFileSync(file, "utf8");
  if (!/generateMetadata|export const metadata/.test(src)) continue;
  let mod: { generateMetadata?: (a: unknown) => Promise<{ title?: unknown; description?: unknown }>; metadata?: { title?: unknown; description?: unknown } };
  try { mod = await import(pathToFileURL(file).href); } catch (e) { rows.push({ path: rel, locale: "-", title: `ERREUR import ${(e as Error).message.slice(0, 60)}`, description: "", tl: 0, dl: 0, flag: "?" }); continue; }
  for (const locale of ["fr", "en", "de"]) {
    try {
      const m = mod.generateMetadata ? await mod.generateMetadata({ params: Promise.resolve({ locale, ...param }), searchParams: Promise.resolve({}) }) : mod.metadata ?? {};
      const raw = m.title as unknown;
      const title = typeof raw === "string" ? raw : raw && typeof raw === "object" ? String((raw as { absolute?: string; default?: string }).absolute ?? (raw as { default?: string }).default ?? "") : "";
      const description = String(m.description ?? "");
      const tl = [...title].length, dl = [...description].length;
      const flag = [tl > TITLE_MAX ? "titre long" : tl < TITLE_MIN ? "titre court" : "", dl > DESC_MAX ? "description longue" : dl < DESC_MIN ? "description courte" : ""].filter(Boolean).join(", ");
      rows.push({ path: rel || "/", locale, title, description, tl, dl, flag });
    } catch (e) {
      rows.push({ path: rel || "/", locale, title: `ERREUR ${(e as Error).message.slice(0, 80)}`, description: "", tl: 0, dl: 0, flag: "?" });
    }
  }
}
console.error = origError;
const out = process.argv.indexOf("--json");
if (out > 0) writeFileSync(process.argv[out + 1], JSON.stringify(rows, null, 1));
for (const r of rows) console.log(`${r.flag ? "!!" : "ok"} ${r.locale} ${r.path} | ${r.tl} | ${r.dl} | ${r.flag}`);
const aCorriger = rows.filter((r) => r.flag).length;
console.log(`\n${aCorriger} a corriger sur ${rows.length}`);
// Echec (28 dec. 2026) : une ligne a corriger (titre, description ou page
// illisible), ou des pages qui ne sont plus mesurees (276 lignes ce jour-la).
const MINIMUM = 270;
if (rows.length < MINIMUM) console.log(`ECHEC : ${rows.length} lignes mesurees, ${MINIMUM} attendues au moins`);
if (aCorriger || rows.length < MINIMUM) process.exitCode = 1;
