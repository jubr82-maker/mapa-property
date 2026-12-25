// Navigation de l'admin (oct. 2026), source unique pour la barre laterale
// (ordinateur) et la navigation au pouce (telephone, AdminMobileNav).
// Aucun texte : cles du namespace next-intl "admin_nav".
import {
  ShieldCheck,
  MonitorSmartphone,
  FileLock2,
  LayoutDashboard,
  Lock,
  Mail,
  MailPlus,
  FileText,
  Star,
  BookText,
  FolderArchive,
  Building2,
  Users,
  Settings,
  BarChart3,
  HeartPulse,
  LayoutTemplate,
  Calculator,
  ClipboardList,
  Handshake,
  Radar,
  ScrollText,
  SearchCheck,
  MessageCircleQuestion,
  MessageSquareWarning,
  Wallet,
  ScanSearch,
  MapPinned,
  Contact,
  BriefcaseBusiness,
  FolderCheck,
  Scale,
  Siren,
  Palette,
  Newspaper,
  BellRing,
  HousePlus,
  Megaphone,
} from "lucide-react";

export type AdminNavItem = { href: string; key: string; icon: typeof Lock; match: "exact" | "prefix" };
export type AdminNavGroup = { key: string; items: AdminNavItem[] };

// Ordre d'origine (etape 1C, dec. 2026) : Gestion en premier, avec Biens tout
// en haut ; puis Pilotage ; puis Compte. Chaque administrateur peut ranger
// son menu (lib/admin/nav-order.ts, table admin_nav_prefs) ; un module ajoute
// ici plus tard apparait a la fin de son groupe d'origine.
export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    key: "group_gestion",
    items: [
      { href: "/admin/properties", key: "properties", icon: Building2, match: "prefix" },
      { href: "/admin/contacts", key: "contacts", icon: Contact, match: "prefix" },
      // E-mails clients (16 dec. 2026) : modeles, envois, brouillons des fetes.
      { href: "/admin/emails", key: "emails_clients", icon: MailPlus, match: "prefix" },
      { href: "/admin/affaires", key: "affaires", icon: BriefcaseBusiness, match: "prefix" },
      { href: "/admin/offmarket", key: "offmarket", icon: Lock, match: "prefix" },
      { href: "/admin/estimations", key: "estimations", icon: Calculator, match: "prefix" },
      // Vendeurs de l'estimateur (25 dec. 2026) : a rappeler, relances a valider.
      { href: "/admin/vendeurs", key: "vendeurs", icon: HousePlus, match: "prefix" },
      { href: "/admin/leads", key: "leads", icon: Mail, match: "prefix" },
      { href: "/admin/mandats", key: "mandats", icon: FileText, match: "prefix" },
      { href: "/admin/recherches", key: "searches", icon: SearchCheck, match: "prefix" },
      { href: "/admin/ventes-realisees", key: "sales", icon: Handshake, match: "prefix" },
      { href: "/admin/remuneration", key: "remuneration", icon: Wallet, match: "prefix" },
      { href: "/admin/liste-attente", key: "waitlist", icon: ClipboardList, match: "prefix" },
      { href: "/admin/arcova", key: "arcova", icon: Users, match: "prefix" },
      { href: "/admin/reviews", key: "reviews", icon: Star, match: "prefix" },
      { href: "/admin/blog", key: "blog", icon: BookText, match: "prefix" },
      { href: "/admin/pages-villes", key: "city_pages", icon: MapPinned, match: "prefix" },
      { href: "/admin/faq", key: "faq", icon: MessageCircleQuestion, match: "prefix" },
      { href: "/admin/elena-questions", key: "elena_questions", icon: MessageSquareWarning, match: "prefix" },
      { href: "/admin/documents", key: "documents", icon: FolderArchive, match: "prefix" },
      // Publications reseaux sociaux (25 dec. 2026) : a valider puis a partager.
      { href: "/admin/reseaux", key: "reseaux", icon: Megaphone, match: "prefix" },
      { href: "/admin/contenu", key: "content", icon: LayoutTemplate, match: "prefix" },
    ],
  },
  // Chantier 2B (dec. 2026) : conformite anti-blanchiment. « Alertes
  // internes » n'est montre qu'au responsable du controle et a son
  // suppleant (AdminNavProvider, cles masquees).
  {
    key: "group_conformite",
    items: [
      { href: "/admin/conformite/dossiers", key: "kyc_files", icon: FolderCheck, match: "prefix" },
      { href: "/admin/conformite", key: "compliance_space", icon: Scale, match: "exact" },
      { href: "/admin/conformite/alertes", key: "internal_alerts", icon: Siren, match: "prefix" },
    ],
  },
  {
    key: "group_pilotage",
    items: [
      { href: "/admin", key: "dashboard", icon: LayoutDashboard, match: "exact" },
      { href: "/admin/activite", key: "activity", icon: Radar, match: "prefix" },
      { href: "/admin/trafic", key: "traffic", icon: BarChart3, match: "prefix" },
      { href: "/admin/controle-google", key: "google_control", icon: ScanSearch, match: "prefix" },
      { href: "/admin/sante", key: "health", icon: HeartPulse, match: "prefix" },
      { href: "/admin/journal", key: "journal", icon: ScrollText, match: "prefix" },
      // Barriere IA (15 dec. 2026) : rapport du jour (e-mail de 7 h et historique).
      { href: "/admin/rapport-du-jour", key: "daily_report", icon: Newspaper, match: "prefix" },
      // Alertes a marquer « Vu », notifications du telephone (25 dec. 2026).
      { href: "/admin/alertes-securite", key: "alertes_securite", icon: BellRing, match: "prefix" },
    ],
  },
  {
    key: "group_compte",
    items: [
      { href: "/admin/settings", key: "settings", icon: Settings, match: "prefix" },
      { href: "/admin/connexions", key: "connections", icon: MonitorSmartphone, match: "prefix" },
      { href: "/admin/journal-securite", key: "security_journal", icon: FileLock2, match: "prefix" },
      { href: "/admin/securite", key: "account_security", icon: ShieldCheck, match: "prefix" },
      // Chantier 2B : couleurs de l'admin (7 themes), remplace les ronds
      // « Fond de l'ecran » du bas du menu.
      { href: "/admin/couleurs", key: "colors", icon: Palette, match: "prefix" },
    ],
  },
];

/** Entrees reservees au responsable du controle et a son suppleant. */
export const ADMIN_NAV_RESPONSABLES = ["internal_alerts"] as const;

/** Les quatre acces de la barre du bas (telephone). */
export const ADMIN_THUMB_KEYS = ["dashboard", "leads", "properties", "activity"] as const;

export function isNavItemActive(item: AdminNavItem, pathname: string): boolean {
  return item.match === "exact"
    ? pathname === item.href
    : pathname === item.href || pathname.startsWith(item.href + "/");
}

/** Entree de menu correspondant a la page courante (titre de l'en-tete mobile). */
export function currentNavItem(pathname: string): AdminNavItem | null {
  for (const g of ADMIN_NAV_GROUPS) for (const i of g.items) if (isNavItemActive(i, pathname)) return i;
  return null;
}
