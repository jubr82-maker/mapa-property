// Audit du 28 dec. 2026 (A13, A24, A43, A50, D9) : UNE seule liste des tables
// de la base, partagee par le controle de fuite de chaque jour
// (lib/security/controle-fuite.ts) et par scripts/test-fuites.mjs.
//
// Regle : toute table creee par un SQL de supabase/ est dans une des deux
// listes. Sinon scripts/test-audit-6-fuites.mts et test-fuites echouent :
// une nouvelle table ne peut plus etre oubliee.
// JavaScript simple (sans TypeScript) : lancable par node sans outil.

/** Donnees de personnes, de securite ou de travail interne : jamais lisibles avec la cle publique. */
export const TABLES_PRIVEES = [
  // Demandes recues par le site
  "leads", "leads_notifications", "estimation_requests", "estimation_refusals", "estimations",
  "offmarket_requests", "nda_requests", "arcova_waitlist", "mandate_requests", "mandates_requests", "mandats",
  "elena_unanswered", "chatbot_logs", "email_preferences", "email_preferences_jetons",
  // Mesures
  "tracking_events", "property_views", "form_events", "csp_reports",
  // Contacts et affaires
  "crm_contacts", "crm_affaires", "crm_parties", "crm_historique", "crm_fusions", "crm_doublons_ecartes",
  "crm_controles", "crm_controles_manuels", "crm_sanctions_revues", "crm_validations", "crm_demandes", "crm_imports",
  "crm_vues_contacts", "crm_envois", "crm_envois_journal", "crm_recherche_details", "crm_vendeurs_partis", "crm_vendeurs_relances", "rendez_vous",
  "effacements", "property_search_private",
  // Conformite
  "kyc_dossiers", "kyc_beneficiaires", "kyc_pieces", "kyc_filtrages", "kyc_alertes", "kyc_copies_hors_ligne", "kyc_parcours_attentes",
  "journal_acces_conformite", "conformite_reglages", "conformite_documents_signes", "envois_documents_client",
  "registre_incidents_donnees", "registre_demandes_autorites",
  // Biens : partie interne, ventes et agents
  "properties_offmarket", "offmarket_audit_log", "mapa_historical_sales", "mapa_sales_agents", "documents",
  // Espace vendeur
  "vendeur_acces", "vendeur_demandes", "vendeur_etapes", "vendeur_visites", "vendeur_vues_immotop", "vendeurs_relances", "vendeurs_suivi",
  "liens_proprietaires", "avis_prix_proprietaires",
  // Envois et estimations
  "email_log", "email_envois", "email_envoi_destinataires",
  "estimation_avis", "estimation_envois", "estimation_envois_journal", "estimation_visite_journal", "estimation_raisons_journal",
  // Administration et securite
  "admin_auth_log", "admin_connections", "admin_alerts", "admin_nav_prefs", "admin_menu_preferences", "admin_taches", "admin_taches_cochees",
  "agency_admins", "bo_audit_log", "push_abonnements", "rate_limits", "rapports_quotidiens", "controles_fuite",
  "security_journal", "securite_alertes", "securite_evenements",
  // Copies de sauvegarde
  "leads_backup_20261002", "leads_notifications_backup_20261002", "estimation_requests_backup_20261002",
  "offmarket_requests_backup_20261002", "mandats_backup_20261002",
  "chatbot_logs_sauvegarde_20261005", "property_views_sauvegarde_20261005", "tracking_events_sauvegarde_20261005",
  "tmp_property_images_import", "tmp_property_images_import_sauvegarde_20261005", "mapa_historical_sales_sauvegarde_agent_20261006",
  "mandats_sauvegarde_78", "property_search_private_sauvegarde_78",
  "email_preferences_sauvegarde_81", "email_preferences_sauvegarde_81b", "elena_textes_sauvegarde_83",
  "offmarket_prix_sauvegarde_80f",
  "blog_posts_avant_28", "blog_posts_sauvegarde_tirets_20261006", "properties_mandate_type_avant_30",
  "properties_sauvegarde_etape0_20261206", "properties_sauvegarde_titres_20261006",
  // Travail interne : couts, reglages, registres, suivi des taches et des mesures
  "conformite_compteurs", "registre_controles_internes", "registre_formations", "registre_reprise_dossiers", "registre_veille",
  "sanctions_entrees", "sanctions_listes", "crm_demandes_valeurs", "bien_avant_premiere",
  "email_modeles_textes", "email_modeles_textes_personnel", "email_reglages", "mapa_employer_settings",
  "claude_budget", "claude_credit", "claude_reminders", "claude_usage",
  "controle_google_quota", "controle_lock", "controle_results", "controle_runs", "cron_runs", "index_requests",
  "psi_runs", "seo_positions", "seo_positions_daily", "liens_clics", "reseaux_publications", "publications_semaine",
  // Lue par le site colonne par colonne ; la lecture entiere (« * »), qui
  // montrerait les colonnes internes, est refusee (SQL 18).
  "property_searches",
];

