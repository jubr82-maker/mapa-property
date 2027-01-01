// Audit du 28 dec. 2026, lot 8, pages et actions de l'admin : B13, C13, D15,
// D32, E26, I124, I203, I206, IA11, IA47, IA48, IA57, IA77, IA79, IA89, IA93,
// IA97. IA61 et le nouveau mot de passe : scripts/test-audit-8-connexion.mts.
// Pages et actions executees pour de vrai, fausse base, donnees inventees.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-pages.mts
import { as, session } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { FAKE_SUPABASE_URL, installFakeSupabase } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { rendre, texteDe } from "./test-helpers/mini-rendu";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  vider();
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 300) : e}`);
  }
};
type Ligne = Record<string, unknown>;
const db = installFakeSupabase({});
const panne = installerPanneLecture();
const journal: Ligne[] = [];
db.rpc.security_journal_add = (a) => {
  journal.push(a);
  return null;
};
// Panne d'une ecriture precise : la Nieme ecriture (methode, table) echoue.
let casser: { methode: string; table: string; rang: number } | null = null;
const suite = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
  if (casser && url.origin === FAKE_SUPABASE_URL && url.pathname === `/rest/v1/${casser.table}` && (init?.method ?? "GET") === casser.methode && --casser.rang === 0) {
    return new Response(JSON.stringify({ code: "57014", message: "canceling statement due to statement timeout" }), { status: 400, headers: { "content-type": "application/json" } });
  }
  const r = await suite(input, init);
  // Comme la vraie base : le nombre de lignes modifiees est rendu quand il est demande.
  const h = new Headers(init?.headers);
  if (init?.method === "PATCH" && /count=exact/.test(h.get("prefer") ?? "") && r.ok) {
    return new Response(null, { status: r.status, headers: { "content-range": `*/${touchees(url)}` } });
  }
  return r;
}) as typeof fetch;
const touchees = (url: URL) => {
  const v = url.searchParams.get("id")?.replace(/^eq\./, "");
  return (db.tables[url.pathname.replace("/rest/v1/", "")] ?? []).filter((l) => String(l.id) === v).length;
};

const { resetJournalMemory } = await import("../lib/security/journal");
const Accueil = (await import("../app/admin/page")).default;
const FaqNew = (await import("../app/admin/faq/new/page")).default;
const FaqEdit = (await import("../app/admin/faq/[id]/page")).default;
const { FaqForm } = await import("../components/admin/faq/FaqForm");
const AvisEdit = (await import("../app/admin/reviews/[id]/edit/page")).default;
const { ReviewForm } = await import("../components/admin/ReviewForm");
const RendezVous = (await import("../app/admin/rendez-vous-vendeur/page")).default;
const Activite = (await import("../app/admin/activite/page")).default;
const Journal = (await import("../app/admin/journal/page")).default;
const Ville = (await import("../app/admin/pages-villes/[slug]/page")).default;
const { CityExperienceForm } = await import("../components/admin/cities/CityExperienceForm");
const { loadCityPages } = await import("../lib/admin/city-pages");
const { LectureImpossible } = await import("../components/admin/LectureImpossible");
const { ListeVide } = await import("../components/admin/aide/ListeVide");
const { ListeCoupee } = await import("../components/admin/ListeCoupee");
const { Stat } = await import("../components/admin/pilotage/ui");
const { ImportSummaryBanner } = await import("../components/admin/ImportSummaryBanner");
const faq = await import("../app/admin/faq/actions");
const ordre = await import("../app/admin/properties/ordre/actions");
const avis = await import("../app/admin/reviews/actions");
const blog = await import("../app/admin/blog/actions");
const villes = await import("../app/admin/pages-villes/actions");
const { dbErrorReason } = await import("../lib/admin/db-error");
const { runAction } = await import("../lib/admin/action-result");
const { parsePage } = await import("../lib/pilotage/controle-core");
const { supabaseService } = await import("../lib/supabase-service");
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {}, confirm: () => true, matchMedia: () => ({ matches: false }) } });

function vider() {
  panne.tables.clear();
  db.missing.clear();
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  journal.length = 0;
  resetJournalMemory();
  casser = null;
  session.factors = [];
  as("admin");
}
type Element = { props: Record<string, unknown> };
const tous = (v: unknown, type: unknown, vus = new Set<unknown>()): Element[] => {
  if (!v || typeof v !== "object" || vus.has(v)) return [];
  vus.add(v);
  const ici = (v as { type?: unknown }).type === type ? [v as Element] : [];
  return [...ici, ...(Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).flatMap((x) => tous(x, type, vus))];
};
const textes = (v: unknown, vus = new Set<unknown>()): string => {
  if (typeof v === "string") return v;
  if (!v || typeof v !== "object" || vus.has(v)) return "";
  vus.add(v);
  return (Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).map((x) => textes(x, vus)).join(" ");
};
const id = (n: number) => `00000000-0000-4000-8000-${String(870000 + n).padStart(12, "0")}`;
const params = (x: Record<string, string>) => ({ params: Promise.resolve(x) }) as never;
const recherche = (x: Record<string, string> = {}) => ({ searchParams: Promise.resolve(x) }) as never;
const introuvable = (p: Promise<unknown>) => assert.rejects(p, /404/);

// -------------------------------------------------------------- accueil
await test("accueil : listes de sanctions ou actes illisibles, la page le dit", async () => {
  assert.doesNotMatch(textes(await Accueil(recherche())), /n'ont pas pu être vérifi/);
  panne.tables.add("sanctions_listes");
  assert.match(textes(await Accueil(recherche())), /listes de sanctions n'ont pas pu être vérifi/);
  panne.tables.clear();
  panne.tables.add("crm_affaires");
  assert.match(textes(await Accueil(recherche())), /actes n'ont pas pu être vérifi/);
  panne.tables.clear();
  panne.tables.add("admin_connections");
  assert.match(textes(await Accueil(recherche())),/connexions récentes n'ont pas pu être lues/);
});

// ----------------------------------------------------------------- B13
await test("B13 : la question d'un visiteur vient de la base par son numero, pas de l'adresse", async () => {
  db.tables.elena_unanswered = [{ id: 12, created_at: "2026-12-01T10:00:00Z", locale: "en", question_masked: "Can I sell a flat in Exempleville?", handled_at: null }];
  const f = tous(await FaqNew(recherche({ page: "elena", elena: "12" })), FaqForm);
  assert.equal((f[0].props.initial as { question: Ligne }).question.en, "Can I sell a flat in Exempleville?");
  assert.equal((f[0].props.initial as { page_key: string }).page_key, "elena");
  // Un numero mal forme n'est jamais cherche.
  db.calls.length = 0;
  await FaqNew(recherche({ page: "elena", elena: "12;or=(id.gt.0)" }));
  assert.ok(!db.calls.some((c) => c.startsWith("elena_unanswered")));
  panne.tables.add("elena_unanswered");
  const p = await FaqNew(recherche({ page: "elena", elena: "12" }));
  assert.equal(tous(p, FaqForm).length, 0);
  assert.equal(tous(p, LectureImpossible).length, 1);
});

// ---------------------------------------------------------- IA48, IA89, IA61
await test("IA48 : question frequente, panne dite et absence en 404", async () => {
  await introuvable(FaqEdit(params({ id: id(1) })));
  panne.tables.add("faqs");
  assert.equal(tous(await FaqEdit(params({ id: id(1) })), LectureImpossible).length, 1);
});
await test("IA89 : avis, panne dite et absence en 404", async () => {
  await introuvable(AvisEdit(params({ id: id(2) })));
  panne.tables.add("reviews");
  assert.equal(tous(await AvisEdit(params({ id: id(2) })), LectureImpossible).length, 1);
});
await test("IA89 : rendez-vous vendeur, panne dite et absence en 404", async () => {
  await introuvable(RendezVous(recherche({ estimation: id(3) })));
  await introuvable(RendezVous(recherche({ bien: id(3) })));
  panne.tables.add("estimation_requests");
  panne.tables.add("properties");
  assert.equal(tous(await RendezVous(recherche({ estimation: id(3) })), LectureImpossible).length, 1);
  assert.equal(tous(await RendezVous(recherche({ bien: id(3) })), LectureImpossible).length, 1);
  // Contacts illisibles : jamais « aucun acquereur » devant un vendeur.
  panne.tables.clear();
  db.tables.estimation_requests = [{ id: id(3), inputs: { commune: "Mamer", type: "maison" }, client_output: { price_mid: 800000 } }];
  panne.tables.add("crm_contacts");
  const p = await RendezVous(recherche({ estimation: id(3) }));
  assert.equal(tous(p, LectureImpossible).length, 1);
  assert.equal(tous(p, ListeVide).length, 0);
});

// ---------------------------------------------------------- IA57, IA77
const positions = () => Object.fromEntries((db.tables.faqs as Ligne[]).map((r) => [r.id, r.position]));
await test("IA57 : question deplacee, seules les deux lignes echangees sont ecrites", async () => {
  db.tables.faqs = [1, 2, 3, 4, 5].map((n) => ({ id: id(n), page_key: "vendre", position: n, created_at: `2026-12-0${n}T10:00:00Z` }));
  db.calls.length = 0;
  assert.deepEqual(await faq.moveFaq(id(2), "down"), { ok: true });
  assert.equal(positions()[id(2)], 3);
  assert.equal(positions()[id(3)], 2);
  assert.equal(db.calls.filter((c) => c === "faqs:PATCH").length, 2);
});
await test("IA57 : panne au milieu, l'ancien ordre revient et l'echec est dit", async () => {
  db.tables.faqs = [1, 2, 3].map((n) => ({ id: id(n), page_key: "vendre", position: n, created_at: `2026-12-0${n}T10:00:00Z` }));
  casser = { methode: "PATCH", table: "faqs", rang: 2 };
  assert.equal((await faq.moveFaq(id(1), "down")).ok, false);
  assert.deepEqual(positions(), { [id(1)]: 1, [id(2)]: 2, [id(3)]: 3 });
});
await test("IA77 : ordre d'affichage, une ecriture en panne ne perd pas les anciennes positions", async () => {
  const { lireBiensDeListe } = await import("../lib/admin/ordre-affichage");
  const liste = "biens";
  db.tables.properties = [1, 2].map((n) => ({ id: id(n), slug: `bien-${n}`, title_fr: `Maison ${n}`, transaction: "sale", property_type: "maison", city: "Mamer", country: "LU", price: 1, status: "published", is_published: true, created_at: "2026-12-01T10:00:00Z" }));
  const lus = await lireBiensDeListe(supabaseService(), liste);
  assert.ok(lus.biens.length === 2, `jeu d'essai : ${lus.biens.length} bien(s) pour la liste ${liste}`);
  const avant = [1, 2].map((n) => ({ id: `l${n}`, liste, source: "bien", item_id: id(n), position: n * 10, updated_at: "2026-12-01T10:00:00Z", created_at: "x" }));
  db.tables.ordre_affichage = structuredClone(avant);
  casser = { methode: "POST", table: "ordre_affichage", rang: 1 };
  assert.equal((await ordre.enregistrerOrdre(liste, [{ source: "bien", item_id: id(2), position: 10 }])).ok, false);
  const reste = (db.tables.ordre_affichage as Ligne[]).map((l) => `${l.item_id}:${l.position}`).sort();
  assert.deepEqual(reste, avant.map((l) => `${l.item_id}:${l.position}`));
});

