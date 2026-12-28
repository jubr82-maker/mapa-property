// Back-office range et explique partout (nuit du 28 dec. 2026).
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-aide-bo.mts
// Sans reseau, sans base : lecture du code (arbre TypeScript) et des textes.
// Echoue si :
//   - une page de app/admin n'a pas AidePage, ou n'est rangee dans aucune rubrique ;
//   - un bouton desactive n'a ni BoutonFerme ni explication equivalente ;
//   - un statut affiche n'a pas son explication ;
//   - un texte d'aide sort des regles (etapes, questions, liens, tirets).
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { MENU_COMPTE, MENU_PAGES, MENU_RESPONSABLES, MENU_TOUTES } from "../components/admin/admin-menu";
import { LIENS_FIXES, RUBRIQUES } from "../components/admin/admin-rubriques";
import { ERREURS } from "../lib/admin/aide/erreurs";
import { FERMES } from "../lib/admin/aide/fermes";
import { LEXIQUE, LEXIQUE_PAR_CLE } from "../lib/admin/aide/lexique";
import { PAGES_AIDE, pagesOuvrables, REDIRECTIONS, SANS_AIDE } from "../lib/admin/aide/pages";
import { entreesRecherche } from "../lib/admin/aide/recherche";
import { AIDE_RUBRIQUES } from "../lib/admin/aide/rubriques";
import { STATUTS } from "../lib/admin/aide/statuts";
import { SOURCES_DES_STATUTS } from "../lib/admin/aide/statuts/sources";
import { VIDES } from "../lib/admin/aide/vides";
import { chercherPages, deplacerEspace, deplacerPage, dispositionOrigine, estOrigine, lireDisposition, nouveauGroupe, pourEnregistrer, renommerEspace, renommerPage, resoudre, rubriquesOrigine, validerDisposition, versRubriques } from "../lib/admin/menu-disposition";

const RACINE = join(import.meta.dirname, "..");
/** Morceaux d'adresse en arguments : ne montre que leurs lignes (le resultat, lui, porte toujours sur tout). */
const filtre = process.argv.slice(2);
let ok = 0;
const echecs: string[] = [];
const check = (nom: string, manques: readonly string[] | boolean) => {
  const bon = typeof manques === "boolean" ? manques : manques.length === 0;
  if (bon) ok++;
  else echecs.push(nom);
  console.log(`${bon ? "OK  " : "ECHEC"} ${nom}`);
  if (typeof manques === "boolean") return;
  const montres = manques.filter((m) => !filtre.length || filtre.some((x) => m.includes(x)));
  for (const m of montres) console.log(`      - ${m}`);
  if (montres.length < manques.length) console.log(`      (${manques.length - montres.length} autre(s) hors du filtre)`);
};

const fichiers = (dossier: string): string[] =>
  readdirSync(dossier).flatMap((n) => {
    const p = join(dossier, n);
    return statSync(p).isDirectory() ? fichiers(p) : [p];
  });
