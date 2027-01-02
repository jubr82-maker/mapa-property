// Petit moteur de rendu pour les controles (audit du 28 dec. 2026, lot 8).
// Il execute un composant client pour de vrai (etats, memoires, effets,
// contextes) sans navigateur ni dependance en plus : un controle peut taper
// dans un champ, cliquer sur un bouton, puis relire ce qui est affiche.
// Limites voulues : pas de DOM (une reference recoit un objet neutre), pas de
// mise en page, pas de Suspense en attente.
import * as React from "react";
import { NextIntlClientProvider } from "next-intl";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// next/link lit « self » au chargement, comme dans un navigateur.
(globalThis as { self?: unknown }).self ??= globalThis;

type Props =Record<string, unknown> & { children?: unknown };
export type Noeud = { type: string; props: Props; enfants: (Noeud | string)[]; parent: Noeud | null };
type Case = { valeur?: unknown; deps?: readonly unknown[]; nettoyer?: (() => void) | void; file?: (a: unknown) => void };
type Fiche = { type: unknown; cases: Case[] };

const internes = (React as unknown as { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: { H: unknown } })
  .__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
const symbole = (x: unknown): string => {
  const s = (x as { $$typeof?: symbol } | null)?.$$typeof;
  return typeof s === "symbol" ? (s.description ?? "") : "";
};
const memesDeps = (a?: readonly unknown[], b?: readonly unknown[]) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

export class MiniRendu {
  racine: Noeud = { type: "racine", props: {}, enfants: [], parent: null };
  private fiches = new Map<string, Fiche>();
  private vues = new Set<string>();
  private contextes = new Map<unknown, unknown[]>();
  private effets: (() => void)[] = [];
  private sale = true;
  private element: unknown;

  constructor(element: unknown) {
    this.element = element;
    this.stabiliser();
  }

  /** Change l'element rendu (nouvelles proprietes), comme un parent qui se redessine. */
  changer(element: unknown): void {
    this.element = element;
    this.sale = true;
    this.stabiliser();
  }

  /** Redessine tant qu'un etat change ; au-dela de 50 tours, boucle sans fin. */
  stabiliser(): void {
    for (let i = 0; this.sale; i++) {
      if (i > 50) throw new Error("mini-rendu : boucle de rendu sans fin");
      this.sale = false;
      this.vues.clear();
      this.effets = [];
      this.racine = { type: "racine", props: {}, enfants: [], parent: null };
      this.poser(this.element, "0", this.racine);
      for (const [cle, f] of [...this.fiches]) {
        if (this.vues.has(cle)) continue;
        for (const c of f.cases) c.nettoyer?.();
        this.fiches.delete(cle);
      }
      for (const e of this.effets) e();
    }
  }

  /** Laisse finir les promesses en cours, puis redessine. */
  async attendre(tours = 20): Promise<void> {
    for (let i = 0; i < tours; i++) {
      await new Promise((r) => setTimeout(r, 0));
      this.stabiliser();
    }
  }

  demonter(): void {
    for (const f of this.fiches.values()) for (const c of f.cases) c.nettoyer?.();
    this.fiches.clear();
  }

  tous(filtre: (n: Noeud) => boolean): Noeud[] {
    const out: Noeud[] = [];
    const voir = (n: Noeud) => {
      if (filtre(n)) out.push(n);
      for (const e of n.enfants) if (typeof e !== "string") voir(e);
    };
    voir(this.racine);
    return out;
  }
  un(filtre: (n: Noeud) => boolean, nom = "element"): Noeud {
    const l = this.tous(filtre);
    if (!l.length) throw new Error(`mini-rendu : ${nom} introuvable`);
    return l[0];
  }
  champ(name: string): Noeud {
    return this.un((n) => n.props.name === name, `champ ${name}`);
  }
  bouton(texte: string | RegExp): Noeud {
    return this.un((n) => n.type === "button" && (typeof texte === "string" ? texteDe(n).trim() === texte : texte.test(texteDe(n))), `bouton ${texte}`);
  }

  /** Appelle un gestionnaire (onClick, onChange...) puis redessine. */
  agir(n: Noeud, evenement: string, e: Record<string, unknown> = {}): unknown {
    const f = n.props[evenement];
    if (typeof f !== "function") throw new Error(`mini-rendu : pas de ${evenement} sur ${n.type}`);
    if (evenement === "onClick" && n.props.disabled) return undefined;
    const r = (f as (x: unknown) => unknown)({ preventDefault() {}, stopPropagation() {}, currentTarget: {}, target: {}, ...e });
    this.stabiliser();
    return r;
  }
  taper(n: Noeud, valeur: string): void {
    this.agir(n, "onChange", { target: { value: valeur }, currentTarget: { value: valeur } });
  }

