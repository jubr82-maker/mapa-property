// Lancement (10 dec. 2026) : regles de l'outil de controle visuel et
// corrections de la phase 2, sans navigateur.
//  - mot compose coupe : excuse seulement si le mot ne tient vraiment pas
//    dans son cadre ET que chaque coupure suit un trait d'union existant ;
//  - data-defilement : limite a la bande qui defile ; ruban d'etat en
//    « decor » (chaque lettre dans la photo) ;
//  - textes venus de la base passes par TexteEntier ;
//  - formulaires : place reservee de Turnstile bornee, indicatif qui passe
//    a la ligne.
// Lancement : node --import tsx scripts/test-regles-controle.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { coupureMotComposeExcusee, detecterProblemes } from "./controle-visuel/regles.mjs";

const root = join(import.meta.dirname, "..");
const lire = (f: string) => readFileSync(join(root, f), "utf8");
let pass = 0;
const test = (nom: string, fn: () => void) => {
  fn();
  pass++;
  console.log(`PASS ${nom}`);
};

test("coupure vue mais une seule ligne retrouvee : signale (jamais excuse par defaut)", () => {
  assert.equal(coupureMotComposeExcusee(["Zimmer-Duplex-Wohnung"], 180, 300), false);
});

test("mot qui tient dans son cadre mais coupe a un trait d'union : signale", () => {
  assert.equal(coupureMotComposeExcusee(["Zimmer-", "Duplex-Wohnung"], 180, 300), false);
  assert.equal(coupureMotComposeExcusee(["Off-", "market"], 70, 280), false);
});

test("mot exactement de la largeur du cadre : signale (il tient)", () => {
  assert.equal(coupureMotComposeExcusee(["Zimmer-", "Duplex"], 300, 300), false);
});

test("mot plus large que son cadre, coupe a ses traits d'union : excuse", () => {
  assert.equal(coupureMotComposeExcusee(["Zimmer-Duplex-", "Wohnung"], 320, 276), true);
  assert.equal(coupureMotComposeExcusee(["Zimmer-", "Duplex-", "Wohnung"], 320, 150), true);
});

test("mot plus large que son cadre, coupe ailleurs qu'a un trait d'union : signale", () => {
  assert.equal(coupureMotComposeExcusee(["Zimmer-Dup", "lex-Wohnung"], 320, 276), false);
  assert.equal(coupureMotComposeExcusee(["Zimmer-Duplex-Wohn", "ung"], 320, 276), false);
});

test("largeurs inconnues (NaN) : jamais excuse", () => {
  assert.equal(coupureMotComposeExcusee(["Zimmer-", "Wohnung"], Number.NaN, 276), false);
});

test("controler.mjs envoie la regle d'excuse dans la page", () => {
  const c = lire("scripts/controle-visuel/controler.mjs");
  assert.match(c, /import \{ coupureMotComposeExcusee, detecterProblemes \} from "\.\/regles\.mjs"/);
  assert.match(c, /\(\$\{detecterProblemes\.toString\(\)\}\)\(\$\{coupureMotComposeExcusee\.toString\(\)\}\)/);
  assert.match(c, /1600,1440,1366,1280,1024,768,390,360,320/);
});

test("detecterProblemes : excuse appelee seulement pour un mot deja coupe, cadre = bloc parent", () => {
  const src = detecterProblemes.toString();
  assert.match(src, /lignesSousChaine\(morceaux, m\.index, m\.index \+ m\[0\]\.length\) <= 1\) continue/);
  assert.match(src, /excuse\(lignesMot\.map\(\(x\) => x\.texte\), largeurMot, largeurCadre\)/);
  assert.match(src, /\/\^\(inline\|contents\)\/\.test\(getComputedStyle\(cadre\)\.display\)\) cadre = cadre\.parentElement/);
  assert.match(src, /marque && !marque\.matches\(DECOR\) && !cadreVoulu/);
  assert.match(src, /paddingLeft\) - parseFloat\(sc\.paddingRight\)/);
});

test("data-defilement n'excuse que des cartes entieres ; decor : chaque lettre dans le cadre", () => {
  const src = detecterProblemes.toString();
  assert.match(src, /debordementDeCartes/);
  assert.match(src, /!getComputedStyle\(c\)\.display\.startsWith\("inline"\) && c\.getBoundingClientRect\(\)\.width <= largeur \+ 1/);
  assert.match(src, /aDuTexte && texteDirectDepasse\(el\)\) return false/);
  assert.match(src, /lettreHorsCadre/);
  // La boucle « dansDefilement » ne contient plus le marqueur voulu.
  const dans = src.slice(src.indexOf("const dansDefilement"), src.indexOf("const cadreMarque"));
  assert.ok(!dans.includes("matches(VOULU)") && !dans.includes("matches(MARQUE)"), "dansDefilement ne doit plus excuser tout le contenu d'un cadre voulu");
});

test("regle menu : menu complet a partir de 1366 px, logo centre a 2 px", () => {
  const src = detecterProblemes.toString();
  assert.match(src, /largeurEcran >= 1366/);
  assert.match(src, /Math\.abs\(ecart\) > 2/);
  const h = lire("components/layout/Header.tsx");
  assert.match(h, /data-entete-site/);
  assert.match(h, /data-menu-complet/);
  assert.match(h, /data-logo-centre/);
  const css = lire("app/globals.css");
  assert.match(css, /--breakpoint-menu: 85\.375rem;/);
  assert.match(css, /--breakpoint-grandmenu: 100rem;/);
});