// ---------------------------------------------------------- D15, D32
await test("D15 : le motif d'un refus de la base ne recopie jamais la valeur saisie", async () => {
  const secret = "exemple87@domaine-test.lu";
  const cas = [
    { code: "23505", message: 'duplicate key value violates unique constraint "blog_posts_slug_key"', details: `Key (slug, email)=(maison, ${secret}) already exists.` },
    { code: "22P02", message: `invalid input syntax for type integer: "${secret}"` },
    { code: "23514", message: 'new row for relation "leads" violates check constraint "leads_email_check"', details: `Failing row contains (${secret})` },
    { code: "XX000", message: `cannot store ${secret} here` },
    { code: "22001", message: `value too long: (${secret})` },
  ];
  for (const e of cas) assert.ok(!dbErrorReason(e).value.includes("domaine-test"), `${e.code} : ${dbErrorReason(e).value}`);
  assert.match(dbErrorReason(cas[0]).value, /slug, email/);
  assert.match(dbErrorReason(cas[1]).value, /integer/);
  assert.match(dbErrorReason(cas[2]).value, /leads_email_check/);
  assert.match(dbErrorReason(cas[3]).value, /XX000/);
});
await test("D15 : une exception inattendue ne montre que son code", async () => {
  const r = await runAction(async () => {
    throw new Error('Key (email)=(exemple87@domaine-test.lu) "Exemple"');
  });
  assert.ok(!r.ok && !/domaine-test|Exemple"/.test(r.error), JSON.stringify(r));
});
await test("D32 : questions et pages villes, une exception ne montre que son code", async () => {
  const piege = { get page_key(): string { throw new Error("secret exemple87@domaine-test.lu"); } };
  const a = await faq.saveFaq(null, piege as never);
  assert.ok(!a.ok && !/domaine-test/.test(a.error), JSON.stringify(a));
  const textesVille = { get fr(): string { throw new Error("secret exemple87@domaine-test.lu"); }, en: "", de: "" };
  const b = await villes.saveCityExperience("mamer", textesVille as never);
  assert.ok(!b.ok && !/domaine-test/.test(b.error), JSON.stringify(b));
});

// ----------------------------------------------------------------- C13
const formulaire = (x: Record<string, string | File>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(x)) f.set(k, v);
  return f;
};
const AVIS = { name: "Client Exemple", rating: "5", review_date: "2026-12-01", lang: "fr", text: "Texte exemple." };
await test("C13 : avis cree ou modifie, une ligne au journal sans nom ni texte", async () => {
  assert.equal((await avis.createReview(formulaire(AVIS))).ok, true);
  db.tables.reviews = [{ id: id(5), is_published: false }];
  assert.equal((await avis.updateReview(id(5), formulaire(AVIS))).ok, true);
  assert.deepEqual(journal.map((l) => [l.p_target_type, l.p_detail]), [["reviews", "review_created"], ["reviews", "review_changed"]]);
  assert.equal(journal[1].p_target_id, id(5));
  assert.doesNotMatch(JSON.stringify(journal), /Exemple/);
});
await test("C13 : article cree ou modifie, une ligne au journal", async () => {
  const f = { title_fr: "Exemple d'article", slug: "exemple-article", published_at: "2026-12-01" };
  await assert.rejects(blog.createBlogPost(formulaire(f)), /NEXT_REDIRECT/);
  const cree = (db.tables.blog_posts as Ligne[])[0].id as string;
  db.tables.blog_posts = [{ id: id(6), slug: "exemple-article" }];
  assert.equal((await blog.updateBlogPost(id(6), formulaire(f))).ok, true);
  assert.deepEqual(journal.map((l) => [l.p_target_type, l.p_target_id, l.p_detail]), [["blog_posts", cree, "article_created"], ["blog_posts", id(6), "article_changed"]]);
});
await test("C13 : chaque nouveau code du journal a son texte dans les trois langues", async () => {
  const { readFileSync } = await import("node:fs");
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(readFileSync(new URL(`../messages/${l}.json`, import.meta.url), "utf8")) as Record<string, Record<string, string>>;
    for (const c of ["review_created", "review_changed", "article_created", "article_changed", "article_image_added"]) assert.ok(m.admin_security_journal[`detail_${c}`], `${l} : ${c}`);
  }
});

