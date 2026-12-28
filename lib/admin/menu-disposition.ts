// Disposition personnalisee du menu de l'admin (27 dec. 2026). Module pur,
// partage par le serveur (validation a l'enregistrement, lecture) et le menu
// (mode « Personnaliser le menu »). Enregistree en JSON dans
// public.admin_menu_preferences.layout (SQL 69), une ligne par utilisateur.
//
// Regles :
//   - seuls les id connus sont acceptes (pages de components/admin/admin-menu.ts,
//     espaces d'origine, groupes crees « perso-... ») ; les pages du bloc
//     Compte et securite sont refusees : ce bloc n'est jamais rangeable ;
//   - chaque page apparait au plus une fois ; un nom fait 1 a 40 caracteres de
//     texte brut (ni < ni >, ni caractere de commande) ;
//   - une page absente de la disposition (page ajoutee plus tard, par exemple)
//     est remise a sa place d'origine : aucune page ne peut disparaitre ;
//   - un espace d'origine absent est remis a la fin ; renommer ou deplacer ne
//     change jamais l'adresse d'une page (l'adresse n'est pas enregistree).
//
// Deux formats (nuit du 28 dec. 2026) :
//   - v 1 : menu en six espaces (27 dec. 2026). Toujours lu et valide, pour
//     reprendre les preferences deja enregistrees ;
//   - v 2 : menu en dix rubriques (components/admin/admin-rubriques.ts),
//     seul format affiche et enregistre desormais.
// versRubriques() fait passer du premier au second sans rien perdre : noms
// choisis, groupes crees, pages deplacees et ordre choisi.
import { ESPACE_D_ORIGINE, MENU_COMPTE, MENU_ESPACES, MENU_PAGES, PAGE_PAR_ID, type MenuPage } from "@/components/admin/admin-menu";
import { RUBRIQUES, RUBRIQUES_DE_L_ESPACE } from "@/components/admin/admin-rubriques";

export type EspaceDispo = { id: string; nom?: string; pages: string[] };
export type Disposition = { v: 1 | 2; espaces: EspaceDispo[]; noms: Record<string, string> };

export const NOM_MAX = 40;
export const ESPACES_MAX = 30;
/** Groupe cree par l'administrateur. */
export const GROUPE_PERSO = /^perso-[a-z0-9]{4,16}$/;

/** Rangement d'origine de chaque format. */
const ORIGINES: Readonly<Record<1 | 2, readonly { id: string; pages: readonly string[] }[]>> = {
  1: MENU_ESPACES.map((e) => ({ id: e.id, pages: e.pages.map((p) => p.id) })),
  2: RUBRIQUES.map((r) => ({ id: r.id, pages: r.pages })),
};
const IDS_ORIGINE = { 1: new Set(ORIGINES[1].map((e) => e.id)), 2: new Set(ORIGINES[2].map((e) => e.id)) } as const;
const RUBRIQUE_D_ORIGINE: ReadonlyMap<string, string> = new Map(RUBRIQUES.flatMap((r) => r.pages.map((p) => [p, r.id] as const)));
const placeDOrigine = (v: 1 | 2, page: string) => (v === 1 ? ESPACE_D_ORIGINE : RUBRIQUE_D_ORIGINE).get(page);
const PAGES_RANGEABLES = new Set(MENU_PAGES.map((p) => p.id));
const PAGES_COMPTE = new Set(MENU_COMPTE.map((p) => p.id));

const estObjet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const clesPermises = (o: Record<string, unknown>, permises: readonly string[]) => Object.keys(o).every((k) => permises.includes(k));

/** Nom saisi, nettoye des espaces au bord ; null s'il n'est pas un texte brut de 1 a 40 caracteres. */
export function nettoyerNom(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().replace(/\s+/g, " ");
  const n = [...s].length;
  if (n < 1 || n > NOM_MAX) return null;
  // Texte brut : aucun signe de balise, aucun caractere de commande ou invisible de direction.
  if (/[<>]/.test(s) || /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/.test(s)) return null;
  return s;
}

export type Erreur = "format" | "id_inconnu" | "page_double" | "espace_double" | "nom_invalide" | "compte";
export type Validation = { ok: true; disposition: Disposition } | { ok: false; erreur: Erreur };

const origineDe = (v: 1 | 2): Disposition => ({ v, espaces: ORIGINES[v].map((e) => ({ id: e.id, pages: [...e.pages] })), noms: {} });

