// Documents exacts (11 dec. 2026) : bouton « Retour a ... » des pages de
// detail de l'admin. Fonctions pures (sans React ni base) :
//   - cibleRetour : nom de la page d'arrivee a partir de son adresse
//     (« Retour au contact C-2026-0003 », « Retour a l'affaire A-2026-0001 ») ;
//   - choisirRetour : la page logique parente, ou la page d'ou Julien vient
//     (ex. d'une alerte vers un dossier), avec ses filtres et sa recherche.
// Aucune donnee personnelle : seulement des references (C-, A-, D-...).

export type CleRetour =
  | "tableau_de_bord" | "affaires" | "affaire" | "contacts" | "contact" | "dossiers" | "dossier" | "conformite" | "alertes" | "alerte"
  | "registre" | "biens" | "bien" | "recherches" | "recherche" | "estimations" | "estimation" | "mandats" | "mandat" | "leads" | "lead"
  | "blog" | "faq" | "avis" | "pages_villes" | "ventes" | "arcova" | "liste_attente" | "remuneration" | "parametres" | "offmarket"
  | "offmarket_bien" | "offmarket_demandes" | "offmarket_demande"
  | "documents" | "activite" | "sante" | "journal" | "precedente";

export type CibleRetour = { cle: CleRetour; ref?: string };

const REF = /^[A-Z]{1,3}-\d{4}-\d{3,}$/;

/** Nom de la page d'arrivee (cle de traduction admin_kit.retour.*) d'apres son chemin. */
export function cibleRetour(chemin: string): CibleRetour {
  const p = chemin.split(/[?#]/)[0].replace(/\/+$/, "") || "/admin";
  const s = p.split("/").filter(Boolean); // ["admin", ...]
  if (s[0] !== "admin") return { cle: "precedente" };
  const [, a, b, c] = s;
  const ref = (v: string | undefined) => (v && REF.test(v) ? v : undefined);
  switch (a) {
    case undefined:
      return { cle: "tableau_de_bord" };
    case "affaires":
      return b && b !== "nouvelle" ? { cle: "affaire", ref: ref(b) } : { cle: "affaires" };
    case "contacts":
      return b && !["nouveau", "doublons", "reprise"].includes(b) ? { cle: "contact", ref: ref(b) } : { cle: "contacts" };
    case "conformite":
      if (b === "dossiers") return c ? { cle: "dossier", ref: ref(c) } : { cle: "dossiers" };
      if (b === "alertes") return c && c !== "nouvelle" ? { cle: "alerte", ref: ref(c) } : { cle: "alertes" };
      if (b === "registres") return { cle: "registre" };
      return { cle: "conformite" };
    case "properties":
      return b && b !== "new" ? { cle: "bien" } : { cle: "biens" };
    case "recherches":
      return b && b !== "new" ? { cle: "recherche" } : { cle: "recherches" };
    case "estimations":
      return b && b !== "new" ? { cle: "estimation" } : { cle: "estimations" };
    case "mandats":
      return b ? { cle: "mandat" } : { cle: "mandats" };
    case "leads":
      return b ? { cle: "lead" } : { cle: "leads" };
    case "blog":
      return { cle: "blog" };
    case "faq":
      return { cle: "faq" };
    case "reviews":
      return { cle: "avis" };
    case "pages-villes":
      return { cle: "pages_villes" };
    case "ventes-realisees":
      return { cle: "ventes" };
    case "arcova":
      return { cle: "arcova" };
    case "liste-attente":
      return { cle: "liste_attente" };
    case "remuneration":
      return { cle: "remuneration" };
    case "settings":
      return { cle: "parametres" };
    case "offmarket":
      // 15 dec. 2026 : demandes d'acces (liste, detail) et fiche d'un bien.
      if (b === "requests") return c ? { cle: "offmarket_demande" } : { cle: "offmarket_demandes" };
      return b && b !== "new" ? { cle: "offmarket_bien" } : { cle: "offmarket" };
    case "documents":
      return { cle: "documents" };
    case "activite":
      return { cle: "activite" };
    case "sante":
      return { cle: "sante" };
    case "journal":
      return { cle: "journal" };
    default:
      return { cle: "precedente" };
  }
}

const chemin = (u: string) => u.split(/[?#]/)[0].replace(/\/+$/, "") || "/";

/**
 * Pages de l'admin visitees dans l'onglet, apres l'arrivee sur `url`.
 *   - retour arriere du navigateur vers une page deja vue : la liste est coupee
 *     a cette page (audit IA9 : sinon le bouton nommait la page quittee) ;
 *   - meme page avec d'autres filtres : remplacee (le retour garde les derniers) ;
 *   - autre page : ajoutee, meme si elle a deja ete vue plus tot.
 */
export function suivrePages(pages: readonly string[], url: string, retourArriere: boolean): string[] {
  const derniere = pages[pages.length - 1];
  if (derniere === url) return [...pages];
  if (retourArriere) {
    const i = pages.lastIndexOf(url);
    if (i >= 0) return pages.slice(0, i + 1);
  }
  if (derniere !== undefined && chemin(derniere) === chemin(url)) return [...pages.slice(0, -1), url];
  return [...pages, url];
}

/**
 * Ou ramene le bouton. `precedente` : page admin visitee juste avant (avec
 * ses parametres d'adresse), lue dans l'historique de l'onglet.
 *   - c'est la page parente : elle, avec ses filtres et sa recherche ;
 *   - c'est une autre page de l'admin (ex. une alerte) : cette page-la ;
 *   - sinon : la page parente logique.
 * `retourHistorique` : le navigateur peut revenir en arriere (position conservee).
 */
export function choisirRetour(parent: string, actuelle: string, precedente: string | null): { href: string; cible: CibleRetour; retourHistorique: boolean } {
  const pere = { href: parent, cible: cibleRetour(parent), retourHistorique: false };
  if (!precedente || !precedente.startsWith("/admin")) return pere;
  const p = chemin(precedente);
  if (p === chemin(actuelle) || p.startsWith(`${chemin(actuelle)}/`)) return pere;
  if (["/admin/login", "/admin/mfa", "/admin/reset-password", "/admin/forgot-password"].includes(p)) return pere;
  if (p === chemin(parent)) return { href: precedente, cible: cibleRetour(parent), retourHistorique: true };
  return { href: precedente, cible: cibleRetour(precedente), retourHistorique: true };
}
