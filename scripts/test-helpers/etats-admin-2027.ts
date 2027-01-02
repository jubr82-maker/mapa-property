// Ecrans de l'admin 2027 qui n'existent qu'apres un geste (2 janv. 2027) :
// recherche avec des resultats, « Tout piloter », menu en cours de rangement,
// messages d'un formulaire, cartes qui defilent, choix refuse... Les vrais
// composants et les vraies actions, fausse base, donnees inventees. Rendus avec
// mini-rendu pour le controle du contraste (fake-next.ts deja charge).
import { createElement, type ReactNode } from "react";
import { as } from "./fake-next";
import { installFakeSupabase } from "./fake-supabase";
import type { El } from "./cascade";
import { rendre, type MiniRendu, type Noeud } from "./mini-rendu";

export type EtatRendu = { nom: string; enfants: (El | string)[]; /** Pose sur la coque, pas dans la page. */ seule?: boolean; /** Page complete, coque comprise. */ entiere?: boolean };

const memoire = new Map<string, string>();
const fenetre = globalThis as unknown as { window?: unknown; document?: unknown };
/** Ce que les composants demandent au navigateur, sans rien afficher. */
function poserNavigateur() {
  const ecoute = { addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true };
  fenetre.window ??= Object.assign(Object.create(globalThis), ecoute, {
    localStorage: { getItem: (k: string) => memoire.get(k) ?? null, setItem: (k: string, v: string) => void memoire.set(k, v), removeItem: (k: string) => void memoire.delete(k) },
    location: new URL("http://localhost/admin"), matchMedia: () => ({ matches: false, ...ecoute }), getSelection: () => null,
  });
  const g = globalThis as unknown as Record<string, unknown>;
  for (const k of ["MutationObserver", "ResizeObserver", "IntersectionObserver"]) g[k] ??= class { observe() {} unobserve() {} disconnect() {} };
  for (const k of ["Element", "HTMLElement", "Node", "SVGElement"]) g[k] ??= class {};
  fenetre.document ??= { head: {}, ...ecoute, title: "", hidden: true, visibilityState: "hidden", createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), documentElement: { style: {} }, body: {}, activeElement: null, querySelector: () => null, querySelectorAll: () => [] };
}

const NOMS: Record<string, string> = { className: "class", htmlFor: "for", tabIndex: "tabindex", readOnly: "readonly", defaultChecked: "checked", popoverTarget: "popovertarget" };
const MUETS = /^(children|key|ref|value|defaultValue|dangerouslySetInnerHTML|suppressHydrationWarning)$/;
/** Un noeud de mini-rendu, avec les attributs que React ecrit dans la page. */
function versEl(n: Noeud | string, choix?: string): El | string {
  if (typeof n === "string") return n;
  // Une fenetre rendue est une fenetre ouverte (Fenetre27 : showModal).
  const attrs: Record<string, string> = n.type === "dialog" ? { open: "" } : {};
  for (const [k, v] of Object.entries(n.props)) {
    if (MUETS.test(k) || v === undefined || v === null || typeof v === "function") continue;
    const nom = (NOMS[k] ?? k).toLowerCase();
    if (k === "style") attrs.style = Object.entries(v as object).filter(([, x]) => x !== undefined).map(([p, x]) => `${p.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${x}`).join("; ");
    else if (/^(aria|data)-/.test(nom)) attrs[nom] = String(v);
    else if (v === true) attrs[nom] = "";
    else if (v !== false && typeof v !== "object") attrs[nom] = String(v);
  }
  if (n.type === "option" && String(n.props.value) === choix) attrs.selected = "";
  const c = n.type === "select" ? String(n.props.value ?? n.props.defaultValue ?? "") : choix;
  const e: El = { tag: n.type, attrs, parent: null, enfants: [] };
  e.enfants = n.enfants.map((x) => { const y = versEl(x, c); if (typeof y !== "string") y.parent = e; return y; });
  return e;
}
const photo = (r: MiniRendu) => r.racine.enfants.map((x) => versEl(x));
const classe = (c: string) => (n: Noeud) => String(n.props.className ?? "").split(" ").includes(c);
const exiger = (r: MiniRendu, c: string) => r.un(classe(c), c);

