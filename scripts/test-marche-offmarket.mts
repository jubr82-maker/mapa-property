// Page « Le marché off-market » (30 dec. 2026) : rendue en memoire dans les
// trois langues. Sans reseau ni base. Les adresses, le plan du site et le proxy
// sont controles par scripts/seo/test-sitemaps.mts et scripts/test-etape1-cache.mts.
// Lancement : pnpm test:marche-offmarket
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { cloneElement, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { compteur } from "./test-helpers/compteur";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { CHEMINS_MARCHE, MARCHE_OFFMARKET } from "../lib/offmarket/marche";
import { breadcrumbTrail } from "../lib/breadcrumbs";
import { estAdresseInconnue } from "../lib/page-introuvable";

const db = installFakeSupabase({});
const root = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(root, p), "utf8");
const plat = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
const { test, fin } = compteur();
const LANGUES = ["fr", "en", "de"] as const;
type L = (typeof LANGUES)[number];
const messages = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<L, Record<string, Record<string, unknown>>>;
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");

async function resoudre(n: ReactNode): Promise<ReactNode> {
  if (Array.isArray(n)) return Promise.all(n.map(resoudre)) as Promise<ReactNode>;
  if (!isValidElement(n)) return n;
  const e = n as ReactElement<Record<string, unknown>>;
  if (typeof e.type === "function" && e.type.constructor.name === "AsyncFunction") return resoudre(await (e.type as unknown as (p: unknown) => Promise<ReactNode>)(e.props));
  const c = e.props.children as ReactNode;
  return c === undefined ? e : cloneElement(e, {}, ...(Array.isArray(c) ? ((await resoudre(c)) as ReactNode[]) : [await resoudre(c)]));
}
const page = async (l: L) => (await import(`../app/[locale]${CHEMINS_MARCHE[l]}/page`)) as { default: unknown; generateMetadata: (a: unknown) => Promise<{ title: string; description: string; openGraph?: { url?: string } }> };
const params = (locale: string) => ({ params: Promise.resolve({ locale }) });
const html = {} as Record<L, string>;
for (const l of LANGUES) html[l] = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: messages[l] as never, timeZone: "Europe/Luxembourg" } as never, (await resoudre(createElement((await page(l)).default as never, params(l) as never))) as ReactNode));
const texte = (h: string) => plat(h.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, "\n").replace(/&#x27;/g, "'").replace(/&amp;/g, "&"));

await test("tous les textes affiches, dans l'ordre, un seul titre principal", () => {
  for (const l of LANGUES) {
    const c = MARCHE_OFFMARKET[l];
    const t = texte(html[l]);
    let rang = 0;
    for (const x of [c.title, ...c.intro]) assert.ok(t.includes(plat(x)), `${l} : ${x}`);
    for (const s of c.sections) for (const x of [s.heading, ...s.paragraphs, ...(s.bullets ?? []), ...(s.note ? [s.note] : [])]) {
      const i = t.indexOf(plat(x), s.heading === x ? t.indexOf(plat(c.intro[0])) : rang);
      assert.ok(i >= rang, `${l} : ${x.slice(0, 60)}`);
      rang = i;
    }
    assert.ok(t.indexOf(c.fin) > rang && t.indexOf(c.bouton) > t.indexOf(c.fin), `${l} : fin de page`);
    assert.equal((html[l].match(/<h1/g) ?? []).length, 1);
  }
});

// Texte de Julien recopie ici : une phrase changee dans le module est vue.
await test("texte francais de Julien, mot pour mot", () => {
  const c = MARCHE_OFFMARKET.fr;
  assert.equal(c.title, "Off-market au Luxembourg et en Europe : les biens qui ne sont jamais publiés");
  assert.deepEqual(c.sections.map((s) => s.heading), ["Qu'est-ce que l'off-market ?", "Combien de ventes se font hors annonces ?", "L'off-market n'est pas réservé à une élite", "Ce que cela change pour vous", "Comment MAPA Property vous y donne accès", "Le mandat de recherche exclusif"]);
  const attendu = [
    "Certains biens ne passent jamais par les portails immobiliers. Ils se vendent dans la discrétion, entre un vendeur qui ne veut pas s'exposer et un acquéreur présenté par un intermédiaire de confiance. C'est ce qu'on appelle le marché off-market. Si vous avez fait le tour des annonces sans trouver votre bien, c'est peut-être simplement qu'il n'a jamais été publié.",
    "Un bien off-market est à vendre, mais il n'apparaît sur aucun portail, aucun site d'annonces, aucune vitrine. Il circule par le réseau des professionnels : agences, notaires, avocats, family offices, promoteurs en pré-commercialisation. Seuls les acquéreurs sérieux et accompagnés y ont accès.",
    "Aucune statistique officielle ne mesure l'off-market en Europe. Les chiffres récents disponibles (2024 à 2026) donnent un ordre de grandeur : environ une vente de logement sur dix se fait sans annonce publique, et environ une sur trois dans le haut de gamme.",
    "Ordre de grandeur calculé par MAPA Property à partir des sources suivantes : Angleterre et Pays de Galles, 11,4 % des ventes de logements en 2024 (étude TwentyEA, Property & Homemover Report, 2025) ; France, 5 à 10 % des ventes selon les estimations de la profession (2024 à 2026) ; Espagne, 30 % des ventes de luxe (Lucas Fox, idealista, décembre 2026) ; France, 30 à 40 % des ventes de plus de 5 M€ (estimations Barnes et Sotheby's, 2026) ; Vienne, 30 à 40 % des ventes de plus de 1 M€ (estimation d'une agence viennoise, 2026). Au Luxembourg, aucune étude ne mesure ce marché.",
    "Il concerne tout acquéreur sérieux, quel que soit son budget, dès lors que : vous avez fait le tour des annonces sans trouver le bien qui vous correspond ; vous cherchez un bien rare ou atypique ; vous visez une commune où l'offre publiée est trop faible ; vous voulez éviter la course aux visites et les surenchères.",
    "Moins de concurrence : le bien vous est présenté avant d'être exposé à des milliers d'acheteurs. Une négociation plus sereine : pas de file d'attente, pas de pression d'une annonce qui vient de sortir. La discrétion des deux côtés : ni la vente ni votre projet d'achat ne sont rendus publics. Des opportunités rapides : ces biens partent souvent vite, auprès de quelques acquéreurs choisis.",
    "Au Luxembourg, nous activons directement notre réseau de vendeurs, de professionnels et de partenaires. En France, en Allemagne et en Italie, nous intervenons avec notre carte professionnelle européenne d'agent immobilier. Ailleurs, nous agissons comme broker : une agence locale habilitée, sélectionnée par nos soins, réalise les actes réglementés, et MAPA Property reste votre seul interlocuteur du début à la fin. Pour nos biens confidentiels, le dossier complet est communiqué après la signature d'un accord de confidentialité et la vérification de votre capacité financière.",
    "L'accès à l'off-market passe par un mandat de recherche exclusif. Au Luxembourg, la recherche est gratuite : notre commission n'est due que si vous achetez, à la signature de l'acte. En Europe, une avance est demandée au départ, puis entièrement déduite de notre commission. Le détail figure sur la page Honoraires.",
    "Votre bien idéal existe peut-être déjà. Il n'est simplement pas en ligne.",
    "Confier ma recherche",
  ];
  const ecrit = [...c.intro, ...c.sections.flatMap((s) => [...s.paragraphs, ...(s.bullets ?? []), ...(s.note ? [s.note] : [])]), c.fin, c.bouton];
  assert.equal(plat(ecrit.join(" ")), attendu.join(" "));
});

await test("memes sections, memes chiffres et memes sources dans les trois langues, aucun autre chiffre", () => {
  const plan = (l: L) => MARCHE_OFFMARKET[l].sections.map((s) => [s.paragraphs.length, s.bullets?.length ?? 0, Boolean(s.note)]);
  const chiffres = (l: L) => (plat(JSON.stringify(MARCHE_OFFMARKET[l])).match(/\d+(?:[.,]\d+)?/g) ?? []).map((x) => x.replace(",", "."));
  const attendus = ["2024", "2026", "11.4", "2024", "2025", "5", "10", "2024", "2026", "30", "2026", "30", "40", "5", "2026", "30", "40", "1", "2026"];
  for (const l of LANGUES) {
    assert.deepEqual(plan(l), plan("fr"), l);
    assert.deepEqual(chiffres(l), attendus, l);
    for (const s of ["TwentyEA", "Property & Homemover Report", "Lucas Fox", "idealista", "Barnes", "Sotheby's"]) assert.equal(MARCHE_OFFMARKET[l].sections[1].note!.split(s).length, 2, `${l} ${s}`);
    assert.ok(!/[\u2013\u2014]/.test(JSON.stringify(MARCHE_OFFMARKET[l])), `${l} : tiret`);
    assert.ok(!/TTC|incl\. VAT|inkl\. MwSt/i.test(texte(html[l])), l);
  }
});

await test("bouton d'impression, bouton vers le mandat de recherche, aucun cadre ni filet dans le contenu", () => {
  for (const l of LANGUES) {
    assert.ok(texte(html[l]).includes(plat(String(messages[l].gabarit.imprimer))), l);
    const f = html[l].slice(html[l].indexOf("data-marche-fin"));
    assert.match(f, /href="[^"]*\/mandats\/recherche"/, l);
    const article = html[l].slice(html[l].indexOf("data-page-juridique"));
    const contenu = article.slice(article.indexOf("scroll-mt-32"));
    assert.deepEqual(contenu.match(/class="[^"]*(?<![\w-])(?:border|divide|ring)(?:-[^"\s]*)?[^"]*"/g) ?? [], [], l);
  }
});

await test("titre et description propres : longueurs, uniques, adresse de la langue", async () => {
  for (const l of LANGUES) {
    const m = await (await page(l)).generateMetadata(params(l));
    assert.ok(m.title.length >= 30 && m.title.length <= 60, `${l} titre ${m.title.length}`);
    assert.ok(m.description.length >= 70 && m.description.length <= 155, `${l} description ${m.description.length}`);
    assert.ok(m.openGraph?.url?.endsWith(`/${l}${CHEMINS_MARCHE[l]}`), m.openGraph?.url);
    const seo = Object.entries(messages[l].seo_pages as Record<string, { title: string; description: string }>).filter(([k]) => k !== "offmarket_market");
    assert.ok(!seo.some(([, x]) => x.title === m.title || x.description === m.description), l);
  }
});

await test("adresses connues, fil d'Ariane, liens depuis Off-Market et depuis le mandat de recherche", () => {
  for (const l of LANGUES) {
    assert.equal(estAdresseInconnue(`/${l}${CHEMINS_MARCHE[l]}`), false, l);
    assert.deepEqual(breadcrumbTrail(CHEMINS_MARCHE[l]).map((c) => c.key), ["offmarket", "offmarket_market"]);
    assert.ok(messages[l].breadcrumb.offmarket_market && messages[l].offmarket.market_link, l);
  }
  assert.match(lire("app/[locale]/off-market/page.tsx"), /<LienMarcheOffmarket locale=\{locale\} \/>/);
  assert.match(lire("app/[locale]/mandats/[type]/page.tsx"), /\{recherche && \(\s*<p className="mt-1">\s*<LienMarcheOffmarket locale=\{locale\} \/>/);
});

await test("aucun appel exterieur", () => assert.deepEqual(db.blocked, []));
await fin();