  private crochets(cle: string, type: unknown) {
    let fiche = this.fiches.get(cle);
    if (!fiche || fiche.type !== type) {
      if (fiche) this.recrees.push(cle);
      for (const c of fiche?.cases ?? []) c.nettoyer?.();
      this.fiches.set(cle, (fiche = { type, cases: [] }));
    }
    const { cases } = fiche;
    this.vues.add(cle);
    let i = 0;
    const suivante = () => (cases[i++] ??= {});
    const etat = (reduire: (s: unknown, a: unknown) => unknown, initial: () => unknown) => {
      const c = suivante();
      if (!c.file) {
        c.valeur = initial();
        c.file = (a) => {
          const v = reduire(c.valeur, a);
          if (Object.is(v, c.valeur)) return;
          c.valeur = v;
          this.sale = true;
        };
      }
      return [c.valeur, c.file];
    };
    const memoire = (fabriquer: () => unknown, deps?: readonly unknown[]) => {
      const c = suivante();
      if (!memesDeps(c.deps, deps)) {
        c.valeur = fabriquer();
        c.deps = deps;
      }
      return c.valeur;
    };
    const effet = (f: () => void | (() => void), deps?: readonly unknown[]) => {
      const c = suivante();
      if (memesDeps(c.deps, deps)) return;
      c.deps = deps;
      this.effets.push(() => {
        c.nettoyer?.();
        c.nettoyer = f();
      });
    };
    const contexte = (ctx: unknown) => {
      const pile = this.contextes.get(ctx);
      return pile?.length ? pile[pile.length - 1] : (ctx as { _currentValue: unknown })._currentValue;
    };
    return {
      useState: (v: unknown) => etat((s, a) => (typeof a === "function" ? (a as (x: unknown) => unknown)(s) : a), () => (typeof v === "function" ? (v as () => unknown)() : v)),
      useReducer: (r: (s: unknown, a: unknown) => unknown, v: unknown, init?: (x: unknown) => unknown) => etat(r, () => (init ? init(v) : v)),
      useMemo: memoire,
      useCallback: (f: unknown, deps?: readonly unknown[]) => memoire(() => f, deps),
      useRef: (v: unknown) => memoire(() => ({ current: v }), []),
      useEffect: effet,
      useLayoutEffect: effet,
      useInsertionEffect: effet,
      useImperativeHandle: () => void suivante(),
      useDebugValue: () => undefined,
      useContext: contexte,
      use: (x: unknown) => {
        if (symbole(x) === "react.context") return contexte(x);
        // Promesse deja tenue, marquee comme React le fait (status, value).
        if ((x as { status?: string } | null)?.status === "fulfilled") return (x as { value: unknown }).value;
        throw new Error("mini-rendu : use(promesse) non gere");
      },
      useId: () => memoire(() => `id-${cle}-${i}`, []),
      useDeferredValue: (v: unknown) => v,
      useSyncExternalStore: (_s: unknown, lire: () => unknown) => lire(),
      useTransition: () => {
        const [enCours, poser] = etat((_s, a) => a, () => false) as [boolean, (v: boolean) => void];
        const demarrer = memoire(() => (f: () => unknown) => {
          poser(true);
          const fin = () => poser(false);
          const r = f();
          if (r instanceof Promise) r.then(fin, (e) => { fin(); this.erreurs.push(e); });
          else fin();
        }, []);
        return [enCours, demarrer];
      },
    };
  }
  /** Proprietes des elements cliques par le code (reference.current.click()). */
  clics: Props[] = [];
  /** Erreurs sorties d'une transition : a l'ecran, ce serait la page d'erreur. */
  erreurs: unknown[] = [];
  private vus = new Map<string, Props>();
  /** Proprietes recues par le dernier composant de ce nom. */
  proprietes(nom: string): Props | undefined {
    return this.vus.get(nom);
  }
  /** Composants refabriques a la meme place : a l'ecran, le champ perd le curseur. */
  recrees: string[] = [];

