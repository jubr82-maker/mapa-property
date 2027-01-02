// Petit moteur de style pour le controle du contraste (2 janv. 2027) : il lit
// les vraies feuilles de l'admin (Tailwind compile compris), les applique au
// HTML rendu, et donne la couleur du texte et du fond de chaque element, comme
// un navigateur. Tout ce qu'il ne sait pas calculer leve une erreur : rien ne
// passe sans preuve.
import postcss, { type AtRule, type ChildNode, type Container, type Rule } from "postcss";

/* ---------- 1. Arbre de la page ---------- */
export type El = { tag: string; attrs: Record<string, string>; parent: El | null; enfants: (El | string)[] };
const VIDES = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const entites = (s: string) => s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(amp|lt|gt|quot|nbsp));/gi, (_, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(Number(d)) : ({ amp: "&", lt: "<", gt: ">", quot: '"', nbsp: "\u00a0" } as Record<string, string>)[n]));
export const elements = (e: El): El[] => e.enfants.flatMap((x) => (typeof x === "string" ? [] : [x, ...elements(x)]));
export const freres = (e: El): El[] => (e.parent ? (e.parent.enfants.filter((x) => typeof x !== "string") as El[]) : [e]);

const proteger = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function versHtml(e: El): string {
  const dedans = () => e.enfants.map((x) => (typeof x === "string" ? proteger(x) : versHtml(x))).join("");
  if (e.tag === "#page") return dedans();
  const debut = `<${e.tag}${Object.entries(e.attrs).map(([k, v]) => ` ${k}="${proteger(v)}"`).join("")}>`;
  return VIDES.has(e.tag) ? debut : `${debut}${dedans()}</${e.tag}>`;
}
export function lireHtml(html: string): El {
  const racine: El = { tag: "#page", attrs: {}, parent: null, enfants: [] };
  let ici = racine;
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([\w-]+)>|<([\w-]+)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*(\/?)>|[^<]+/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    if (m[1]) {
      if (ici.tag !== m[1].toLowerCase()) throw new Error(`HTML mal ferme : ${m[0]} dans ${ici.tag}`);
      ici = ici.parent!;
    } else if (m[2]) {
      const tag = m[2].toLowerCase();
      const attrs: Record<string, string> = {};
      for (const a of m[3].matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) attrs[a[1].toLowerCase()] = entites(a[2] ?? "");
      if (tag === "script" || tag === "style") {
        const fin = html.indexOf(`</${tag}>`, re.lastIndex);
        re.lastIndex = fin + tag.length + 3;
        continue;
      }
      const e: El = { tag, attrs, parent: ici, enfants: [] };
      ici.enfants.push(e);
      if (!VIDES.has(tag) && !m[4]) ici = e;
    } else if (!m[0].startsWith("<!")) ici.enfants.push(entites(m[0]));
  }
  // Morceaux envoyes apres coup par React (Suspense) : remis a leur place.
  const tous = elements(racine);
  for (const t of tous.filter((x) => x.tag === "template" && /^[BP]:/.test(x.attrs.id ?? ""))) {
    const s = tous.find((x) => x.attrs.id === t.attrs.id.replace(/^[BP]/, "S"));
    if (!s) continue;
    for (const x of s.enfants) if (typeof x !== "string") x.parent = t.parent;
    t.parent!.enfants.splice(t.parent!.enfants.indexOf(t), 1, ...s.enfants);
    s.parent!.enfants.splice(s.parent!.enfants.indexOf(s), 1);
  }
  return racine;
}

/* ---------- 2. Selecteurs ---------- */
type Attribut = { nom: string; op: string; val: string };
type Pseudo = { nom: string; liste?: Complexe[]; arg?: string; /** « :has » dont la reponse depend de l'etat. */ mobile?: boolean };
export type Compose = { tag?: string; id?: string; classes: string[]; attrs: Attribut[]; pseudos: Pseudo[]; lien: string };
export type Complexe = { parts: Compose[]; pe: string; poids: [number, number, number] };

export const couper = (s: string, sep: string): string[] => {
  const out: string[] = [];
  let p = 0, d = 0, q = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") { i++; continue; }
    if (q) { if (c === q) q = ""; continue; }
    if (c === '"' || c === "'") q = c;
    else if ("([{".includes(c)) p++;
    else if (")]}".includes(c)) p--;
    else if (p === 0 && (sep === " " ? /\s/.test(c) : c === sep)) { out.push(s.slice(d, i)); d = i + 1; }
  }
  out.push(s.slice(d));
  return out.map((x) => x.trim()).filter(Boolean);
};
const fermer = (s: string, i: number): number => {
  for (let p = 0, q = ""; i < s.length; i++) {
    if (s[i] === "\\") { i++; continue; }
    if (q) { if (s[i] === q) q = ""; continue; }
    if (s[i] === '"' || s[i] === "'") q = s[i];
    else if (s[i] === "(" || s[i] === "[") p++;
    else if ((s[i] === ")" || s[i] === "]") && --p === 0) return i;
  }
  throw new Error(`selecteur mal ferme : ${s}`);
};
const plusLourd = (l: Complexe[]): [number, number, number] => l.map((x) => x.poids).sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0] ?? [0, 0, 0];
const FONCTIONS = new Set(["is", "where", "not", "has", "-webkit-any"]);
const PE_ANCIENS = new Set(["before", "after", "first-line", "first-letter"]);

