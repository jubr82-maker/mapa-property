// Menu de l'admin en dix rubriques (nuit du 28 dec. 2026).
//
// Les pages, leurs id et leurs adresses restent ceux de admin-menu.ts : ici on
// ne fait que les ranger autrement. Les id des rubriques sont enregistres
// dans la disposition de chaque administrateur (format v 2,
// lib/admin/menu-disposition.ts) : ne jamais les renommer.
//
// `fixes` : pages du compte et de la securite. Elles s'affichent dans leur
// rubrique, mais ne se rangent pas, ne se renomment pas et ne se masquent pas.
// `autres` : adresses sans entree de menu, rattachees a la rubrique pour
// qu'elle reste ouverte et en cuivre.
import { MENU_COMPTE } from "@/components/admin/admin-menu";

export type RubriqueId =
  | "rub.jour"
  | "rub.biens"
  | "rub.clients"
  | "rub.estimations"
  | "rub.affaires"
  | "rub.reseaux"
  | "rub.site"
  | "rub.emails"
  | "rub.conformite"
  | "rub.reglages";

export type Rubrique = {
  id: RubriqueId;
  /** Fin de l'adresse de la page d'accueil : /admin/rubrique/<slug>. */
  slug: string;
  nom: string;
  /** Id des pages rangeables, dans l'ordre d'affichage. */
  pages: readonly string[];
  fixes?: readonly string[];
  autres?: readonly string[];
};

export const RUBRIQUES: readonly Rubrique[] = [
  { id: "rub.jour", slug: "aujourdhui", nom: "Aujourd'hui", pages: ["auj.journee", "auj.rapport"] },
  { id: "rub.biens", slug: "biens", nom: "Biens", pages: ["biens.liste", "biens.offmarket", "biens.ventes", "biens.documents"] },
  { id: "rub.clients", slug: "clients", nom: "Clients", pages: ["clients.contacts", "clients.leads", "biens.vendeurs", "clients.recherches", "clients.attente", "pilot.arcova"] },
  { id: "rub.estimations", slug: "estimations-et-mandats", nom: "Estimations et mandats", pages: ["clients.estimations", "biens.mandats"], autres: ["/admin/rendez-vous-vendeur"] },
  { id: "rub.affaires", slug: "affaires", nom: "Affaires", pages: ["clients.affaires", "pilot.remuneration"] },
  { id: "rub.reseaux", slug: "reseaux-sociaux", nom: "Réseaux sociaux", pages: ["comm.reseaux", "pilot.reseaux_leads"] },
  { id: "rub.site", slug: "site-web", nom: "Site web", pages: ["comm.contenu", "comm.journal", "comm.villes", "comm.faq", "comm.avis", "comm.elena"] },
  { id: "rub.emails", slug: "e-mails", nom: "E-mails", pages: ["clients.emails"] },
  { id: "rub.conformite", slug: "conformite", nom: "Conformité", pages: ["conf.espace", "conf.kyc", "conf.noms", "conf.alertes"] },
  {
    id: "rub.reglages",
    slug: "statistiques-et-reglages",
    nom: "Statistiques et réglages",
    pages: ["pilot.trafic", "pilot.google", "pilot.sante", "pilot.activite", "pilot.prix"],
    fixes: MENU_COMPTE.map((p) => p.id),
    autres: ["/admin/analytics", "/admin/performance", "/admin/visiteurs"],
  },
];

export const PREFIXE_RUBRIQUE = "/admin/rubrique/";
export const adresseRubrique = (slug: string) => `${PREFIXE_RUBRIQUE}${slug}`;
export const RUBRIQUE_PAR_ID: ReadonlyMap<string, Rubrique> = new Map(RUBRIQUES.map((r) => [r.id, r]));

/** Les deux liens toujours presents en bas du menu. */
export const LIENS_FIXES: readonly { href: string; nom: string }[] = [
  { href: "/admin/premiers-pas", nom: "Premiers pas" },
  { href: "/admin/lexique", nom: "Lexique" },
];

/** Rubrique d'une page qui n'a pas d'entree dans le menu (accueil de rubrique, adresses rattachees). */
export function rubriqueDuChemin(pathname: string): Rubrique | null {
  return (
    RUBRIQUES.find((r) => pathname === adresseRubrique(r.slug) || (r.autres ?? []).some((a) => pathname === a || pathname.startsWith(`${a}/`))) ?? null
  );
}

// ------------------------------- reprise de l'ancien menu en six espaces

/** Rubriques issues de chaque ancien espace ; la premiere est la principale (elle herite du nom choisi). */
export const RUBRIQUES_DE_L_ESPACE: Readonly<Record<string, readonly RubriqueId[]>> = {
  auj: ["rub.jour"],
  biens: ["rub.biens", "rub.estimations", "rub.clients"],
  clients: ["rub.clients", "rub.estimations", "rub.affaires", "rub.emails"],
  comm: ["rub.site", "rub.reseaux"],
  conf: ["rub.conformite"],
  pilot: ["rub.reglages", "rub.affaires", "rub.reseaux", "rub.clients"],
};
