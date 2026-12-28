-- NOTE COMME DEJA EXECUTE le 24/12/2026 : copie exacte de docs/emails-clients/sql-propose.sql, rangee ici le 28/12/2026 (audit, G22). Ne pas relancer.
-- =====================================================================
-- Exécuté le 24/12/2026
-- SQL 61 : e-mails clients utilisables (24 dec. 2026). Execute par Julien dans
-- Supabase, avec deux ajouts de sa part : le GRANT a authenticated sur la
-- nouvelle table (juste apres le REVOKE) et les lignes de controle 6 a 8.
-- A executer par Julien APRES le SQL 60, dans l'editeur SQL de Supabase.
-- Strictement additif : colonnes et table nouvelles, rien n'est modifie ni
-- efface. Rejouable sans erreur (IF NOT EXISTS), une seule transaction.
--
-- Contenu :
--   1. Contacts :
--      - client_mapa : « Client : transaction conclue avec MAPA Property »,
--        coche par Julien (vente, achat ou location reellement conclus),
--        avec la date et qui l'a fait (la trace detaillee est au journal) ;
--      - connu_personnellement : « Je le connais personnellement »
--        (non par defaut), choisit la version « Personnel » des e-mails.
--   2. email_modeles_textes_personnel : textes « Personnel » modifies par
--      Julien, par modele et par langue (meme forme que
--      email_modeles_textes, qui garde les textes « General »).
--   3. email_envoi_destinataires.version : version choisie a la main pour
--      un contact d'un envoi (« personnel » ou « general ») ; vide = selon
--      « Je le connais personnellement ».
--   4. Regles d'acces de la nouvelle table : administrateur seulement.
-- Controle final apres le COMMIT : un tableau, 8 lignes OK attendues.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.email_modeles_textes') IS NULL OR to_regclass('public.email_envoi_destinataires') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 60 (e-mails clients).';
  END IF;
END $$;

-- 1. Contacts
ALTER TABLE public.crm_contacts
  ADD COLUMN IF NOT EXISTS client_mapa BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS client_mapa_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS client_mapa_par TEXT CHECK (client_mapa_par IS NULL OR char_length(client_mapa_par) BETWEEN 1 AND 200),
  ADD COLUMN IF NOT EXISTS connu_personnellement BOOLEAN NOT NULL DEFAULT false;

-- 2. Textes « Personnel »
CREATE TABLE IF NOT EXISTS public.email_modeles_textes_personnel (
  modele TEXT NOT NULL CHECK (modele ~ '^[a-z][a-z-]{1,40}$'),
  langue TEXT NOT NULL CHECK (langue IN ('fr', 'en', 'de', 'lb')),
  objet TEXT NOT NULL CHECK (char_length(objet) BETWEEN 1 AND 300),
  paragraphes JSONB NOT NULL CHECK (jsonb_typeof(paragraphes) = 'array' AND jsonb_array_length(paragraphes) BETWEEN 1 AND 12),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_par TEXT NOT NULL CHECK (char_length(modifie_par) BETWEEN 1 AND 200),
  PRIMARY KEY (modele, langue)
);

-- 3. Version choisie a la main pour un destinataire
ALTER TABLE public.email_envoi_destinataires
  ADD COLUMN IF NOT EXISTS version TEXT CHECK (version IS NULL OR version IN ('personnel', 'general'));

-- 4. Regles d'acces (comme les tables du SQL 60)
ALTER TABLE public.email_modeles_textes_personnel ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.email_modeles_textes_personnel FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.email_modeles_textes_personnel TO authenticated;
DROP POLICY IF EXISTS mapa61_admin_tout ON public.email_modeles_textes_personnel;
CREATE POLICY mapa61_admin_tout ON public.email_modeles_textes_personnel FOR ALL TO authenticated
  USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()));
REVOKE TRUNCATE ON public.email_modeles_textes_personnel FROM authenticated;

COMMIT;

-- ---------------------------------------------------------------------
-- Controle (apres le COMMIT) : 8 lignes OK attendues.
-- ---------------------------------------------------------------------
SELECT n, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat
FROM (
  SELECT 1 AS n, 'contacts : client_mapa, client_mapa_le, client_mapa_par' AS point,
         (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name IN ('client_mapa', 'client_mapa_le', 'client_mapa_par')) = 3 AS ok
  UNION ALL
  SELECT 2, 'contacts : connu_personnellement, non par defaut',
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'connu_personnellement' AND column_default = 'false')
  UNION ALL
  SELECT 3, 'contacts : client_mapa non par defaut (aucun contact marque par ce script)',
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'client_mapa' AND column_default = 'false')
  UNION ALL
  SELECT 4, 'table email_modeles_textes_personnel : RLS active, rien pour le public',
         (SELECT k.relrowsecurity FROM pg_class k WHERE k.oid = 'public.email_modeles_textes_personnel'::regclass)
         AND NOT has_table_privilege('anon', 'public.email_modeles_textes_personnel', 'SELECT')
         AND (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'email_modeles_textes_personnel') = 1
  UNION ALL
  SELECT 5, 'destinataires : colonne version (personnel ou general)',
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'email_envoi_destinataires' AND column_name = 'version')
  UNION ALL
  SELECT 6, 'droits de authenticated sur email_modeles_textes_personnel (lecture, ajout, modification, suppression)',
         has_table_privilege('authenticated', 'public.email_modeles_textes_personnel', 'SELECT')
         AND has_table_privilege('authenticated', 'public.email_modeles_textes_personnel', 'INSERT')
         AND has_table_privilege('authenticated', 'public.email_modeles_textes_personnel', 'UPDATE')
         AND has_table_privilege('authenticated', 'public.email_modeles_textes_personnel', 'DELETE')
  UNION ALL
  SELECT 7, 'droits de authenticated sur crm_contacts.client_mapa et connu_personnellement',
         has_column_privilege('authenticated', 'public.crm_contacts', 'client_mapa', 'SELECT')
         AND has_column_privilege('authenticated', 'public.crm_contacts', 'client_mapa', 'UPDATE')
         AND has_column_privilege('authenticated', 'public.crm_contacts', 'connu_personnellement', 'SELECT')
         AND has_column_privilege('authenticated', 'public.crm_contacts', 'connu_personnellement', 'UPDATE')
  UNION ALL
  SELECT 8, 'droits de authenticated sur email_envoi_destinataires.version',
         has_column_privilege('authenticated', 'public.email_envoi_destinataires', 'version', 'SELECT')
         AND has_column_privilege('authenticated', 'public.email_envoi_destinataires', 'version', 'UPDATE')
) t
ORDER BY n;

-- ---------------------------------------------------------------------
-- RETOUR EN ARRIERE (a lancer seulement si besoin, efface ce que le SQL 61
-- a ajoute : les marquages « client » et « connu », les textes Personnel
-- enregistres et les versions choisies a la main sont alors perdus).
-- ---------------------------------------------------------------------
-- BEGIN;
-- ALTER TABLE public.email_envoi_destinataires DROP COLUMN IF EXISTS version;
-- DROP TABLE IF EXISTS public.email_modeles_textes_personnel;
-- ALTER TABLE public.crm_contacts
--   DROP COLUMN IF EXISTS connu_personnellement,
--   DROP COLUMN IF EXISTS client_mapa_par,
--   DROP COLUMN IF EXISTS client_mapa_le,
--   DROP COLUMN IF EXISTS client_mapa;
-- COMMIT;
