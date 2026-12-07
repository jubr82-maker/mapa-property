-- =====================================================================
-- 46 ETAPE 1B : INDEXATION SUIVIE, PAGES VILLES, PURGE DU CONTROLE
-- MAPA Property, prepare le 2026-12-07. NON EXECUTE par Claude.
--
-- Ajoute (si absent) :
--   public.index_requests     heure et numero de la demande, dernier passage
--                             de Google, jour d'indexation.
--   public.city_experiences   « Notre experience ici » : un texte par langue
--                             et par commune, ecrit par Julien dans l'admin.
--   public.city_photos        photos de la commune. Une photo retiree est
--                             masquee, jamais effacee.
--   stockage property-images  dossier villes/ : envoi reserve a l'admin.
--   public.admin_connections  empreinte de la session : une connexion ne peut
--                             plus etre notee deux fois.
--   public.email_log          d'ou part chaque envoi (site en ligne, essai).
-- Fonction appelee par la tache de nuit (cle de service seulement) :
--   controle_results_purge    retire les resultats du controle de plus de 90
--                             jours et les passages de plus de 12 mois, en
--                             gardant TOUJOURS le dernier controle complet du
--                             site et le dernier controle complet de Google.
--
-- Acces : RLS active. Le public lit seulement ce qui s'affiche sur les pages
-- villes : textes et photos non masquees. Ecriture : public.is_mapa_admin().
-- Ce fichier, quand il est execute, n'efface AUCUNE donnee. Il recopie
-- seulement l'heure deja connue des anciennes demandes d'indexation.
--
-- MODE D'EMPLOI (fichiers 39, 43, 44 et 45 deja executes)
--   AVANT la mise en ligne : coller ce fichier ENTIER dans l'editeur SQL
--   Supabase, puis Run. Resultat : UN seul tableau, chaque ligne a OK. Les
--   lignes MANQUANT sont en haut.
-- Rejouable sans erreur. Retour arriere : en fin de fichier, en commentaire.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 1. Demandes d'indexation suivies
-- ---------------------------------------------------------------------
ALTER TABLE public.index_requests ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ;
ALTER TABLE public.index_requests ADD COLUMN IF NOT EXISTS request_count INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public.index_requests ADD COLUMN IF NOT EXISTS previous_requested_at TIMESTAMPTZ;
ALTER TABLE public.index_requests ADD COLUMN IF NOT EXISTS last_crawl_at TIMESTAMPTZ;
ALTER TABLE public.index_requests ADD COLUMN IF NOT EXISTS indexed_on DATE;

-- Heure des anciennes demandes : celle de l'enregistrement, si c'est le meme jour.
UPDATE public.index_requests
SET requested_at = updated_at
WHERE requested_at IS NULL
  AND (updated_at AT TIME ZONE 'Europe/Luxembourg')::DATE = requested_on;

-- Le controle de la nuit (serveur) note les passages de Google.
GRANT SELECT, UPDATE ON public.index_requests TO service_role;

