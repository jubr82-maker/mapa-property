-- =====================================================================
-- 47 ETAPE 1C : ORDRE DU MENU DE L'ADMIN, PAUSE DU CONTROLE GOOGLE
-- MAPA Property, prepare le 2026-12-09. NON EXECUTE par Claude.
--
-- Ajoute (si absent) :
--   public.admin_nav_prefs   ordre du menu de chaque administrateur : une
--                            ligne par adresse e-mail de connexion, ordre en
--                            JSON, date de mise a jour.
-- Utilise sans rien changer (deja cree par le SQL 44) :
--   public.admin_alerts      la pause des demandes d'indexation apres un
--                            refus de Google y est enregistree sous la cle
--                            'controle_index_pause' (heure de reprise dans
--                            detail.until). Table deja reservee a l'admin :
--                            aucune table de plus n'est necessaire.
--
-- Acces a admin_nav_prefs : RLS active. Lecture et ecriture seulement pour un
-- administrateur (public.is_mapa_admin()) ET sur sa propre ligne (adresse
-- e-mail de sa session). Aucun acces pour le public. Pas de suppression.
-- Ce fichier, quand il est execute, n'efface et ne modifie AUCUNE donnee.
--
-- MODE D'EMPLOI (fichiers 39 a 46 deja executes)
--   Coller ce fichier ENTIER dans l'editeur SQL Supabase, puis Run.
--   Resultat : UN seul tableau ; chaque ligne doit afficher OK. Les lignes
--   A VERIFIER sont en haut.
-- Rejouable sans erreur. Retour arriere : en fin de fichier, en commentaire.
-- Sans ce fichier, le site fonctionne : menu dans l'ordre d'origine.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. Ordre du menu de chaque administrateur
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_nav_prefs (
  admin_email TEXT PRIMARY KEY CHECK (admin_email = lower(admin_email) AND length(admin_email) BETWEEN 3 AND 320),
  nav_order   JSONB CHECK (nav_order IS NULL OR (jsonb_typeof(nav_order) = 'object' AND pg_column_size(nav_order) <= 16384)),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_nav_prefs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.admin_nav_prefs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.admin_nav_prefs TO authenticated;
-- Sauvegarde de la nuit.
GRANT SELECT ON public.admin_nav_prefs TO service_role;

DROP POLICY IF EXISTS admin_nav_prefs_own_read ON public.admin_nav_prefs;
DROP POLICY IF EXISTS admin_nav_prefs_own_insert ON public.admin_nav_prefs;
DROP POLICY IF EXISTS admin_nav_prefs_own_update ON public.admin_nav_prefs;

DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NOT NULL THEN
    CREATE POLICY admin_nav_prefs_own_read ON public.admin_nav_prefs FOR SELECT TO authenticated
      USING ((SELECT public.is_mapa_admin()) AND admin_email = lower((SELECT auth.jwt() ->> 'email')));
    CREATE POLICY admin_nav_prefs_own_insert ON public.admin_nav_prefs FOR INSERT TO authenticated
      WITH CHECK ((SELECT public.is_mapa_admin()) AND admin_email = lower((SELECT auth.jwt() ->> 'email')));
    CREATE POLICY admin_nav_prefs_own_update ON public.admin_nav_prefs FOR UPDATE TO authenticated
      USING ((SELECT public.is_mapa_admin()) AND admin_email = lower((SELECT auth.jwt() ->> 'email')))
      WITH CHECK ((SELECT public.is_mapa_admin()) AND admin_email = lower((SELECT auth.jwt() ->> 'email')));
  END IF;
END $$;

COMMIT;

-- Le site voit tout de suite la nouvelle table.
NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou A VERIFIER
-- ---------------------------------------------------------------------
WITH elements(ordre, objet, existe, rls_active, regles, conforme) AS (
  VALUES
    (1, 'table admin_nav_prefs (ordre du menu)',
        to_regclass('public.admin_nav_prefs') IS NOT NULL,
        COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.admin_nav_prefs')), false),
        (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_nav_prefs'),
        (SELECT count(*) = 3
                AND bool_and(roles = ARRAY['authenticated']::NAME[])
                AND bool_and(COALESCE(qual, '') || COALESCE(with_check, '') ILIKE '%is_mapa_admin%')
                AND bool_and(COALESCE(qual, '') || COALESCE(with_check, '') ILIKE '%admin_email%')
                AND bool_and(COALESCE(qual, '') || COALESCE(with_check, '') ILIKE '%email%jwt%' OR COALESCE(qual, '') || COALESCE(with_check, '') ILIKE '%jwt%email%')
         FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_nav_prefs')),
    (2, 'admin_nav_prefs : aucun acces pour le public',
        to_regclass('public.admin_nav_prefs') IS NOT NULL,
        COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.admin_nav_prefs')), false),
        (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_nav_prefs' AND roles && ARRAY['anon', 'public']::NAME[]),
        to_regclass('public.admin_nav_prefs') IS NOT NULL
          AND NOT has_any_column_privilege('anon', to_regclass('public.admin_nav_prefs'), 'SELECT, INSERT, UPDATE')
          AND NOT has_table_privilege('anon', to_regclass('public.admin_nav_prefs'), 'DELETE, TRUNCATE')
          AND NOT has_table_privilege('authenticated', to_regclass('public.admin_nav_prefs'), 'DELETE, TRUNCATE')
          AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_nav_prefs' AND roles && ARRAY['anon', 'public']::NAME[])),
    (3, 'admin_alerts (pause du Controle Google, cle controle_index_pause)',
        to_regclass('public.admin_alerts') IS NOT NULL,
        COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.admin_alerts')), false),
        (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_alerts'),
        to_regclass('public.admin_alerts') IS NOT NULL
          AND (SELECT count(*) >= 3 AND bool_and(COALESCE(qual, '') || COALESCE(with_check, '') ILIKE '%is_mapa_admin%')
               FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_alerts' AND cmd IN ('SELECT', 'INSERT', 'UPDATE'))
          AND NOT has_any_column_privilege('anon', to_regclass('public.admin_alerts'), 'SELECT, INSERT, UPDATE'))
)
SELECT objet,
       CASE WHEN existe THEN 'oui' ELSE 'non' END AS existe,
       CASE WHEN rls_active THEN 'oui' ELSE 'non' END AS rls_active,
       regles,
       CASE WHEN COALESCE(conforme, false) THEN 'OK' ELSE 'A VERIFIER' END AS resultat
FROM elements
ORDER BY COALESCE(conforme, false), ordre;

-- ---------------------------------------------------------------------
-- RETOUR ARRIERE (ne pas executer sauf decision). Le site revient a l'ordre
-- d'origine du menu. La table et son contenu restent en place.
--   DROP POLICY IF EXISTS admin_nav_prefs_own_read ON public.admin_nav_prefs;
--   DROP POLICY IF EXISTS admin_nav_prefs_own_insert ON public.admin_nav_prefs;
--   DROP POLICY IF EXISTS admin_nav_prefs_own_update ON public.admin_nav_prefs;
-- Pause du Controle Google : rien a retirer (la ligne expire seule apres 24 h).
-- ---------------------------------------------------------------------
