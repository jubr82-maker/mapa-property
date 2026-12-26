-- =====================================================================
-- SQL 69 : menu de l'admin personnalise (27 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 68.
-- Strictement additif et rejouable. Sans ce script : le menu d'origine
-- s'affiche et « Personnaliser le menu » indique « Enregistrement pas encore
-- disponible ».
--
--   admin_menu_preferences : une ligne par utilisateur connecte, la
--   disposition de son menu (ordre, noms choisis, groupes crees) en JSON.
--   Aucune adresse de page n'y est gardee. Validation faite par le serveur
--   (lib/admin/menu-disposition.ts) avant toute ecriture.
--
-- Acces : RLS active. Chaque compte connecte lit, cree et modifie SA ligne
-- seulement (user_id = auth.uid()). Aucune regle de suppression. Rien pour
-- le public (anon). Supabase donne par defaut tous les droits aux nouveaux
-- tableaux : ils sont retires, puis seuls SELECT, INSERT et UPDATE sont
-- rendus aux comptes connectes.
--
-- Controle final (apres le COMMIT) : une ligne par verification, toutes
-- attendues a « present », sauf les lignes « absence de ... » qui
-- disent aussi « present » quand l'absence est bien constatee.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.admin_menu_preferences (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  layout jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.admin_menu_preferences IS
  'Disposition du menu de l''admin, une ligne par utilisateur (SQL 69, 27 dec. 2026). Ecrite par l''action serveur enregistrerMenuAction avec la session de l''utilisateur.';

ALTER TABLE public.admin_menu_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_menu_preferences_select ON public.admin_menu_preferences;
DROP POLICY IF EXISTS admin_menu_preferences_insert ON public.admin_menu_preferences;
DROP POLICY IF EXISTS admin_menu_preferences_update ON public.admin_menu_preferences;

CREATE POLICY admin_menu_preferences_select ON public.admin_menu_preferences
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY admin_menu_preferences_insert ON public.admin_menu_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY admin_menu_preferences_update ON public.admin_menu_preferences
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

-- Droits : tout retirer, puis rendre lecture, creation et modification aux
-- seuls comptes connectes.
REVOKE ALL ON TABLE public.admin_menu_preferences FROM PUBLIC;
REVOKE ALL ON TABLE public.admin_menu_preferences FROM anon;
REVOKE ALL ON TABLE public.admin_menu_preferences FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.admin_menu_preferences TO authenticated;

COMMIT;

-- Controle (lecture seule).
SELECT verification, CASE WHEN ok THEN 'present' ELSE 'absent' END AS resultat
FROM (
  SELECT 1 AS n, 'table admin_menu_preferences' AS verification,
    to_regclass('public.admin_menu_preferences') IS NOT NULL AS ok
  UNION ALL SELECT 2, 'RLS activee',
    COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.admin_menu_preferences')), false)
  UNION ALL SELECT 3, 'politique select (sa propre ligne)',
    EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_menu_preferences' AND policyname = 'admin_menu_preferences_select' AND cmd = 'SELECT' AND qual LIKE '%auth.uid()%')
  UNION ALL SELECT 4, 'politique insert (sa propre ligne)',
    EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_menu_preferences' AND policyname = 'admin_menu_preferences_insert' AND cmd = 'INSERT' AND with_check LIKE '%auth.uid()%')
  UNION ALL SELECT 5, 'politique update (sa propre ligne)',
    EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_menu_preferences' AND policyname = 'admin_menu_preferences_update' AND cmd = 'UPDATE' AND qual LIKE '%auth.uid()%' AND with_check LIKE '%auth.uid()%')
  UNION ALL SELECT 6, 'absence de politique delete',
    NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'admin_menu_preferences' AND cmd IN ('DELETE', 'ALL'))
  UNION ALL SELECT 7, 'authenticated : select',
    has_table_privilege('authenticated', 'public.admin_menu_preferences', 'SELECT')
  UNION ALL SELECT 8, 'authenticated : insert',
    has_table_privilege('authenticated', 'public.admin_menu_preferences', 'INSERT')
  UNION ALL SELECT 9, 'authenticated : update',
    has_table_privilege('authenticated', 'public.admin_menu_preferences', 'UPDATE')
  UNION ALL SELECT 10, 'absence de delete pour authenticated',
    NOT has_table_privilege('authenticated', 'public.admin_menu_preferences', 'DELETE')
  UNION ALL SELECT 11, 'absence de tout privilege pour anon',
    NOT has_table_privilege('anon', 'public.admin_menu_preferences', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.admin_menu_preferences', 'INSERT')
    AND NOT has_table_privilege('anon', 'public.admin_menu_preferences', 'UPDATE')
    AND NOT has_table_privilege('anon', 'public.admin_menu_preferences', 'DELETE')
    AND NOT has_table_privilege('anon', 'public.admin_menu_preferences', 'TRUNCATE')
    AND NOT has_table_privilege('anon', 'public.admin_menu_preferences', 'REFERENCES')
    AND NOT has_table_privilege('anon', 'public.admin_menu_preferences', 'TRIGGER')
) t
ORDER BY n;

-- RETOUR EN ARRIERE (menus personnalises perdus, menu d'origine pour tous) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.admin_menu_preferences;
-- COMMIT;