const dejaLus = new Map<string, Complexe[]>();
export function lireSelecteurs(s: string): Complexe[] {
  let l = dejaLus.get(s);
  if (!l) dejaLus.set(s, (l = couper(s, ",").map(lireComplexe)));
  return l;
}
function lireComplexe(s: string): Complexe {
  let i = 0;
  const ident = () => {
    let o = "";
    for (; i < s.length; i++) {
      if (s[i] === "\\") {
        const h = s.slice(i + 1).match(/^([0-9a-f]{1,6})\s?/i);
        if (h) { o += String.fromCodePoint(parseInt(h[1], 16)); i += h[0].length; } else o += s[++i];
      } else if (/[\w\-\u0080-\uffff]/.test(s[i])) o += s[i];
      else break;
    }
    return o;
  };
  const parts: Compose[] = [];
  const poids: [number, number, number] = [0, 0, 0];
  const plus = (p: readonly number[]) => p.forEach((x, k) => (poids[k] += x));
  let pe = "", lien = "", c: Compose | null = null;
  const courant = () => c ?? (parts.push((c = { classes: [], attrs: [], pseudos: [], lien })), (lien = ""), c);
  while (i < s.length) {
    const x = s[i];
    if (/\s/.test(x)) { i++; if (c) { c = null; lien = lien || " "; } }
    else if (">+~".includes(x)) { c = null; lien = x; i++; }
    else if (x === "*") { courant(); i++; }
    else if (x === ".") { i++; courant().classes.push(ident()); plus([0, 1, 0]); }
    else if (x === "#") { i++; courant().id = ident(); plus([1, 0, 0]); }
    else if (x === "[") {
      const f = fermer(s, i);
      const m = s.slice(i + 1, f).match(/^\s*([\w-]+)\s*(?:([~|^$*]?=)\s*(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|([^\s\]]+))\s*[is]?)?\s*$/);
      if (!m) throw new Error(`attribut illisible : ${s}`);
      courant().attrs.push({ nom: m[1].toLowerCase(), op: m[2] ?? "", val: m[3] ?? m[4] ?? m[5] ?? "" });
      plus([0, 1, 0]);
      i = f + 1;
    } else if (x === ":") {
      const double = s[i + 1] === ":";
      i += double ? 2 : 1;
      const nom = ident().toLowerCase();
      let arg: string | undefined;
      if (s[i] === "(") { const f = fermer(s, i); arg = s.slice(i + 1, f).trim(); i = f + 1; }
      if (double || PE_ANCIENS.has(nom)) { courant(); pe = nom; plus([0, 0, 1]); }
      else if (FONCTIONS.has(nom)) {
        const liste = lireSelecteurs(arg!);
        courant().pseudos.push({ nom, liste });
        if (nom !== "where") plus(plusLourd(liste));
      } else { courant().pseudos.push({ nom, arg }); plus([0, 1, 0]); }
    } else {
      const t = ident();
      if (!t) throw new Error(`selecteur illisible : ${s} (${i})`);
      courant().tag = t.toLowerCase();
      plus([0, 0, 1]);
    }
  }
  return { parts, pe, poids };
}

/** Etat force : souris posee, curseur, touche enfoncee, attributs changes. */
export type Etat = { survol?: Set<El>; focus?: El; dansFocus?: Set<El>; presse?: boolean; attrs?: Map<El, Record<string, string | null>> };
const attr = (e: El, nom: string, etat: Etat): string | undefined => {
  const o = etat.attrs?.get(e);
  if (o && nom in o) return o[nom] ?? undefined;
  return e.attrs[nom];
};
const CHAMPS = new Set(["button", "input", "select", "textarea", "fieldset", "option", "optgroup"]);
const PSEUDOS_ETAT = new Set(["hover", "focus", "focus-visible", "focus-within", "active", "disabled", "enabled"]);
// Etats sans effet ici, ou propres a un autre navigateur : la regle ne s'applique pas.
const JAMAIS = new Set(["visited", "target", "fullscreen", "autofill", "-webkit-autofill", "-moz-focusring", "-moz-ui-invalid", "user-invalid", "invalid", "indeterminate", "host", "picture-in-picture", "placeholder-shown", "out-of-range", "-moz-placeholder", "-ms-input-placeholder"]);
const rang = (f: string, n: number): boolean => {
  const t = f.replace(/\s/g, "").toLowerCase();
  if (t === "odd") return n % 2 === 1;
  if (t === "even") return n % 2 === 0;
  const m = t.match(/^([+-]?\d*)n([+-]\d+)?$/);
  if (!m) return n === Number(t);
  const a = m[1] === "" || m[1] === "+" ? 1 : m[1] === "-" ? -1 : Number(m[1]), b = Number(m[2] ?? 0);
  return a === 0 ? n === b : (n - b) / a >= 0 && (n - b) % a === 0;
};
const classesDe = new WeakMap<El, Set<string>>();
export const classes = (e: El): Set<string> => {
  let c = classesDe.get(e);
  if (!c) classesDe.set(e, (c = new Set((e.attrs.class ?? "").split(/\s+/).filter(Boolean))));
  return c;
};

