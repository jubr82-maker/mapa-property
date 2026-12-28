// Audit du 28 dec. 2026, lot 7 : acces au clavier, contrastes et mouvement
// (J18, J20, J35, J41, J48, J49, J53, J61, J63, J82, J83, J84). Aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-acces.mts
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

// Contraste WCAG d'une couleur transparente posee sur un fond opaque.
const lum = (c: number[]) => {
  const [r, g, b] = c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const hexa = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const contraste = (rgba: string, fond: string) => {
  const [r, g, b, a] = rgba.split(",").map(Number);
  const f = hexa(fond);
  const x = lum([r, g, b].map((v, i) => v * a + f[i] * (1 - a)));
  const y = lum(f);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

await test("J18 : le bord des champs atteint 3:1 sur le fond, jour et nuit", () => {
  const css = lire("app/globals.css");
  const valeurs = (n: string, motif: string) => [...css.matchAll(new RegExp(`--${n}:\\s*${motif}`, "g"))].map((m) => m[1]);
  const lignes = valeurs("line-strong", "rgba\\(([^)]+)\\)");
  const fonds = valeurs("bg", "(#[0-9a-fA-F]{6})");
  assert.ok(lignes.length >= 2 && fonds.length >= 2, `${lignes.length} ${fonds.length}`);
  for (const i of [0, 1]) assert.ok(contraste(lignes[i], fonds[i]) >= 3, `${lignes[i]} sur ${fonds[i]} : ${contraste(lignes[i], fonds[i]).toFixed(2)}`);
});
await test("J18 : chaque champ des formulaires publics emploie ce bord, et l'interrupteur des cookies se voit allume comme eteint", () => {
  const classes = (f: string) => [...lire(f).matchAll(/"([^"\n]*)"/g)].map((m) => m[1]);
  let champs = 0;
  for (const f of ["components/forms/ContactForm.tsx", "components/forms/NDAForm.tsx", "components/forms/WaitlistForm.tsx", "components/ui/CountrySelect.tsx", "components/ui/PhoneInput.tsx", "components/chatbot/ChatbotPanel.tsx"]) {
    // Un champ : bord dore quand il est choisi, ou la case d'attente de la localite.
    const l = classes(f).filter((c) => /(?<![\w-])focus:border-gold(?![\w-])|justify-between gap-2 rounded-md border/.test(c));
    assert.ok(l.length, `${f} : aucun champ trouve`);
    champs += l.length;
    for (const c of l) assert.match(c, /(?<![\w-])border-line-strong(?![\w-])/, `${f} : ${c}`);
  }
  assert.ok(champs >= 12, `${champs} champs`);
  const s = lire("components/consent/CookieConsentBanner.tsx");
  const inter = s.slice(s.indexOf("function Toggle"));
  assert.doesNotMatch(inter, /(?<![\w-])bg-line(?![\w-])/, "interrupteur eteint : fond trop pale");
  assert.match(inter, /checked \? "border-ink bg-gold" : "border-transparent bg-line-strong"/);
  // Rond sur le cuivre : couleur sapin, la creme ne donne que 1,6:1.
  assert.match(inter, /checked \? "translate-x-6 bg-bg-contrast" : "translate-x-1 bg-bg"/);
});
await test("J20 : lien « Aller au contenu » en premier, vers le contenu", () => {
  const s = lire("app/[locale]/layout.tsx");
  assert.ok(s.indexOf('href="#contenu"') > 0 && s.indexOf('href="#contenu"') < s.indexOf("<Header />"));
  assert.match(s, /<main id="contenu" tabIndex=\{-1\}/);
  for (const l of LANGUES) assert.ok(msgs[l].nav.skip_to_content, l);
});
await test("J35 : simulateurs, aucune couleur fixe illisible la nuit", () => {
  for (const f of ["BorrowingCapacitySimulator", "FinancingSimulator"]) assert.ok(!/(?:text|bg|border)-(?:red|amber|emerald)-\d/.test(lire(`components/simulators/${f}.tsx`)), f);
});
await test("J41 : le simulateur choisi et la valeur des curseurs sont dits", async () => {
  const { SimulatorTabs } = await import("../components/simulators/SimulatorTabs");
  for (const l of LANGUES) {
    const h = rendre(createElement(SimulatorTabs, { rates: null } as never), l);
    assert.ok(/aria-pressed="true"/.test(h) && /aria-pressed="false"/.test(h), l);
    assert.ok(!/role="radio"/.test(h));
    for (const c of h.match(/<input[^>]*type="range"[^>]*>/g) ?? []) assert.match(c, /aria-valuetext="[^"]+"/);
  }
});
await test("J48 : le clavier reste dans la visionneuse et la video, la video n'est pas dans un bouton", () => {
  for (const f of ["PropertyLightbox", "PropertyVideo"]) {
    const s = lire(`components/property/${f}.tsx`);
    assert.match(s, /usePiegeFocus\(cadreRef, /, f);
    assert.match(s, /role="dialog"/, f);
  }
  const g = lire("components/property/PropertyGallery.tsx");
  for (const b of g.match(/<button[\s\S]*?<\/button>/g) ?? []) assert.ok(!/<video[^>]*controls/.test(b), "video dans un bouton");
});
await test("J49 : un volet ferme est hors d'atteinte du clavier", () => {
  assert.match(lire("components/property/fiche/FicheAccordion.tsx"), /inert=\{!open\}/);
});
await test("J53 : aucune longue liste cachee pour les moteurs", () => {
  assert.ok(!/luxembourgCommunes\.join/.test(lire("components/home/MarketsSection.tsx")));
});
await test("J61, J84 : bouton jour ou nuit et cadre confidentiel sans francais en dur", () => {
  assert.ok(!/Mode jour|Mode nuit/.test(lire("components/layout/ThemeToggle.tsx")));
  assert.ok(!/\?\? "Bien/.test(lire("components/property/OffmarketPlaceholder.tsx")));
  for (const l of LANGUES) assert.ok(msgs[l].nav.theme_to_light && msgs[l].nav.theme_to_dark, l);
});
await test("J63 : couleurs du site installe prises dans la palette", () => {
  const m = JSON.parse(lire("public/site.webmanifest")) as Record<string, string>;
  const css = lire("app/globals.css").toLowerCase();
  for (const c of [m.background_color, m.theme_color]) assert.ok(css.includes(c.toLowerCase()), c);
});
await test("J82 : le fond anime s'arrete quand rien ne bouge", () => {
  const s = lire("components/effects/AmbientBackgroundLite.tsx");
  assert.match(s, /reste > 0\.1 \? requestAnimationFrame\(tick\) : 0/);
  assert.match(s, /visibilitychange/);
});
await test("J83 : apres une reponse du quiz, le bouton garde le focus", () => {
  const s = lire("components/quiz/QuizReponse.tsx");
  assert.match(s, /aria-disabled=\{fini\}/);
  assert.ok(!/\sdisabled=\{fini\}/.test(s));
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