/** Ancien rangement d'origine, en six espaces (format v 1). */
export function dispositionOrigine(): Disposition {
  return origineDe(1);
}

/** Rangement d'origine en dix rubriques (format v 2), celui qui s'affiche. */
export function rubriquesOrigine(): Disposition {
  return origineDe(2);
}

/**
 * Disposition enregistree -> dix rubriques, sans rien perdre :
 *   - aucune preference, ou l'origine : les dix rubriques d'origine ;
 *   - noms de pages et groupes crees (« perso-... », avec leurs pages) gardes ;
 *   - page deplacee vers un autre espace : elle va dans la rubrique qui en est
 *     issue (la sienne si elle en vient, sinon la principale) ;
 *   - pages ou espaces remis dans un autre ordre : cet ordre est garde ;
 *   - espace renomme : son nom passe a sa rubrique principale.
 */
export function versRubriques(d: Disposition | null): Disposition {
  const n = origineDe(2);
  if (!d) return n;
  if (d.v === 2) return completer(d);
  const ancien = completer(d);
  n.noms = { ...ancien.noms };
  const rangees = new Map<string, string>();
  for (const e of ancien.espaces) {
    if (GROUPE_PERSO.test(e.id)) {
      n.espaces.push({ ...e, pages: [...e.pages] });
      for (const p of e.pages) rangees.set(p, e.id);
      continue;
    }
    const issues = RUBRIQUES_DE_L_ESPACE[e.id];
    for (const p of e.pages) {
      const sienne = placeDOrigine(2, p)!;
      const restee = ESPACE_D_ORIGINE.get(p) === e.id || (issues as readonly string[]).includes(sienne);
      rangees.set(p, restee ? sienne : issues[0]);
    }
    if (e.nom !== undefined) n.espaces.find((x) => x.id === issues[0])!.nom = e.nom;
  }
  // Pages : ordre des rubriques, puis ordre choisi si les pages d'un espace ont ete remises dans un autre ordre.
  const reordonne = ancien.espaces.some((e) => {
    const origine = ORIGINES[1].find((x) => x.id === e.id)?.pages.filter((p) => e.pages.includes(p)) ?? [];
    return origine.join() !== e.pages.filter((p) => origine.includes(p)).join();
  });
  const ordreAncien = ancien.espaces.flatMap((e) => e.pages);
  const ordre = reordonne ? ordreAncien : [...ORIGINES[2].flatMap((e) => e.pages)];
  for (const e of n.espaces) if (!GROUPE_PERSO.test(e.id)) e.pages = ordre.filter((p) => rangees.get(p) === e.id);
  // Rubriques : ordre choisi si les anciens espaces avaient change de place.
  const espaces = ancien.espaces.filter((e) => !GROUPE_PERSO.test(e.id)).map((e) => e.id);
  if (espaces.join() !== ORIGINES[1].map((e) => e.id).join()) {
    const rang = (id: string) => {
      const i = espaces.findIndex((e) => RUBRIQUES_DE_L_ESPACE[e][0] === id);
      return i >= 0 ? i : espaces.findIndex((e) => (RUBRIQUES_DE_L_ESPACE[e] as readonly string[]).includes(id));
    };
    const persos = n.espaces.filter((e) => GROUPE_PERSO.test(e.id));
    n.espaces = [...n.espaces.filter((e) => !GROUPE_PERSO.test(e.id)).sort((a, b) => rang(a.id) - rang(b.id)), ...persos];
  }
  return completer(n);
}

/**
 * Remet a leur place d'origine les espaces d'origine et les pages absents.
 * Ne retire rien : la disposition doit deja etre valide.
 */
export function completer(d: Disposition): Disposition {
  const espaces = d.espaces.map((e) => ({ ...e, pages: [...e.pages] }));
  for (const e of ORIGINES[d.v]) if (!espaces.some((x) => x.id === e.id)) espaces.push({ id: e.id, pages: [] });
  const placees = new Set(espaces.flatMap((e) => e.pages));
  for (const e of ORIGINES[d.v]) {
    const cible = espaces.find((x) => x.id === e.id)!;
    e.pages.forEach((p, i) => {
      if (placees.has(p)) return;
      cible.pages.splice(Math.min(i, cible.pages.length), 0, p);
      placees.add(p);
    });
  }
  return { v: d.v, espaces, noms: { ...d.noms } };
}

/**
 * Validation stricte d'une disposition recue (action serveur) : tout id
 * inconnu, page en double, nom invalide ou page du bloc fixe la fait
 * refuser entierement. Une page manquante est remise a sa place d'origine.
 */
