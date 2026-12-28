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
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TexteSaisi } from "../components/ui/NomPropre";
import { coupureMotComposeExcusee, detecterProblemes } from "./controle-visuel/regles.mjs";

const root = join(import.meta.dirname, "..");
const lire = (f: string) => readFileSync(join(root, f), "utf8");
let pass = 0;
let fail = 0;
const test = (nom: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    fail++;
    console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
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
  // 11 dec. 2026 : largeur 100 % bornee a 300 px (un max-width en % est
  // ignore dans le calcul de la largeur minimale d'une grille).
  assert.match(t, /width: "100%", maxWidth: W, minHeight: H/);
  assert.match(t, /width: "100%", maxWidth: W_COMPACT, minHeight: H_COMPACT/);
  assert.ok(!/width: W,/.test(t), "plus de largeur fixe de 300 px");
  assert.match(t, /parent\.clientWidth < W\) setCompact\(true\)/);
  assert.match(t, /compact \? \{ size: "compact" as const \}/);
  const p = lire("components/ui/PhoneInput.tsx");
  assert.match(p, /className="flex flex-wrap gap-2"/);
  // Dec. 2026 : l'indicatif est un bouton a sa largeur naturelle, jamais
  // ecrase ; sa liste ouverte ne depasse jamais l'ecran.
  assert.match(p, /<div ref=\{boite\} className="relative shrink-0">\s*<button\b/);
  assert.match(p, /className="flex min-h-\[2\.75rem\] items-center gap-1\.5 whitespace-nowrap /, "bouton d'au moins 44 px, indicatif jamais coupe");
  assert.match(p, /className="absolute [^"]*w-\[min\(22rem,calc\(100vw-2rem\)\)\]/, "liste bornee a l'ecran");
  assert.match(p, /className=\{`w-0 min-w-36 flex-1 /);
  const ligne = p.slice(p.indexOf('className="flex flex-wrap gap-2"'));
  assert.ok(ligne.indexOf("ref={boite}") > 0 && ligne.indexOf("ref={boite}") < ligne.indexOf("w-0 min-w-36 flex-1"), "indicatif et numero dans la meme ligne souple");
});

test("ecrans hors ligne : listes admin et cartes allemandes, donnees fictives seulement", () => {
  const e = lire("scripts/captures-2b/ecrans-listes.tsx");
  for (const x of ["2-Zimmer-Duplex-Wohnung", "Off-Market-Wertsteigerung", "@domaine-test.lu", "Client Exemple", "+352 000 000 0", "12 rue de l'Exemple"]) assert.ok(e.includes(x), x);
  // Toute adresse e-mail et tout numero de cet ecran sont fictifs.
  for (const [mail] of e.matchAll(/[\w.${}+-]+@[\w.-]+\.[a-z]{2,}/gi)) assert.match(mail, /@domaine-test\.lu$/, mail);
  for (const [num] of e.matchAll(/\+\d[\d ]{5,}/g)) assert.match(num, /^\+352 000 000 0/, num);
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

test("derniers defauts (11 dec.) : grilles bornees a l'ecran (Contact, capacite d'emprunt, estimation)", () => {
  const c = lire("app/[locale]/contact/page.tsx");
  assert.match(c, /grid grid-cols-1 gap-10 lg:grid-cols-\[minmax\(0,1fr\)_320px\]/);
  assert.match(c, /<section className="min-w-0 [^"]*p-5 sm:p-10">/);
  assert.match(lire("components/forms/ContactForm.tsx"), /<form onSubmit=\{onSubmit\} className="grid grid-cols-1 gap-4">/);
  const b = lire("components/simulators/BorrowingCapacitySimulator.tsx");
  assert.match(b, /grid grid-cols-1 gap-8 lg:grid-cols-\[minmax\(0,1\.1fr\)_minmax\(0,1fr\)\]/);
  assert.match(b, /grid grid-cols-1 gap-4 border-t border-line pt-4 sm:grid-cols-2/);
  assert.ok(!b.includes('"€ / mois"'), "unite traduite");
  // 27 dec. 2026 : quatre cartes en deux colonnes sur telephone, quatre sur
  // ordinateur ; question et reperes cote a cote a partir de 1024 px. Toute
  // grille du questionnaire a des pistes bornees : grid-cols-N de Tailwind
  // (minmax(0,1fr)), largeur fixe en px ou minmax(0,...), jamais « 1fr » ni
  // « auto » seuls, qui laisseraient un mot long pousser l'ecran.
  const e = lire("components/forms/EstimateQuestionnaire.tsx");
  const pistes = [...e.matchAll(/grid-cols-(\[[^\]]+\]|\w+)/g)].map((m) => m[1]);
  assert.ok(pistes.length >= 4, "grilles du questionnaire retrouvees");
  for (const p of pistes) assert.match(p, /^(\d+|\[(minmax\(0,[\d.]+fr\)|\d+px)(_(minmax\(0,[\d.]+fr\)|\d+px))*\])$/, `piste non bornee : ${p}`);
  assert.match(e, /grid w-full grid-cols-2 [^"]*lg:grid-cols-4/);
  assert.match(e, /className=\{`flex min-h-\[148px\] w-full min-w-0 flex-col [^`]*text-center/, "carte bornee a sa colonne");
  assert.match(e, /<span className="max-w-full [^"]*hyphens-auto break-words">\{label\}<\/span>/, "libelle borne a sa carte");
  assert.match(e, /className=\{`w-full min-w-0 flex-1 bg-transparent/);
  for (const f of ["components/forms/NDAForm.tsx", "components/forms/WaitlistForm.tsx"]) assert.match(lire(f), /<form onSubmit=\{onSubmit\} className="grid grid-cols-1 gap-4">/, f);
});