const CONTENU = "contenu du site, affiche a tous les visiteurs, aucune donnee de client";
const REFERENCE = "chiffres et reglages de reference de l'estimation, aucune donnee de client";
/** Tables sans donnee de client, dont la lecture publique est voulue ou sans danger, avec la raison. */
export const TABLES_PUBLIQUES = {
  properties: "biens publies (regle is_published), affiches sur le site",
  property_images: "photos des biens publies, affichees sur le site",
  reviews: "avis publies, affiches sur le site avec l'accord de leur auteur",
  blog_posts: CONTENU,
  blog_standard_ending: CONTENU,
  faqs: CONTENU,
  city_experiences: CONTENU,
  city_photos: CONTENU,
  coups_de_coeur: CONTENU,
  ordre_affichage: CONTENU,
  quiz: CONTENU,
  site_content: CONTENU,
  site_design_tokens: CONTENU,
  listing_templates: "modeles de textes d'annonces, aucune donnee de client",
  interest_rates: "taux publies par les banques et la BCE",
  commune_baseline: REFERENCE,
  vdl_quartier_baseline: REFERENCE,
  lu_market_prices_by_commune: REFERENCE,
  observatoire_prix_annonces: REFERENCE,
  prix_officiels_imports: REFERENCE,
  prix_officiels_lignes: REFERENCE,
  marche_officiel_valeurs: REFERENCE,
  reglages_prix: REFERENCE,
  reglages_prix_historique: REFERENCE,
};

const SCHEMAS_HORS_API = /^(storage|auth|vault|cron|net|pg_temp|pg_catalog|information_schema|extensions|realtime|graphql)$/i;

/** Noms des tables creees par des textes SQL (commentaires retires, tables temporaires exclues). */
export function tablesDesSql(textes) {
  const noms = new Set();
  for (const texte of textes) {
    const sql = String(texte).replace(/\/\*[\s\S]*?\*\//g, " ").replace(/--[^\n]*/g, " ");
    for (const m of sql.matchAll(/\bCREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?!IF\s+NOT\b)(?:"?([a-z_]\w*)"?\.)?"?([a-z_]\w*)\b(?!"?\.)"?/gi)) {
      if (m[1] && SCHEMAS_HORS_API.test(m[1])) continue;
      noms.add(m[2].toLowerCase());
    }
  }
  return [...noms].sort();
}

/** Tables qui ne sont dans aucune des deux listes, ou qui sont dans les deux. */
export function tablesNonClassees(noms) {
  const privees = new Set(TABLES_PRIVEES);
  return noms.filter((n) => privees.has(n) === Object.hasOwn(TABLES_PUBLIQUES, n));
}

/**
 * Ce que dit une reponse de la base a une lecture avec la cle publique.
 * Seuls un refus de droit (42501) ou une liste vide prouvent que la table est
 * fermee. Tout le reste (panne, cle fausse, code inconnu) ne prouve rien.
 * @param {{ statut: number, code?: string | null, lignes?: number | null }} r
 * @returns {"lisible" | "fermee" | "absente" | "injoignable"}
 */
export function verdictLecture({ statut, code, lignes }) {
  if (code === "42501") return "fermee";
  if (code === "PGRST205" || code === "42P01") return "absente";
  if (code || statut < 200 || statut >= 300 || lignes == null || !Number.isFinite(lignes)) return "injoignable";
  return lignes > 0 ? "lisible" : "fermee";
}