test("bande des coups de coeur : marqueur sur la seule bande, hauteur suivie", () => {
  const f = lire("components/home/FeaturedCarousel.tsx");
  const section = f.slice(f.indexOf("<section\n        ref={sectionRef}"), f.indexOf("<FeaturedHeader t={t} />"));
  assert.ok(!section.includes("data-defilement"), "la section entiere ne doit plus etre marquee");
  assert.match(f, /<div data-defilement="voulu" className="mt-6 overflow-x-clip md:mt-8">\s*<div\s*ref=\{trackRef\}/);
  assert.match(f, /new ResizeObserver\(onResize\)/);
  assert.match(f, /orientationchange/);
  assert.match(f, /observateur\.disconnect\(\)/);
});

test("ruban d'etat : marqueur decor", () => {
  assert.match(lire("components/property/StatusBanner.tsx"), /data-defilement="decor"/);
  for (const f of ["components/home/FeaturedCarousel.tsx", "components/home/ReviewsCarousel.tsx", "components/property/StatusBanner.tsx"]) {
    const n = (lire(f).match(/data-defilement="(voulu|decor)"\s/g) ?? []).length;
    assert.ok(n >= 1, f);
  }
});

test("textes venus de la base passes par TexteEntier", () => {
  const cas: [string, RegExp][] = [
    ["components/property/PropertyCard.tsx", /<TexteEntier texte=\{title\} \/>/],
    ["components/property/PropertyCard.tsx", /<TexteEntier texte=\{\[property\.country, property\.city\]/],
    ["components/offmarket/OffMarketTeaser.tsx", /<TexteEntier texte=\{property\.title\} \/>/],
    ["components/offmarket/OffMarketTeaser.tsx", /<TexteEntier texte=\{descriptionPlainText\(property\.short_pitch\)\} \/>/],
    ["components/home/FeaturedCarousel.tsx", /<TexteEntier texte=\{item\.title\} \/>/],
    ["components/property/fiche/FicheHeader.tsx", /<TexteEntier texte=\{title\} \/>/],
    ["lib/formatting/highlightTitles.tsx", /<TexteEntier texte=\{r\.text\} \/>/],
    ["lib/formatting/highlightTitles.tsx", /<TexteEntier texte=\{b\.text\} \/>/],
    ["components/searches/SearchCard.tsx", /<TexteEntier texte=\{search\.communes\.join/],
    ["app/[locale]/villes/[ville]/page.tsx", /<TexteEntier texte=\{city\.intro\[loc\]\} \/>/],
    ["app/[locale]/villes/[ville]/page.tsx", /<TexteEntier texte=\{q\.name\[loc\]\} \/>/],
    ["components/city/CityOwnSections.tsx", /<TexteEntier texte=\{p\} \/>/],
  ];
  for (const [f, re] of cas) assert.match(lire(f), re, f);
});

test("formulaires : Turnstile borne a la place disponible, format compact sous 300 px", () => {
  const t = lire("components/ui/Turnstile.tsx");
  assert.ok(!/minWidth: W\b/.test(t), "plus de largeur minimale de 300 px");
  assert.match(t, /maxWidth: "100%"/);
  assert.match(t, /parent\.clientWidth < W\) setCompact\(true\)/);
  assert.match(t, /compact \? \{ size: "compact" as const \}/);
  const p = lire("components/ui/PhoneInput.tsx");
  assert.match(p, /className="flex flex-wrap gap-2"/);
  assert.match(p, /w-\[6\.5rem\] shrink-0/);
  assert.match(p, /w-0 min-w-36 flex-1/);
});

test("ecrans hors ligne : listes admin et cartes allemandes, donnees fictives seulement", () => {
  const e = lire("scripts/captures-2b/ecrans-listes.tsx");
  for (const x of ["2-Zimmer-Duplex-Wohnung", "Off-Market-Wertsteigerung", "@exemple.lu", "Agent Démo", "12 rue de l'Exemple"]) assert.ok(e.includes(x), x);
  for (const nom of ["liste-biens", "liste-demandes", "liste-estimations", "liste-mandats", "cartes-annonces-de"]) assert.ok(e.includes(`nom: "${nom}"`), nom);
  assert.ok(!/supabase|fetch\(|@mapagroup|mapaproperty\.lu/i.test(e), "aucune lecture de la base ni adresse reelle");
  assert.match(lire("scripts/captures-2b/construire.tsx"), /SearchParamsContext\.Provider/);
});

test("carte d'annonce : libelles traduits (plus de « Ch. » ni « \/ mois » en dur)", () => {
  const c = lire("components/property/PropertyCard.tsx");
  assert.ok(!/>(Ch\.|SdB\.|Surf\.|DPE|no image)</.test(c) && !c.includes("`${value} / mois`"));
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(lire(`messages/${l}.json`)).status_banner;
    for (const k of ["card_per_month", "card_no_image", "card_surface", "card_bedrooms", "card_bathrooms", "card_energy"]) assert.ok(m[k], `${l} ${k}`);
  }
  assert.match(lire("components/property/PropertyPrice.tsx"), /perMonthSuffix\(locale\)/);
});

test("aucun U+2011 dans les fichiers modifies", () => {
  for (const f of ["components/layout/Header.tsx", "components/ui/NomPropre.tsx", "components/ui/Turnstile.tsx", "components/ui/PhoneInput.tsx", "lib/formatting/highlightTitles.tsx"]) {
    assert.ok(!lire(f).includes("‑"), f);
  }
});

console.log(`\n${pass} tests OK`);
