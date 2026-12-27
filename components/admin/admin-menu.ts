// Menu de l'admin en six espaces (27 dec. 2026), source unique pour la barre
// laterale (ordinateur), le tiroir du telephone, la recherche « Rechercher
// partout » et les controles de test:security.
//
// Chaque page garde son adresse : le menu ne fait que la ranger. Les id sont
// stables (ils sont enregistres dans la disposition personnalisee de chaque
// administrateur, table admin_menu_preferences, SQL 69) : ne jamais renommer
// un id ; une page ajoutee plus tard recoit un nouvel id et apparait a sa
// place d'origine chez tout le monde (lib/admin/menu-disposition.ts).
//
// Aucun texte ici : cles du namespace next-intl "admin_menu".
import {
  BarChart3,
  BellRing,
  BookText,
  BriefcaseBusiness,
  Building2,
  Calculator,
  ClipboardList,
  Contact,
  FileLock2,
  FileText,
  FolderArchive,
  FolderCheck,
  Handshake,
  HeartPulse,
  HousePlus,
  LayoutDashboard,
  LayoutTemplate,
  Link2,
  Lock,
  Mail,
  MailPlus,
  MapPinned,
  Megaphone,
  MessageCircleQuestion,
  MessageSquareWarning,
  MonitorSmartphone,
  Newspaper,
  Palette,
  Radar,
  Scale,
  ScanEye,
  ScanSearch,
  ScrollText,
  SearchCheck,
  Settings,
  ShieldCheck,
  Siren,
  SlidersHorizontal,
  Star,
  Users,
  Wallet,
} from "lucide-react";

export type MenuIcone = typeof Lock;

export type MenuPage = {
  /** Id stable, enregistre dans les dispositions personnalisees. */
  id: string;
  href: string;
  icon: MenuIcone;
  /** "exact" : seulement cette adresse (Ma journee, /admin). */
  match: "exact" | "prefix";
  /** Cle de la pastille « en attente » (lib/admin/pending-counts.ts). */
  pastille?: string;
  /** Montree seulement au responsable du controle et a son suppleant. */
  responsable?: boolean;
};

export type MenuEspace = { id: string; pages: MenuPage[] };

/** Les six espaces d'origine, dans l'ordre d'origine. */
export const MENU_ESPACES: readonly MenuEspace[] = [
  {
    id: "auj",
    pages: [
      { id: "auj.journee", href: "/admin", icon: LayoutDashboard, match: "exact" },
      { id: "auj.rapport", href: "/admin/rapport-du-jour", icon: Newspaper, match: "prefix" },
    ],
  },
  {
    id: "biens",
    pages: [
      { id: "biens.liste", href: "/admin/properties", icon: Building2, match: "prefix", pastille: "properties" },
      { id: "biens.offmarket", href: "/admin/offmarket", icon: Lock, match: "prefix", pastille: "offmarket" },
      { id: "biens.mandats", href: "/admin/mandats", icon: FileText, match: "prefix", pastille: "mandats" },
      { id: "biens.vendeurs", href: "/admin/vendeurs", icon: HousePlus, match: "prefix" },
      { id: "biens.ventes", href: "/admin/ventes-realisees", icon: Handshake, match: "prefix" },
      { id: "biens.documents", href: "/admin/documents", icon: FolderArchive, match: "prefix" },
    ],
  },
  {
    id: "clients",
    pages: [
      { id: "clients.leads", href: "/admin/leads", icon: Mail, match: "prefix", pastille: "leads" },
      { id: "clients.estimations", href: "/admin/estimations", icon: Calculator, match: "prefix", pastille: "estimations" },
      { id: "clients.affaires", href: "/admin/affaires", icon: BriefcaseBusiness, match: "prefix", pastille: "affaires" },
      { id: "clients.contacts", href: "/admin/contacts", icon: Contact, match: "prefix", pastille: "contacts" },
      { id: "clients.recherches", href: "/admin/recherches", icon: SearchCheck, match: "prefix" },
      { id: "clients.attente", href: "/admin/liste-attente", icon: ClipboardList, match: "prefix", pastille: "waitlist" },
      { id: "clients.emails", href: "/admin/emails", icon: MailPlus, match: "prefix" },
    ],
  },
  {
    id: "comm",
    pages: [
      { id: "comm.reseaux", href: "/admin/reseaux", icon: Megaphone, match: "prefix" },
      { id: "comm.journal", href: "/admin/blog", icon: BookText, match: "prefix" },
      { id: "comm.villes", href: "/admin/pages-villes", icon: MapPinned, match: "prefix" },
      { id: "comm.contenu", href: "/admin/contenu", icon: LayoutTemplate, match: "prefix" },
      { id: "comm.avis", href: "/admin/reviews", icon: Star, match: "prefix", pastille: "reviews" },
      { id: "comm.faq", href: "/admin/faq", icon: MessageCircleQuestion, match: "prefix" },
      { id: "comm.elena", href: "/admin/elena-questions", icon: MessageSquareWarning, match: "prefix", pastille: "elena_questions" },
    ],
  },
  {
    id: "conf",
    pages: [
      // Prefixe : les sous-pages sans entree (registres, reglages, journal)
      // restent rattachees a l'espace conformite ; les entrees plus precises
      // (dossiers, alertes, protection des noms) l'emportent.
      { id: "conf.espace", href: "/admin/conformite", icon: Scale, match: "prefix" },
      { id: "conf.kyc", href: "/admin/conformite/dossiers", icon: FolderCheck, match: "prefix", pastille: "kyc_files" },
      { id: "conf.noms", href: "/admin/conformite/protection-des-noms", icon: ScanEye, match: "prefix" },
      // Absente du tableau du 27/12 mais existante : gardee, toujours reservee
      // au responsable et au suppleant (docs/menu-admin/inventaire.md), en
      // derniere position de l'espace (corrections du 27/12).
      { id: "conf.alertes", href: "/admin/conformite/alertes", icon: Siren, match: "prefix", pastille: "internal_alerts", responsable: true },
    ],
  },
  {
    id: "pilot",
    pages: [
      { id: "pilot.activite", href: "/admin/activite", icon: Radar, match: "prefix" },
      { id: "pilot.trafic", href: "/admin/trafic", icon: BarChart3, match: "prefix" },
      { id: "pilot.google", href: "/admin/controle-google", icon: ScanSearch, match: "prefix", pastille: "google_control" },
      { id: "pilot.sante", href: "/admin/sante", icon: HeartPulse, match: "prefix" },
      { id: "pilot.remuneration", href: "/admin/remuneration", icon: Wallet, match: "prefix" },
      { id: "pilot.arcova", href: "/admin/arcova", icon: Users, match: "prefix", pastille: "arcova" },
      { id: "pilot.prix", href: "/admin/reglages-prix", icon: SlidersHorizontal, match: "prefix" },
      { id: "pilot.reseaux_leads", href: "/admin/reseaux-leads", icon: Link2, match: "prefix" },
    ],
  },
];

