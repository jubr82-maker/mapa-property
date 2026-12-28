// Audit du 28 dec. 2026, lot 7 : clavier et lecteurs d'ecran (J7 a J11, J60, J71).
// Rendu serveur des composants, aucun reseau, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-clavier.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./test-helpers/fake-next";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Langue = (typeof LANGUES)[number];
const msgs = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<Langue, Record<string, Record<string, unknown>>>;
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
const rendre = (n: ReactNode, l: Langue) => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: msgs[l] as never, timeZone: "Europe/Luxembourg" } as never, n));
const react = createRequire(import.meta.url)("react") as { useState: (x: unknown) => unknown };
const etatDeReact = react.useState;
/** Rend avec un etat de depart remplace (le composant tel quel, sans navigateur). */
const avecEtat = (remplacer: (x: unknown, rang: number) => unknown, fn: () => string) => {
  let rang = 0;
  react.useState = (x) => etatDeReact(remplacer(x, rang++));
  try {
    return fn();
  } finally {
    react.useState = etatDeReact;
  }
};

const { Header } = await import("../components/layout/Header");
const { CookieConsentBanner } = await import("../components/consent/CookieConsentBanner");
const sousMenus = (h: string) => [...h.matchAll(/<button[^>]*aria-controls="([^"]+)"[^>]*>/g)].map((m) => ({ balise: m[0], id: m[1] }));

await test("J7 : chaque sous-menu a un bouton qui dit s'il est ouvert et quelle liste il commande", () => {
  for (const l of LANGUES) {
    const ferme = rendre(createElement(Header), l);
    const boutons = sousMenus(ferme);
    assert.equal(boutons.length, 5, l);
    for (const b of boutons) {
      assert.match(b.balise, /aria-expanded="false"/);
      assert.match(ferme, new RegExp(`<div[^>]*id="${b.id}"[^>]*class="[^"]*\\binvisible\\b`));
    }
    const ouvert = avecEtat((x) => (x === "repos" ? "ouvert" : x), () => rendre(createElement(Header), l));
    for (const b of sousMenus(ouvert)) {
      assert.match(b.balise, /aria-expanded="true"/);
      const liste = new RegExp(`<div[^>]*id="${b.id}"[^>]*>`).exec(ouvert)![0];
      assert.ok(/\bvisible\b/.test(liste) && !/\binvisible\b/.test(liste), liste);
    }
    assert.match(ferme, /href="[^"]*\/services"/, "Services reste un lien");
  }
});
await test("J8 : le menu ferme est hors d'atteinte du clavier, le focus entre puis revient", async () => {
  const s = lire("components/layout/HeaderBurger.tsx");
  assert.match(s, /inert=\{!open\}/);
  assert.match(s, /usePiegeFocus\(panneau, open, boutonFermer\)/);
  const { rangSuivant } = await import("../lib/ui/piege-focus");
  assert.deepEqual([rangSuivant(3, 2, false), rangSuivant(3, 0, true), rangSuivant(3, 1, false), rangSuivant(3, -1, false), rangSuivant(0, -1, false)], [0, 2, null, 0, null]);
});
const banniere = (l: Langue, detail: boolean) => avecEtat((x, i) => (detail && i === 2 && x === false ? true : x), () => rendre(createElement(CookieConsentBanner), l));
await test("J9 : chaque interrupteur porte le nom d'un texte affiche", () => {
  for (const l of LANGUES) {
    const h = banniere(l, true);
    const inter = [...h.matchAll(/<button[^>]*role="switch"[^>]*>/g)].map((m) => m[0]);
    assert.ok(inter.length >= 2, `${l} : ${inter.length}`);
    for (const b of inter)
      for (const a of ["aria-labelledby", "aria-describedby"]) {
        const id = new RegExp(`${a}="([^"]+)"`).exec(b)?.[1];
        assert.ok(id && new RegExp(`id="${id}"[^>]*>[^<]*(?:<[^>]*>)*[^<]{3,}`).test(h), `${l} ${a}`);
      }
  }
});
await test("J10, J11 : « Tout refuser » dans les deux vues, focus tenu dans la fenetre", () => {
  for (const l of LANGUES) for (const d of [false, true]) assert.ok(banniere(l, d).includes(`>${msgs[l].cookies.reject_all}<`), `${l} ${d}`);
  assert.match(lire("components/consent/CookieConsentBanner.tsx"), /usePiegeFocus\(fenetre, visible\)/);
});
await test("J60, J71 : aucun accord demande pour un outil absent, aucun « a venir » pour un outil present", () => {
  for (const l of LANGUES) {
    const c = msgs[l].cookies as Record<string, string>;
    assert.ok(!Object.keys(c).some((k) => k.startsWith("marketing")) && !/marketing/i.test(c.description), l);
    assert.ok(!/à venir|coming soon|demnächst/i.test(c.stats_description) && c.stats_description.includes("Google Analytics"), l);
  }
  assert.ok(!/ConsentGatedMarketing/.test(lire("app/[locale]/layout.tsx")));
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
