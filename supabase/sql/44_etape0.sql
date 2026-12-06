-- =====================================================================
-- 44 ETAPE 0 : E-MAILS EN PANNE, CLAUDE, SAUVEGARDES, TRI DU FORMULAIRE,
--              PREFERENCES E-MAIL
-- MAPA Property, prepare le 2026-12-06. NON EXECUTE par Claude.
--
-- Cree (si absent) :
--   public.admin_alerts       alertes et accuses de l'admin : "j'ai traite
--                             les demandes recues pendant la panne"
--                             (cle email_outage) et verrou de l'e-mail de
--                             surconsommation Claude (cle claude_overuse:<jour>).
--   public.elena_unanswered   questions sans bonne reponse d'Elena, MASQUEES
--                             (e-mail, telephone, adresse, IBAN, nom), date,
--                             langue, date de traitement.
--   public.email_preferences  jeton personnel et preferences e-mail de chaque
--                             contact externe, date de desinscription totale.
--   fonctions email_preferences_get et email_preferences_set : seule porte
--                             d'entree publique, par jeton.
-- Verifie ou complete (si absent) :
--   public.claude_usage       consommation Claude par usage (Elena, traduction,
--                             import, recherche) : meme definition que le SQL 40,
--                             plus un index par usage et par date.
--   public.cron_runs          resultat des sauvegardes de la nuit (tache
--                             "backup") : meme definition que le SQL 06, plus
--                             un index par tache et par date. La sauvegarde y
--                             enregistre deja son resultat ; Sante du site le lit.
-- Reprise des donnees du formulaire d'annonce (rien n'est efface) :
--   0. copie integrale de public.properties dans
--      public.properties_sauvegarde_etape0_20261206 (une seule fois) ;
--   1. statut Vendu -> Publie avec le bandeau Vendu (Loue pour une location) ;
--      statut Retire -> Brouillon (deja invisible, reste invisible) ;
--   2. surface de reference -> surface principale du type quand elle est vide
--      (habitable, utile ou terrain) ;
--   3. places de garage -> emplacements interieurs ; charges de location ->
--      charges locatives ; total des emplacements quand il est vide ;
--   4. Prestations -> Atouts (francais), Usage actuel -> Affectation
--      (francais), seulement quand le champ d'arrivee est vide.
--   Les anciennes colonnes et cles restent en base, masquees dans l'admin.
-- Acces : RLS active sur chaque nouvelle table, rien pour le public (anon),
-- lecture et ecriture reservees a public.is_mapa_admin() ; le serveur ecrit
-- avec la cle service_role. Exception : les deux fonctions de preferences,
-- executables par anon, qui ne lisent et n'ecrivent QUE la ligne du jeton.
--
-- Mode d'emploi : coller ce fichier ENTIER dans l'editeur SQL Supabase,
-- puis Run. Resultat : UN seul tableau de controle, chaque ligne a OK.
-- Rejouable sans erreur. Retour arriere : en fin de fichier, en commentaire.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. Alertes de l'admin
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_alerts (
  key             TEXT PRIMARY KEY CHECK (length(key) BETWEEN 1 AND 120),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  acknowledged_at TIMESTAMPTZ,
  detail          JSONB
);

-- ---------------------------------------------------------------------
-- 2. Questions sans bonne reponse d'Elena (texte deja masque par le site)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.elena_unanswered (
  id              BIGSERIAL PRIMARY KEY,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  locale          TEXT NOT NULL DEFAULT 'fr' CHECK (locale IN ('fr', 'en', 'de')),
  question_masked TEXT NOT NULL CHECK (length(question_masked) BETWEEN 1 AND 500),
  handled_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_elena_unanswered_created_at ON public.elena_unanswered (created_at DESC);

