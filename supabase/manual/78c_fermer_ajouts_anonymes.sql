-- =====================================================================
-- 78c AJOUTS ANONYMES : UN ROBOT NE PEUT PLUS ECRIRE DIRECTEMENT EN BASE
-- MAPA Property, prepare le 2026-12-28 (audit, defaut A5). NON EXECUTE par
-- Claude.
--
-- A quoi ca sert : d'anciennes regles, faites pour l'ancien site v28 et pour
-- les premiers formulaires de mai, laissent n'importe qui ajouter des lignes
-- dans les demandes de clients avec la cle publique, sans passer par
-- l'anti-robots. L'ancien site n'est plus en ligne. Le site actuel ecrit par
-- le serveur, avec la cle du serveur : aucune de ces regles ne lui sert.
--
-- Ce que ca change : retire les regles d'ajout ouvertes aux visiteurs sur neuf
-- tables, et retire a la cle publique le droit d'ajouter, de modifier et
-- d'effacer sur ces tables.
-- Ce que ca ne change pas : aucune ligne n'est touchee. La lecture et les
-- regles des comptes admin (is_mapa_admin) restent les memes.
--
-- QUAND : a tout moment, avant ou apres la mise en ligne. Une table absente
-- est ignoree.
--
-- MODE D'EMPLOI : coller ce fichier ENTIER dans l'editeur SQL de Supabase,
-- puis Run. Resultat : un seul tableau, une ligne par table. Attendu : OK ou
-- SANS OBJET partout. Rejouable. Ensuite, envoyer une demande d'essai depuis
-- le formulaire de contact du site : elle doit arriver dans l'admin.
-- =====================================================================

BEGIN;

DO $$
DECLARE
  r RECORD;
  t TEXT;
BEGIN
  -- Regles connues, par leur nom.
  FOR r IN
    SELECT * FROM (VALUES
      ('leads', 'leads_insert_borne'),
      ('leads', 'anon insert leads'),
      ('arcova_waitlist', 'arcova_waitlist_insert_borne'),
      ('arcova_waitlist', 'arcova_waitlist_insert_public'),
      ('arcova_waitlist', 'arcova_public_insert'),
      ('arcova_waitlist', 'anon insert arcova'),
      ('nda_requests', 'nda_requests_insert_public'),
      ('mandate_requests', 'mandate_requests_insert_public'),
      ('mandates_requests', 'anon_insert_mandates_requests'),
      ('offmarket_requests', 'offmarket_requests_public_insert'),
      ('estimation_requests', 'estimation_requests_insert_anon'),
      ('property_views', 'pv_public_insert'),
      ('tracking_events', 'tracking_events_insert_anon')
    ) AS v(tbl, pol)
  LOOP
    IF to_regclass('public.' || r.tbl) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.pol, r.tbl);
    END IF;
  END LOOP;

  FOREACH t IN ARRAY ARRAY['leads', 'arcova_waitlist', 'nda_requests', 'mandate_requests', 'mandates_requests',
                           'offmarket_requests', 'estimation_requests', 'property_views', 'tracking_events'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      CONTINUE;
    END IF;
    -- Meme genre de regle sous un autre nom : ajout ouvert aux visiteurs.
    FOR r IN
      SELECT policyname FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t AND cmd = 'INSERT'
        AND roles && ARRAY['anon', 'public']::name[]
        AND coalesce(with_check, '') NOT ILIKE '%is_mapa_admin%'
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', r.policyname, t);
    END LOOP;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon', t);
  END LOOP;
END $$;

COMMIT;

-- CONTROLE (lecture seule)
SELECT v.t AS table_controlee,
       CASE WHEN c.oid IS NULL THEN 'SANS OBJET (table absente)'
            WHEN NOT c.relrowsecurity THEN 'A VERIFIER : protection par ligne inactive'
            WHEN has_table_privilege('anon', c.oid, 'INSERT, UPDATE, DELETE') OR has_any_column_privilege('anon', c.oid, 'INSERT, UPDATE')
              THEN 'A VERIFIER : la cle publique garde un droit d''ecriture'
            WHEN EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = v.t
                           AND p.cmd IN ('INSERT', 'ALL') AND p.roles && ARRAY['anon', 'public']::name[]
                           AND coalesce(p.qual, '') || coalesce(p.with_check, '') NOT ILIKE '%is_mapa_admin%')
              THEN 'A VERIFIER : une regle d''ecriture reste ouverte'
            ELSE 'OK' END AS resultat,
       (SELECT string_agg(p.policyname || ' (' || p.cmd || ')', ', ' ORDER BY p.policyname)
          FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = v.t) AS regles_restantes
FROM unnest(ARRAY['leads', 'arcova_waitlist', 'nda_requests', 'mandate_requests', 'mandates_requests',
                  'offmarket_requests', 'estimation_requests', 'property_views', 'tracking_events']) AS v(t)
LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || v.t)
ORDER BY 2 DESC, 1;

-- RETOUR EN ARRIERE (rouvre l'ajout aux robots ; a ne faire que si une demande
-- d'essai n'arrive plus dans l'admin, et en le disant) :
--   GRANT INSERT ON public.leads TO anon;
--   CREATE POLICY leads_insert_borne ON public.leads FOR INSERT TO anon
--     WITH CHECK (email IS NOT NULL AND char_length(email) <= 254);
