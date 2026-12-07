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

assert.deepEqual(db.blocked, [], "aucun appel reseau");
console.log(`${pass} reussis, ${fail} echoues`);
process.exit(fail ? 1 : 0);