const lire = (p: string) => readFileSync(p, "utf8");
const arbre = (p: string) => ts.createSourceFile(p, lire(p), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const visiter = (n: ts.Node, f: (n: ts.Node) => void) => {
  f(n);
  n.forEachChild((c) => visiter(c, f));
};
const court = (p: string) => relative(RACINE, p);
const ligne = (s: ts.SourceFile, n: ts.Node) => s.getLineAndCharacterOfPosition(n.getStart()).line + 1;
type Balise = ts.JsxOpeningElement | ts.JsxSelfClosingElement;
const estBalise = (n: ts.Node): n is Balise => ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n);
const attribut = (b: Balise, nom: string) => b.attributes.properties.find((a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === nom);
const texteAttribut = (a: ts.JsxAttribute | undefined) => {
  const i = a?.initializer;
  if (!i) return null;
  if (ts.isStringLiteral(i)) return i.text;
  return ts.isJsxExpression(i) && i.expression && ts.isStringLiteralLike(i.expression) ? i.expression.text : null;
};

// ------------------------------------------------------------- pages
const ADMIN = join(RACINE, "app/admin");
const tousTsx = [...fichiers(ADMIN), ...fichiers(join(RACINE, "components/admin"))].filter((f) => f.endsWith(".tsx"));
const routeDe = (f: string) => "/" + relative(join(RACINE, "app"), f).replace(/\/?page\.tsx$/, "");
const pages = tousTsx.filter((f) => f.endsWith("/page.tsx"));
const inventaire = new Map(PAGES_AIDE.map((p) => [p.route, p]));

const sansAide: string[] = [];
const retoursSansAide: string[] = [];
const horsInventaire: string[] = [];
const redirectionsVues: string[] = [];
for (const f of pages) {
  const route = routeDe(f);
  const s = arbre(f);
  const routes: (string | null)[] = [];
  let jsx = false;
  visiter(s, (n) => {
    if (!estBalise(n)) return;
    jsx = true;
    if (n.tagName.getText() === "AidePage") routes.push(texteAttribut(attribut(n, "route")));
  });
  if (!jsx) {
    redirectionsVues.push(route);
    if (!/\b(redirect|permanentRedirect)\(/.test(lire(f))) sansAide.push(`${court(f)} : ni ecran, ni redirection`);
    if (!(route in REDIRECTIONS)) horsInventaire.push(`${route} (redirection)`);
    continue;
  }
  // Page ouverte a tous, sans compte : elle ne doit porter aucune aide.
  if (route in SANS_AIDE) {
    if (routes.length || inventaire.has(route)) sansAide.push(`${court(f)} : ne doit avoir aucune aide`);
    continue;
  }
  if (!routes.length) sansAide.push(court(f));
  else if (routes.some((r) => r !== route)) sansAide.push(`${court(f)} : route ${routes.join(", ")} au lieu de ${route}`);
  if (!inventaire.has(route)) horsInventaire.push(route);
  // Chaque ecran rendu par la page (retours anticipes compris) porte l'aide.
  visiter(s, (n) => {
    if (!ts.isFunctionDeclaration(n) || !n.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)) return;
    const retours = (x: ts.Node) => {
      if (x !== n && ts.isFunctionLike(x)) return;
      // Refus d'acces des alertes internes : jamais d'aide, elle revelerait la page a un autre administrateur.
      const refus = ts.isReturnStatement(x) && /^<RefusView\b[^>]*\/>$/.test(x.expression?.getText() ?? "") && route.startsWith("/admin/conformite/alertes");
      if (!refus && ts.isReturnStatement(x) && x.expression && /<[A-Za-z>]/.test(x.expression.getText()) && !/<AidePage\b/.test(x.expression.getText())) retoursSansAide.push(`${court(f)}:${ligne(s, x)}`);
      x.forEachChild(retours);
    };
    retours(n);
  });
}
const routesReelles = new Set(pages.map(routeDe));
// Audit C23 (28 dec. 2026) : les trois pages ouvertes a un visiteur sans compte, et elles seules.
check("trois pages sans aide : connexion, mot de passe oublie, nouveau mot de passe", Object.keys(SANS_AIDE).sort().join() === "/admin/forgot-password,/admin/login,/admin/reset-password");
check(`${pages.length} pages lues dans app/admin, chacune avec AidePage a sa propre adresse (sauf ces trois pages)`, sansAide);
check("chaque ecran d'une page (retours anticipes compris) porte AidePage", retoursSansAide);
check("chaque page est dans l'inventaire", horsInventaire);
check("aucune entree d'inventaire sans page, aucune en double", [
  ...PAGES_AIDE.filter((p) => !routesReelles.has(p.route)).map((p) => `${p.route} : page absente`),
  ...PAGES_AIDE.filter((p, i) => PAGES_AIDE.findIndex((x) => x.route === p.route) !== i).map((p) => `${p.route} : en double`),
  ...Object.keys(REDIRECTIONS).filter((r) => !redirectionsVues.includes(r)).map((r) => `${r} : n'est pas une redirection`),
]);
const ids = new Set<string>(RUBRIQUES.map((r) => r.id));
check("chaque page est rangee dans une des dix rubriques", [...PAGES_AIDE.map((p) => [p.route, p.rubrique] as const), ...Object.entries(REDIRECTIONS)].filter(([, r]) => !ids.has(r)).map(([p]) => p));
const plan = existsSync(join(RACINE, "docs/bo/plan-menu.md")) ? lire(join(RACINE, "docs/bo/plan-menu.md")) : "";
check("docs/bo/plan-menu.md : chaque page, sur la ligne de sa rubrique", [...routesReelles].filter((r) => {
  const id = inventaire.get(r)?.rubrique ?? REDIRECTIONS[r] ?? SANS_AIDE[r];
  const nom = RUBRIQUES.find((x) => x.id === id)?.nom;
  return !plan.split("\n").some((l) => l.includes(`\`${r}\``) && !!nom && l.includes(`| ${nom} |`));
}));

// --------------------------------------------------------------- menu
check("dix rubriques, dans l'ordre demande", RUBRIQUES.map((r) => r.nom).join(" | ") === "Aujourd'hui | Biens | Clients | Estimations et mandats | Affaires | Réseaux sociaux | Site web | E-mails | Conformité | Statistiques et réglages");
const duMenu = RUBRIQUES.flatMap((r) => [...r.pages, ...(r.fixes ?? [])]);
check("chaque page du menu dans une rubrique et une seule", MENU_TOUTES.map((p) => p.id).filter((id) => duMenu.filter((x) => x === id).length !== 1));
check("menu et inventaire d'accord sur la rubrique", RUBRIQUES.flatMap((r) => [...r.pages, ...(r.fixes ?? [])].map((id) => ({ r, p: MENU_TOUTES.find((x) => x.id === id)! }))).filter(({ r, p }) => (inventaire.get(p.href)?.rubrique ?? REDIRECTIONS[p.href]) !== r.id).map(({ r, p }) => `${p.href} : ${r.id} dans le menu`));
check("deux liens fixes : Premiers pas et Lexique", LIENS_FIXES.map((l) => l.href).join() === "/admin/premiers-pas,/admin/lexique");

const pagesDe = (d: ReturnType<typeof versRubriques>) => d.espaces.flatMap((e) => e.pages);
const complet = (d: ReturnType<typeof versRubriques>) => pagesDe(d).length === MENU_PAGES.length && new Set(pagesDe(d)).size === MENU_PAGES.length && validerDisposition(d).ok;
const v1 = dispositionOrigine();
check("reprise : sans preference ou menu d'origine, dix rubriques d'origine", JSON.stringify(versRubriques(null)) === JSON.stringify(rubriquesOrigine()) && JSON.stringify(versRubriques(v1)) === JSON.stringify(rubriquesOrigine()));
check("reprise : nom choisi pour une page garde", (() => { const d = versRubriques(renommerPage(v1, "clients.leads", "Mes prospects")); return complet(d) && d.noms["clients.leads"] === "Mes prospects"; })());
check("reprise : nom choisi pour un espace garde", (() => { const d = versRubriques(renommerEspace(v1, "biens", "Mes biens")); return complet(d) && d.espaces.find((e) => e.id === "rub.biens")?.nom === "Mes biens"; })());
check("reprise : groupe cree garde avec ses pages", (() => { const d = versRubriques(deplacerPage(nouveauGroupe(v1, "perso-abcd1234", "Mes favoris"), "clients.leads", "perso-abcd1234", 0)); const g = d.espaces.find((e) => e.id === "perso-abcd1234"); return complet(d) && g?.nom === "Mes favoris" && g.pages.join() === "clients.leads"; })());
check("reprise : page deplacee vers un autre espace gardee dans la rubrique qui en est issue", (() => { const d = versRubriques(deplacerPage(v1, "comm.faq", "conf", 0)); return complet(d) && d.espaces.find((e) => e.id === "rub.conformite")!.pages.includes("comm.faq"); })());
check("reprise : espaces remis dans un autre ordre, toutes les pages presentes", (() => { const d = versRubriques(deplacerEspace(v1, "conf", 0)); return complet(d) && d.espaces[0].id === "rub.conformite"; })());
check("reprise : une disposition deja en rubriques est gardee telle quelle", (() => { const d = renommerPage(rubriquesOrigine(), "biens.liste", "Mes annonces"); return JSON.stringify(versRubriques(lireDisposition(d))) === JSON.stringify(d) && JSON.stringify(pourEnregistrer(rubriquesOrigine())) === JSON.stringify({ v: 2, origine: true }) && estOrigine(rubriquesOrigine()); })());
check("rubriques : page inconnue ou page du compte refusee", !validerDisposition({ v: 2, espaces: [{ id: "rub.jour", pages: ["pages.inventee"] }], noms: {} }).ok && !validerDisposition({ v: 2, espaces: [{ id: "rub.jour", pages: [MENU_COMPTE[0].id] }], noms: {} }).ok && !validerDisposition({ v: 2, espaces: [{ id: "auj", pages: [] }], noms: {} }).ok);

const reservees = MENU_RESPONSABLES.map((id) => MENU_TOUTES.find((p) => p.id === id)!.href);
const recherche = entreesRecherche(false);
check("pages reservees au responsable : absentes de la recherche et des accueils de rubrique pour les autres", [...recherche.map((e) => e.href), ...pagesOuvrables(false).map((p) => p.route)].filter((h) => reservees.some((r) => h.startsWith(r))));
check("les menus reserves restent masques", !resoudre(versRubriques(null), MENU_RESPONSABLES).flatMap((e) => e.pages).some((p) => MENU_RESPONSABLES.includes(p.page.id)));
check("recherche : trouve une rubrique, une page et un mot du lexique", chercherPages(recherche, "réseaux soc").some((e) => e.id === "rub.reseaux") && chercherPages(recherche, "premiers").some((e) => e.href === "/admin/premiers-pas") && chercherPages(recherche, "bellegen").some((e) => e.href === "/admin/lexique#bellegen-akt"));

// ------------------------------------------------------------ boutons
const sansRaison: string[] = [];
for (const f of tousTsx) {
  const s = arbre(f);
  visiter(s, (n) => {
    if (!estBalise(n)) return;
    const balise = n.tagName.getText();
    const type = texteAttribut(attribut(n, "type"));
    const bouton = balise === "button" || /(Button|Bouton)$/.test(balise) || (balise === "input" && (type === "submit" || type === "button")) || balise === "fieldset";
    const a = attribut(n, "disabled") ?? attribut(n, "aria-disabled");
    if (!bouton || !a) return;
    const valeur = a.initializer && ts.isJsxExpression(a.initializer) ? (a.initializer.expression?.getText() ?? "") : "true";
    if (valeur === "false") return;
    // Composant de base qui transmet seulement son propre `disabled` : ce sont ses usages qui sont controles.
    if (balise === "button" && valeur === "disabled" && /(Button|Bouton)\.tsx$/.test(f)) return;
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) if (ts.isJsxElement(p) && p.openingElement.tagName.getText() === "BoutonFerme") return;
    // Explication equivalente : la raison est deja ecrite a cote, et reliee au bouton.
    const decrit = attribut(n, "aria-describedby");
    if (decrit && attribut(n, "data-raison-ecrite")) {
      const cible = decrit.initializer!.getText().replace(/^\{|\}$/g, "");
      if (lire(f).split(cible).length > 2 && /\bid=/.test(lire(f))) return;
    }
    sansRaison.push(`${court(f)}:${ligne(s, n)} <${balise} disabled={${valeur}}>`);
  });
}
check("aucun bouton desactive sans sa raison (BoutonFerme ou texte relie)", sansRaison);

