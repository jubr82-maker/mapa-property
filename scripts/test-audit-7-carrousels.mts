// Audit du 28 dec. 2026, lot 7 : carrousels, compteur et haut de l'accueil
// (J37, J54, J56, J57, I12, I29). Aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-carrousels.mts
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
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 500) : e}`);
  }
};
const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
const rendre = (n: ReactNode, l: Langue) => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: msgs[l] as never, timeZone: "Europe/Luxembourg" } as never, n));

await test("J57 : la page envoyee contient la vraie valeur, jamais 0", async () => {
  const { AnimatedStat } = await import("../components/home/AnimatedStat");
  for (const value of ["8+", "70", "100s"]) {
    const h = rendre(createElement(AnimatedStat, { value, suffix: "", label: "essai", text: "essai" }), "fr");
    assert.ok(h.includes(`>${value}</span>`), h);
  }
  assert.match(lire("components/home/StatsBand.tsx"), /t\("transactions_value"\)/);
  for (const l of LANGUES) assert.ok(msgs[l].stats.transactions_value, l);
});
await test("J54 : avis, note dite en toutes lettres, bouton pause, aucune etoile sans note", async () => {
  const { ReviewsCarousel } = await import("../components/home/ReviewsCarousel");
  const avis = (id: string, rating: number | null) => ({ id, name: "Alba Test", rating, comment: "Avis d'essai", review_date: null, source_lang: "fr" });
  for (const l of LANGUES) {
    const h = rendre(createElement(ReviewsCarousel, { reviews: [avis("a", 4), avis("b", null)] } as never), l);
    assert.equal((h.match(/role="img"/g) ?? []).length, 1, "etoiles : un seul avis est note");
    assert.match(h, /role="img" aria-label="[^"]*4[^"]*"/);
    assert.ok(h.includes(msgs[l].reviews_home.pause), l);
  }
});
await test("J37 : defilement automatique arrete a la demande ou avec moins d'animations", async () => {
  const { optionsLecture } = await import("../components/home/PauseDefilement");
  assert.equal(optionsLecture(4000, false).active, true);
  assert.equal(optionsLecture(4000, true).active, false);
  assert.deepEqual(optionsLecture(4000, false).breakpoints, { "(prefers-reduced-motion: reduce)": { active: false } });
  const s = lire("components/home/FeaturedCarousel.tsx");
  assert.match(s, /Autoplay\(\{ \.\.\.optionsLecture\(4000, pause\)/);
  assert.match(s, /size-6 items-center/);
  for (const l of LANGUES) for (const c of ["pause", "resume"]) assert.ok(msgs[l].featured[c] && msgs[l].reviews_home[c], `${l}.${c}`);
});
await test("J56 : aucun calcul quand la page ne bouge pas, hauteur normale avec moins d'animations", () => {
  const f = lire("components/home/FeaturedCarousel.tsx");
  const tick = f.slice(f.indexOf("const tick = () =>"), f.indexOf("const epingler = () =>"));
  assert.ok(tick.length > 100 && !/requestAnimationFrame/.test(tick));
  const h = lire("components/home/HeroScrollContainer.tsx");
  assert.match(h, /addEventListener\("scroll"/);
  assert.match(h, /prefers-reduced-motion/);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
