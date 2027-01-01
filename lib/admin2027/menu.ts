// Barre laterale du nouvel admin (janv. 2027). Module pur : entrees, adresses,
// pastilles, rangement choisi sur l'appareil, fiches epinglees.
//
// Chaque entree mene a une page qui existe deja. Toute page de l'ancien menu
// qui n'est pas ici se retrouve dans « Le reste » (pagesDuReste) : rien ne
// devient introuvable. L'ancien menu (components/admin/admin-menu.ts) et son
// rangement ne sont pas modifies.
import { MENU_TOUTES, PAGE_PAR_ID, pageCourante, type MenuPage } from "@/components/admin/admin-menu";
import { adresseRubrique, LIENS_FIXES, RUBRIQUES } from "@/components/admin/admin-rubriques";

export const GROUPES = ["maintenant", "aujourdhui", "affaires", "image", "bas"] as const;
export type GroupeA27 = (typeof GROUPES)[number];

export type EntreeA27 = {
  id: string;
  /** Page de l'ancien menu qui donne l'icone (et l'entree active). */
  page: string;
  href: string;
  /** Cles de lib/admin/pending-counts.ts. Aucune cle : aucune pastille. */
  pastilles: readonly string[];
};

const e = (id: string, page: string, pastilles: readonly string[] = [], href = PAGE_PAR_ID.get(page)!.href): EntreeA27 => ({ id, page, href, pastilles });

/** L'agenda des rendez-vous (SQL 94). */
export const ADRESSE_AGENDA = "/admin/agenda";
/** L'accueil d'avant (taches et echeances) : dans « Le reste » et dans la recherche. */
export const ADRESSE_JOURNEE = "/admin?vue=journee";
const PAGE_JOURNEE = "auj.journee";
/** La liste d'avant des biens (publier, archiver, supprimer) : dans « Le reste » et dans la recherche. */
export const ADRESSE_GESTION_BIENS = "/admin/properties?vue=gestion";
const NOM_GESTION_BIENS = "Publier ou archiver un bien";
/** La liste d'avant des contacts (vues, accords, export, e-mail a une liste) : dans « Le reste » et dans la recherche. */
export const ADRESSE_LISTE_CONTACTS = "/admin/contacts?liste=complete";
const NOM_LISTE_CONTACTS = "Vues, export et e-mail à une liste";
const LIENS_RESTE: Readonly<Record<string, { href: string; nom: string }>> = {
  "rub.biens": { href: ADRESSE_GESTION_BIENS, nom: NOM_GESTION_BIENS },
  "rub.clients": { href: ADRESSE_LISTE_CONTACTS, nom: NOM_LISTE_CONTACTS },
};

export const ENTREES: readonly EntreeA27[] = [
  e("briefing", "auj.journee"),
  e("conformite", "conf.espace", ["kyc_files", "internal_alerts"]),
  e("messages", "clients.leads", ["leads"]),
  e("agenda", "auj.journee", [], ADRESSE_AGENDA),
  e("biens", "biens.liste", ["properties"]),
  e("clients", "clients.contacts", ["contacts"]),
  e("estimations", "clients.estimations", ["estimations"]),
  e("ventes", "clients.affaires", ["affaires"]),
  e("offmarket", "biens.offmarket", ["offmarket"]),
  e("reseaux", "comm.reseaux"),
  e("site", "comm.contenu", [], adresseRubrique("site-web")),
  e("statistiques", "pilot.trafic"),
  e("reglages", "compte.parametres"),
];
export const ENTREE_PAR_ID: ReadonlyMap<string, EntreeA27> = new Map(ENTREES.map((x) => [x.id, x]));

export type Rangement = Record<GroupeA27, string[]>;
const ORIGINE: Rangement = {
  maintenant: ["briefing", "conformite", "messages"],
  aujourdhui: ["agenda"],
  affaires: ["biens", "clients", "estimations", "ventes", "offmarket"],
  image: ["reseaux", "site"],
  bas: ["statistiques", "reglages"],
};
const copie = (r: Rangement): Rangement => Object.fromEntries(GROUPES.map((g) => [g, [...r[g]]])) as Rangement;
export const rangementOrigine = (): Rangement => copie(ORIGINE);

/**
 * Points qui pressent (pastille cuivre) : une personne attend une reponse, une
 * date est proche ou passee, une alerte interne est ouverte. Le reste est discret.
 */
export const PASTILLES_URGENTES: ReadonlySet<string> = new Set(["leads", "affaires", "contacts", "internal_alerts"]);

export type PastilleA27 = { nombre: number; urgent: boolean };
/** Somme des points en attente ; null quand il n'y en a aucun (aucune pastille). */
export function pastilleDe(cles: readonly string[], counts: Readonly<Record<string, number>>): PastilleA27 | null {
  const presentes = cles.filter((k) => (counts[k] ?? 0) > 0);
  const nombre = presentes.reduce((n, k) => n + counts[k], 0);
  return nombre > 0 ? { nombre, urgent: presentes.some((k) => PASTILLES_URGENTES.has(k)) } : null;
}

// ------------------------------------------------------------- rangement

/**
 * Rangement lu sur l'appareil. Entree inconnue ou en double : ignoree ; entree
 * absente (ajoutee plus tard) : remise a sa place. Aucune ne peut disparaitre.
 */