const mauvaisFermes: string[] = [];
const cles = { StatutExplique: { attr: "statut", table: STATUTS }, ListeVide: { attr: "cle", table: VIDES }, ErreurExpliquee: { attr: "cle", table: ERREURS } } as const;
const clesInconnues: string[] = [];
const prefixesPoses = new Set<string>();
for (const f of tousTsx) {
  const s = arbre(f);
  visiter(s, (n) => {
    if (!estBalise(n)) return;
    const balise = n.tagName.getText();
    if (balise === "BoutonFerme") {
      const cle = texteAttribut(attribut(n, "cle"));
      if (!attribut(n, "ferme") && !attribut(n, "enCours")) mauvaisFermes.push(`${court(f)}:${ligne(s, n)} : ni ferme ni enCours`);
      if (attribut(n, "ferme") && !attribut(n, "cle") && !(attribut(n, "raison") && attribut(n, "ouvrir"))) mauvaisFermes.push(`${court(f)}:${ligne(s, n)} : sans raison`);
      if (cle && !(cle in FERMES)) mauvaisFermes.push(`${court(f)}:${ligne(s, n)} : cle ${cle} inconnue`);
      return;
    }
    if (!(balise in cles)) return;
    const { attr, table } = cles[balise as keyof typeof cles];
    const a = attribut(n, attr);
    const texte = texteAttribut(a);
    if (texte !== null && !(texte in table)) clesInconnues.push(`${court(f)}:${ligne(s, n)} : ${balise} ${texte}`);
    if (balise === "StatutExplique" && a) visiter(a, (x) => {
      if (ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x) || ts.isTemplateHead(x)) prefixesPoses.add(x.text.split(".")[0]);
    });
  });
}
// Un bouton dans un lien ou un bouton, un bloc dans un paragraphe : page invalide, erreur au chargement.
const malPoses: string[] = [];
for (const f of tousTsx) {
  const s = arbre(f);
  visiter(s, (n) => {
    if (!estBalise(n)) return;
    const balise = n.tagName.getText();
    const interdits = balise === "StatutExplique" ? ["button", "a", "Link", "GoLink", "label", "option", "select"] : ["ListeVide", "AidePage", "ColonneAide", "div", "p", "ul"].includes(balise) ? ["p"] : null;
    if (!interdits) return;
    for (let p: ts.Node | undefined = n.parent; p; p = p.parent) if (ts.isJsxElement(p) && p.openingElement !== n && interdits.includes(p.openingElement.tagName.getText())) malPoses.push(`${court(f)}:${ligne(s, n)} : ${balise} dans ${p.openingElement.tagName.getText()}`);
  });
}
// TexteEntier rend plusieurs morceaux : directement dans un conteneur en flex, les espaces sont perdus
// (« Rendez-vousvendeur ») ou l'ecart s'ajoute (« Puis-je   ranger »). Un seul element doit entourer le texte.
const EN_FLEX = /(^|\s)(ka-lien|ka-bouton|ka-statut-bouton|ka-statut|ka-vide|ka-erreur|ka-ferme|k-btn|km-lien|km-bouton|km-espace-titre)(\s|$)/;
const morceauxSepares: string[] = [];
for (const f of tousTsx) {
  const s = arbre(f);
  visiter(s, (n) => {
    if (!estBalise(n) || !["TexteEntier", "NomPropre", "TexteSaisi"].includes(n.tagName.getText()) || attribut(n, "className")) return;
    let p: ts.Node = n.parent;
    while (!ts.isJsxElement(p) && p.parent) p = p.parent;
    if (!ts.isJsxElement(p)) return;
    const o = p.openingElement;
    const nom = o.tagName.getText();
    if (nom === "summary" || EN_FLEX.test(texteAttribut(attribut(o, "className")) ?? "")) morceauxSepares.push(`${court(f)}:${ligne(s, n)} : dans ${nom}`);
  });
}
check("liens et questions : un seul element autour du texte, aucun mot colle ni ecarte", morceauxSepares);
const { renderToStaticMarkup } = await import("react-dom/server");
const { createElement } = await import("react");
const { LienAide } = await import("../components/admin/aide/LienAide");
const enfantsDuLien = (texte: string) => {
  const html = renderToStaticMarkup(createElement(LienAide, { href: "/admin", texte }));
  const dedans = /^<a [^>]*><span>(.*)<\/span><\/a>$/.exec(html)?.[1];
  return dedans?.replace(/<span class="mot-entier-souple">([^<]*)<\/span>/g, "$1").replace(/&#x27;/g, "'").replace(/\u00a0/g, " ");
};
check("liens : « Rendez-vous vendeur », « Demandes off-market », « E-mails clients », « Ouvrir l'off-market » s'ecrivent avec leur espace, dans un seul element", ["Rendez-vous vendeur", "Demandes off-market", "E-mails clients", "Ouvrir l'off-market"].filter((x) => enfantsDuLien(x) !== x).map((x) => `${x} : ${enfantsDuLien(x)}`));
check("aide jamais posee dans un lien, un bouton ou un paragraphe qui la casserait", malPoses);
check("BoutonFerme : condition et raison toujours donnees", mauvaisFermes);
check("statuts, listes vides et erreurs : cles connues", clesInconnues);

// ------------------------------------------------------------ statuts
check("statuts : au moins un par source, chacun explique", SOURCES_DES_STATUTS.flatMap((s) => (s.valeurs.length ? s.valeurs.filter((v) => !(`${s.prefixe}.${v}` in STATUTS)).map((v) => `${s.prefixe}.${v} (${s.ou})`) : [`${s.prefixe} : aucune valeur`])));
check("statuts : chaque source est affichee avec son explication", SOURCES_DES_STATUTS.filter((s) => !prefixesPoses.has(s.prefixe)).map((s) => `${s.prefixe} (${s.ou})`));
check("statuts : aucune explication orpheline", Object.keys(STATUTS).filter((k) => !SOURCES_DES_STATUTS.some((s) => s.valeurs.some((v) => `${s.prefixe}.${v}` === k))));

// ------------------------------------------------------------- textes
check("aide : 2 ou 3 etapes, 3 a 5 questions, une phrase pour le but", PAGES_AIDE.flatMap((p) => [
  ...(p.etapes.length < 2 || p.etapes.length > 3 ? [`${p.route} : ${p.etapes.length} etapes`] : []),
  ...(p.questions.length < 3 || p.questions.length > 5 ? [`${p.route} : ${p.questions.length} questions`] : []),
  ...(!/[.!?]$/.test(p.but) || p.but.length < 20 ? [`${p.route} : but incomplet`] : []),
  ...p.questions.filter((q) => !q.question.endsWith("?") || !/[.!?]$/.test(q.reponse)).map((q) => `${p.route} : ${q.question}`),
]));
const liens: [string, string][] = [
  ...PAGES_AIDE.flatMap((p) => p.questions.flatMap((q) => (q.lien ? [[p.route, q.lien.href] as [string, string]] : []))),
  ...LEXIQUE.flatMap((m) => (m.lien ? [[`lexique ${m.cle}`, m.lien.href] as [string, string]] : [])),
  ...Object.entries(AIDE_RUBRIQUES).flatMap(([r, a]) => a.gestes.map((g) => [r, g.href] as [string, string])),
  ...Object.entries(VIDES as Record<string, { action?: { href: string } }>).flatMap(([k, v]) => (v.action ? [[k, v.action.href] as [string, string]] : [])),
];
check("liens de l'aide : vers des pages qui existent", liens.filter(([, h]) => h.startsWith("/admin") && !routesReelles.has(h.split(/[?#]/)[0])).map(([o, h]) => `${o} : ${h}`));
check("liens de l'aide : la page reservee n'est citee que par sa propre rubrique", liens.filter(([o, h]) => reservees.some((r) => h.startsWith(r) && !o.startsWith(r))).map(([o, h]) => `${o} : ${h}`));
check("renvois au lexique : mots connus", PAGES_AIDE.flatMap((p) => p.questions.filter((q) => q.lexique && !LEXIQUE_PAR_CLE.has(q.lexique)).map((q) => `${p.route} : ${q.lexique}`)));
check("lexique : les mots demandes", ["avis-de-valeur", "estimation-de-vente", "convenance", "mandat-exclusif", "mandat-semi-exclusif", "mandat-simple", "mandat-autonome", "mandat-de-recherche", "off-market", "nda", "kyc", "lien-suivi", "lien-court", "ht", "tva", "bellegen-akt", "statut", "reserve", "espace-vendeur", "relance"].filter((c) => !LEXIQUE_PAR_CLE.has(c)));
const textesAide = [...fichiers(join(RACINE, "lib/admin/aide")), ...fichiers(join(RACINE, "components/admin/aide")), join(ADMIN, "aide.css"), join(ADMIN, "lexique/page.tsx"), join(ADMIN, "premiers-pas/page.tsx"), join(ADMIN, "rubrique/[nom]/page.tsx")];
check("textes d'aide : aucun tiret long ni moyen", textesAide.filter((f) => /[\u2013\u2014]/.test(lire(f))).map(court));
const phrases: string[] = [];
const ramasser = (v: unknown): void => {
  if (typeof v === "string") phrases.push(v);
  else if (v && typeof v === "object") Object.values(v).forEach(ramasser);
};
[PAGES_AIDE, STATUTS, FERMES, VIDES, ERREURS, LEXIQUE, AIDE_RUBRIQUES].forEach(ramasser);
check("textes d'aide : tutoiement (jamais « vous », « votre », « vos »)", phrases.filter((p) => /(^|[\s'’«(])(vous|votre|vos)(?=[\s,.!?;:)»]|$)/i.test(p)));
// 28 dec. 2026 : un fichier de la page Documents est chiffre, limite a 4 Mo, et
// s'ouvre seulement dans l'admin (/api/admin/documents/[id], audit E6 et E7).
const textesDocuments = [
  ...["fr", "en", "de"].flatMap((l) => Object.entries(JSON.parse(lire(join(RACINE, `messages/${l}.json`))).admin_documents as Record<string, string>).map(([k, v]) => `${l} ${k} : ${v}`)),
  ...Object.entries(STATUTS).filter(([k]) => k.startsWith("document.")).map(([k, v]) => `statut ${k} : ${JSON.stringify(v)}`),
  ...Object.entries(ERREURS).filter(([k]) => k.startsWith("documents.")).map(([k, v]) => `erreur ${k} : ${JSON.stringify(v)}`),
  ...Object.entries(VIDES).filter(([k]) => k.startsWith("documents.")).map(([k, v]) => `vide ${k} : ${JSON.stringify(v)}`),
  ...PAGES_AIDE.filter((p) => p.route === "/admin/documents").flatMap((p) => [p.but, ...p.etapes, ...p.questions.map((q) => q.reponse)]),
];
check("page Documents : textes lus", textesDocuments.length > 40);
check("page Documents : limite de 4 Mo, aucun lien de 60 minutes, aucune promesse d'ouverture aux visiteurs", textesDocuments.filter((x) => /\b(?!4\D)\d+[\s\u00a0\u202f]?(Mo|MB)\b|60[\s\u00a0\u202f]?min|visiteur|visitor|besucher/i.test(x) && !/aucun visiteur|no visitor|kein besucher/i.test(x)));
check("textes d'aide : nombre et unite separes par un espace insecable", phrases.filter((p) => /\d (€|%|h\b|m²)/.test(p)));

// ------------------------------------------- textes gardes cote serveur
check("textes des pages et du lexique : jamais importes par un composant du navigateur", tousTsx.filter((f) => /^\s*["']use client["']/m.test(lire(f)) && /from "@\/lib\/admin\/aide\/(pages|lexique|rubriques|recherche)/.test(lire(f))).map(court));

// ------------------------- pages ouvertes sans compte : aucun texte interne
const chargesPar = (depart: string): Set<string> => {
  const vus = new Set<string>();
  const suivre = (f: string) => {
    if (vus.has(f)) return;
    vus.add(f);
    for (const [, cible] of lire(f).matchAll(/^import (?!type )[^;]*?from "(@\/[^"]+|\.\.?\/[^"]+)"/gm)) {
      const base = cible.startsWith("@/") ? join(RACINE, cible.slice(2)) : join(f, "..", cible);
      const trouve = [`${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find(existsSync);
      if (trouve && !/^\s*["']use server["']/m.test(lire(trouve))) suivre(trouve);
    }
  };
  suivre(join(RACINE, depart));
  return vus;
};
const formulaires = ["AdminLoginForm", "ForgotPasswordForm", "ResetPasswordForm", "MfaGate"].map((n) => `components/admin/${n}.tsx`);
const temoin = [...chargesPar("components/admin/ReviewForm.tsx")].map(court).includes("lib/admin/aide/fermes/index.ts");
check("connexion : les formulaires ouverts sans compte ne chargent aucun texte interne", !temoin ? ["temoin perdu : la lecture des imports ne trouve plus fermes/index.ts"] : formulaires.flatMap((f) => [...chargesPar(f)].map(court).filter((c) => /^lib\/admin\/aide\//.test(c) && !/\/(types|fermes\/compte)\.ts$/.test(c)).map((c) => `${f} charge ${c}`)));

console.log(`\n${ok} controles reussis, ${echecs.length} echec(s).`);
if (echecs.length) process.exitCode = 1;