export function correspond(e: El, s: Complexe, etat: Etat, portee?: El, i = s.parts.length - 1): boolean {
  const c = s.parts[i];
  if (!compose(e, c, etat, portee)) return false;
  if (i === 0) return !c.lien || c.lien === " " && !portee;
  const avant = (x: El | null | undefined) => !!x && x.tag !== "#page" && correspond(x, s, etat, portee, i - 1);
  if (c.lien === ">") return avant(e.parent);
  if (c.lien === "+" || c.lien === "~") {
    const f = freres(e), k = f.indexOf(e);
    return c.lien === "+" ? avant(f[k - 1]) : f.slice(0, k).some(avant);
  }
  for (let p = e.parent; p; p = p.parent) if (avant(p)) return true;
  return false;
}
export function compose(e: El, c: Compose, etat: Etat, portee?: El): boolean {
  if (c.tag && c.tag !== e.tag) return false;
  if (c.id !== undefined && e.attrs.id !== c.id) return false;
  if (c.classes.length) { const k = classes(e); for (const x of c.classes) if (!k.has(x)) return false; }
  for (const a of c.attrs) {
    const v = attr(e, a.nom, etat);
    if (v === undefined) return false;
    if (a.op === "=" && v !== a.val) return false;
    if (a.op === "^=" && !(a.val && v.startsWith(a.val))) return false;
    if (a.op === "$=" && !(a.val && v.endsWith(a.val))) return false;
    if (a.op === "*=" && !(a.val && v.includes(a.val))) return false;
    if (a.op === "~=" && !v.split(/\s+/).includes(a.val)) return false;
    if (a.op === "|=" && !(v === a.val || v.startsWith(`${a.val}-`))) return false;
  }
  return c.pseudos.every((p) => pseudo(e, p, etat, portee));
}
const contient = (e: El, l: Complexe[], etat: Etat): boolean => {
  const dedans = elements(e);
  return l.some((s) => {
    const premier = s.parts[0].lien || " ";
    const base = { ...s, parts: [{ classes: [], attrs: [], pseudos: [{ nom: "scope" }], lien: "" }, { ...s.parts[0], lien: premier }, ...s.parts.slice(1)] };
    const f = freres(e);
    const ou = premier === " " || premier === ">" ? dedans : f.slice(f.indexOf(e) + 1).flatMap((x) => [x, ...elements(x)]);
    return ou.some((x) => correspond(x, base, etat, e));
  });
};
let memoireHas = new Map<Pseudo, WeakMap<El, boolean>>();
export const oublier = () => void (memoireHas = new Map());
function pseudo(e: El, p: Pseudo, etat: Etat, portee?: El): boolean {
  const type = () => freres(e).filter((x) => x.tag === e.tag);
  switch (p.nom) {
    case "is": case "where": case "-webkit-any": return p.liste!.some((s) => !s.pe && correspond(e, s, etat, portee));
    case "not": return !p.liste!.some((s) => correspond(e, s, etat, portee));
    case "has": {
      // « :has(...) » sans condition d'etat : la reponse ne change pas d'un etat a l'autre.
      p.mobile ??= p.liste!.flatMap(dedansDe).some(changeSelonEtat);
      if (p.mobile && (etat.attrs || etat.dansFocus || etat.survol || etat.focus)) return contient(e, p.liste!, etat);
      let m = memoireHas.get(p);
      if (!m) memoireHas.set(p, (m = new WeakMap()));
      let v = m.get(e);
      if (v === undefined) m.set(e, (v = contient(e, p.liste!, etat)));
      return v;
    }
    case "scope": return e === portee;
    case "root": return e.tag === "html";
    case "hover": return !!etat.survol?.has(e);
    case "focus": case "focus-visible": return etat.focus === e;
    case "focus-within": return !!etat.dansFocus?.has(e);
    case "active": return !!etat.presse && !!etat.survol?.has(e);
    case "disabled": return CHAMPS.has(e.tag) && attr(e, "disabled", etat) !== undefined;
    case "enabled": return CHAMPS.has(e.tag) && attr(e, "disabled", etat) === undefined;
    case "checked": return attr(e, "checked", etat) !== undefined || attr(e, "selected", etat) !== undefined;
    case "open": return attr(e, "open", etat) !== undefined;
    case "popover-open": return e.attrs.popover !== undefined;
    case "modal": return e.tag === "dialog";
    case "required": return attr(e, "required", etat) !== undefined;
    case "link": case "any-link": return e.tag === "a" && e.attrs.href !== undefined;
    case "read-only": return e.tag !== "textarea" && e.tag !== "input" || e.attrs.readonly !== undefined;
    case "first-child": return freres(e)[0] === e;
    case "last-child": return freres(e).at(-1) === e;
    case "only-child": return freres(e).length === 1;
    case "first-of-type": return type()[0] === e;
    case "last-of-type": return type().at(-1) === e;
    case "nth-child": return rang(p.arg!, freres(e).indexOf(e) + 1);
    case "nth-last-child": return rang(p.arg!, freres(e).length - freres(e).indexOf(e));
    case "nth-of-type": return rang(p.arg!, type().indexOf(e) + 1);
    case "empty": return e.enfants.length === 0;
    case "lang": { for (let x: El | null = e; x; x = x.parent) if (x.attrs.lang) return x.attrs.lang.startsWith(p.arg!); return false; }
    default:
      if (JAMAIS.has(p.nom)) return false;
      throw new Error(`etat inconnu dans une feuille : :${p.nom}`);
  }
}

