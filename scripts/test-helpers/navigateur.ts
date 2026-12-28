// Champs libres d'un formulaire, comme dans un navigateur (audit du 28 dec.
// 2026, reprise 3). mini-rendu.ts execute le composant ; ce fichier tient ce
// que le navigateur garde lui-meme : la valeur d'un champ sans `value`.
// Regles de React 19 reproduites (react-dom-client.development.js) :
//   - une nouvelle valeur de depart suit un champ de texte, jamais un menu ;
//   - apres <form action={...}>, meme refusee, le formulaire est remis a zero :
//     un menu revient a la valeur de l'OUVERTURE de la page ;
//   - apres onSubmit, rien n'est remis a zero.
import * as React from "react";
import { rendre, type MiniRendu, type Noeud } from "./mini-rendu";

type Valeur = string | boolean | Blob;
type Champ = { genre: string; depart: Valeur; valeur: Valeur; touche: boolean };

// Le vrai navigateur accepte un formulaire dans new FormData(...), Node non.
const Origine = globalThis.FormData;
type Formulaire = { champs: () => [string, string | Blob][]; reset: () => void };
globalThis.FormData = class extends Origine {
  constructor(f?: unknown) {
    super();
    for (const [k, v] of (f as Formulaire | undefined)?.champs?.() ?? []) this.append(k, v as string);
  }
} as typeof FormData;

export class Ecran {
  private libres = new Map<string, Champ>();
  private props: Record<string, unknown>;
  readonly rendu: MiniRendu;
  /** Nombre de remises a zero du formulaire. */
  remises = 0;

  constructor(composant: unknown, props: Record<string, unknown>) {
    this.props = props;
    const Hote = () => React.createElement(composant as React.FunctionComponent<Record<string, unknown>>, this.props);
    this.rendu = rendre(Hote);
    this.suivre();
  }

  /** La page est relue : nouvelles proprietes, etats gardes. */
  rafraichir(props: Record<string, unknown>): void {
    this.props = props;
    this.rendu.changer((this.rendu as unknown as { element: unknown }).element);
    this.suivre();
  }

  private nommes(): Noeud[] {
    return this.rendu.tous((n) => ["input", "select", "textarea"].includes(n.type) && typeof n.props.name === "string");
  }
  private static controle(n: Noeud): boolean {
    return n.props.type === "hidden" || (["checkbox", "radio"].includes(String(n.props.type)) ? n.props.checked !== undefined : n.props.value !== undefined);
  }
  private suivre(): void {
    const presents = new Set<string>();
    for (const n of this.nommes()) {
      if (Ecran.controle(n)) continue;
      const nom = String(n.props.name);
      presents.add(nom);
      const depart = n.props.type === "checkbox" ? n.props.defaultChecked === true : String(n.props.defaultValue ?? "");
      const c = this.libres.get(nom);
      if (!c || c.genre !== n.type) this.libres.set(nom, { genre: n.type, depart, valeur: depart, touche: false });
      else if (n.type !== "select" && n.props.type !== "checkbox") {
        c.depart = depart;
        if (!c.touche) c.valeur = depart;
      }
    }
    for (const nom of [...this.libres.keys()]) if (!presents.has(nom)) this.libres.delete(nom);
  }

  /** Ce que le champ montre. */
  lire(nom: string): Valeur {
    const n = this.nommes().find((x) => x.props.name === nom);
    if (!n) throw new Error(`champ ${nom} absent`);
    if (!Ecran.controle(n)) return this.libres.get(nom)!.valeur;
    return n.props.type === "checkbox" ? n.props.checked === true : String(n.props.value ?? "");
  }
  saisir(nom: string, valeur: Valeur): void {
    const n = this.nommes().find((x) => x.props.name === nom);
    if (!n) throw new Error(`champ ${nom} absent`);
    if (n.props.disabled) throw new Error(`champ ${nom} grise`);
    if (Ecran.controle(n)) this.rendu.agir(n, "onChange", { target: { value: valeur, checked: valeur }, currentTarget: { value: valeur, checked: valeur } });
    else Object.assign(this.libres.get(nom)!, { valeur, touche: true });
    this.suivre();
  }

  private champs(): [string, string | Blob][] {
    const out: [string, string | Blob][] = [];
    for (const n of this.nommes()) {
      if (n.props.disabled) continue;
      const nom = String(n.props.name);
      if (n.props.type === "radio" && n.props.checked !== true) continue;
      const v = n.props.type === "radio" ? String(n.props.value) : this.lire(nom);
      if (typeof v === "boolean") {
        if (v) out.push([nom, "on"]);
      } else out.push([nom, v]);
    }
    return out;
  }
  private remettreAZero(): void {
    this.remises++;
    for (const c of this.libres.values()) Object.assign(c, { valeur: c.depart, touche: false });
  }

  /** Clic sur le bouton d'envoi, puis attente de la fin de l'action. */
  async envoyer(): Promise<void> {
    const form = this.rendu.un((n) => n.type === "form", "formulaire");
    const f: Formulaire = { champs: () => this.champs(), reset: () => this.remettreAZero() };
    if (typeof form.props.action === "function") {
      (form.props.action as (d: FormData) => void)(new FormData(f as never));
      await this.rendu.attendre();
      this.remettreAZero();
    } else {
      let retenu = false;
      const e = { preventDefault: () => void (retenu = true), currentTarget: f, target: f };
      (form.props.onSubmit as (x: unknown) => void)(e);
      if (!retenu) throw new Error("envoi non retenu : la page serait rechargee");
      await this.rendu.attendre();
    }
    this.suivre();
  }
}
