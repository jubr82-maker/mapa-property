-- =====================================================================
-- 85 : UN MEME ENVOI DE FORMULAIRE N'EST ENREGISTRE QU'UNE FOIS
-- MAPA Property, audit du 28 decembre 2026 (defaut F32). A lancer par Julien.
--
-- A QUOI IL SERT
--   Si la connexion coupe juste apres l'enregistrement d'une demande, le
--   visiteur recommence et la demande arrive en double. Chaque envoi porte
--   maintenant un numero au hasard ; la base refuse le meme numero deux fois.
--
-- CE QU'IL CHANGE
--   Ajoute la colonne envoi_id (vide sur les lignes existantes) et un index
--   unique, sur les tables leads et estimation_requests.
--
-- CE QU'IL NE CHANGE PAS
--   Aucune ligne existante modifiee ni effacee, aucun droit d'acces change.
--
-- QUAND LE LANCER
--   Avant ou apres la mise en ligne. Tant qu'il n'est pas lance, le site
--   enregistre les demandes comme aujourd'hui, sans cette protection.
--   Relancable sans risque.
--
-- COMMENT VERIFIER
--   Le tableau affiche en fin de passage ne doit contenir que des « OK ».
--
-- RETOUR EN ARRIERE
--   ALTER TABLE public.leads DROP COLUMN IF EXISTS envoi_id;
--   ALTER TABLE public.estimation_requests DROP COLUMN IF EXISTS envoi_id;
--   NOTIFY pgrst, 'reload schema';
-- =====================================================================

BEGIN;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['leads', 'estimation_requests'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE WARNING 'Table % absente : rien a faire pour elle', t;
      CONTINUE;
    END IF;
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS envoi_id uuid', t);
    EXECUTE format('CREATE UNIQUE INDEX IF NOT EXISTS %I ON public.%I (envoi_id) WHERE envoi_id IS NOT NULL', t || '_envoi_id_unique', t);
    EXECUTE format('COMMENT ON COLUMN public.%I.envoi_id IS %L', t, 'Numero au hasard de l''envoi du formulaire : evite un double enregistrement (SQL 85)');
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ---------------------------------------------------------------------
-- VERIFICATION (seul tableau affiche)
-- ---------------------------------------------------------------------
SELECT x.t AS table_concernee,
       CASE
         WHEN to_regclass('public.' || x.t) IS NULL THEN 'OK (table absente)'
         WHEN EXISTS (SELECT 1 FROM information_schema.columns c
                      WHERE c.table_schema = 'public' AND c.table_name = x.t AND c.column_name = 'envoi_id')
          AND EXISTS (SELECT 1 FROM pg_indexes i
                      WHERE i.schemaname = 'public' AND i.tablename = x.t AND i.indexname = x.t || '_envoi_id_unique')
         THEN 'OK' ELSE 'ERREUR : colonne ou index absent' END AS resultat
FROM (VALUES ('leads'), ('estimation_requests')) AS x(t)
ORDER BY 1;