/**
 * Bloc fixe du bas, « Compte et securite » : jamais deplacable, jamais
 * masquable, jamais dans une disposition enregistree (ses id sont refuses
 * par la validation).
 */
export const MENU_COMPTE: readonly MenuPage[] = [
  { id: "compte.journal", href: "/admin/journal", icon: ScrollText, match: "prefix" },
  { id: "compte.alertes", href: "/admin/alertes-securite", icon: BellRing, match: "prefix" },
  { id: "compte.journal_securite", href: "/admin/journal-securite", icon: FileLock2, match: "prefix", pastille: "security_journal" },
  { id: "compte.connexions", href: "/admin/connexions", icon: MonitorSmartphone, match: "prefix", pastille: "connections" },
  { id: "compte.securite", href: "/admin/securite", icon: ShieldCheck, match: "prefix" },
  { id: "compte.parametres", href: "/admin/settings", icon: Settings, match: "prefix" },
  { id: "compte.couleurs", href: "/admin/couleurs", icon: Palette, match: "prefix" },
];

/** Adresse de la page des alertes de securite (lien du voyant). */
export const PAGE_ALERTES_SECURITE = "/admin/alertes-securite";

/** Toutes les pages rangeables (hors bloc fixe), dans l'ordre d'origine. */
export const MENU_PAGES: readonly MenuPage[] = MENU_ESPACES.flatMap((e) => e.pages);
/** Toutes les entrees du menu, bloc fixe compris. */
export const MENU_TOUTES: readonly MenuPage[] = [...MENU_PAGES, ...MENU_COMPTE];

export const PAGE_PAR_ID: ReadonlyMap<string, MenuPage> = new Map(MENU_TOUTES.map((p) => [p.id, p]));
/** Espace d'origine de chaque page rangeable. */
export const ESPACE_D_ORIGINE: ReadonlyMap<string, string> = new Map(MENU_ESPACES.flatMap((e) => e.pages.map((p) => [p.id, e.id] as const)));

/** Cle next-intl d'une page ou d'un espace d'origine (« clients.leads » -> « clients_leads »). */
export const cleTexte = (id: string) => (MENU_ESPACES.some((e) => e.id === id) ? `espace_${id}` : id.replace(/\./g, "_"));

/** Pages reservees au responsable du controle et a son suppleant. */
export const MENU_RESPONSABLES: readonly string[] = MENU_PAGES.filter((p) => p.responsable).map((p) => p.id);

/** Les quatre acces de la barre du bas du telephone (libelles thumb_* de admin_nav). */
export const MENU_POUCE: readonly { id: string; thumb: string }[] = [
  { id: "auj.journee", thumb: "thumb_dashboard" },
  { id: "clients.leads", thumb: "thumb_leads" },
  { id: "biens.liste", thumb: "thumb_properties" },
  { id: "pilot.activite", thumb: "thumb_activity" },
];

export function pageActive(page: Pick<MenuPage, "href" | "match">, pathname: string): boolean {
  return page.match === "exact" ? pathname === page.href : pathname === page.href || pathname.startsWith(page.href + "/");
}

/**
 * Page du menu qui correspond a l'adresse affichee : la plus precise
 * (« /admin/conformite/dossiers/12 » -> Dossiers KYC, pas Espace conformite).
 */
export function pageCourante(pathname: string): MenuPage | null {
  let best: MenuPage | null = null;
  for (const p of MENU_TOUTES) if (pageActive(p, pathname) && (!best || p.href.length > best.href.length)) best = p;
  return best;
}