test("derniers defauts : logo centre sous le burger, banniere cookies en mots entiers", () => {
  const h = lire("components/layout/Header.tsx");
  assert.match(h, /grid-cols-\[minmax\(0,1fr\)_auto_minmax\(0,1fr\)\] items-center gap-2 px-4 sm:gap-4/);
  assert.match(h, /<Logo height=\{44\} fond="auto" loading="eager" className="max-\[359px\]:h-9 max-\[359px\]:w-auto" \/>/);
  assert.match(lire("components/consent/CookieConsentBanner.tsx"), /<TexteEntier texte=\{t\("description"\)\} \/>/);
});

test("derniers defauts : mot compose souple (titres, titre masque), cadre des tableaux", () => {
  const css = lire("app/globals.css");
  const regle = css.slice(css.indexOf(".mot-entier-souple {"), css.indexOf(".date-pastille {"));
  assert.match(regle, /display: inline-block;\s*min-width: min-content;\s*max-width: 100%;/);
  assert.ok(!/width: max-content/.test(regle), "le mot reste souple dans un cadre flex etroit");
  assert.match(regle, /:is\(h1, h2, h3, h4\):has\(\.mot-entier-souple\) \{\s*text-wrap: pretty;/);
  assert.match(css, /\.tableau-cadre \{\s*position: relative;/);
  assert.match(lire("app/admin/admin-theme.css"), /\.k-tab-cadre \{[^}]*position: relative;[^}]*overflow-x: auto;/);
  const mobile = lire("app/admin/admin-mobile.css");
  const actions = mobile.slice(mobile.indexOf("[data-admin-card-actions] > div:first-child {"));
  assert.match(actions, /^[^}]*flex-wrap: wrap !important;/);
  const src = detecterProblemes.toString();
  assert.match(src, /dansMasqueAccessible\(el\)\) continue/);
  assert.match(src, /for \(let i = debutJeton; i < finJeton; i\+\+\)/);
});

test("derniers defauts : textes saisis avec espaces insecables, noms composes entiers", () => {
  // Composant rendu : c'est le texte obtenu qui compte, pas l'ecriture du code.
  const rendu = renderToStaticMarkup(createElement(TexteSaisi, { texte: "Budget 3 500 000 €, 186 m² le 10 juillet 2027 à Esch-sur-Alzette" }));
  const simple = rendu.replace(/\u202f/g, "\u00a0");
  for (const x of ["3\u00a0500\u00a0000\u00a0€", "186\u00a0m²", "10\u00a0juillet\u00a02027"]) assert.ok(simple.includes(x), `reste sur une ligne : ${x} (${rendu})`);
  assert.ok(rendu.includes('<span class="mot-entier-souple">Esch-sur-Alzette</span>'), rendu);
  assert.equal(renderToStaticMarkup(createElement(TexteSaisi, { texte: null })), "");
  assert.match(lire("components/admin/LeadsTable.tsx"), /<TexteSaisi texte=\{lead\.message\} \/>/);
  assert.match(lire("app/admin/conformite/_components/EspaceView.tsx"), /<TexteSaisi texte=\{v\.resume\} \/>/);
  assert.equal((lire("app/admin/contacts/_components/DoublonsView.tsx").match(/<TexteEntier texte=\{nomAffiche/g) ?? []).length, 4);
  const carte = lire("components/admin/AdminListCard.tsx");
  for (const x of ["title", "meta", "sub", "note"]) assert.ok(carte.includes(`<TexteEntier texte={${x}} />`), x);
});

test("relecture neutre : grilles publiques restantes bornees, textes saisis restants", () => {
  for (const f of ["app/[locale]/biens/[slug]/page.tsx", "app/[locale]/off-market/[id]/page.tsx", "app/[locale]/qui-sommes-nous/page.tsx", "components/home/ContactCTA.tsx", "components/home/OffMarketBand.tsx"]) {
    const src = lire(f);
    assert.ok(!/grid-cols-\[[^\]]*(?:[_\[])[0-9.]+fr/.test(src), `${f} : piste fr non bornee`);
    assert.match(src, /grid grid-cols-1 /, f);
  }
  assert.match(lire("components/admin/RequestRow.tsx"), /<TexteSaisi texte=\{request\.criteres_precis\} \/>/);
  assert.match(lire("app/admin/contacts/_components/FicheView.tsx"), /<TexteSaisi texte=\{h\.texte\} \/>/);
  assert.match(lire("components/ui/CountrySelect.tsx"), /px-3 py-2\.5 text-sm[^"]*max-\[359px\]:text-xs sm:px-4/);
});

test("aucun U+2011 dans les fichiers modifies", () => {
  for (const f of ["components/layout/Header.tsx", "components/ui/NomPropre.tsx", "components/ui/Turnstile.tsx", "components/ui/PhoneInput.tsx", "lib/formatting/highlightTitles.tsx"]) {
    assert.ok(!lire(f).includes("‑"), f);
  }
});

console.log(`\n${pass} PASS, ${fail} FAIL`);
if (fail) process.exit(1);
