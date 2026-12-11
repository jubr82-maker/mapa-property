-- =====================================================================
-- SQL 52 : espace conformite utilisable (11 dec. 2026).
-- A executer par Julien APRES le SQL 51, dans l'editeur SQL de Supabase.
-- Rejouable sans risque (IF NOT EXISTS, ADD COLUMN IF NOT EXISTS, regles
-- et declencheurs supprimes puis recrees, une seule transaction).
-- Aucune donnee existante n'est modifiee : une table nouvelle (vide) et
-- deux colonnes nouvelles (vides).
--
-- Contenu :
--   1. Documents signes par le gerant (nomination, politique, evaluation
--      des risques) : date de signature, signataire, fichier chiffre dans
--      l'espace prive « conformite ». Ni modification ni suppression :
--      un nouveau depot remplace l'ancien a l'ecran, l'historique reste.
--   2. Relecture des modeles 02 (questionnaire societe) et 03 (notice) :
--      deux dates dans conformite_reglages.
--   3. Regles d'acces : administrateur seulement (is_mapa_admin()), rien
--      pour le public.
-- Controle final : un tableau, une ligne par point, OK ou ERREUR.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.conformite_reglages') IS NULL OR to_regprocedure('public.is_mapa_admin()') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 49 (CRM et conformite) et les fichiers de securite (is_mapa_admin).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Documents signes par le gerant
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conformite_documents_signes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document TEXT NOT NULL CHECK (document IN ('nomination', 'politique', 'evaluation')),
  signe_le DATE NOT NULL,
  signataire TEXT NOT NULL CHECK (char_length(signataire) BETWEEN 2 AND 120),
  -- Version de la politique (facultative).
  version TEXT CHECK (version IS NULL OR char_length(version) <= 40),
  -- Chemin du fichier CHIFFRE : organisation/<document>/<uuid>.enc (aucun nom).
  fichier_chemin TEXT NOT NULL UNIQUE
    CHECK (fichier_chemin ~ '^organisation/(nomination|politique|evaluation)/[0-9a-f-]{36}\.enc$'),
  fichier_type TEXT NOT NULL CHECK (fichier_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  fichier_octets INTEGER NOT NULL CHECK (fichier_octets > 0 AND fichier_octets <= 10485760),
  depose_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  depose_par TEXT NOT NULL,
  CONSTRAINT conformite_documents_signes_chemin_document CHECK (split_part(fichier_chemin, '/', 2) = document)
);
CREATE INDEX IF NOT EXISTS conformite_documents_signes_document ON public.conformite_documents_signes (document, depose_le DESC);

CREATE OR REPLACE FUNCTION public.mapa_documents_signes_non_modifiables()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Un document signe ne se modifie pas et ne se supprime pas : deposer une nouvelle version.' USING ERRCODE = 'insufficient_privilege';
END $$;
REVOKE ALL ON FUNCTION public.mapa_documents_signes_non_modifiables() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mapa_documents_signes_non_modifiables ON public.conformite_documents_signes;
CREATE TRIGGER mapa_documents_signes_non_modifiables BEFORE UPDATE OR DELETE ON public.conformite_documents_signes
  FOR EACH ROW EXECUTE FUNCTION public.mapa_documents_signes_non_modifiables();
DROP TRIGGER IF EXISTS mapa_documents_signes_non_vidables ON public.conformite_documents_signes;
CREATE TRIGGER mapa_documents_signes_non_vidables BEFORE TRUNCATE ON public.conformite_documents_signes
  FOR EACH STATEMENT EXECUTE FUNCTION public.mapa_documents_signes_non_modifiables();

-- ---------------------------------------------------------------------
-- 2. Relecture des modeles 02 et 03
-- ---------------------------------------------------------------------
ALTER TABLE public.conformite_reglages ADD COLUMN IF NOT EXISTS questionnaire_societe_relu_le DATE;
ALTER TABLE public.conformite_reglages ADD COLUMN IF NOT EXISTS notice_relue_le DATE;

-- ---------------------------------------------------------------------
-- 3. Regles d'acces : administrateur seulement
-- ---------------------------------------------------------------------
DO $$
DECLARE
  p RECORD;