export function validerDisposition(raw: unknown): Validation {
  if (!estObjet(raw) || !clesPermises(raw, ["v", "espaces", "noms"]) || (raw.v !== 1 && raw.v !== 2)) return { ok: false, erreur: "format" };
  const format = raw.v;
  const espacesBruts = raw.espaces;
  if (!Array.isArray(espacesBruts) || espacesBruts.length < 1 || espacesBruts.length > ESPACES_MAX) return { ok: false, erreur: "format" };
  const noms: Record<string, string> = {};
  if (raw.noms !== undefined) {
    if (!estObjet(raw.noms)) return { ok: false, erreur: "format" };
    for (const [id, v] of Object.entries(raw.noms)) {
      if (PAGES_COMPTE.has(id)) return { ok: false, erreur: "compte" };
      if (!PAGES_RANGEABLES.has(id)) return { ok: false, erreur: "id_inconnu" };
      const nom = nettoyerNom(v);
      if (!nom) return { ok: false, erreur: "nom_invalide" };
      noms[id] = nom;
    }
  }
  const vusEspaces = new Set<string>();
  const vuesPages = new Set<string>();
  const espaces: EspaceDispo[] = [];
  for (const e of espacesBruts) {
    if (!estObjet(e) || !clesPermises(e, ["id", "nom", "pages"]) || typeof e.id !== "string" || !Array.isArray(e.pages)) return { ok: false, erreur: "format" };
    const perso = GROUPE_PERSO.test(e.id);
    if (!IDS_ORIGINE[format].has(e.id) && !perso) return { ok: false, erreur: "id_inconnu" };
    if (vusEspaces.has(e.id)) return { ok: false, erreur: "espace_double" };
    vusEspaces.add(e.id);
    let nom: string | undefined;
    if (e.nom !== undefined || perso) {
      const n = nettoyerNom(e.nom);
      if (!n) return { ok: false, erreur: "nom_invalide" };
      nom = n;
    }
    if (e.pages.length > MENU_PAGES.length) return { ok: false, erreur: "format" };
    const pages: string[] = [];
    for (const p of e.pages) {
      if (typeof p !== "string") return { ok: false, erreur: "format" };
      if (PAGES_COMPTE.has(p)) return { ok: false, erreur: "compte" };
      if (!PAGES_RANGEABLES.has(p)) return { ok: false, erreur: "id_inconnu" };
      if (vuesPages.has(p)) return { ok: false, erreur: "page_double" };
      vuesPages.add(p);
      pages.push(p);
    }
    espaces.push(nom === undefined ? { id: e.id, pages } : { id: e.id, nom, pages });
  }
  return { ok: true, disposition: completer({ v: format, espaces, noms }) };
}

/** Meme disposition que celle du code ? */
export function estOrigine(d: Disposition): boolean {
  return JSON.stringify(d) === JSON.stringify(origineDe(d.v));
}

/** Valeur ecrite en base : l'origine est enregistree comme telle (elle suit les evolutions du code). */
export function pourEnregistrer(d: Disposition): Disposition | { v: 1 | 2; origine: true } {
  return estOrigine(d) ? { v: d.v, origine: true } : d;
}

/** Valeur lue en base : disposition valide (completee), ou null pour le menu d'origine. */
export function lireDisposition(raw: unknown): Disposition | null {
  if (estObjet(raw) && raw.origine === true) return null;
  const v = validerDisposition(raw);
  return v.ok ? v.disposition : null;
}

// ------------------------------------------------------------- affichage

export type PageAffichee = { page: MenuPage; nom: string | null };
export type EspaceAffiche = { id: string; perso: boolean; nom: string | null; pages: PageAffichee[] };

/** Menu a afficher : disposition (ou origine), pages masquees retirees (reservees au responsable). */
export function resoudre(d: Disposition | null, masquees: readonly string[] = []): EspaceAffiche[] {
  const dispo = d ? completer(d) : dispositionOrigine();
  return dispo.espaces.map((e) => ({
    id: e.id,
    perso: GROUPE_PERSO.test(e.id),
    nom: e.nom ?? null,
    pages: e.pages.filter((id) => !masquees.includes(id)).map((id) => ({ page: PAGE_PAR_ID.get(id)!, nom: dispo.noms[id] ?? null })).filter((x) => x.page),
  }));
}

