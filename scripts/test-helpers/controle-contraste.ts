// Controle du contraste de chaque element (2 janv. 2027), pour un theme et un
// ecran : programme lance par scripts/test-contraste-admin-2027.mts, neuf fois,
// plusieurs en meme temps. Lit les pages deja rendues et les feuilles deja
// compilees, ecrit chaque couple texte et fond. Aucun reseau.
import { readFileSync, writeFileSync } from "node:fs";
import { Moteur, classes, compose, elements, hexa, lireCouleur, lireFeuilles, lireHtml, luminance, oublier, peindre, rapport, type Couleur, type Ecran, type El, type Etat, type Feuille, type Style } from "./cascade";

export type Couple = { cle: string; texte: string; fond: string; rapport: number; seuil: number; page: string; souci?: string };
export type Entree = { css: { nom: string; texte: string }[]; pages: { nom: string; html: string }[] };
export type Sortie = { couples: Couple[]; vues: string[]; calculs: number };
export const ECRANS: (Ecran & { nom: string })[] = [{ nom: "ordinateur", l: 1440, h: 900, souris: true }, { nom: "petit ordinateur", l: 1100, h: 800, souris: true }, { nom: "téléphone", l: 390, h: 844, souris: false }];

const couples = new Map<string, Couple>();
const vues = new Set<string>();
const SANS_TEXTE = new Set(["checkbox", "radio", "range", "color", "hidden", "image"]);
const DESACTIVABLES = new Set(["button", "input", "select", "textarea"]);
const ACTIFS = new Set(["a", "button", "summary", "label", "input", "select", "textarea"]);
const aDuTexte = (e: El) => e.enfants.some((x) => typeof x === "string" && /\S/.test(x));
const nomDe = (e: El): string => {
  const c = [...classes(e)], a = c.filter((x) => /^(a27|ka)-/.test(x));
  const propre = `${e.tag}${(a.length ? a : c.slice(0, 3)).map((x) => `.${x}`).join("")}${e.tag === "input" ? `[${e.attrs.type ?? "text"}]` : ""}`;
  let p = e.parent;
  while (p && ![...classes(p)].some((x) => x.startsWith("a27-"))) p = p.parent;
  return a.length ? propre : `${p ? `.${[...classes(p)].find((x) => x.startsWith("a27-"))} ` : ""}${propre}`;
};
const chemin = (e: El): El[] => (e.parent && e.parent.tag !== "#page" ? [...chemin(e.parent), e] : [e]);

type EtatNomme = { nom: string; etat: Etat };
function etatsPossibles(f: Feuille, e: El): EtatNomme[] {
  const haut = chemin(e).reverse();
  const actif = haut.find((x) => ACTIFS.has(x.tag) || x.attrs.tabindex !== undefined);
  const groupes = haut.filter((x) => [...classes(x)].some((c) => c === "group" || c.startsWith("group/")));
  const survol = (x: El) => new Set(chemin(x));
  const base: EtatNomme[] = [{ nom: "normal", etat: {} }];
  for (const x of new Set([e, ...(actif ? [actif] : []), ...groupes])) base.push({ nom: "souris posée", etat: { survol: survol(x) } });
  if (actif) base.push({ nom: "touche enfoncée", etat: { survol: survol(actif), presse: true } }, { nom: "curseur", etat: { focus: actif, dansFocus: survol(actif) } });
  const attrs: { nom: string; x: El; a: Record<string, string | null> }[] = [];
  const champ = haut.find((x) => DESACTIVABLES.has(x.tag));
  if (champ) attrs.push({ nom: "désactivé", x: champ, a: { disabled: "" } });
  for (const { c, a } of f.etats) for (const x of haut) {
    const present = x.attrs[a.nom] !== undefined;
    // Une regle sans classe (« [aria-current] ») ne vaut que la ou l'attribut existe.
    if (!present && !c.classes.length) continue;
    if (!compose(x, { ...c, attrs: c.attrs.filter((y) => y !== a), lien: "" }, {})) continue;
    const pose = compose(x, { classes: [], attrs: [a], pseudos: [], lien: "" }, {});
    const v = pose ? (a.nom.startsWith("aria-") ? "false" : null) : a.op && a.op !== "=" ? null : a.val;
    if (v !== null || pose) attrs.push({ nom: pose ? `sans ${a.nom}` : `${a.nom}${a.val ? `=${a.val}` : ""}`, x, a: { [a.nom]: v } });
  }
  const dits = new Set<string>();
  for (const v of attrs) {
    const k = `${v.nom}/${haut.indexOf(v.x)}`;
    if (dits.has(k)) continue;
    dits.add(k);
    base.push({ nom: v.nom, etat: { attrs: new Map([[v.x, v.a]]) } }, { nom: `${v.nom}, souris posée`, etat: { attrs: new Map([[v.x, v.a]]), survol: survol(actif ?? e) } });
  }
  return base;
}

