// Audit du 28 dec. 2026, lot 7 : pages publiques (J19, J25, J28, J34, J51, J70).
// Rendu serveur et lecture des sources, aucun reseau, aucun fichier de cles.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-7-pages.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "./test-helpers/fake-next";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
const LANGUES = ["fr", "en", "de"] as const;
type Textes = { [cle: string]: string | Textes };
const msgs = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))])) as Record<(typeof LANGUES)[number], Record<string, Textes>>;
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

/** Trois textes presents et differents. */
const traduit = (espace: string, cle: string) => {
  const v = LANGUES.map((l) => msgs[l][espace]?.[cle]);
  assert.ok(v.every((x) => typeof x === "string" && x.length > 1), `${espace}.${cle} absent`);
  assert.equal(new Set(v).size, 3, `${espace}.${cle} : meme texte dans deux langues`);
};

/** Rapport de contraste WCAG entre deux couleurs #RRGGBB. */
const luminance = (hex: string) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contraste = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

await test("J25 : une section plus haute que l'ecran devient pleinement lisible", async () => {
  const m = await import("../lib/ui/opacite-section").catch(() => null);
  assert.ok(m, "lib/ui/opacite-section.ts absent");
  assert.equal(m.opaciteSection(800, 2400, 800), 1);
  assert.equal(m.opaciteSection(400, 400, 800), 1);
  assert.ok(Math.abs(m.opaciteSection(0, 2400, 800) - 0.3) < 1e-9);
  assert.ok(Math.abs(m.opaciteSection(400, 2400, 800) - 0.65) < 1e-9);
  assert.equal(m.opaciteSection(0, 0, 0), 1);
  assert.match(lire("components/effects/FadeInOutSection.tsx"), /opaciteSection\(/);
});

await test("J28, B18 : aucune carte et aucun appel a OpenStreetMap avant le clic", async () => {
  const { default: Chargeur } = await import("../components/property/fiche/FicheLocationMapLoader");
  const geo = { center: { lat: 49.6, lon: 6.1 }, zoom: 14, level: "commune", label: "Bettembourg" };
  const h = renderToStaticMarkup(createElement(Chargeur as never, { geo, labels: { show: "Afficher la carte", notice: "La carte vient d'OpenStreetMap.", more: "Voir plus", aria: "Carte de Bettembourg" } } as never));
  assert.match(h, /<button[^>]*>Afficher la carte<\/button>/);
  assert.ok(h.includes("OpenStreetMap"), "la mention est affichee");
  assert.ok(!h.includes("data-fiche-map"), "la carte ne se charge pas toute seule");
  for (const c of ["location_map_show", "location_map_notice", "location_map_aria"]) traduit("fiche", c);
  for (const l of LANGUES) assert.match(String(msgs[l].fiche.location_map_notice), /OpenStreetMap[\s\S]*IP/, l);
  assert.ok(!/`Carte : |"Voir plus"/.test(lire("components/property/fiche/FicheLocationMap.tsx") + lire("components/property/fiche/FicheLocation.tsx")));
});

await test("J34 : messages d'erreur lisibles le jour et la nuit", () => {
  const css = lire("app/globals.css");
  const valeurs = [...css.matchAll(/--erreur:\s*(#[0-9A-Fa-f]{6})/g)].map((m) => m[1]);
  assert.equal(valeurs.length, 2, "une couleur de jour, une de nuit");
  assert.ok(contraste(valeurs[0], "#EBE2C7") >= 4.5, "jour");
  assert.ok(contraste(valeurs[1], "#262A1F") >= 4.5, "nuit");
  assert.match(lire("app/tailwind-theme.css"), /--color-erreur:\s*var\(--erreur\)/);
  for (const f of ["app/[locale]/preferences-email/[token]/page.tsx", "app/[locale]/garder-contact/[jeton]/page.tsx"]) assert.ok(!/(text|border)-red-\d/.test(lire(f)), f);
});

await test("J19 : listes et barres du navigateur suivent le theme choisi", () => {
  const css = lire("app/globals.css");
  assert.ok(!/color-scheme:\s*light dark/.test(css));
  assert.match(css, /:root\s*\{\s*color-scheme:\s*light;/);
  assert.match(css, /:root\.dark\s*\{\s*color-scheme:\s*dark;/);
});

await test("J51 : la page « immeuble de rapport » est reliee par des liens de texte", () => {
  for (const [f, espace, cle] of [
    ["app/[locale]/services/page.tsx", "services_page", "immeuble_link"],
    ["app/[locale]/services/vendre/page.tsx", "page_sell", "immeuble_link"],
    ["app/[locale]/services/rendement-locatif/page.tsx", "rendement_locatif", "immeuble_link"],
  ] as const) {
    assert.match(lire(f), /href="\/services\/estimer\/immeuble-de-rapport"/, f);
    traduit(espace, cle);
  }
});

await test("J45 : la page Rendement locatif mene au simulateur qui existe deja", () => {
  assert.match(lire("app/[locale]/services/rendement-locatif/page.tsx"), /href="\/services\/simulateurs"/);
  traduit("rendement_locatif", "simulator_link");
  for (const l of LANGUES) assert.ok(!/^(Le simulateur incluera|The simulator will include|Der Simulator wird umfassen)/.test(String(msgs[l].rendement_locatif.coming_title)), l);
});

await test("J70 : « jamais publié en ligne » n'est plus dit d'un bien affiche sur le site", () => {
  const FAUX = /jamais publiée?s? en ligne|hors site|Aucune publication|never published|nie online veröffentlicht|niemals online|Nie veröffentlicht/i;
  for (const l of LANGUES)
    for (const v of [msgs[l].offmarket_band.description, msgs[l].offmarket_band.benefit_2, msgs[l].offmarket.description, ((msgs[l].services_page.cards as Textes).offmarket as Textes).body])
      assert.ok(!FAUX.test(String(v)), `${l} : ${v}`);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