export async function etatsDuNavigateur(): Promise<EtatRendu[]> {
  poserNavigateur();
  const { LectureImpossible } = await import("../../components/admin/LectureImpossible");
  const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const db = installFakeSupabase({
    crm_contacts: [{ id: ID(500), reference: "C-2027-0001", nom: "Exemple 1", prenom: "Client", type_contact: "personne", fusionne_dans: null }],
    properties: [{ id: ID(700), reference: "B-2027-001", title_fr: "Maison Exemple", city: "Mamer", status: "published", is_published: true }],
    crm_affaires: [{ id: ID(600), reference: "A-2027-0001", statut: "en_cours", properties: { reference: "B-2027-001", title_fr: "Maison Exemple", city: "Mamer" } }],
  });
  db.rpc.security_journal_add = () => null;
  as("admin");
  const { AdminNavProvider } = await import("../../components/admin/AdminNavProvider");
  const { CoqueA27 } = await import("../../components/admin/a27/CoqueA27");
  const { FormulaireRdv } = await import("../../components/admin/a27/FormulaireRdv");
  const { LigneRdv } = await import("../../components/admin/a27/Agenda");
  const { PaquetCartes } = await import("../../components/admin/a27/PaquetCartes");
  const { Contacts } = await import("../../components/admin/a27/Contacts");
  const { AvisPrixProprietaire } = await import("../../components/admin/a27/LienProprietaire");
  const { BandeauEssai } = await import("../../components/admin/a27/BasculerA27");
  const { DateField } = await import("../../components/ui/DateField");
  const Erreur = (await import("../../app/admin/error")).default;
  const { ErreurPage } = await import("../../lib/admin/erreur-page");
  const { CLE_EPINGLES, CLE_RANGEMENT } = await import("../../components/admin/a27/stockage");
  const { ACTIONS, deplacerEntree, lireRangement } = await import("../../lib/admin2027/menu");
  void ACTIONS;
  const sortie: EtatRendu[] = [];
  const garder = (nom: string, r: MiniRendu, o: Omit<EtatRendu, "nom" | "enfants"> = {}) => void sortie.push({ nom, enfants: photo(r), ...o });
  const page = (c: unknown, props: object) => () => createElement("div", { className: "a27-page", "data-a27-page": "" } as never, createElement("section", { className: "a27-bloc" }, createElement(c as never, props as never)));
  /** Recherche differee (250 ms au plus) puis reponse du serveur. */
  const patienter = async (r: MiniRendu) => { await new Promise((ok) => setTimeout(ok, 450)); await r.attendre(); };

  /* ---- Coque : recherche, Tout piloter, rangement, choix refuse ---- */
  memoire.set(CLE_EPINGLES, JSON.stringify([{ href: "/admin/contacts/C-2027-0001", reference: "C-2027-0001" }]));
  let rangement = lireRangement(null);
  // Un groupe vide : toutes ses entrees passent dans un autre.
  const vide = (Object.keys(rangement) as (keyof typeof rangement)[]).find((g) => rangement[g].length && g !== "bas")!;
  const ailleurs = (Object.keys(rangement) as (keyof typeof rangement)[]).find((g) => g !== vide && g !== "bas")!;
  for (const id of [...rangement[vide]]) rangement = deplacerEntree(rangement, id, rangement[ailleurs][0]);
  memoire.set(CLE_RANGEMENT, JSON.stringify(rangement));
  const coque = (enfants: ReactNode = null) => rendre(() => createElement(
    "html", null, createElement("body", { "data-admin": "" } as never, createElement(AdminNavProvider, {
      initialDisposition: null, disponible: true, initialCounts: { leads: 3, properties: 2, mandats: 4 }, initialSecurite: { etat: "alerte", alertes: 2 } as never, compte: "Compte Exemple", masquees: [],
      children: createElement(CoqueA27, { theme: "sapin", repliee: false, children: enfants }),
    })),
  ));
  {
    const r = coque();
    r.agir(r.un((n) => classe("a27-range")(n) && n.type === "button", "ranger"), "onClick");
    garder("Menu en cours de rangement", r, { entiere: true });
    r.demonter();
  }
  {
    const r = coque();
    r.agir(exiger(r, "a27-ouvre-tout"), "onClick");
    exiger(r, "a27-tout");
    garder("Tout piloter", r, { entiere: true });
    r.demonter();
  }
  {
    const r = coque();
    r.agir(exiger(r, "a27-chercher"), "onClick");
    garder("Recherche ouverte", r, { entiere: true });
    r.taper(exiger(r, "a27-champ"), "exemple");
    await patienter(r);
    exiger(r, "a27-resultat");
    garder("Recherche avec des résultats", r, { entiere: true });
    r.taper(exiger(r, "a27-champ"), "zzzz");
    await patienter(r);
    garder("Recherche sans résultat", r, { entiere: true });
    r.demonter();
  }
  {
    // Session perdue : le serveur refuse le choix, le message le dit.
    const r = coque();
    as("anonymous");
    r.agir(r.un((n) => classe("a27-repli")(n) && n.type === "button", "replier"), "onClick");
    await r.attendre();
    as("admin");
    r.un((n) => n.type === "p" && classe("a27-refus")(n.parent!), "choix refuse");
    garder("Choix refusé", r, { entiere: true });
    r.demonter();
  }

  /* ---- Agenda : liens trouves, lien relie, refus, note ---- */
  const depart = { id: ID(1), type: "compromis", etat: "prevu", jour: "2027-01-05", heure: "10:30", duree: 60, lieu: "Rue Exemple 1", note: "Note Exemple", liens: [] };
  {
    const r = rendre(page(FormulaireRdv, { depart, vue: "jour" }));
    const lien = () => r.un((n) => n.type === "input" && n.props.maxLength === 80, "recherche de lien");
    r.taper(lien(), "exemple");
    garder("Rendez-vous, recherche en cours", r);
    await patienter(r);
    garder("Rendez-vous, liens trouvés", r);
    r.agir(r.un((n) => n.type === "button" && classe("a27-choix")(n.parent!.parent!), "lien trouve"), "onClick");
    as("anonymous");
    const envoi = globalThis.FormData;
    globalThis.FormData = class { get() { return ""; } } as never;
    r.agir(r.un((n) => n.type === "form"), "onSubmit");
    globalThis.FormData = envoi;
    await r.attendre();
    as("admin");
    r.un((n) => n.type === "strong", "message d'erreur");
    garder("Rendez-vous refusé, lien relié", r);
    r.demonter();
  }
  const rdv = { id: ID(1), type: "visite_acquereur", etat: "prevu", debut: "2027-01-05T09:30:00Z", fin: "2027-01-05T10:30:00Z", lieu: "Rue Exemple 1", note: "Note Exemple", liens: [] };
  garder("Rendez-vous avec une note", rendre(page(LigneRdv, { r: rdv, vue: "jour", avecDate: true })));
  {
    const r = rendre(page(DateField, { id: "x", defaultValue: "2027-02-30", ariaLabel: "Date", inputClassName: "a27-saisie", min: "2027-06-01" }));
    r.taper(r.un((n) => n.type === "input" && n.props.maxLength === 4, "annee"), "2027");
    r.taper(r.tous((n) => n.type === "input" && n.props.maxLength === 2)[0], "3");
    r.agir(r.tous((n) => n.type === "input" && n.props.maxLength === 2)[0], "onBlur");
    r.un((n) => n.props.role === "alert", "message de la date");
    garder("Date impossible", r);
    r.demonter();
    const d = rendre(page(DateField, { id: "x", disabled: true, ariaLabel: "Date", inputClassName: "a27-saisie" }));
    garder("Date désactivée", d);
  }

  /* ---- Briefing : carte precedente, remise a demain, erreur ---- */
  {
    const face = (nom: string) => ({ nom, href: "/admin", ouvrir: "Ouvrir", hrefModifier: "/admin", contenu: createElement("p", { className: "a27-pourquoi" }, "Texte exemple") });
    const cartes = [1, 2, 3].map((n) => ({ cle: `c${n}`, titre: `Carte ${n}`, faces: [face("Courte"), face("Longue")], hrefFiche: "/admin", telephone: "+352 000 000 001" }));
    const r = rendre(page(PaquetCartes, { cartes, essai: true, entete: createElement("h2", { className: "a27-h2" }, "Décisions"), vide: "Rien" }));
    r.agir(r.tous(classe("a27-fleche"))[0], "onClick");
    exiger(r, "a27-entre-gauche");
    garder("Carte précédente", r);
    r.agir(r.tous((n) => n.type === "button" && classe("a27-btn-doux")(n)).at(-1)!, "onClick");
    await r.attendre();
    garder("Carte remise à demain", r);
    r.demonter();
  }

  /* ---- Contacts : apercu ouvert sous la ligne ---- */
  {
    const contact = {
      reference: "C-2027-0001", nom: "Client Exemple 1", langue: "fr", etiquettes: ["achat"], deduit: true, types: ["maison"], communes: ["Mamer"], chambres: 3, budgetMin: null, budgetMax: 900000, vend: { types: [], commune: null, prix: null },
      etape: "nouveau", demande: null, compatibles: 1, prochaine: { texte: "Rappeler", le: "2027-01-01T09:00:00Z", retard: true }, derniere: null, rdv: [{ le: "2027-01-05T09:30:00Z", type: "appel" }], telephone: "+352 000 000 001", email: "exemple1@domaine-test.lu",
    };
    const filtres = { q: "", projet: null, commune: null, etape: null, tri: "recent" };
    const r = rendre(Contacts, { contacts: [contact, { ...contact, reference: "C-2027-0002", etiquettes: [] }], total: 300, nombres: { tous: 2, achat: 1, location: 0, vente: 0, bailleur: 0 }, communes: ["Mamer"], filtres, n: 100, doublons: 1 } as never);
    r.agir(r.un((n) => n.type === "button" && n.props["aria-expanded"] === false, "apercu"), "onClick");
    exiger(r, "a27-apercu-ligne");
    garder("Contact, aperçu ouvert", r);
    r.demonter();
  }

  /* ---- Messages : avis refuse, erreurs de page, bandeau d'essai ---- */
  garder("Avis sur le prix", rendre(page(AvisPrixProprietaire, { bien: ID(700), avis: { fr: "Avis exemple.", en: "", de: "" } })));
  for (const e of [new ErreurPage("base", "x"), new TypeError("Failed to fetch"), Object.assign(new Error("x"), { digest: "2338812345" })]) garder("Écran d'erreur", rendre(Erreur, { error: e, reset() {}, retry() {} } as never));
  garder("Lecture impossible dans une page", rendre(LectureImpossible, {}));
  const ancien = rendre(() => createElement("html", null, createElement("body", { "data-admin": "" } as never, createElement("div", { "data-admin-shell": "", "data-fond": "gris" } as never, createElement(BandeauEssai)))));
  garder("Bandeau d'essai de l'ancien admin", ancien, { entiere: true });
  return sortie;
}