// -------------------------------------------------- IA11, IA93, IA47, I124, IA79
await test("IA11 : refus d'estimation, le type de bien est traduit", async () => {
  db.tables.estimation_refusals = [{ id: 1, created_at: new Date().toISOString(), country: "LU", place: "Mamer", reason: "place_unknown", property_type: "maison-jumelee" }];
  const t = textes(await Activite());
  assert.match(t, /Maison jumelée/);
  assert.doesNotMatch(t, /maison-jumelee/);
});
await test("IA93 : nouvel avis, la date proposee est celle du jour a Luxembourg", () => {
  const Vraie = globalThis.Date;
  const fige = Vraie.parse("2027-01-10T23:30:00Z");
  globalThis.Date = class extends Vraie {
    constructor(...a: unknown[]) {
      super(...((a.length ? a : [fige]) as [number]));
    }
    static now() { return fige; }
  } as DateConstructor;
  try {
    assert.equal(rendre(ReviewForm, { review: null, mode: "create" }).proprietes("DateField")?.defaultValue, "2027-01-11");
  } finally {
    globalThis.Date = Vraie;
  }
});
await test("IA47 : journal, alertes comptees sur tous les evenements et liste coupee annoncee", async () => {
  const il_y_a = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  db.tables.admin_auth_log = Array.from({ length: 1203 }, (_, i) => ({ id: i + 1, created_at: il_y_a(i + 1), event: "login", email: "admin@mapagroup.org", success: false, reason: "invalid_credentials", ip: null }));
  db.tables.bo_audit_log = [{ id: 1, created_at: il_y_a(1300), actor_email: "admin@mapagroup.org", action: "property_deleted", target_table: "properties", target_id: id(1), diff: null, ip: null }];
  const p = await Journal(recherche());
  assert.equal(tous(p, ListeCoupee)[0]?.props.total, 1204);
  const v = tous(p, Stat).map((s) => s.props.value);
  assert.deepEqual(v, [1203, 0, 1]);
  // Journal illisible : ni « 0 », ni « aucun evenement ».
  panne.tables.add("admin_auth_log");
  panne.tables.add("offmarket_audit_log");
  db.tables.bo_audit_log = [];
  const q = await Journal(recherche());
  assert.deepEqual(tous(q, Stat).map((s) => s.props.value), ["indisponible", "indisponible", 0]);
  assert.equal(tous(q, ListeVide).length, 0);
});
await test("I124 : une adresse deja encodee n'est pas decodee deux fois", () => {
  assert.equal(parsePage("<title>Prix &amp;lt; 500 &amp; plus</title>").title, "Prix &lt; 500 & plus");
});
await test("IA79 : import, plus de message pour deux cas qui n'arrivent jamais", () => {
  const resume = { filled: [], todo: [], photosImported: 0, photosTotal: 0, enhanced: false, skipped: [], photoFailures: [], words: [], issues: [], rejected: [], recognized: true, translated: false, imagesBlocked: false, countryDefaulted: true, transactionDefaulted: true };
  Object.assign(globalThis, { sessionStorage: { getItem: () => JSON.stringify(resume), setItem() {}, removeItem() {} } });
  const r = rendre(ImportSummaryBanner, { propertyId: id(1), todo: [] });
  assert.ok(texteDe(r.racine).length > 0);
  return r.attendre().then(() => assert.equal(r.tous((n) => n.type === "p" && /text-red-700/.test(String(n.props.className)) && /mt-2/.test(String(n.props.className))).length, 0));
});
await test("IA97 : rapport du jour, fonds assez fonces pour le texte blanc", async () => {
  const { CLASSE_ETAT } = await import("../components/admin/rapport/RapportVue");
  for (const c of Object.values(CLASSE_ETAT)) assert.doesNotMatch(c, /-(orange-[456]00|emerald-[456]00)\b/);
});