BEGIN
  ALTER TABLE public.conformite_documents_signes ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.conformite_documents_signes FROM PUBLIC, anon;
  REVOKE UPDATE, DELETE, TRUNCATE ON public.conformite_documents_signes FROM authenticated;
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'conformite_documents_signes' AND policyname LIKE 'mapa52_%' LOOP
    EXECUTE format('DROP POLICY %I ON public.conformite_documents_signes', p.policyname);
  END LOOP;
  CREATE POLICY mapa52_admin_lecture ON public.conformite_documents_signes FOR SELECT TO authenticated USING ((SELECT public.is_mapa_admin()));
  CREATE POLICY mapa52_admin_ajout ON public.conformite_documents_signes FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_mapa_admin()));
END $$;

COMMIT;

-- Le site voit tout de suite la nouvelle table et les nouvelles colonnes.
NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou ERREUR par point
-- ---------------------------------------------------------------------
WITH points(ordre, point, ok, detail) AS (
  SELECT 1, 'table conformite_documents_signes : presente, RLS active, rien pour le public',
         k.oid IS NOT NULL AND k.relrowsecurity AND NOT has_table_privilege('anon', k.oid, 'SELECT') AND NOT has_table_privilege('anon', k.oid, 'INSERT'),
         CASE WHEN k.oid IS NULL THEN 'absente' WHEN NOT k.relrowsecurity THEN 'RLS non active' ELSE 'protegee' END
  FROM (SELECT to_regclass('public.conformite_documents_signes') AS oid) x
  LEFT JOIN pg_class k ON k.oid = x.oid
  UNION ALL
  SELECT 2, 'regles de conformite_documents_signes : toutes reservees a is_mapa_admin()',
         (SELECT count(*) FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename = 'conformite_documents_signes') = 2
         AND NOT EXISTS (SELECT 1 FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename = 'conformite_documents_signes'
                         AND COALESCE(po.qual, '') || COALESCE(po.with_check, '') !~ 'is_mapa_admin'),
         (SELECT count(*) FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename = 'conformite_documents_signes')::text || ' regle(s), 2 attendues'
  UNION ALL
  SELECT 3, 'documents signes : ni modification ni suppression (declencheurs)',
         EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = to_regclass('public.conformite_documents_signes') AND t.tgname = 'mapa_documents_signes_non_modifiables')
         AND EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid = to_regclass('public.conformite_documents_signes') AND t.tgname = 'mapa_documents_signes_non_vidables'),
         'declencheurs'
  UNION ALL
  SELECT 4, 'documents signes : modification et suppression retirees aux comptes connectes',
         NOT has_table_privilege('authenticated', 'public.conformite_documents_signes', 'UPDATE')
         AND NOT has_table_privilege('authenticated', 'public.conformite_documents_signes', 'DELETE'),
         'droits'
  UNION ALL
  SELECT 5, 'documents signes : chemin de fichier chiffre sans nom (organisation/<document>/<uuid>.enc)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = to_regclass('public.conformite_documents_signes') AND pg_get_constraintdef(k.oid) LIKE '%organisation/%'),
         'contrainte'
  UNION ALL
  SELECT 5 + n.i, 'colonne conformite_reglages.' || n.col,
         EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public' AND c.table_name = 'conformite_reglages' AND c.column_name = n.col),
         'ajoutee'
  FROM (VALUES (1, 'questionnaire_societe_relu_le'), (2, 'notice_relue_le')) AS n(i, col)
  UNION ALL
  SELECT 8, 'reglages : toujours une seule ligne (rien d''ajoute ni de retire)',
         (SELECT count(*) FROM public.conformite_reglages) = 1,
         (SELECT count(*) FROM public.conformite_reglages)::text || ' ligne(s)'
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision ; table vide seulement) :
--   DROP TABLE IF EXISTS public.conformite_documents_signes RESTRICT;
--   ALTER TABLE public.conformite_reglages DROP COLUMN IF EXISTS questionnaire_societe_relu_le, DROP COLUMN IF EXISTS notice_relue_le;
