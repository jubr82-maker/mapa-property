-- =====================================================================
-- 80 : FERMER LA LECTURE PUBLIQUE DE L'ESPACE PRIVE « documents »
-- MAPA Property, audit du 28 decembre 2026 (defaut E1). A lancer par Julien.
--
-- A QUOI IL SERT
--   Une ancienne regle (documents_storage_public_read, mai 2026) laisse
--   n'importe qui lister et ouvrir les fichiers ranges dans l'espace prive
--   « documents » (page Documents de l'admin). Ce fichier la retire.
--
-- CE QU'IL CHANGE
--   1. Retire toute regle qui laisse lire « documents » sans etre admin.
--   2. Recree la regle de l'admin : ajouter, lire, effacer, comptes de la
--      liste seulement (public.is_mapa_admin()).
--   3. Remet l'espace en prive s'il ne l'etait plus.
--
-- CE QU'IL NE CHANGE PAS
--   Aucun fichier ni aucune ligne effaces. L'autre espace, celui au nom
--   presque identique avec un D majuscule (conditions generales du site),
--   est public expres : il n'est pas touche. Les espaces des photos, des
--   offres off-market et de la conformite ne sont pas modifies, seulement
--   controles dans le tableau de fin.
--
-- QUAND LE LANCER
--   Tout de suite, avant ou apres la mise en ligne : la page Documents ouvre
--   deja les fichiers par un lien signe du serveur (60 minutes), qui ne
--   depend pas de cette regle. Relancable sans risque.
--
-- COMMENT VERIFIER
--   1. Coller le fichier entier dans l'editeur SQL, Run : le tableau affiche
--      en fin de passage ne doit contenir que des « OK ».
--   2. Une ligne « ERREUR : a faire dans Storage, Policies » veut dire que
--      Supabase a refuse le droit a l'editeur. Ouvrir alors Storage, puis
--      Policies, et retirer a la main la regle nommee sur cette ligne.
--   3. Dans l'admin, page Documents : ajouter un document d'essai, l'ouvrir,
--      puis le supprimer.
--
-- RETOUR EN ARRIERE
--   Aucun : rouvrir la lecture remettrait la faille. Si la page Documents ne
--   marche plus, verifier la double authentification du compte, puis
--   relancer ce fichier (il recree la regle de l'admin).
-- =====================================================================

BEGIN;

DO $$
DECLARE
  r record;
BEGIN
  IF to_regclass('storage.objects') IS NULL OR to_regclass('storage.buckets') IS NULL THEN
    RAISE EXCEPTION 'Stockage Supabase absent : rien n''a ete modifie';
  END IF;
  IF to_regprocedure('public.is_mapa_admin()') IS NULL THEN
    RAISE EXCEPTION 'public.is_mapa_admin() absente : rien n''a ete modifie';
  END IF;

  -- Un refus de droits annule tout ce bloc interieur : la regle de l'admin
  -- n'est jamais retiree sans etre recreee.
  BEGIN
    DROP POLICY IF EXISTS "documents_storage_public_read" ON storage.objects;

    -- La meme lecture ouverte sous un autre nom (regle ajoutee a la main).
    FOR r IN
      SELECT policyname FROM pg_policies p
      WHERE p.schemaname = 'storage' AND p.tablename = 'objects'
        AND p.policyname <> 'documents_storage_admin_write'
        AND (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) LIKE '%''documents''%'
        AND (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) NOT ILIKE '%is_mapa_admin%'
        AND NOT EXISTS (
          SELECT 1 FROM storage.buckets b
          WHERE b.id <> 'documents'
            AND (coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '')) LIKE '%' || quote_literal(b.id) || '%')
    LOOP
      EXECUTE format('DROP POLICY %I ON storage.objects', r.policyname);
    END LOOP;

    DROP POLICY IF EXISTS "documents_storage_admin_write" ON storage.objects;
    CREATE POLICY "documents_storage_admin_write"
      ON storage.objects FOR ALL TO authenticated
      USING (bucket_id = 'documents' AND public.is_mapa_admin())
      WITH CHECK (bucket_id = 'documents' AND public.is_mapa_admin());

    UPDATE storage.buckets SET public = false WHERE id = 'documents' AND public;
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE WARNING 'Droits insuffisants sur le stockage : voir le tableau de fin, a faire dans Storage, Policies.';
  END;
END $$;

COMMIT;

-- ---------------------------------------------------------------------
-- VERIFICATION (seul tableau affiche)
-- ---------------------------------------------------------------------
WITH regles AS (
  SELECT policyname, cmd, permissive, roles,
         coalesce(qual, '') || ' ' || coalesce(with_check, '') AS cond
  FROM pg_policies
  WHERE schemaname = 'storage' AND tablename = 'objects'
),
prives (id) AS (
  SELECT id FROM storage.buckets WHERE NOT public
  UNION
  VALUES ('documents'), ('conformite'), ('offmarket-photos')
),
lignes AS (
  SELECT 1 AS ordre, 'espace prive' AS controle, p.id AS objet,
         CASE WHEN b.id IS NULL THEN 'OK (espace absent)'
              WHEN b.public THEN 'ERREUR : espace public, a rendre prive dans Storage'
              ELSE 'OK' END AS resultat
  FROM prives p LEFT JOIN storage.buckets b ON b.id = p.id
  UNION ALL
  SELECT 2, 'aucune regle ouverte sur cet espace', p.id,
         coalesce('ERREUR : a faire dans Storage, Policies, retirer ' || string_agg(r.policyname, ', '), 'OK')
  FROM prives p
  LEFT JOIN regles r
    ON r.permissive = 'PERMISSIVE'
   AND r.roles && ARRAY['public', 'anon', 'authenticated']::name[]
   AND r.cond NOT ILIKE '%is_mapa_admin%'
   AND r.cond LIKE '%' || quote_literal(p.id) || '%'
  GROUP BY p.id
  UNION ALL
  SELECT 3, 'aucune regle ouverte sans espace precise', 'storage.objects',
         coalesce('ERREUR : a faire dans Storage, Policies, retirer ' || string_agg(r.policyname, ', '), 'OK')
  FROM (SELECT 1) x
  LEFT JOIN regles r
    ON r.permissive = 'PERMISSIVE'
   AND r.roles && ARRAY['public', 'anon', 'authenticated']::name[]
   AND r.cond NOT ILIKE '%is_mapa_admin%'
   AND NOT EXISTS (SELECT 1 FROM storage.buckets b WHERE r.cond LIKE '%' || quote_literal(b.id) || '%')
  UNION ALL
  SELECT 4, 'regle de l''admin presente', 'documents_storage_admin_write',
         CASE WHEN EXISTS (SELECT 1 FROM regles r WHERE r.policyname = 'documents_storage_admin_write'
                             AND r.cmd = 'ALL' AND r.cond ILIKE '%is_mapa_admin%')
              THEN 'OK' ELSE 'ERREUR : a faire dans Storage, Policies' END
)
SELECT controle::text, objet::text, resultat::text
FROM lignes
ORDER BY ordre, objet;