-- ---------------------------------------------------------------------
-- 2. Pages villes : experience et photos de Julien
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.city_experiences (
  city_slug  TEXT PRIMARY KEY CHECK (city_slug ~ '^[a-z0-9-]{1,80}$'),
  text_fr    TEXT CHECK (length(text_fr) <= 6000),
  text_en    TEXT CHECK (length(text_en) <= 6000),
  text_de    TEXT CHECK (length(text_de) <= 6000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.city_photos (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  city_slug  TEXT NOT NULL CHECK (city_slug ~ '^[a-z0-9-]{1,80}$'),
  url        TEXT NOT NULL CHECK (url ~ '^https://' AND length(url) <= 1000),
  path       TEXT NOT NULL UNIQUE CHECK (path ~ '^villes/' AND length(path) <= 300),
  width      INTEGER CHECK (width > 0),
  height     INTEGER CHECK (height > 0),
  alt_fr     TEXT CHECK (length(alt_fr) <= 160),
  alt_en     TEXT CHECK (length(alt_en) <= 160),
  alt_de     TEXT CHECK (length(alt_de) <= 160),
  position   INTEGER NOT NULL DEFAULT 0,
  hidden     BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_city_photos_city ON public.city_photos (city_slug, position);

ALTER TABLE public.city_experiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.city_photos ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.city_experiences FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.city_photos FROM PUBLIC, anon, authenticated, service_role;

-- Public : les seules colonnes utiles a la page. Admin : pas de suppression.
GRANT SELECT (city_slug, text_fr, text_en, text_de) ON public.city_experiences TO anon;
GRANT SELECT (id, city_slug, url, width, height, alt_fr, alt_en, alt_de, position, hidden, created_at) ON public.city_photos TO anon;
GRANT SELECT, INSERT, UPDATE ON public.city_experiences TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.city_photos TO authenticated;
-- Sauvegarde de la nuit.
GRANT SELECT ON public.city_experiences TO service_role;
GRANT SELECT ON public.city_photos TO service_role;

DROP POLICY IF EXISTS city_experiences_public_read ON public.city_experiences;
DROP POLICY IF EXISTS city_experiences_admin_read ON public.city_experiences;
DROP POLICY IF EXISTS city_experiences_admin_insert ON public.city_experiences;
DROP POLICY IF EXISTS city_experiences_admin_update ON public.city_experiences;
DROP POLICY IF EXISTS city_photos_public_read ON public.city_photos;
DROP POLICY IF EXISTS city_photos_admin_read ON public.city_photos;
DROP POLICY IF EXISTS city_photos_admin_insert ON public.city_photos;
DROP POLICY IF EXISTS city_photos_admin_update ON public.city_photos;

CREATE POLICY city_experiences_public_read ON public.city_experiences FOR SELECT TO anon USING (true);
CREATE POLICY city_photos_public_read ON public.city_photos FOR SELECT TO anon USING (NOT hidden);
DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NOT NULL THEN
    CREATE POLICY city_experiences_admin_read ON public.city_experiences FOR SELECT TO authenticated USING ((SELECT public.is_mapa_admin()));
    CREATE POLICY city_experiences_admin_insert ON public.city_experiences FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_mapa_admin()));
    CREATE POLICY city_experiences_admin_update ON public.city_experiences FOR UPDATE TO authenticated USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()));
    CREATE POLICY city_photos_admin_read ON public.city_photos FOR SELECT TO authenticated USING ((SELECT public.is_mapa_admin()));
    CREATE POLICY city_photos_admin_insert ON public.city_photos FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_mapa_admin()));
    CREATE POLICY city_photos_admin_update ON public.city_photos FOR UPDATE TO authenticated USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()));
  END IF;
END $$;

-- Envoi des photos : dossier villes/ du stockage deja utilise pour les biens.
-- Si Supabase refuse ce droit, le reste du fichier s'applique quand meme.
DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NOT NULL THEN
    DROP POLICY IF EXISTS city_photos_storage_insert ON storage.objects;
    CREATE POLICY city_photos_storage_insert ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'property-images' AND name LIKE 'villes/%' AND (SELECT public.is_mapa_admin()));
  END IF;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'stockage : regle a creer dans Storage, Policies';
END $$;

-- ---------------------------------------------------------------------
-- 3. Une connexion notee une seule fois
-- ---------------------------------------------------------------------
ALTER TABLE public.admin_connections ADD COLUMN IF NOT EXISTS session_hash TEXT CHECK (length(session_hash) <= 80);
CREATE UNIQUE INDEX IF NOT EXISTS uq_admin_connections_session ON public.admin_connections (session_hash) WHERE session_hash IS NOT NULL;

-- ---------------------------------------------------------------------
-- 4. Panne des e-mails : d'ou part chaque envoi
-- ---------------------------------------------------------------------
ALTER TABLE public.email_log ADD COLUMN IF NOT EXISTS source TEXT CHECK (length(source) <= 40);

-- ---------------------------------------------------------------------
-- 5. Purge du controle de chaque nuit
-- ---------------------------------------------------------------------
-- Passages gardes quoi qu'il arrive : le dernier complet de chaque sorte.
-- Effacer un passage efface aussi ses resultats : meme protection.
CREATE OR REPLACE FUNCTION public.controle_results_purge()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_keep  BIGINT[];
  v_count INTEGER;
BEGIN
  SELECT COALESCE(array_agg(k.id), '{}') INTO v_keep
  FROM (SELECT DISTINCT ON (kind) id FROM public.controle_runs WHERE state = 'done' ORDER BY kind, id DESC) k;
  DELETE FROM public.controle_results
  WHERE created_at < now() - INTERVAL '90 days' AND run_id <> ALL (v_keep);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  DELETE FROM public.controle_runs
  WHERE started_at < now() - INTERVAL '12 months' AND id <> ALL (v_keep);
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.controle_results_purge() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.controle_results_purge() TO service_role;

COMMIT;

