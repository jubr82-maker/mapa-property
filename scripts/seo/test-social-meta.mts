// Garde-fou des balises de partage (oct. 2026), sans reseau : chaque page
// qui definit ses metadonnees passe par withSocial (directement ou via
// buildPageMetadata, seoPageMetadata, intentMetadata,
// offmarketFicheMetadata), sinon elle reprendrait l'Open Graph de l'accueil.
// Preuve sur le rendu : node scripts/seo/check-social.mjs --build | --base.
// Lancement : node --import tsx scripts/seo/test-social-meta.mts
import "../test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { installFakeSupabase } from "../test-helpers/fake-supabase";
// Article fictif, lu par la vraie page (plus bas).
const db = installFakeSupabase({ blog_posts: [
  { id: "1", slug: "article-exemple", is_published: true, published_at: "2026-12-01T08:00:00Z", title_fr: "Article exemple", title_en: "Example article", title_de: "Beispielartikel", excerpt_fr: "Texte invente.", content_fr: "<p>Texte invente.</p>", cover_image: "/images/article-exemple.jpg" },
  { id: "2", slug: "article-sans-image", is_published: true, published_at: "2026-12-01T08:00:00Z", title_fr: "Article sans image", title_en: "No image", title_de: "Ohne Bild", excerpt_fr: "Texte invente.", content_fr: "<p>Texte invente.</p>", cover_image: null },
] });
const { ogLocale, withSocial } = await import("../../lib/seo-page-meta");

const root = join(import.meta.dirname, "..", "..");
const walk = (d: string, out: string[] = []): string[] => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (f === "page.tsx") out.push(p);
  }
  return out;
};
const HELPERS = /withSocial\(|buildPageMetadata\(|seoPageMetadata\(|intentMetadata\(|offmarketFicheMetadata\(/;
const missing: string[] = [];
for (const f of walk(join(root, "app", "[locale]"))) {
  const src = readFileSync(f, "utf8");
  if (!src.includes("export async function generateMetadata")) continue;
  if (/test-scroll/.test(f)) continue;
  // Etape 0 : page de preferences e-mail (jeton personnel), jamais indexee ni partagee.
  if (/preferences-email|garder-contact|espace-vendeur|espace-proprietaire/.test(f)) continue;
  if (!HELPERS.test(src)) missing.push(relative(root, f));
}
assert.deepEqual(missing, [], `pages sans balises de partage propres : ${missing.join(", ")}`);
assert.equal(ogLocale("fr"), "fr_LU");
assert.equal(ogLocale("en"), "en_GB");
assert.equal(ogLocale("de"), "de_LU");
const layout = readFileSync(join(root, "app", "[locale]", "layout.tsx"), "utf8");
assert.ok(layout.includes("locale: ogLocale(locale),"));
// Balises OBTENUES (28 dec. 2026) : la fonction, puis la vraie page d'article.
type Balises = { title?: unknown; openGraph?: { type?: string; url?: string; title?: string; locale?: string; images?: { url: string; alt?: string }[] }; twitter?: { card?: string; title?: string; images?: (string | { url: string })[] } };
const ordinaire = withSocial("de", { title: "Titre", description: "Texte", alternates: { canonical: "https://mapaproperty.lu/de/x" } }) as Balises;
assert.deepEqual([ordinaire.openGraph?.type, ordinaire.openGraph?.url, ordinaire.openGraph?.title, ordinaire.openGraph?.locale, ordinaire.twitter?.card, ordinaire.twitter?.title], ["website", "https://mapaproperty.lu/de/x", "Titre", "de_LU", "summary_large_image", "Titre"]);
const imageDuSite = ordinaire.openGraph?.images?.[0].url ?? "";
assert.match(imageDuSite, /^https:\/\/mapaproperty\.lu\/.+/, "image de partage du site");
const { generateMetadata } = await import("../../app/[locale]/blog/[slug]/page");
for (const [slug, image] of [["article-exemple", "/images/article-exemple.jpg"], ["article-sans-image", imageDuSite]]) {
  for (const [locale, og] of [["fr", "fr_LU"], ["en", "en_GB"], ["de", "de_LU"]]) {
    const m = (await generateMetadata({ params: Promise.resolve({ locale, slug }) })) as Balises;
    assert.equal(m.openGraph?.type, "article", `${locale} ${slug} : type de la page partagee`);
    assert.equal(m.openGraph?.images?.length, 1);
    assert.equal(m.openGraph?.images?.[0].url, image, `${locale} ${slug} : image de partage`);
    assert.ok(m.openGraph?.images?.[0].alt, `${locale} ${slug} : texte de l'image`);
    const t = m.twitter?.images?.[0];
    assert.equal(typeof t === "string" ? t : t?.url, image, `${locale} ${slug} : image twitter`);
    assert.equal(m.openGraph?.locale, og);
    // Chemin de la page : Next.js y ajoute l'adresse du site (metadataBase).
    assert.equal(m.openGraph?.url, `/${locale}/blog/${slug}`);
  }
}
assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log("  PASS balises de partage : toutes les pages passent par withSocial, og:locale fr_LU / en_GB / de_LU ; article : type, image et adresse obtenus\n\n1 PASS, 0 FAIL");