/** Retire les pages masquees d'une disposition (mode personnalisation d'un administrateur sans le role). */
export function sansMasquees(d: Disposition, masquees: readonly string[]): Disposition {
  if (!masquees.length) return d;
  const noms = Object.fromEntries(Object.entries(d.noms).filter(([k]) => !masquees.includes(k)));
  return { v: d.v, espaces: d.espaces.map((e) => ({ ...e, pages: e.pages.filter((p) => !masquees.includes(p)) })), noms };
}

// ------------------------------------------------------- personnalisation

const copie = (d: Disposition): Disposition => ({ v: d.v, espaces: d.espaces.map((e) => ({ ...e, pages: [...e.pages] })), noms: { ...d.noms } });

/** Deplace une page vers un espace, a une position donnee. */
export function deplacerPage(d: Disposition, pageId: string, versEspace: string, index: number): Disposition {
  const n = copie(d);
  const de = n.espaces.find((e) => e.pages.includes(pageId));
  const vers = n.espaces.find((e) => e.id === versEspace);
  if (!de || !vers) return d;
  de.pages.splice(de.pages.indexOf(pageId), 1);
  vers.pages.splice(Math.max(0, Math.min(index, vers.pages.length)), 0, pageId);
  return n;
}

/** Position du pointeur (coordonnees de l'ecran) ; null : glisser au clavier. */
export type Pointeur = { x: number; y: number } | null;
/** Rectangle de la liste du menu en personnalisation (getBoundingClientRect). */
export type RectangleMenu = { left: number; top: number; right: number; bottom: number } | null;
/** Ce que vise le lacher, calcule depuis la cible finale de l'evenement de fin. */
export type Lacher =
  | { sorte: "page"; page: string; espace: string; index: number }
  | { sorte: "espace"; espace: string; index: number }
  | null;

/** Vrai si le pointeur est dans le rectangle du menu (bords compris). */
export function pointeurDansMenu(pointeur: Pointeur, rectangle: RectangleMenu): boolean {
  if (!pointeur || !rectangle) return false;
  return pointeur.x >= rectangle.left && pointeur.x <= rectangle.right && pointeur.y >= rectangle.top && pointeur.y <= rectangle.bottom;
}

/**
 * Decision au lacher d'un glisser (souris, doigt ou clavier), seule regle
 * utilisee par le menu en personnalisation :
 *   - pas de cible, ou pointeur hors du rectangle du menu : la copie prise au
 *     debut du glisser revient telle quelle (rien n'est enregistre), meme si
 *     la page a survole un autre espace entre-temps ;
 *   - sinon le deplacement est applique a la disposition courante.
 * Au clavier (pointeur null), seule la cible compte : Echap annule par une
 * autre voie (annulerGlisser), Espace ou Entree pose.
 */
export function decisionLacher(copieDepart: Disposition, dispositionCourante: Disposition, pointeur: Pointeur, rectangleMenu: RectangleMenu, lacher: Lacher): Disposition {
  if (!lacher) return copieDepart;
  if (pointeur !== null && !pointeurDansMenu(pointeur, rectangleMenu)) return copieDepart;
  if (lacher.sorte === "espace") return deplacerEspace(dispositionCourante, lacher.espace, lacher.index);
  return deplacerPage(dispositionCourante, lacher.page, lacher.espace, lacher.index);
}

/** Espace qui contient une page. */
export function espaceDans(d: Disposition, pageId: string): EspaceDispo | null {
  return d.espaces.find((e) => e.pages.includes(pageId)) ?? null;
}

/**
 * Espace vise par une cible du glisser. Identifiants du menu en
 * personnalisation : « p:<page> » (une page), « c:<espace> » (la zone des
 * pages d'un espace), « e:<espace> » (l'espace lui-meme).
 */
export function espaceVise(d: Disposition, cibleId: string | number): EspaceDispo | null {
  const id = String(cibleId);
  const cle = id.slice(2);
  if (id.startsWith("p:")) return espaceDans(d, cle);
  if (id.startsWith("c:") || id.startsWith("e:")) return d.espaces.find((e) => e.id === cle) ?? null;
  return null;
}

/**
 * Ce que vise le lacher, calcule depuis la cible finale de l'evenement de
 * fin et la disposition la plus recente (jamais un etat en retard). Sans
 * cible lisible : null.
 */