// ---------------------------------------------------------- E26, I206
await test("E26 : photo d'une ville, ecriture en panne : le fichier envoye est retire", async () => {
  const sharp = (await import("sharp")).default;
  const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: { r: 200, g: 180, b: 140 } } }).png().toBuffer();
  const envoi = () => formulaire({ file: new File([new Uint8Array(png)], "x.png", { type: "image/png" }) });
  const bon = await villes.uploadCityPhoto("mamer", envoi());
  assert.equal(bon.ok, true, JSON.stringify(bon));
  const avant = Object.keys(db.storage).length;
  casser = { methode: "POST", table: "city_photos", rang: 1 };
  assert.equal((await villes.uploadCityPhoto("mamer", envoi())).ok, false);
  assert.equal(Object.keys(db.storage).length, avant);
});
await test("I206 : page d'une ville, une panne n'est pas « table a creer »", async () => {
  panne.tables.add("city_experiences");
  const p = await Ville(params({ slug: "mamer" }));
  assert.equal(tous(p, LectureImpossible).length, 1);
  assert.equal(tous(p, CityExperienceForm).length, 0);
  assert.equal((await loadCityPages(supabaseService())).tableMissing, false);
  assert.equal((await loadCityPages(supabaseService())).partial, true);
  panne.tables.clear();
  db.missing.add("city_experiences");
  assert.equal(tous(await Ville(params({ slug: "mamer" })), LectureImpossible).length, 0);
  assert.equal((await loadCityPages(supabaseService())).tableMissing, true);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
