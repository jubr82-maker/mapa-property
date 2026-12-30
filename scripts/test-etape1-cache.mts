// Etape 1, phase 9 (dec. 2026, quotas Vercel) : articles du Journal en cache,
// adresses inconnues refusees par le proxy. Sans reseau.
// Lancement : node --import tsx scripts/test-etape1-cache.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const root = join(import.meta.dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
let pass = 0;
let fail = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    pass++;
    console.log(`PASS ${name}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${name}\n  ${e instanceof Error ? e.message : e}`);
  }
};

const post = (slug: string, published = true) => ({ id: slug, slug, is_published: published, title_fr: slug });
const db = installFakeSupabase({ blog_posts: [post("Immobilier-Test"), post("brouillon", false)] });
const { isPublishedBlogSlug, resetPublishedBlogSlugs } = await import("../lib/published-blog-slugs");
const reads = () => db.calls.filter((c) => c === "blog_posts:GET").length;

await test("article publie reconnu (majuscules comprises), brouillon et adresse inconnue refuses", async () => {
  resetPublishedBlogSlugs();
  assert.equal(await isPublishedBlogSlug("immobilier-test"), true);
  assert.equal(await isPublishedBlogSlug("brouillon"), false);
  assert.equal(await isPublishedBlogSlug("nimporte-quoi"), false);
  assert.equal(await isPublishedBlogSlug("%E0%A4%A"), false, "adresse mal formee : refusee sans erreur");
});
await test("robot qui essaie 200 adresses : deux lectures de la base au plus", async () => {
  resetPublishedBlogSlugs();
  const before = reads();
  for (let i = 0; i < 200; i++) await isPublishedBlogSlug(`essai-${i}`);
  assert.ok(reads() - before <= 2, String(reads() - before));
});
await test("article tout juste publie : reconnu aussitot", async () => {
  resetPublishedBlogSlugs();
  await isPublishedBlogSlug("immobilier-test");
  db.tables.blog_posts.push(post("nouveau"));
  assert.equal(await isPublishedBlogSlug("nouveau"), true);
});
await test("base illisible : null, la page decide ; la page leve une erreur au lieu d'un faux introuvable", async () => {
  resetPublishedBlogSlugs();
  db.missing.add("blog_posts");
  assert.equal(await isPublishedBlogSlug("immobilier-test"), null);
  const { fetchBlogPostBySlug } = await import("../lib/data");
  await assert.rejects(fetchBlogPostBySlug("immobilier-test"), /blog_post_unavailable/);
  db.missing.clear();
  assert.equal((await fetchBlogPostBySlug("immobilier-test"))?.slug, "immobilier-test");
  assert.equal(await fetchBlogPostBySlug("nimporte-quoi"), null);
});
await test("page d'article : cache de 30 jours, construite a la premiere visite, aucune lecture liee au visiteur", () => {
  const page = read("app/[locale]/blog/[slug]/page.tsx");
  assert.match(page, /export const revalidate = 2592000;/);
  assert.match(page, /export function generateStaticParams\(\) \{\s*return \[\];\s*\}/);
  assert.ok(!/searchParams|next\/headers|force-dynamic|fetchAllBlogPosts/.test(page));
});
await test("admin : article, articles lies, questions et fin standard rafraichissent le cache", () => {
  assert.match(read("lib/revalidate-property.ts"), /if \(change\.related !== false\) revalidateTag\(BLOG_RELATED_TAG/);
  const actions = read("app/admin/blog/actions.ts");
  assert.match(actions, /related: relatedFieldsChanged\(prev, next\)/);
  assert.equal((actions.match(/revalidateBlogChange\(\{/g) ?? []).length, 3, "creation, modification, suppression");
  assert.match(read("app/admin/blog/ending-actions.ts"), /revalidateTag\(BLOG_ENDING_TAG/);
  assert.match(read("app/admin/faq/actions.ts"), /faqTag\(/);
});
await test("proxy : article inconnu refuse apres les redirections, avant la page", () => {
  const proxy = read("proxy.ts");
  const at = proxy.indexOf("await isPublishedBlogSlug(articleMatch[2])) === false");
  assert.ok(at > proxy.indexOf("const blogLower = blogLowercaseRedirect(pathname);") && at < proxy.indexOf("return intlMiddleware(request);"));
});


// Cinquieme reduction : adresses ou le proxy ne tourne plus.
// Next.js attend cet objet dans l'environnement global (pose par son serveur).
(globalThis as unknown as Record<string, unknown>).AsyncLocalStorage ??= (await import("node:async_hooks")).AsyncLocalStorage;
const { config, default: proxy } = await import("../proxy");
const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
const { LOCALIZED_PATHS, STATIC_PATHS } = await import("../lib/sitemaps");
const legacyLists = await import("../lib/legacy-redirects");
const runs = (path: string, headers?: Record<string, string>) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: path, headers });
const LANGS = ["fr", "en", "de"];
// Rendues a chaque visite, ou accueil : le proxy reste.
const KEPT = ["", "/biens", "/services/simulateurs/financement"];

await test("proxy : ne tourne plus sur les pages fixes, dans les trois langues, une par une", () => {
  let n = 0;
  for (const l of LANGS) {
    for (const p of STATIC_PATHS) {
      assert.equal(runs(`/${l}${p}`), KEPT.includes(p), `/${l}${p}`);
      if (!KEPT.includes(p)) n++;
    }
  }
  assert.equal(n, 81); // 27 dec. 2026 : page « immeuble de rapport », dans les trois langues.
});
await test("proxy : tourne toujours partout ailleurs (admin, accueil, anciennes adresses, inconnues, fiches)", () => {
  const always = [
    "/", "/admin", "/admin/login", "/admin/leads/1", "/admin/contact", "/contact", "/faq", "/blog", "/legal/rgpd", "/it/contact",
    ...LANGS.flatMap((l) => [
      `/${l}/nimporte-quoi`, `/${l}/contact/autre`, `/${l}/contactx`, `/${l}/xcontact`, `/${l}/legal`, `/${l}/legal/autre`, `/${l}/services/autre`, `/${l}/test-scroll`, `/${l}/test-bandeaux`,
      `/${l}/blog/un-article`, `/${l}/blog/Un-Article`, `/${l}/biens/un-bien`, `/${l}/off-market/00000000-0000-4000-8000-000000000001`, `/${l}/villes/steinfort`, `/${l}/mandats/simple`, `/${l}/recherches/R-1`, `/${l}/journal`,
      ...Object.keys(legacyLists.OLD_SITE_PAGES).map((s) => `/${l}/${s}`),
      ...[...legacyLists.OLD_LEGAL_PARENTS].flatMap((s) => Object.keys(legacyLists.OLD_LEGAL_SUBPAGES).map((x) => `/${l}/${s}/${x}`)),
      ...[...legacyLists.OLD_PROPERTY_SEGMENTS].flatMap((s) => [`/${l}/${s}`, `/${l}/${s}/vente+maison+test+12345678`, `/${l}/${s}/vente+1.5+12345678`]),
    ]),
    ...Object.keys(legacyLists.V28_PAGES),
    ...Object.keys(legacyLists.OLD_EXACT_PAGES),
  ];
  for (const p of always) assert.equal(runs(p), true, p);
  for (const p of ["/api/lead", "/_next/static/x.js", "/favicon.ico", "/sitemap.xml"]) assert.equal(runs(p), false, p);
  for (const p of ["/fr/contact", "/sitemap.xml", "/api/lead"]) assert.equal(runs(p, { host: "www.exemple.test" }), true, `www ${p}`);
});
await test("proxy : sur les pages retirees, il ne faisait que laisser passer (aucune redirection, aucun refus)", async () => {
  const { NextRequest } = await import("next/server");
  for (const l of LANGS) {
    for (const p of STATIC_PATHS.filter((x) => !KEPT.includes(x))) {
      const res = await proxy(new NextRequest(`https://exemple.test/${l}${p}`, { headers: { host: "exemple.test", "accept-language": l } }));
      assert.equal(res.headers.get("x-middleware-next"), "1", `/${l}${p}`);
      assert.equal(res.headers.get("location"), null);
    }
  }
});

await test("proxy : page a une adresse par langue, la bonne passe, celle d'une autre langue mene en 301 a la bonne, une inconnue reste refusee", async () => {
  const { NextRequest } = await import("next/server");
  const appel = (p: string) => proxy(new NextRequest(`https://exemple.test${p}`, { headers: { host: "exemple.test" } }));
  for (const c of LOCALIZED_PATHS) {
    for (const l of ["fr", "en", "de"] as const) {
      for (const x of ["fr", "en", "de"] as const) {
        const bonne = x === l;
        assert.equal(runs(`/${l}${c[x]}`), !bonne, `/${l}${c[x]}`);
        const res = await appel(`/${l}${c[x]}?a=1`);
        assert.equal(res.status, bonne ? 200 : 301, `/${l}${c[x]}`);
        assert.equal(res.headers.get("location"), bonne ? null : `https://exemple.test/${l}${c[l]}?a=1`);
        assert.equal(res.headers.get("x-middleware-rewrite"), null);
      }
    }
  }
  assert.match((await appel("/fr/off-market/marche-inconnu")).headers.get("x-middleware-rewrite") ?? "", /adresse-introuvable$/);
});

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
