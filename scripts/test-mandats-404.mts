// Pages de mandat sans cadre, vert retire du site public, vraie page 404
// (27 dec. 2026). En memoire : fausse base vide, aucun reseau, aucun fichier
// de cles, donnees fictives seulement.
// Lancement : node --import tsx scripts/test-mandats-404.mts
import { strict as assert } from "node:assert";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { cloneElement, createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Langue = (typeof LANGUES)[number];
const msgs = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<Langue, Record<string, Record<string, string>>>;
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 900) : e}`);
  }
};

installFakeSupabase();
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
const { ALL_MANDATE_SLUGS, MANDATES, mandateKey } = await import("../lib/mandates");
const { default: PageMandat } = await import("../app/[locale]/mandats/[type]/page");
const { ContenuIntrouvable } = await import("../components/not-found/PageIntrouvable");

const enveloppe = (n: ReactNode, l: Langue) => createElement(NextIntlClientProvider, { locale: l, messages: msgs[l] as never, timeZone: "Europe/Luxembourg" } as never, n);
async function resoudre(n: ReactNode): Promise<ReactNode> {
  if (Array.isArray(n)) return Promise.all(n.map(resoudre)) as Promise<ReactNode>;
  if (!isValidElement(n)) return n;
  const e = n as ReactElement<Record<string, unknown>>;
  if (typeof e.type === "function" && e.type.constructor.name === "AsyncFunction") return resoudre(await (e.type as unknown as (p: unknown) => Promise<ReactNode>)(e.props));
  const c = e.props.children as ReactNode;
  // Fournisseur de textes limite au navigateur (withPageMessages) : ici tout est rendu d'un coup.
  if (e.props.messages && e.props.locale && c !== undefined) return resoudre(c);
  return c === undefined ? e : cloneElement(e, {}, ...(Array.isArray(c) ? ((await resoudre(c)) as ReactNode[]) : [await resoudre(c)]));
}
const mandat = async (l: Langue, type: string) => enveloppe(await resoudre(createElement(PageMandat as never, { params: Promise.resolve({ locale: l, type }) } as never) as unknown as ReactNode), l);
const texte = (h: string) => h.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

await test("mandats : aucune carte, aucun fond, aucun cadre hors du formulaire (5 types, 3 langues)", async () => {
  for (const l of LANGUES)
    for (const type of ALL_MANDATE_SLUGS) {
      const h = renderToStaticMarkup(await mandat(l, type));
      const page = h.replace(/<form[\s\S]*?<\/form>/g, "");
      for (const m of page.matchAll(/<(article|section|div|aside|header|ul|ol|li|dl)\b[^>]*class="([^"]*)"/g)) {
        const c = m[2].split(/\s+/);
        const cadre = c.filter((x) => /^(?:[a-z]+:)*(?:border|rounded(?:-.+)?|bg-.+|shadow(?:-.+)?)$/.test(x));
        assert.deepEqual(cadre, [], `${l} ${type} <${m[1]}> ${m[2]}`);
      }
      // 30 dec. 2026 : aucune ligne decorative, meme fine. Les boutons gardent leur bordure.
      for (const m of page.matchAll(/<(article|section|div|aside|header|ul|ol|li|dl|span)\b[^>]*class="([^"]*)"/g))
        assert.ok(!/(?:^|\s)border-(?:[tblxy]|gold)|(?:^|\s)divide-|(?:^|\s)h-px(?:\s|$)/.test(m[2]), `${l} ${type} filet : ${m[2]}`);
      assert.match(page, /<aside [^>]*data-mandat-honoraires/, `${l} ${type} : honoraires`);
      assert.match(page, new RegExp(`data-mandat-atouts`), `${l} ${type}`);
    }
});

await test("mandats : textes dans la langue de la page, aucun reste de francais en anglais et en allemand", async () => {
  for (const l of LANGUES)
    for (const type of ALL_MANDATE_SLUGS) {
      const c = msgs[l].mandate_common;
      const cle = mandateKey(type);
      const h = renderToStaticMarkup(await mandat(l, type));
      const t = texte(h);
      for (const k of [`rate_${cle}`, `note_${cle}`, type === "recherche" ? "duration_recherche" : "duration_value", `cta_${cle}`]) assert.ok(t.includes(c[k].replace(/\s+/g, " ")), `${l} ${type} ${k}`);
      assert.ok(h.replace(/&#x27;/g, "'").includes(c[`message_${cle}`]), `${l} ${type} message`);
      if (l !== "fr") assert.ok(!/Demander un mandat|Discuter d'un|Démarrer un|prix net vendeur|TVA|Bonjour|Selon mission|reconductible/.test(t), `${l} ${type}`);
      assert.ok(!/[\u2013\u2014]/.test(Object.values(c).join(" ")), l);
      assert.ok(MANDATES[type].formType);
    }
});

await test("localite du bien : une case visible des le premier affichage, puis le vrai champ, avec le meme cadre", async () => {
  for (const l of LANGUES) {
    const cadre = /class="(?=[^"]*\bw-full\b)[^"]*rounded-md border border-line-strong bg-bg px-4 py-2\.5 text-sm[^"]*"/;
    const { CaseLocalite } = await import("../components/forms/ContactForm");
    assert.match(renderToStaticMarkup(enveloppe(createElement(CaseLocalite), l)), cadre, l);
    const { prelude } = await prerender(await mandat(l, "exclusif"));
    const h = await new Response(prelude).text();
    const bouton = /<button[^>]*data-lu-locality-trigger[^>]*>/.exec(h)?.[0] ?? "";
    assert.match(bouton, cadre, `${l} : champ dans le HTML du serveur`);
  }
});

await test("site public : plus aucun vert citron, aucun cuivre fonce, plus aucun halo colore", () => {
  const vert = /cfe542|7a5428|7a3b3b|5a6b4a|8a6d2f|3e5563|7f5d30|5e4424|--mandate-exclu-|122,\s*84,\s*40|207,\s*229,\s*66|cta-lime-glow|\blime\b|shadow-gold/i;
  const fichiers = (d: string): string[] =>
    readdirSync(join(racine, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? fichiers(`${d}/${f.name}`) : /\.(tsx?|css|svg|mjs)$/.test(f.name) ? [`${d}/${f.name}`] : []));
  const publics = ["app", "components", "lib", "public"].flatMap(fichiers).filter((f) => !/(^|\/)admin\//.test(f));
  assert.ok(publics.length > 300, String(publics.length));
  assert.deepEqual(publics.filter((f) => vert.test(lire(f))), []);
  assert.equal([...lire("app/globals.css").matchAll(/--accent-primary:\s*#E0AF6E;/g)].length, 2);
});

// Etiquettes, bandeaux et carte « Mandat exclusif » des fiches (27 dec. 2026).
await test("fiches de biens : etiquettes, bandeaux et carte du mandat dans la palette, contraste AA", async () => {
  const { BADGE_STYLE_MAP } = await import("../lib/badge-style");
  const css = lire("app/globals.css");
  const PALETTE = ["31,34,26", "240,230,204", "224,175,110", "250,245,233"];
  const rvb = (v: string): number[] => (v.startsWith("#") ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : (/^rgba\((\d+), (\d+), (\d+), 0\.9\d\)$/.exec(v)?.slice(1).map(Number) ?? []));
  const variables = [...css.matchAll(/^\s*--((?:badge|banner)-[\w-]+):\s*([^;]+);/gm)].map((m) => [m[1], m[2]] as const);
  assert.equal(variables.length, 8 * 2 + 13);
  for (const [nom, v] of variables) assert.ok(PALETTE.includes(rvb(v).join(",")), `${nom} : ${v}`);
  for (const nom of new Set(variables.map(([n]) => n))) assert.equal(new Set(variables.filter(([n]) => n === nom).map(([, v]) => v)).size, 1, `${nom} : jour et nuit identiques`);
  const valeur = (nom: string) => rvb(variables.find(([n]) => n === nom)?.[1] ?? "");
  const lum = (c: number[]) => c.map((x) => x / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((s, x, i) => s + x * [0.2126, 0.7152, 0.0722][i], 0);
  const contraste = (a: number[], b: number[]) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const nomDe = (v: string) => /^var\(--([\w-]+)\)$/.exec(v)?.[1] ?? "";
  for (const [libelle, b] of Object.entries(BADGE_STYLE_MAP)) assert.ok(contraste(valeur(nomDe(b.backgroundColor)), valeur(nomDe(b.color))) >= 4.5, libelle);
  assert.equal(new Set(Object.values(BADGE_STYLE_MAP).map((b) => `${valeur(nomDe(b.backgroundColor))}|${b.color}|${b.border ?? ""}`)).size, 6, "six etiquettes distinctes");
  // Fond presque opaque : pire cas, une photo noire ou blanche dessous (elle est voilee a 50 % de creme).
  for (const c of ["sapin", "cuivre", "creme", "blanc"]) {
    const opacite = Number(/, (0\.\d+)\)$/.exec(variables.find(([n]) => n === `banner-${c}-bg`)?.[1] ?? "")?.[1] ?? 1);
    for (const photo of [0, 255]) {
      const fond = valeur(`banner-${c}-bg`).map((x, i) => x * opacite + (1 - opacite) * ((photo + valeur("banner-ground")[i]) / 2));
      assert.ok(contraste(fond, valeur(`banner-${c}-text`)) >= 4.5, `${c} ${photo}`);
    }
  }
  const carte = /data-fiche-mandate-exclusive[\s\S]*?<\/div>/.exec(lire("components/property/fiche/FicheAdvisorColumn.tsx"))?.[0] ?? "";
  assert.ok(carte.includes("bg-copper p-5 text-bg-contrast") && /bg-bg-contrast [^"]*text-copper/.test(carte) && !/white|style=|mandate-exclu-/.test(carte));
});

// Le statut 404 et le document complet se verifient sur le build : tests/seo/redirects.spec.ts.
await test("404 : reglages en place, titre, recherche et liens dans trois langues", async () => {
  assert.match(lire("next.config.ts"), /^\s*globalNotFound: true,$/m);
  assert.match(lire("app/[locale]/[...rest]/page.tsx"), /export const dynamicParams = false;/);
  const g = lire("app/global-not-found.tsx");
  for (const x of [/<html lang=\{locale\}/, /<Header \/>/, /<ContenuIntrouvable locale=\{locale\} \/>/, /<Footer \/>/, /await getLocale\(\)/]) assert.match(g, x);
  for (const l of LANGUES) {
    const h = renderToStaticMarkup(enveloppe(await resoudre(await ContenuIntrouvable({ locale: l })), l));
    assert.equal(h.split("<h1").length, 2, l);
    assert.ok(h.includes(`action="/${l}/biens"`), l);
    for (const p of ["/services/acheter", "/services/vendre", "/services/estimer", "/contact"]) assert.ok(h.includes(`href="/${l}${p}"`), `${l} ${p}`);
  }
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