export function lireRangement(brut: string | null): Rangement {
  let lu: unknown = null;
  try {
    lu = brut ? JSON.parse(brut) : null;
  } catch {
    // Valeur abimee : ordre d'origine.
  }
  if (!lu || typeof lu !== "object" || Array.isArray(lu)) return rangementOrigine();
  const vues = new Set<string>();
  const r = Object.fromEntries(
    GROUPES.map((g) => {
      const l = (lu as Record<string, unknown>)[g];
      return [g, (Array.isArray(l) ? l : []).filter((id): id is string => typeof id === "string" && ENTREE_PAR_ID.has(id) && !vues.has(id) && !!vues.add(id))];
    }),
  ) as Rangement;
  for (const g of GROUPES) ORIGINE[g].forEach((id, i) => {
    if (!vues.has(id)) r[g].splice(Math.min(i, r[g].length), 0, id);
  });
  return r;
}

/** Cible d'un groupe vide : il n'a plus d'entree sur laquelle poser. */
export const cibleGroupe = (g: GroupeA27): string => `groupe:${g}`;
export const groupeDeCible = (cible: string): GroupeA27 | null => GROUPES.find((g) => cibleGroupe(g) === cible) ?? null;

/** Pose l'entree a la place d'une autre, dans le meme groupe ou dans le sien, ou dans un groupe vide. */
export function deplacerEntree(r: Rangement, id: string, cible: string): Rangement {
  const de = GROUPES.find((g) => r[g].includes(id));
  const vide = groupeDeCible(cible);
  const vers = vide ?? GROUPES.find((g) => r[g].includes(cible));
  if (!de || !vers || id === cible) return r;
  const n = copie(r);
  const index = vide ? n[vers].length : n[vers].indexOf(cible);
  n[de].splice(n[de].indexOf(id), 1);
  n[vers].splice(index, 0, id);
  return n;
}
export const estRangementOrigine = (r: Rangement): boolean => GROUPES.every((g) => r[g].join() === ORIGINE[g].join());

// --------------------------------------------------------------- le reste

export type GroupeReste = { id: string; nom: string; pages: MenuPage[]; liens: { href: string; nom: string }[] };

/** Toutes les pages de l'ancien menu sans entree ici, par rubrique ; rien n'est laisse de cote. */
export function pagesDuReste(masquees: readonly string[] = []): GroupeReste[] {
  const prises = new Set(ENTREES.map((x) => x.href));
  const reste = MENU_TOUTES.filter((p) => !prises.has(p.href) && !masquees.includes(p.id));
  return RUBRIQUES.map((r) => ({
    id: r.id,
    nom: r.nom,
    pages: [...r.pages, ...(r.fixes ?? [])].flatMap((id) => reste.find((p) => p.id === id) ?? []),
    liens: r.id === "rub.jour" ? [{ href: ADRESSE_JOURNEE, nom: "Ma journée" }, ...LIENS_FIXES.map((l) => ({ ...l }))] : LIENS_RESTE[r.id] ? [{ ...LIENS_RESTE[r.id] }] : [],
  })).filter((g) => g.pages.length + g.liens.length > 0);
}

/** Entree et page a montrer comme actives pour une adresse. */
export function actives(pathname: string, vueJournee: boolean): { entree: string | null; page: string | null } {
  if (pathname === "/admin") return vueJournee ? { entree: null, page: PAGE_JOURNEE } : { entree: "briefing", page: null };
  const exacte = ENTREES.find((x) => x.href === pathname);
  if (exacte) return { entree: exacte.id, page: null };
  const page = pageCourante(pathname);
  const entree = page ? ENTREES.find((x) => x.href === page.href) : undefined;
  return { entree: entree?.id ?? null, page: entree ? null : (page?.id ?? null) };
}

// --------------------------------------------------------------- epingles

export type Epingle = { href: string; reference: string };
export const EPINGLES_MAX = 12;
const HREF_EPINGLE = /^\/admin\/(?:properties|contacts)\/[A-Za-z0-9-]{1,80}$/;
/** Reference seulement : jamais un nom de client sur l'appareil. */
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9 ._/-]{0,39}$/;
export const epingleValide = (x: unknown): x is Epingle =>
  !!x && typeof x === "object" && typeof (x as Epingle).href === "string" && typeof (x as Epingle).reference === "string" && HREF_EPINGLE.test((x as Epingle).href) && REFERENCE.test((x as Epingle).reference);

export function lireEpingles(brut: string | null): Epingle[] {
  try {
    const l = brut ? (JSON.parse(brut) as unknown) : [];
    if (!Array.isArray(l)) return [];
    return l.filter(epingleValide).filter((x, i, t) => t.findIndex((y) => y.href === x.href) === i).slice(0, EPINGLES_MAX).map(({ href, reference }) => ({ href, reference }));
  } catch {
    return [];
  }
}
export function basculerEpingle(l: readonly Epingle[], x: Epingle): Epingle[] {
  if (l.some((y) => y.href === x.href)) return l.filter((y) => y.href !== x.href);
  return epingleValide(x) ? [...l, x].slice(-EPINGLES_MAX) : [...l];
}

// ------------------------------------------------------- actions courantes

/** Choix du theme, dans les reglages. */
export const ADRESSE_THEME = "/admin/settings#a27-reglages";

/** Actions de « Rechercher ou agir » : des liens vers des ecrans existants, rien ne part tout seul. */
export const ACTIONS: readonly { id: string; href: string }[] = [
  { id: "rendez_vous", href: "/admin/agenda?nouveau=1#agenda-formulaire" },
  { id: "bien", href: "/admin/properties/new" },
  { id: "estimation", href: "/admin/estimations/new" },
  { id: "contact", href: "/admin/contacts/nouveau" },
  { id: "affaire", href: "/admin/affaires/nouvelle" },
  { id: "offmarket", href: "/admin/offmarket/new" },
  { id: "recherche", href: "/admin/recherches/new" },
  { id: "semaine", href: "/admin/reseaux/semaine" },
  { id: "tarifs", href: "/admin/reglages-prix?partie=visite" },
  { id: "theme", href: ADRESSE_THEME },
];
