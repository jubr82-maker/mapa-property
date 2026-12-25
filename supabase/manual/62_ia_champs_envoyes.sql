-- =====================================================================
-- SQL 62 : journal des appels IA, liste des champs envoyes (25 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 61.
-- Strictement additif : une colonne nouvelle, rien n'est modifie ni efface.
-- Rejouable sans erreur. Sans ce script, le site fonctionne normalement :
-- le journal garde alors la date, la fonction et le cout, sans la liste.
--
-- claude_usage.champs : NOMS des champs envoyes (« question », « title »),
-- jamais leur contenu.
-- Controle final : 2 lignes OK attendues.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.claude_usage') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 40 (consommation Claude).';
  END IF;
END $$;

ALTER TABLE public.claude_usage ADD COLUMN IF NOT EXISTS champs TEXT[];

COMMIT;

SELECT n, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat
FROM (
  SELECT 1 AS n, 'claude_usage : colonne champs' AS point,
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'claude_usage' AND column_name = 'champs') AS ok
  UNION ALL
  SELECT 2, 'claude_usage : RLS toujours active, rien pour le public',
         (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.claude_usage'::regclass) AND NOT has_table_privilege('anon', 'public.claude_usage', 'SELECT')
) t
ORDER BY n;

-- RETOUR EN ARRIERE (seulement si besoin : la liste des champs est perdue) :
-- BEGIN;
-- ALTER TABLE public.claude_usage DROP COLUMN IF EXISTS champs;
-- COMMIT;