-- ---------------------------------------------------------------------
-- 3. Preferences e-mail (jeton personnel, impossible a deviner)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.email_preferences (
  token            TEXT PRIMARY KEY CHECK (token ~ '^[A-Za-z0-9_-]{32}$'),
  email            TEXT NOT NULL UNIQUE CHECK (email = lower(email) AND length(email) <= 320),
  topics           TEXT[] NOT NULL DEFAULT ARRAY['biens', 'offmarket', 'journal', 'marche']::TEXT[],
  unsubscribed_all BOOLEAN NOT NULL DEFAULT false,
  unsubscribed_at  TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.email_preferences_get(p_token TEXT)
RETURNS TABLE (email TEXT, topics TEXT[], unsubscribed_all BOOLEAN, unsubscribed_at TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ep.email, ep.topics, ep.unsubscribed_all, ep.unsubscribed_at
  FROM public.email_preferences ep
  WHERE p_token ~ '^[A-Za-z0-9_-]{32}$' AND ep.token = p_token
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.email_preferences_set(p_token TEXT, p_topics TEXT[], p_unsubscribe_all BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_topics TEXT[];
  v_count  INTEGER;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[A-Za-z0-9_-]{32}$' THEN
    RETURN false;
  END IF;
  -- Sujets de la liste fermee seulement ; desinscription totale = aucun sujet.
  SELECT COALESCE(array_agg(t ORDER BY t), ARRAY[]::TEXT[]) INTO v_topics
  FROM unnest(COALESCE(p_topics, ARRAY[]::TEXT[])) AS t
  WHERE t IN ('biens', 'offmarket', 'journal', 'marche');
  UPDATE public.email_preferences
  SET topics           = CASE WHEN COALESCE(p_unsubscribe_all, false) THEN ARRAY[]::TEXT[] ELSE v_topics END,
      unsubscribed_all = COALESCE(p_unsubscribe_all, false),
      unsubscribed_at  = CASE WHEN COALESCE(p_unsubscribe_all, false) THEN now() ELSE NULL END,
      updated_at       = now()
  WHERE token = p_token;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count = 1;
END;
$$;

REVOKE ALL ON FUNCTION public.email_preferences_get(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.email_preferences_set(TEXT, TEXT[], BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_preferences_get(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.email_preferences_set(TEXT, TEXT[], BOOLEAN) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. Consommation Claude par usage (definition du SQL 40, si absente)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.claude_usage (
  id            BIGSERIAL PRIMARY KEY,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  usage         TEXT NOT NULL DEFAULT 'traduction',
  model         TEXT NOT NULL,
  input_tokens  INTEGER NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens INTEGER NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  cost_usd      NUMERIC(12, 6) NOT NULL DEFAULT 0,
  cost_eur      NUMERIC(12, 6),
  usd_per_eur   NUMERIC(10, 6),
  property_id   UUID,
  request_id    UUID
);
CREATE INDEX IF NOT EXISTS idx_claude_usage_created_at ON public.claude_usage (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_claude_usage_usage_created_at ON public.claude_usage (usage, created_at DESC);

-- ---------------------------------------------------------------------
-- 5. Resultat des sauvegardes (definition du SQL 06, si absente)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cron_runs (
  id         BIGSERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  task       TEXT NOT NULL,
  ok         BOOLEAN NOT NULL,
  detail     TEXT
);
CREATE INDEX IF NOT EXISTS idx_cron_runs_task_created_at ON public.cron_runs (task, created_at DESC);

-- ---------------------------------------------------------------------
-- 6. Regles d'acces (RLS) : admin seulement
-- ---------------------------------------------------------------------
ALTER TABLE public.admin_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.elena_unanswered ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.claude_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cron_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.admin_alerts FROM anon, authenticated;
REVOKE ALL ON public.elena_unanswered FROM anon, authenticated;
REVOKE ALL ON public.email_preferences FROM anon, authenticated;
REVOKE ALL ON SEQUENCE public.elena_unanswered_id_seq FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.admin_alerts TO authenticated;
GRANT SELECT, UPDATE ON public.elena_unanswered TO authenticated;
GRANT SELECT ON public.email_preferences TO authenticated;

DROP POLICY IF EXISTS admin_alerts_admin_read ON public.admin_alerts;
DROP POLICY IF EXISTS admin_alerts_admin_insert ON public.admin_alerts;
DROP POLICY IF EXISTS admin_alerts_admin_update ON public.admin_alerts;
DROP POLICY IF EXISTS elena_unanswered_admin_read ON public.elena_unanswered;
DROP POLICY IF EXISTS elena_unanswered_admin_update ON public.elena_unanswered;
DROP POLICY IF EXISTS email_preferences_admin_read ON public.email_preferences;

DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NOT NULL THEN
    CREATE POLICY admin_alerts_admin_read ON public.admin_alerts FOR SELECT TO authenticated USING (public.is_mapa_admin());
    CREATE POLICY admin_alerts_admin_insert ON public.admin_alerts FOR INSERT TO authenticated WITH CHECK (public.is_mapa_admin());
    CREATE POLICY admin_alerts_admin_update ON public.admin_alerts FOR UPDATE TO authenticated USING (public.is_mapa_admin()) WITH CHECK (public.is_mapa_admin());
    CREATE POLICY elena_unanswered_admin_read ON public.elena_unanswered FOR SELECT TO authenticated USING (public.is_mapa_admin());
    CREATE POLICY elena_unanswered_admin_update ON public.elena_unanswered FOR UPDATE TO authenticated USING (public.is_mapa_admin()) WITH CHECK (public.is_mapa_admin());
    CREATE POLICY email_preferences_admin_read ON public.email_preferences FOR SELECT TO authenticated USING (public.is_mapa_admin());
    -- claude_usage et cron_runs : regles des SQL 40 et 06 conservees ; recreees
    -- seulement si aucune regle n'existe (table creee ici).
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'claude_usage') THEN
      REVOKE ALL ON public.claude_usage FROM anon, authenticated;
      GRANT SELECT, INSERT ON public.claude_usage TO authenticated;
      GRANT USAGE ON SEQUENCE public.claude_usage_id_seq TO authenticated;
      CREATE POLICY claude_usage_admin_read ON public.claude_usage FOR SELECT TO authenticated USING (public.is_mapa_admin());
      CREATE POLICY claude_usage_admin_insert ON public.claude_usage FOR INSERT TO authenticated WITH CHECK (public.is_mapa_admin());
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cron_runs') THEN
      REVOKE ALL ON public.cron_runs FROM anon, authenticated;
      GRANT SELECT ON public.cron_runs TO authenticated;
      CREATE POLICY cron_runs_admin_read ON public.cron_runs FOR SELECT TO authenticated USING (public.is_mapa_admin());
    END IF;
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 7. Reprise des donnees du formulaire d'annonce (rien n'est efface)
-- ---------------------------------------------------------------------
-- 7.0 Copie de securite, une seule fois (jamais ecrasee si rejoue).
DO $$
BEGIN
  IF to_regclass('public.properties') IS NOT NULL AND to_regclass('public.properties_sauvegarde_etape0_20261206') IS NULL THEN
    CREATE TABLE public.properties_sauvegarde_etape0_20261206 AS TABLE public.properties;
    ALTER TABLE public.properties_sauvegarde_etape0_20261206 ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON public.properties_sauvegarde_etape0_20261206 FROM anon, authenticated;
  END IF;
END $$;

-- 7.1 Statut : Vendu -> Publie avec bandeau ; Retire -> Brouillon.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'properties' AND column_name = 'status') THEN
    IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'properties' AND column_name = 'status_banner') THEN
      UPDATE public.properties
      SET status_banner = CASE WHEN transaction = 'rent' THEN 'rented' ELSE 'sold' END
      WHERE status = 'sold' AND status_banner IS NULL;
    END IF;
    UPDATE public.properties SET status = 'published', is_published = true WHERE status = 'sold';
    UPDATE public.properties SET status = 'draft', is_published = false WHERE status = 'withdrawn';
  END IF;
END $$;

-- 7.2 Surface principale du type (habitable, utile ou terrain), si vide.
DO $$
BEGIN
  IF to_regclass('public.properties') IS NULL THEN RETURN; END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'properties' AND column_name = 'usable_surface') THEN
    UPDATE public.properties SET usable_surface = surface
    WHERE surface > 0 AND usable_surface IS NULL
      AND property_type IN ('local-commercial', 'bureau', 'immeuble-de-rapport', 'fonds-de-commerce', 'commerce', 'entrepot', 'parking', 'garage');
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'properties' AND column_name = 'land_surface') THEN
    UPDATE public.properties SET land_surface = surface
    WHERE surface > 0 AND land_surface IS NULL AND property_type = 'terrain';
  END IF;
  UPDATE public.properties SET living_surface = surface
  WHERE surface > 0 AND living_surface IS NULL
    AND COALESCE(property_type, '') NOT IN ('local-commercial', 'bureau', 'immeuble-de-rapport', 'fonds-de-commerce', 'commerce', 'entrepot', 'parking', 'garage', 'terrain');
END $$;

-- 7.3 et 7.4 Donnees du modele d'annonce (colonne listing_data, SQL 17).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'properties' AND column_name = 'listing_data') THEN
    RETURN;
  END IF;
  -- Garage -> emplacements interieurs.
  UPDATE public.properties
  SET listing_data = jsonb_set(listing_data, '{facts,parking_indoor}', listing_data #> '{facts,garage_spaces}', true)
  WHERE jsonb_typeof(listing_data #> '{facts,garage_spaces}') = 'number'
    AND COALESCE(jsonb_typeof(listing_data #> '{facts,parking_indoor}'), 'null') = 'null';
  -- Charges de location -> charges locatives (champ unique).
  UPDATE public.properties
  SET listing_data = jsonb_set(listing_data, '{facts,monthly_charges}', listing_data #> '{facts,rent_charges}', true)
  WHERE jsonb_typeof(listing_data #> '{facts,rent_charges}') = 'number'
    AND COALESCE(jsonb_typeof(listing_data #> '{facts,monthly_charges}'), 'null') = 'null';
  -- Total des emplacements, s'il est vide.
  UPDATE public.properties
  SET parking = COALESCE((listing_data #>> '{facts,parking_indoor}')::numeric, 0)::int + COALESCE((listing_data #>> '{facts,parking_outdoor}')::numeric, 0)::int
  WHERE parking IS NULL
    AND (jsonb_typeof(listing_data #> '{facts,parking_indoor}') = 'number' OR jsonb_typeof(listing_data #> '{facts,parking_outdoor}') = 'number');
  -- Prestations -> Atouts (francais), si les Atouts sont vides.
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'properties' AND column_name = 'amenities') THEN
    UPDATE public.properties
    SET listing_data = jsonb_set(listing_data, '{written,fr,highlights}', to_jsonb(amenities), true)
    WHERE listing_data ? 'written' AND (listing_data #> '{written,fr}') IS NOT NULL
      AND length(trim(COALESCE(amenities, ''))) > 0
      AND length(trim(COALESCE(listing_data #>> '{written,fr,highlights}', ''))) = 0;
  END IF;
  -- Usage actuel -> Affectation (francais), si l'Affectation est vide.
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'properties' AND column_name = 'current_use') THEN
    UPDATE public.properties
    SET listing_data = jsonb_set(listing_data, '{written,fr,affectation}', to_jsonb(current_use), true)
    WHERE listing_data ? 'written' AND (listing_data #> '{written,fr}') IS NOT NULL
      AND length(trim(COALESCE(current_use, ''))) > 0
      AND length(trim(COALESCE(listing_data #>> '{written,fr,affectation}', ''))) = 0;
  END IF;
END $$;

COMMIT;

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche) : chaque ligne doit afficher OK
-- ---------------------------------------------------------------------
WITH t(ordre, element, present) AS (
  VALUES
    (1, 'table admin_alerts (alertes de l''admin)', to_regclass('public.admin_alerts') IS NOT NULL),
    (2, 'table elena_unanswered (questions sans bonne reponse)', to_regclass('public.elena_unanswered') IS NOT NULL),
    (3, 'table email_preferences (jetons et preferences e-mail)', to_regclass('public.email_preferences') IS NOT NULL),
    (4, 'table claude_usage (consommation Claude par usage)', to_regclass('public.claude_usage') IS NOT NULL),
    (5, 'table cron_runs (resultat des sauvegardes)', to_regclass('public.cron_runs') IS NOT NULL),
    (6, 'fonction email_preferences_get (lecture par jeton)', to_regprocedure('public.email_preferences_get(text)') IS NOT NULL),
    (7, 'fonction email_preferences_set (ecriture par jeton)', to_regprocedure('public.email_preferences_set(text,text[],boolean)') IS NOT NULL),
    (8, 'RLS active sur les 5 tables',
        (SELECT count(*) = 5 FROM pg_class WHERE relrowsecurity AND oid IN (
          to_regclass('public.admin_alerts'), to_regclass('public.elena_unanswered'), to_regclass('public.email_preferences'),
          to_regclass('public.claude_usage'), to_regclass('public.cron_runs')))),
    (9, 'regles admin (is_mapa_admin) sur les nouvelles tables (6 attendues)',
        (SELECT count(*) >= 6 FROM pg_policies WHERE schemaname = 'public'
           AND tablename IN ('admin_alerts', 'elena_unanswered', 'email_preferences')
           AND (qual ILIKE '%is_mapa_admin%' OR with_check ILIKE '%is_mapa_admin%'))),
    (10, 'aucun acces direct du public (anon) aux nouvelles tables',
        NOT (has_table_privilege('anon', 'public.admin_alerts', 'SELECT') OR has_table_privilege('anon', 'public.elena_unanswered', 'SELECT')
          OR has_table_privilege('anon', 'public.email_preferences', 'SELECT') OR has_table_privilege('anon', 'public.email_preferences', 'UPDATE'))),
    (11, 'le public peut seulement appeler les 2 fonctions par jeton',
        has_function_privilege('anon', 'public.email_preferences_get(text)', 'EXECUTE')
          AND has_function_privilege('anon', 'public.email_preferences_set(text,text[],boolean)', 'EXECUTE')),
    (12, 'copie de securite des biens (properties_sauvegarde_etape0_20261206)', to_regclass('public.properties_sauvegarde_etape0_20261206') IS NOT NULL),
    (13, 'plus aucun bien au statut Vendu ni Retire',
        NOT EXISTS (SELECT 1 FROM public.properties WHERE status IN ('sold', 'withdrawn'))),
    (14, 'anciens biens Vendus : publies avec bandeau',
        NOT EXISTS (SELECT 1 FROM public.properties_sauvegarde_etape0_20261206 s JOIN public.properties p ON p.id = s.id
                    WHERE s.status = 'sold' AND (p.status <> 'published' OR p.status_banner IS NULL))),
    (15, 'aucun bien perdu (meme nombre que la copie)',
        (SELECT count(*) FROM public.properties) >= (SELECT count(*) FROM public.properties_sauvegarde_etape0_20261206)),
    (16, 'index claude_usage par usage et date', to_regclass('public.idx_claude_usage_usage_created_at') IS NOT NULL)
)
SELECT element, CASE WHEN present THEN 'OK' ELSE 'MANQUANT' END AS resultat
FROM t
ORDER BY ordre;

-- ---------------------------------------------------------------------
-- RETOUR ARRIERE (ne pas executer sauf decision) :
-- Biens : la copie integrale du 06/12/2026 permet de revenir en arriere :
--   UPDATE public.properties p SET status = s.status, is_published = s.is_published,
--     status_banner = s.status_banner, living_surface = s.living_surface,
--     usable_surface = s.usable_surface, land_surface = s.land_surface,
--     parking = s.parking, listing_data = s.listing_data
--   FROM public.properties_sauvegarde_etape0_20261206 s WHERE s.id = p.id;
-- Tables ajoutees (perte des alertes, questions et preferences) :
--   DROP FUNCTION IF EXISTS public.email_preferences_set(TEXT, TEXT[], BOOLEAN);
--   DROP FUNCTION IF EXISTS public.email_preferences_get(TEXT);
--   DROP TABLE IF EXISTS public.email_preferences;
--   DROP TABLE IF EXISTS public.elena_unanswered;
--   DROP TABLE IF EXISTS public.admin_alerts;
-- ---------------------------------------------------------------------
