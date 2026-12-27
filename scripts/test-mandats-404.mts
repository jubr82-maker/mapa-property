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
      assert.match(page, /<aside class="border-l-2 border-gold /, `${l} ${type} : filet vertical des honoraires`);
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
      for (const k of [`rate_${cle}`, `note_${cle}`, "duration_value", `cta_${cle}`]) assert.ok(t.includes(c[k].replace(/\s+/g, " ")), `${l} ${type} ${k}`);
      assert.ok(h.replace(/&#x27;/g, "'").includes(c[`message_${cle}`]), `${l} ${type} message`);
      if (l !== "fr") assert.ok(!/Demander un mandat|Discuter d'un|Démarrer un|prix net vendeur|TVA|Bonjour|Selon mission|reconductible/.test(t), `${l} ${type}`);
      assert.ok(!/[\u2013\u2014]/.test(Object.values(c).join(" ")), l);
      assert.ok(MANDATES[type].formType);
    }
});

await test("localite du bien : une case visible des le premier affichage, puis le vrai champ, avec le meme cadre", async () => {
  for (const l of LANGUES) {
    const cadre = /class="(?=[^"]*\bw-full\b)[^"]*rounded-md border border-line bg-bg px-4 py-2\.5 text-sm[^"]*"/;
    const { CaseLocalite } = await import("../components/forms/ContactForm");
    assert.match(renderToStaticMarkup(enveloppe(createElement(CaseLocalite), l)), cadre, l);
    const { prelude } = await prerender(await mandat(l, "exclusif"));
    const h = await new Response(prelude).text();
    const bouton = /<button[^>]*data-lu-locality-trigger[^>]*>/.exec(h)?.[0] ?? "";
    assert.match(bouton, cadre, `${l} : champ dans le HTML du serveur`);
  }
});

await test("site public : plus aucun vert citron, aucun cuivre fonce, plus aucun halo colore", () => {
  const vert = /cfe542|7a5428|122,\s*84,\s*40|207,\s*229,\s*66|cta-lime-glow|\blime\b|shadow-gold/i;
  const fichiers = (d: string): string[] =>
    readdirSync(join(racine, d), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? fichiers(`${d}/${f.name}`) : /\.(tsx?|css|svg|mjs)$/.test(f.name) ? [`${d}/${f.name}`] : []));
  const publics = ["app", "components", "lib", "public"].flatMap(fichiers).filter((f) => !/(^|\/)admin\//.test(f));
  assert.ok(publics.length > 300, String(publics.length));
  assert.deepEqual(publics.filter((f) => vert.test(lire(f))), []);
  assert.equal([...lire("app/globals.css").matchAll(/--accent-primary:\s*#E0AF6E;/g)].length, 2);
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