/* ---------- 3. Feuilles ---------- */
const UTILES = new Set(["color", "background-color", "background-image", "opacity", "filter", "display", "font-size", "color-scheme", "-webkit-text-fill-color", "content", "clip-path", "clip", "position", "mix-blend-mode", "fill", "stroke", "mask-image", "inset"]);
type Decl = { prop: string; val: string; imp: boolean };
export type Regle = { s: Complexe; decls: Decl[]; couche: number; ordre: number; etat: boolean; source: string };
export type Feuille = { regles: Regle[]; parCle: Map<string, Regle[]>; inscrites: Map<string, { herite: boolean; initiale: string | null }>; etats: { c: Compose; a: Attribut }[] };
export type Ecran = { l: number; h: number; souris: boolean };

const enPx = (s: string) => { const m = s.trim().match(/^(-?[\d.]+)(px|rem|em)?$/); if (!m) throw new Error(`taille d'ecran inconnue : ${s}`); return Number(m[1]) * (m[2] === "rem" || m[2] === "em" ? 16 : 1); };
export function media(q: string, e: Ecran): boolean {
  return couper(q.toLowerCase(), ",").some((x) => {
    const inverse = /^not\s/.test(x);
    const r = x.replace(/^(not|only)\s+/, "").split(/\s+and\s+/).every((c) => {
      c = c.trim();
      if (["all", "screen"].includes(c)) return true;
      if (c === "print") return false;
      const t = c.replace(/^\(|\)$/g, "").trim();
      if (/^not\s/.test(t)) return !media(t.slice(4), e);
      const b = t.match(/^(width|height)\s*(<=|>=|<|>)\s*(.+)$/);
      if (b) { const v = b[1] === "width" ? e.l : e.h, n = enPx(b[3]); return b[2] === "<" ? v < n : b[2] === ">" ? v > n : b[2] === "<=" ? v <= n : v >= n; }
      const [nom, val = ""] = t.split(":").map((y) => y.trim());
      switch (nom) {
        case "min-width": return e.l >= enPx(val);
        case "max-width": return e.l <= enPx(val);
        case "min-height": return e.h >= enPx(val);
        case "max-height": return e.h <= enPx(val);
        case "hover": case "any-hover": return (val || "hover") === (e.souris ? "hover" : "none");
        case "pointer": case "any-pointer": return val === (e.souris ? "fine" : "coarse");
        case "orientation": return val === (e.l > e.h ? "landscape" : "portrait");
        case "prefers-reduced-motion": return val === "no-preference";
        case "prefers-color-scheme": return val === "light";
        case "prefers-contrast": case "forced-colors": case "scripting": case "display-mode": case "prefers-reduced-transparency": return false;
        default: throw new Error(`condition d'ecran inconnue : ${c}`);
      }
    });
    return inverse ? !r : r;
  });
}
const pris = (q: string): boolean => {
  if (/-webkit-hyphens|-moz-orient/.test(q)) return false; // secours des anciens navigateurs
  if (/^\(?\s*not\b/.test(q)) return !pris(q.replace(/^\(?\s*not\s*/, ""));
  if (/color-mix|contain-intrinsic-size|backdrop-filter|dvh|oklch|lab\(|text-wrap|mask|anchor|display:\s*grid/.test(q)) return true;
  throw new Error(`@supports inconnu : ${q}`);
};
/** Attributs qui decrivent ce qu'est l'element : ils ne changent pas a l'usage. */
const FIXES = /^(class|id|type|role|href|tabindex|name|lang|dir|hidden|popover|style|title|value|multiple|size|rows|contenteditable|draggable|inert|src|alt|target|rel|data-admin.*|data-fond|data-a27-theme|data-a27-page|data-bloc|data-menu.*|data-nextjs.*|for|placeholder|aria-hidden|aria-label.*|aria-live|aria-controls|aria-haspopup|aria-describedby|required|readonly|checked)$/;
const estEtat = (a: Attribut) => !FIXES.test(a.nom);
const changeSelonEtat = (x: Compose) => x.attrs.some(estEtat) || x.pseudos.some((p) => PSEUDOS_ETAT.has(p.nom) || p.nom === "open" || p.nom === "checked");
const dedansDe = (s: Complexe): Compose[] => s.parts.flatMap((c) => [c, ...c.pseudos.flatMap((p) => (p.liste ?? []).flatMap(dedansDe))]);

export function lireFeuilles(css: { nom: string; texte: string }[], ecran: Ecran): Feuille {
  const regles: Regle[] = [];
  const inscrites: Feuille["inscrites"] = new Map();
  const couches: string[] = [];
  const couche = (n: string) => { if (!couches.includes(n)) couches.push(n); return couches.indexOf(n); };
  let ordre = 0, source = "";
  const ajouter = (sel: string, noeuds: ChildNode[], k: number) => {
    const decls: Decl[] = [];
    for (const n of noeuds) {
      if (n.type !== "decl") continue;
      const imp = Boolean(n.important);
      let prop = n.prop.startsWith("--") ? n.prop : n.prop.toLowerCase();
      if (prop === "all") throw new Error(`« all » non gere : ${sel}`);
      if (prop === "-webkit-mask-image" || prop === "mask") prop = "mask-image";
      if (prop === "background") decls.push({ prop: "background-color", val: `@fond ${n.value}`, imp }, { prop: "background-image", val: `@fond ${n.value}`, imp });
      else if (prop === "font") decls.push({ prop: "font-size", val: `@police ${n.value}`, imp });
      else if (prop.startsWith("--") || UTILES.has(prop)) decls.push({ prop, val: n.value, imp });
    }
    if (!decls.length) return;
    for (const s of lireSelecteurs(sel)) {
      const c = dedansDe(s);
      regles.push({ s, decls, couche: k, ordre: ordre++, source, etat: c.some(changeSelonEtat) });
    }
  };
  const voir = (boite: Container, sel: string | null, k: number) => {
    const directes = sel === null ? [] : ((boite.nodes ?? []).filter((n) => n.type === "decl") as ChildNode[]);
    if (directes.length) ajouter(sel!, directes, k);
    for (const n of boite.nodes ?? []) {
      if (n.type === "rule") {
        const r = n as Rule;
        const s = sel === null ? r.selector : couper(r.selector, ",").map((x) => (x.includes("&") ? x.replaceAll("&", `:is(${sel})`) : `:is(${sel}) ${x}`)).join(", ");
        voir(r, s, k);
      } else if (n.type === "atrule") {
        const a = n as AtRule;
        if (a.name === "media") { if (media(a.params, ecran)) voir(a, sel, k); }
        else if (a.name === "supports") { if (pris(a.params)) voir(a, sel, k); }
        else if (a.name === "layer") {
          if (!a.nodes) for (const x of a.params.split(",")) couche(x.trim());
          else voir(a, sel, couche(a.params.trim() || `anonyme-${ordre}`));
        } else if (a.name === "property") {
          const d = Object.fromEntries((a.nodes ?? []).flatMap((x) => (x.type === "decl" ? [[x.prop, x.value]] : [])));
          inscrites.set(a.params.trim(), { herite: d.inherits === "true", initiale: d["initial-value"] ?? null });
        } else if (!["keyframes", "-webkit-keyframes", "font-face", "charset", "starting-style", "import", "page", "view-transition"].includes(a.name)) throw new Error(`regle @${a.name} non geree`);
      }
    }
  };
  for (const f of css) { source = f.nom; voir(postcss.parse(f.texte), null, Infinity); }
  const parCle = new Map<string, Regle[]>();
  for (const r of regles) {
    const d = r.s.parts.at(-1)!;
    const cle = d.classes.length ? `.${d.classes[0]}` : d.tag ?? "*";
    parCle.set(cle, [...(parCle.get(cle) ?? []), r]);
  }
  const etats = new Map<string, { c: Compose; a: Attribut }>();
  for (const r of regles) for (const c of dedansDe(r.s)) for (const a of c.attrs) if (estEtat(a)) etats.set(JSON.stringify([c, a]), { c, a });
  return { regles, parCle, inscrites, etats: [...etats.values()] };
}

/* ---------- 4. Couleurs ---------- */
export type Couleur = [number, number, number, number];
const lin = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const gam = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * Math.max(x, 0) ** (1 / 2.4) - 0.055);
const versOklab = ([r, g, b]: readonly number[]) => {
  const [R, G, B] = [lin(r / 255), lin(g / 255), lin(b / 255)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const deOklab = ([L, a, b]: readonly number[]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((x) => Math.min(255, Math.max(0, gam(x) * 255)));
};
const NOMS: Record<string, Couleur> = { transparent: [0, 0, 0, 0], white: [255, 255, 255, 1], black: [0, 0, 0, 1], red: [255, 0, 0, 1] };
const nombre = (s: string, max: number) => (s === "none" ? 0 : s.endsWith("%") ? (parseFloat(s) / 100) * max : parseFloat(s));
export function lireCouleur(v: string, courante: Couleur): Couleur {
  const s = v.trim(), b = s.toLowerCase();
  if (NOMS[b]) return NOMS[b];
  if (b === "currentcolor") return courante;
  const h = b.match(/^#([0-9a-f]{3,8})$/)?.[1];
  if (h) {
    const x = h.length < 6 ? [...h].map((c) => c + c).join("") : h;
    return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16)).concat(x.length === 8 ? parseInt(x.slice(6), 16) / 255 : 1) as Couleur;
  }
  const f = b.match(/^([\w-]+)\(([\s\S]*)\)$/);
  if (f) {
    if (f[1] === "color-mix") {
      const [dans, x, y] = couper(f[2], ",");
      const lire = (z: string) => { const t = couper(z, " "), k = t.findIndex((q) => /^[\d.]+%$/.test(q)); return { p: k < 0 ? null : parseFloat(t[k]) / 100, c: lireCouleur(t.filter((_, i) => i !== k).join(" "), courante) }; };
      const A = lire(x), B = lire(y);
      const pa = A.p ?? (B.p === null ? 0.5 : 1 - B.p), pb = B.p ?? 1 - pa, t = pa + pb;
      const [wa, wb] = [pa / t, pb / t], alpha = A.c[3] * wa + B.c[3] * wb;
      if (!alpha) return [0, 0, 0, 0];
      const espace = dans.replace(/^in\s+/, "");
      const [va, vb] = espace === "srgb" ? [A.c, B.c] : espace === "oklab" || espace === "lab" ? [versOklab(A.c), versOklab(B.c)] : (() => { throw new Error(`melange inconnu : ${v}`); })();
      const m = [0, 1, 2].map((i) => (va[i] * A.c[3] * wa + vb[i] * B.c[3] * wb) / alpha);
      return [...(espace === "srgb" ? m : deOklab(m)), alpha * Math.min(1, t)] as Couleur;
    }
    const [canaux, al] = f[2].includes("/") ? f[2].split("/") : [f[2], null];
    const n = canaux.split(/[\s,]+/).filter(Boolean);
    const alpha = al !== null ? nombre(al.trim(), 1) : n[3] !== undefined ? nombre(n[3], 1) : 1;
    let c: number[] | null = null;
    if (f[1] === "rgb" || f[1] === "rgba") c = n.slice(0, 3).map((x) => nombre(x, 255));
    if (f[1] === "oklab") c = deOklab([nombre(n[0], 1), nombre(n[1], 0.4), nombre(n[2], 0.4)]);
    if (f[1] === "oklch") { const r = (parseFloat(n[2]) * Math.PI) / 180, k = nombre(n[1], 0.4); c = deOklab([nombre(n[0], 1), k * Math.cos(r), k * Math.sin(r)]); }
    if (c && c.every(Number.isFinite) && Number.isFinite(alpha)) return [...c, alpha] as Couleur;
  }
  throw new Error(`couleur impossible a calculer : ${v}`);
}
export const poser = (d: Couleur, f: Couleur): Couleur => [0, 1, 2].map((i) => d[i] * d[3] + f[i] * (1 - d[3])).concat(1) as Couleur;
export const luminance = (c: Couleur) => 0.2126 * lin(c[0] / 255) + 0.7152 * lin(c[1] / 255) + 0.0722 * lin(c[2] / 255);
export const rapport = (a: Couleur, b: Couleur) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
export const hexa = (c: Couleur) => `#${c.slice(0, 3).map((x) => Math.round(x).toString(16).padStart(2, "0")).join("").toUpperCase()}`;

/* ---------- 5. Style calcule ---------- */
type Vars = Record<string, string | null>;
export type Style = {
  vars: Vars; couleur: Couleur; remplissage: Couleur; fond: Couleur; /** Couleurs possibles posees par une image de fond ; null : image inconnue. */ images: Couleur[] | null;
  opacite: number; filtres: ((c: Couleur) => Couleur)[]; affiche: boolean; taille: number; sombre: boolean; position: string; invisible: boolean; contenu: string; fill: string; regles: string; /** Pose sur toute la surface de son parent. */ recouvre: boolean;
};
const GRAIN = /feTurbulence/;
export const PAGE: Style = { vars: Object.create(null), couleur: [0, 0, 0, 1], remplissage: [0, 0, 0, 1], fond: [0, 0, 0, 0], images: [], opacite: 1, filtres: [], affiche: true, taille: 16, sombre: false, position: "static", invisible: false, contenu: "", fill: "", regles: "", recouvre: false };

function substituer(v: string, lire: (n: string) => string | null, prof = 0): string | null {
  if (prof > 30) return null;
  for (let i = v.indexOf("var("); i >= 0; i = v.indexOf("var(")) {
    const f = fermer(v, i + 3), dedans = v.slice(i + 4, f), k = couper(dedans, ",")[0];
    const virgule = dedans.indexOf(",");
    let r = lire(k);
    if (r === null && virgule >= 0) r = substituer(dedans.slice(virgule + 1).trim(), lire, prof + 1);
    if (r === null) return null;
    v = v.slice(0, i) + r + v.slice(f + 1);
  }
  return v.trim();
}
function longueur(v: string, em: number, ecran: Ecran): number {
  const s = v.trim().toLowerCase();
  const f = s.match(/^(clamp|min|max|calc)\(([\s\S]*)\)$/);
  if (f) {
    const a = couper(f[2], ",").map((x) => longueur(x, em, ecran));
    return f[1] === "clamp" ? Math.max(a[0], Math.min(a[1], a[2])) : f[1] === "min" ? Math.min(...a) : f[1] === "max" ? Math.max(...a) : a[0];
  }
  const m = s.match(/^([\d.]+)(px|rem|em|%|vw|vh|dvh)?$/);
  if (m) { const n = Number(m[1]); return m[2] === "rem" ? n * 16 : m[2] === "em" ? n * em : m[2] === "%" ? (n * em) / 100 : m[2] === "vw" ? (n * ecran.l) / 100 : m[2] ? (m[2] === "px" ? n : (n * ecran.h) / 100) : n; }
  const t = couper(s, " ");
  if (t.length === 3 && /^[+*/-]$/.test(t[1])) { const [x, y] = [longueur(t[0], em, ecran), longueur(t[2], em, ecran)]; return t[1] === "+" ? x + y : t[1] === "-" ? x - y : t[1] === "*" ? x * y : x / y; }
  return 0; // taille inconnue : le seuil le plus severe s'applique
}
const estCouleur = (x: string) => /^(#|rgb|okl|color-mix|transparent|white|black|red|currentcolor)/i.test(x);
const filtre = (v: string): ((c: Couleur) => Couleur)[] => [...v.matchAll(/([\w-]+)\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].flatMap(([, nom, a]) => {
  const k = nombre(a || "1", 1);
  if (nom === "brightness") return [(c: Couleur) => [...c.slice(0, 3).map((x) => Math.min(255, x * k)), c[3]] as Couleur];
  if (nom === "saturate" || nom === "grayscale") {
    const s = nom === "saturate" ? k : 1 - k;
    return [(c: Couleur) => { const g = 0.213 * c[0] + 0.715 * c[1] + 0.072 * c[2]; return [...c.slice(0, 3).map((x) => Math.min(255, Math.max(0, g + (x - g) * s))), c[3]] as Couleur; }];
  }
  if (nom === "drop-shadow" || nom === "blur") return [];
  throw new Error(`filtre inconnu : ${v}`);
});

export class Moteur {
  private triees = new WeakMap<El, { fixes: Regle[]; selonEtat: Regle[] }>();
  /** Styles deja calcules : meme parent, meme element, memes regles, donc meme resultat. */
  private calcules = new WeakMap<Style, Map<El, Map<string, Style>>>();
  constructor(readonly feuille: Feuille, readonly ecran: Ecran) {}
  oublier() { this.triees = new WeakMap(); this.calcules = new WeakMap(); }
  private candidates = (e: El) => ["*", e.tag, ...[...classes(e)].map((c) => `.${c}`)].flatMap((k) => this.feuille.parCle.get(k) ?? []);
  regles(e: El, etat: Etat): Regle[] {
    let t = this.triees.get(e);
    if (!t) {
      const c = this.candidates(e);
      this.triees.set(e, (t = { fixes: c.filter((r) => !r.etat && correspond(e, r.s, {})), selonEtat: c.filter((r) => r.etat) }));
    }
    return [...t.fixes, ...t.selonEtat.filter((r) => correspond(e, r.s, etat))];
  }
  style(e: El, parent: Style, etat: Etat, pe = "", liste = this.regles(e, etat)): Style | null {
    const miennes = liste.filter((r) => r.s.pe === pe);
    if (pe && !miennes.length) return null;
    let duParent = this.calcules.get(parent);
    if (!duParent) this.calcules.set(parent, (duParent = new Map()));
    let siens = duParent.get(e);
    if (!siens) duParent.set(e, (siens = new Map()));
    const cle = `${pe}|${miennes.map((r) => r.ordre).join(",")}`;
    let s = siens.get(cle);
    if (!s) siens.set(cle, (s = this.calculer(e, parent, pe, miennes)));
    return s;
  }
  private calculer(e: El, parent: Style, pe: string, miennes: Regle[]): Style {
    const gagne = new Map<string, { val: string; cle: number[] }>();
    const plusFort = (a: number[], b: number[]) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i]; return true; };
    const mettre = (d: Decl, cle: number[]) => { const g = gagne.get(d.prop); if (!g || plusFort(cle, g.cle)) gagne.set(d.prop, { val: d.val, cle }); };
    for (const r of miennes) for (const d of r.decls) mettre(d, [d.imp ? 1 : 0, 0, d.imp ? -r.couche : r.couche, ...r.s.poids, r.ordre]);
    if (!pe && e.attrs.style) for (const x of couper(e.attrs.style, ";")) {
      const k = x.indexOf(":"), prop = x.slice(0, k).trim(), imp = /!important/.test(x), val = x.slice(k + 1).replace(/!important/, "").trim();
      for (const d of prop === "background" ? [{ prop: "background-color", val: `@fond ${val}` }, { prop: "background-image", val: `@fond ${val}` }] : [{ prop, val }]) mettre({ ...d, imp }, [imp ? 1 : 0, 1, 0, 0, 0, 0, 0]);
    }
    // Variables : celles d'ici, lues avec celles du parent.
    const vars: Vars = Object.create(parent.vars);
    const brutes = new Map([...gagne].filter(([p]) => p.startsWith("--")).map(([p, g]) => [p, g.val]));
    const enCours = new Set<string>();
    const lire = (n: string): string | null => {
      if (brutes.has(n)) {
        if (enCours.has(n)) return null;
        enCours.add(n);
        const v = brutes.get(n)!;
        const r = v === "initial" ? null : v === "inherit" ? (parent.vars[n] ?? null) : substituer(v, lire);
        enCours.delete(n);
        vars[n] = r;
        brutes.delete(n);
        return r;
      }
      if (Object.hasOwn(vars, n)) return vars[n];
      const i = this.feuille.inscrites.get(n);
      if (i && !i.herite) return i.initiale;
      return vars[n] ?? i?.initiale ?? null;
    };
    for (const n of [...brutes.keys()]) lire(n);
    const val = (p: string): string | null => { const g = gagne.get(p); return g ? substituer(g.val, lire) : null; };
    const champ = ["input", "select", "textarea", "button"].includes(e.tag) && !pe;
    const cs = val("color-scheme");
    const sombre = cs === null || cs === "inherit" ? parent.sombre : /\bdark\b/.test(cs) && !/\blight\b/.test(cs);
    const ua: Couleur = sombre ? [255, 255, 255, 1] : [0, 0, 0, 1];
    const cv = val("color");
    const herite = cv === null || ["inherit", "unset", "currentcolor", "currentColor"].includes(cv);
    // Une variable absente rend la declaration nulle : la couleur est alors celle du parent.
    if (!gagne.has("color") && !pe && (champ || (e.tag === "a" && e.attrs.href !== undefined))) throw new Error(`couleur laissee au navigateur : ${e.tag}.${e.attrs.class ?? ""}`);
    const couleur = herite ? (e.tag === "html" ? ua : parent.couleur) : lireCouleur(cv!, parent.couleur);
    const tf = val("-webkit-text-fill-color");
    const remplissage = tf === null ? (gagne.has("color") || champ || parent.remplissage === parent.couleur ? couleur : parent.remplissage) : lireCouleur(tf, couleur);
    const fondDe = (v: string | null): { c: string; i: string } => {
      if (v === null) return { c: "transparent", i: "none" };
      if (!v.startsWith("@fond")) return { c: v, i: v };
      const t = couper(v.slice(5), ",").flatMap((x) => couper(x, " "));
      return { c: t.find(estCouleur) ?? "transparent", i: t.filter((x) => /^(url|[\w-]*gradient)\(/.test(x)).join(", ") || "none" };
    };
    const fc = fondDe(val("background-color")).c;
    const fond = ["inherit"].includes(fc) ? parent.fond : ["initial", "unset", "none", "revert"].includes(fc) ? NOMS.transparent : lireCouleur(fc, couleur);
    let images: Couleur[] | null = [];
    const im = fondDe(val("background-image")).i;
    if (!["none", "initial", "unset"].includes(im)) for (const x of couper(im, ",")) {
      if (x === "none") continue;
      const g = x.match(/^(?:repeating-)?(?:linear|radial|conic)-gradient\(([\s\S]*)\)$/);
      if (g) { for (const y of couper(g[1], ",")) { const c = couper(y, " ").find(estCouleur); if (c) images?.push(lireCouleur(c, couleur)); } }
      // Grain du fond : bruit creme, transparent a 45 pour cent au moins.
      else if (GRAIN.test(x)) images?.push([240, 230, 204, 0.55], NOMS.transparent);
      // Petit dessin (fleche d'une liste, coche) : jamais sous le texte.
      else if (!/^url\("?data:image\/svg/.test(x)) images = null;
    }
    const ts = val("font-size");
    const police = ts?.startsWith("@police") ? (couper(ts.slice(8), " ").map((x) => x.split("/")[0]).find((x) => /^([\d.]|clamp|calc|min|max)/.test(x) && /[a-z(%]/.test(x)) ?? "inherit") : ts;
    const contenu = val("content") ?? "";
    const clip = `${val("clip-path") ?? ""}${val("clip") ?? ""}`;
    const op = val("opacity");
    const mode = val("mix-blend-mode");
    if (mode && mode !== "normal") throw new Error(`melange de couleurs non gere : ${mode} (${e.attrs.class})`);
    const fl = val("filter");
    return {
      vars, couleur, remplissage, fond, images,
      opacite: op === null ? 1 : nombre(op, 1), filtres: fl === null || fl === "none" ? [] : filtre(fl), affiche: val("display") !== "none",
      taille: police === null || police === "inherit" ? parent.taille : longueur(police, parent.taille, this.ecran), sombre, position: val("position") ?? "static",
      invisible: parent.invisible || /inset\(50%\)|rect\(0/.test(clip), contenu, fill: val("fill") ?? "", regles: miennes.map((r) => r.ordre).join(","),
      recouvre: val("position") === "absolute" && /^(0|0px|calc\(.*\* 0\))$/.test(val("inset") ?? ""),
    };
  }
  /** Styles de la page jusqu'a l'element, du plus haut au plus bas. */
  chaine(e: El, etat: Etat): { e: El; s: Style; regles: Regle[] }[] {
    const haut: El[] = [];
    for (let x: El | null = e; x && x.tag !== "#page"; x = x.parent) haut.unshift(x);
    let p = PAGE;
    return haut.map((x) => { const regles = this.regles(x, etat); p = this.style(x, p, etat, "", regles)!; return { e: x, s: p, regles }; });
  }
}

/** Couleurs vues a l'ecran : fond sous le texte et texte, pour chaque fond possible. */
export function peindre(chaine: Style[], depart: Couleur[], texte: Couleur): { fond: Couleur; texte: Couleur }[] {
  const couche = (i: number, dessous: Couleur, fl: ((c: Couleur) => Couleur)[]): { fond: Couleur; texte: Couleur }[] => {
    if (i === chaine.length) return [{ fond: dessous, texte: poser(fl.reduceRight((c, f) => f(c), texte), dessous) }];
    const s = chaine[i], filtres = [...fl, ...s.filtres], voir = (c: Couleur) => filtres.reduceRight((x, f) => f(x), c);
    if (s.images === null) throw new Error("image de fond inconnue sous un texte");
    const base = poser(voir(s.fond), dessous);
    const fonds = s.images.length ? s.images.map((c) => poser(voir(c), base)) : [base];
    return fonds.flatMap((b) => couche(i + 1, b, filtres)).map((r) => (s.opacite === 1 ? r : { fond: melange(r.fond, dessous, s.opacite), texte: melange(r.texte, dessous, s.opacite) }));
  };
  return depart.flatMap((d) => couche(0, d, []));
}
const melange = (a: Couleur, b: Couleur, o: number): Couleur => [0, 1, 2].map((i) => a[i] * o + b[i] * (1 - o)).concat(1) as Couleur;