export function lacherVise(d: Disposition, actifId: string | number, cibleId: string | number | null): Lacher {
  if (cibleId === null) return null;
  const actif = String(actifId);
  const vers = espaceVise(d, cibleId);
  if (!vers) return null;
  if (actif.startsWith("e:")) {
    const index = d.espaces.findIndex((e) => e.id === vers.id);
    return index < 0 ? null : { sorte: "espace", espace: actif.slice(2), index };
  }
  if (!actif.startsWith("p:")) return null;
  const page = actif.slice(2);
  const de = espaceDans(d, page);
  if (!de) return null;
  const cible = String(cibleId);
  const index = cible.startsWith("p:") ? vers.pages.indexOf(cible.slice(2)) : vers.id === de.id ? de.pages.indexOf(page) : vers.pages.length;
  return { sorte: "page", page, espace: vers.id, index: Math.max(0, index) };
}

/** Annulation d'un glisser (Echap, perte de la fenetre) : la copie prise au debut revient. */
export function annulerGlisser(copieDepart: Disposition | null, dispositionCourante: Disposition): Disposition {
  return copieDepart ?? dispositionCourante;
}

/** Deplace un espace a une position donnee. */
export function deplacerEspace(d: Disposition, espaceId: string, index: number): Disposition {
  const n = copie(d);
  const i = n.espaces.findIndex((e) => e.id === espaceId);
  if (i < 0) return d;
  const [e] = n.espaces.splice(i, 1);
  n.espaces.splice(Math.max(0, Math.min(index, n.espaces.length)), 0, e);
  return n;
}

/** Renomme une page ; un nom vide remet le nom d'origine. Nom invalide : rien ne change. */
export function renommerPage(d: Disposition, pageId: string, nom: string): Disposition {
  if (!PAGES_RANGEABLES.has(pageId)) return d;
  const n = copie(d);
  if (!nom.trim()) {
    delete n.noms[pageId];
    return n;
  }
  const propre = nettoyerNom(nom);
  if (!propre) return d;
  n.noms[pageId] = propre;
  return n;
}

/** Renomme un espace ; vide : nom d'origine (espace d'origine seulement). */
export function renommerEspace(d: Disposition, espaceId: string, nom: string): Disposition {
  const n = copie(d);
  const e = n.espaces.find((x) => x.id === espaceId);
  if (!e) return d;
  if (!nom.trim()) {
    if (GROUPE_PERSO.test(espaceId)) return d;
    delete e.nom;
    return n;
  }
  const propre = nettoyerNom(nom);
  if (!propre) return d;
  e.nom = propre;
  return n;
}

/** Nouveau groupe vide, a la fin. */
export function nouveauGroupe(d: Disposition, id: string, nom: string): Disposition {
  const propre = nettoyerNom(nom);
  if (!GROUPE_PERSO.test(id) || !propre || d.espaces.some((e) => e.id === id) || d.espaces.length >= ESPACES_MAX) return d;
  const n = copie(d);
  n.espaces.push({ id, nom: propre, pages: [] });
  return n;
}

/** Supprime un groupe cree ; ses eventuelles pages retournent dans leur espace d'origine. */
export function supprimerGroupe(d: Disposition, id: string): Disposition {
  if (!GROUPE_PERSO.test(id)) return d;
  const n = copie(d);
  const g = n.espaces.find((e) => e.id === id);
  if (!g) return d;
  n.espaces = n.espaces.filter((e) => e.id !== id);
  for (const p of g.pages) {
    const origine = n.espaces.find((e) => e.id === placeDOrigine(d.v, p));
    if (origine) origine.pages.push(p);
  }
  return completer(n);
}

// ----------------------------------------------------------- recherche

/** Minuscules, sans accent, espaces simples. */
export const plierRecherche = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

/** `sorte` : precision affichee sous le nom (« Rubrique », « Lexique »). Rien pour une page du menu. */
export type EntreeRecherche = { id: string; href: string; noms: string[]; sorte?: string };

/** Pages dont un nom (d'origine ou personnalise) contient la requete ; celles qui commencent par elle d'abord. */
export function chercherPages(entrees: readonly EntreeRecherche[], requete: string): EntreeRecherche[] {
  const q = plierRecherche(requete);
  if (!q) return [];
  const debut: EntreeRecherche[] = [];
  const dedans: EntreeRecherche[] = [];
  for (const e of entrees) {
    const noms = e.noms.map(plierRecherche);
    if (noms.some((n) => n.startsWith(q) || n.split(" ").some((m) => m.startsWith(q)))) debut.push(e);
    else if (noms.some((n) => n.includes(q))) dedans.push(e);
  }
  return [...debut, ...dedans];
}