-- Le site voit tout de suite les nouvelles tables, colonnes et fonction.
NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, rien n'est modifie) : OK ou MANQUANT
-- ---------------------------------------------------------------------
WITH elements(ordre, element, present) AS (
  VALUES
    (1, 'demandes d''indexation : 5 colonnes de suivi',
        (SELECT count(*) = 5 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'index_requests'
           AND column_name IN ('requested_at', 'request_count', 'previous_requested_at', 'last_crawl_at', 'indexed_on'))),
    (2, 'demandes d''indexation : fermees au public', NOT has_any_column_privilege('anon', to_regclass('public.index_requests'), 'SELECT, INSERT, UPDATE')),
    (3, 'table city_experiences (Notre experience ici)', to_regclass('public.city_experiences') IS NOT NULL),
    (4, 'table city_photos (photos des communes)', to_regclass('public.city_photos') IS NOT NULL),
    (5, 'RLS active sur les 2 nouvelles tables',
        (SELECT count(*) = 2 FROM pg_class WHERE relrowsecurity AND oid IN (to_regclass('public.city_experiences'), to_regclass('public.city_photos')))),
    (6, 'ecriture et lecture admin (is_mapa_admin) : 6 regles',
        (SELECT count(*) = 6 FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('city_experiences', 'city_photos')
           AND roles = ARRAY['authenticated']::NAME[] AND COALESCE(qual, '') || COALESCE(with_check, '') ILIKE '%is_mapa_admin%')),
    (7, 'lecture publique : textes et photos non masquees, rien d''autre',
        (SELECT count(*) = 2 AND bool_and(cmd = 'SELECT') AND bool_or(tablename = 'city_photos' AND qual ILIKE '%not hidden%')
         FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('city_experiences', 'city_photos') AND roles && ARRAY['anon', 'public']::NAME[])),
    (8, 'le public ne peut ni ajouter, ni modifier, ni supprimer',
        NOT has_any_column_privilege('anon', to_regclass('public.city_experiences'), 'INSERT, UPDATE')
          AND NOT has_any_column_privilege('anon', to_regclass('public.city_photos'), 'INSERT, UPDATE')
          AND NOT has_table_privilege('anon', to_regclass('public.city_experiences'), 'DELETE, TRUNCATE')
          AND NOT has_table_privilege('anon', to_regclass('public.city_photos'), 'DELETE, TRUNCATE')),
    (9, 'stockage : envoi des photos des communes reserve a l''admin',
        EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'city_photos_storage_insert' AND with_check ILIKE '%is_mapa_admin%')),
    (10, 'connexions : empreinte de session, une seule ligne par session',
        EXISTS (SELECT 1 FROM pg_index i WHERE i.indexrelid = to_regclass('public.uq_admin_connections_session') AND i.indisunique AND i.indisvalid)),
    (11, 'journal des e-mails : origine de chaque envoi',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'email_log' AND column_name = 'source')),
    (12, 'fonction controle_results_purge (nuit, 90 jours)', to_regprocedure('public.controle_results_purge()') IS NOT NULL),
    (13, 'fonction controle_results_purge : serveur seulement',
        (SELECT count(*) = 1 AND bool_and(has_function_privilege('service_role', p.oid, 'EXECUTE')
                  AND NOT has_function_privilege('anon', p.oid, 'EXECUTE') AND NOT has_function_privilege('authenticated', p.oid, 'EXECUTE'))
         FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'controle_results_purge'))
)
SELECT element, CASE WHEN present THEN 'OK' ELSE 'MANQUANT' END AS resultat
FROM elements
ORDER BY COALESCE(present, false), ordre;

-- ---------------------------------------------------------------------
-- SI LA LIGNE "stockage" AFFICHE "MANQUANT" : Supabase, Storage, Policies,
-- bucket property-images, New policy, INSERT, role authenticated, condition :
--   bucket_id = 'property-images' AND name LIKE 'villes/%' AND (SELECT public.is_mapa_admin())
--
-- RETOUR ARRIERE (ne pas executer sauf decision). Le site continue sans ces
-- elements. Les tables, les colonnes et leur contenu restent en place.
--   DROP FUNCTION IF EXISTS public.controle_results_purge();
--   DROP INDEX IF EXISTS public.uq_admin_connections_session;
--   DROP POLICY IF EXISTS city_photos_storage_insert ON storage.objects;
--   DROP POLICY IF EXISTS city_experiences_public_read ON public.city_experiences;
--   DROP POLICY IF EXISTS city_photos_public_read ON public.city_photos;
-- ---------------------------------------------------------------------