  private poser(x: unknown, cle: string, parent: Noeud): void {
    if (x === null || x === undefined || typeof x === "boolean") return;
    if (typeof x === "string" || typeof x === "number") return void parent.enfants.push(String(x));
    if (Array.isArray(x)) {
      return x.forEach((e, i) => this.poser(e, `${cle}/${(e as { key?: unknown } | null)?.key ?? i}`, parent));
    }
    const s = symbole(x);
    if (s === "react.portal") return this.poser((x as { children: unknown }).children, `${cle}/p`, parent);
    if (!s.includes("element")) return;
    const { type, props } = x as { type: unknown; props: Props };
    if (typeof type === "string") {
      const n: Noeud = { type, props, enfants: [], parent };
      parent.enfants.push(n);
      const ref = props.ref;
      const objet = { focus() {}, blur() {}, click: () => void this.clics.push(props), scrollIntoView() {}, showModal() {}, close() {}, querySelector: () => null, getAttribute: () => null, props };
      if (typeof ref === "function") this.effets.push(() => void ref(objet));
      else if (ref && typeof ref === "object") (ref as { current: unknown }).current = objet;
      return this.poser(props.children, `${cle}/${type}`, n);
    }
    if (typeof type === "symbol") return this.poser(props.children, `${cle}/f`, parent);
    const genre = symbole(type);
    if (genre === "react.context" || genre === "react.provider") {
      const ctx = genre === "react.provider" ? (type as { _context: unknown })._context : type;
      const pile = this.contextes.get(ctx) ?? [];
      this.contextes.set(ctx, pile);
      pile.push(props.value);
      try {
        this.poser(props.children, `${cle}/c`, parent);
      } finally {
        pile.pop();
      }
      return;
    }
    let f = type as { type?: unknown; render?: unknown };
    if (genre === "react.memo") return this.poser({ ...(x as object), type: f.type }, cle, parent);
    if (genre === "react.forward_ref") f = f.render as typeof f;
    if (typeof f !== "function") throw new Error(`mini-rendu : composant non gere (${genre || typeof f})`);
    // Editeur de texte (tiptap) : il exige un vrai navigateur. Remplace par une zone de texte.
    if (["RichTextEditor", "BlogBodyEditor"].includes((f as { name?: string }).name ?? "")) {
      const { value, onChange } = props as { value?: string; onChange?: (v: string) => void };
      return this.poser(React.createElement("textarea", { "data-editeur": "", value, onChange: (e: { target: { value: string } }) => onChange?.(e.target.value) }), cle, parent);
    }
    this.vus.set((f as { name?: string }).name ?? "", props);
    const ici = `${cle}/${(f as { name?: string }).name || "x"}`;
    const avant = internes.H;
    internes.H = this.crochets(ici, f);
    let rendu: unknown;
    try {
      const proto = (f as { prototype?: { isReactComponent?: unknown } }).prototype;
      if (proto?.isReactComponent) rendu = new (f as unknown as new (p: Props) => { render(): unknown })(props).render();
      else rendu = (f as unknown as (p: Props, r?: unknown) => unknown)(props, props.ref);
    } finally {
      internes.H = avant;
    }
    if (rendu instanceof Promise) throw new Error(`mini-rendu : ${ici} est un composant serveur`);
    this.poser(rendu, ici, parent);
  }
}

export function texteDe(n: Noeud | string): string {
  return typeof n === "string" ? n : n.enfants.map(texteDe).join("");
}
/** Vrai si l'element ou un de ses parents est cache (hidden). */
export function estCache(n: Noeud | null): boolean {
  for (let x = n; x; x = x.parent) if (x.props.hidden) return true;
  return false;
}

const messages = (langue: string) => JSON.parse(readFileSync(join(import.meta.dirname, `../../messages/${langue}.json`), "utf8")) as Record<string, unknown>;
const lus: Record<string, Record<string, unknown>> = {};
/** Rend un composant avec les vrais textes (francais par defaut) ; une cle absente fait echouer. */
export function rendre(composant: unknown, props: Props = {}, langue: "fr" | "en" | "de" = "fr"): MiniRendu {
  return new MiniRendu(
    React.createElement(
      NextIntlClientProvider as unknown as React.FunctionComponent<Record<string, unknown>>,
      { locale: langue, messages: (lus[langue] ??= messages(langue)), timeZone: "Europe/Luxembourg", onError: (e: Error) => { throw e; } },
      React.createElement(composant as React.FunctionComponent<Props>, props),
    ),
  );
}