const VARS_FONDS = ["--a27-fond", "--a27-feuille", "--a27-carte", "--a27-accent", "--a27-barre-pleine"];
function controler(page: string, theme: string, m: Moteur & { ecran: Ecran & { nom?: string } }, e: El, etat: Etat, nomEtat: string, sujet: boolean) {
  const chaine = m.chaine(e, etat);
  const s = chaine.at(-1)!.s;
  // Jamais dessine dans cet etat et cet ecran : rien a lire.
  if (chaine.some((x) => !x.s.affiche || x.s.opacite === 0)) return;
  for (const { e: x } of chaine) for (const c of classes(x)) vues.add(c);
  if (!sujet || s.invisible) return;
  const noter = (quoi: string, taille: number, peints: { fond: Couleur; texte: Couleur }[] | null, souci?: string) => {
    if (taille === 0 && !souci) return;
    const cle = `${theme} | ${m.ecran.nom} | ${nomDe(e)}${quoi} | ${nomEtat}`;
    const pire = peints?.map((p) => ({ ...p, r: rapport(p.texte, p.fond) })).sort((a, b) => a.r - b.r)[0];
    const seuil = taille >= 24 ? 3 : 4.5;
    const c: Couple = { cle, texte: pire ? hexa(pire.texte) : "?", fond: pire ? hexa(pire.fond) : "?", rapport: pire?.r ?? 0, seuil, page, souci };
    const avant = couples.get(cle);
    if (!avant || (c.souci && !avant.souci) || (!avant.souci && c.rapport / c.seuil < avant.rapport / avant.seuil)) couples.set(cle, c);
  };
  // Ou commence le fond : la page, ou ce qui peut passer sous une zone flottante.
  const sousChaine = (liste: typeof chaine): { styles: Style[]; depart: Couleur[] } => {
    let k = -1, depart: Couleur[] = [liste[0].s.sombre ? [18, 18, 18, 1] : [255, 255, 255, 1]];
    liste.forEach(({ e: x, s: y }, i) => {
      // Zone collee mais seule dans sa colonne : rien ne passe dessous.
      const colonne = classes(x).has("a27-barre") || classes(x).has("a27-apercu-cote");
      const flottant = y.position === "fixed" || x.tag === "dialog" || x.attrs.popover !== undefined || (y.position === "sticky" && y.fond[3] > 0 && y.fond[3] < 1 && !colonne);
      const avantLui = (x.parent?.enfants ?? []).slice(0, x.parent?.enfants.indexOf(x));
      const surPhoto = y.position === "absolute" && avantLui.some((f) => typeof f !== "string" && [f, ...elements(f)].some((z) => z.tag === "img" || z.tag === "video"));
      if (!flottant && !surPhoto) return;
      k = i;
      depart = surPhoto ? [[255, 255, 255, 1], [0, 0, 0, 1]] : VARS_FONDS.flatMap((v) => (y.vars[v] ? [lireCouleur(y.vars[v]!, y.couleur)] : []));
      if (!depart.length) throw new Error("fond d'une zone flottante inconnu");
    });
    const styles = liste.slice(Math.max(k, 0)).flatMap(({ e: x, s: y, regles }) => {
      const sous = (["before", "after"] as const).flatMap((pe) => {
        const p = m.style(x, y, etat, pe, regles);
        if (!p || !p.recouvre || !(p.fond[3] || p.images === null || p.images.length)) return [];
        if (p.images === null) throw new Error("image inconnue posée sur la zone");
        // Voile ou grain pose sur toute la zone : avec lui et sans lui.
        return [{ ...p, fond: [0, 0, 0, 0] as Couleur, opacite: 1, filtres: [], images: [...p.images, p.fond].map((c) => [c[0], c[1], c[2], c[3] * p.opacite] as Couleur) }];
      });
      return [y, ...sous];
    });
    return { styles, depart };
  };
  const voir = (quoi: string, style: Style, texte: Couleur, ajoute?: Style) => {
    try {
      const { styles, depart } = sousChaine(chaine);
      const peints = peindre(ajoute ? [...styles, ajoute] : styles, depart, texte);
      noter(quoi, style.taille, peints);
      return peints;
    } catch (x) {
      noter(quoi, 16, null, (x as Error).message);
      return [];
    }
  };
  const regles = chaine.at(-1)!.regles;
  const pseudo = (pe: string) => m.style(e, s, etat, pe, regles);
  if (e.tag === "option" || e.tag === "optgroup") {
    if (s.fond[3] !== 1) noter("", 16, null, "liste de choix sans fond à elle");
    else noter("", s.taille, peindre([s], [[255, 255, 255, 1]], s.couleur));
  } else if (["input", "select", "textarea"].includes(e.tag)) {
    const type = e.attrs.type ?? "text";
    if (SANS_TEXTE.has(type)) return;
    for (const p of voir("", s, s.remplissage)) if (s.sombre !== luminance(p.fond) < 0.18) noter(" (texte du navigateur)", 16, null, `color-scheme ${s.sombre ? "sombre" : "clair"} sur un fond ${hexa(p.fond)}`);
    if (e.attrs.placeholder) {
      const p = pseudo("placeholder");
      if (!p) noter("::placeholder", 16, null, "texte d'exemple laissé au navigateur");
      else voir("::placeholder", p, p.couleur, { ...p, fond: [0, 0, 0, 0] });
    }
    if (type === "file") { const p = pseudo("file-selector-button"); if (p) voir("::file-selector-button", p, p.couleur, p); }
  } else if (e.tag === "svg") {
    if ([e.attrs.stroke, e.attrs.fill].some((x) => x?.toLowerCase() === "currentcolor")) voir(" (dessin)", s, s.couleur);
  } else if (["text", "tspan"].includes(e.tag)) {
    const f = [...chaine].reverse().map(({ e: x, s: y }) => y.fill || x.attrs.fill).find(Boolean) ?? "black";
    voir("", s, lireCouleur(f.replace(/var\((--[\w-]+)\)/g, (_, v) => s.vars[v] ?? ""), s.couleur));
  } else if (aDuTexte(e)) {
    voir("", s, s.remplissage);
    const p = pseudo("marker");
    if (p && e.tag === "li") voir("::marker", p, p.couleur);
  }
  for (const pe of ["before", "after"]) {
    const p = pseudo(pe);
    if (p && /["'][^"']*[^\s"'][^"']*["']/.test(p.contenu)) voir(`::${pe}`, p, p.couleur, p);
  }
}

const SUJETS = new Set(["svg", "input", "select", "textarea", "option", "optgroup"]);
const IGNORES = new Set(["head", "title", "meta", "link", "script", "style", "template"]);
const ETATS_ATTRS = /^(aria-(current|pressed|expanded|selected|invalid|disabled)|data-.*|open|disabled|type|placeholder|style|fill|stroke|tabindex|popover)$/;
let calculs = 0;
function parcourir(page: { nom: string; arbre: El }, theme: string, m: Moteur, faits: Map<string, number>) {
  const tous = elements(page.arbre);
  // Les boutons d'apercu d'un theme gardent leur propre theme.
  for (const x of tous) if (x.attrs["data-a27-theme"] !== undefined && !classes(x).has("a27-theme")) x.attrs["data-a27-theme"] = theme;
  oublier();
  m.oublier();
  // Ecran du nouvel admin ouvert dans l'ancien : seule sa zone est controlee ici.
  const ancien = !tous.some((x) => x.attrs["data-admin-2027"] !== undefined);
  const voir = (e: El, haut: number) => {
    if (IGNORES.has(e.tag)) return;
    const attrs = Object.entries(e.attrs).filter(([k]) => ETATS_ATTRS.test(k)).map(([k, v]) => `${k}=${k === "placeholder" || (/^data-/.test(k) && v.length > 24) ? "" : v}`);
    const regles = m.regles(e, {});
    const cle = `${haut}>${e.tag}.${e.attrs.class ?? ""}[${attrs}]{${regles.map((r) => r.ordre)}}${aDuTexte(e) ? "T" : ""}`;
    let id = faits.get(cle);
    if (id === undefined) {
      faits.set(cle, (id = faits.size));
      if (!ancien || chemin(e).some((x) => x.attrs["data-a27-theme"] !== undefined || x.attrs["data-a27-essai"] !== undefined)) {
        const interne = e.parent && ["svg", "g", "text"].includes(e.parent.tag);
        const sujet = SUJETS.has(e.tag) || (aDuTexte(e) && (!interne || ["text", "tspan"].includes(e.tag))) || regles.some((r) => r.s.pe === "before" || r.s.pe === "after");
        for (const x of sujet || [...classes(e)].some((c) => c.startsWith("a27-")) ? etatsPossibles(m.feuille, e) : []) {
          calculs++;
          try { controler(page.nom, theme, m, e, x.etat, x.nom, sujet); } catch (err) {
            const k = `${theme} | ${(m.ecran as { nom?: string }).nom} | ${nomDe(e)} | ${x.nom}`;
            couples.set(k, { cle: k, texte: "?", fond: "?", rapport: 0, seuil: 4.5, page: page.nom, souci: (err as Error).message });
          }
        }
      }
    }
    for (const x of e.enfants) if (typeof x !== "string") voir(x, id);
  };
  for (const x of page.arbre.enfants) if (typeof x !== "string") voir(x, -1);
}

const [theme, entree, sortie, nomEcran] = process.argv.slice(2);
if (theme && entree && sortie && process.argv[1]?.endsWith("controle-contraste.ts")) {
  const { css, pages } = JSON.parse(readFileSync(entree, "utf8")) as Entree;
  const arbres = pages.map((p) => ({ nom: p.nom, arbre: lireHtml(p.html) }));
  for (const ecran of ECRANS.filter((e) => e.nom === nomEcran)) {
    const m = new Moteur(lireFeuilles(css, ecran), ecran);
    const faits = new Map<string, number>();
    for (const p of arbres) parcourir(p, theme, m, faits);
  }
  writeFileSync(sortie, JSON.stringify({ couples: [...couples.values()], vues: [...vues], calculs } satisfies Sortie));
}
