-- =====================================================================
-- SQL 66 : publications reseaux sociaux (25 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 65.
-- Strictement additif et rejouable. Aucune donnee personnelle de client.
-- Sans ce script : le calendrier propose et les images s'affichent avec la
-- mention « A valider » ; rien ne peut etre valide ni partage.
-- Une ligne par publication touchee ; ligne absente = valeurs proposees.
-- Controle final : 3 lignes OK attendues.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.reseaux_publications (
  cle TEXT PRIMARY KEY CHECK (cle ~ '^[a-z_]{3,40}-[a-z]{3,20}$'),
  prevue_le DATE,
  statut TEXT NOT NULL DEFAULT 'a_valider' CHECK (statut IN ('a_valider', 'validee', 'publiee')),
  valide_par TEXT,
  valide_le TIMESTAMPTZ,
  textes JSONB NOT NULL DEFAULT '{}'::jsonb,
  publiee_le TIMESTAMPTZ,
  notifiee_le TIMESTAMPTZ,
  CHECK (statut = 'a_valider' OR valide_le IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS reseaux_publications_prevue_idx ON public.reseaux_publications (prevue_le);

ALTER TABLE public.reseaux_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reseaux_publications FROM PUBLIC, anon, authenticated;

COMMIT;

SELECT n, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat
FROM (
  SELECT 1 AS n, 'table reseaux_publications' AS point, to_regclass('public.reseaux_publications') IS NOT NULL AS ok
  UNION ALL SELECT 2, 'RLS active', (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.reseaux_publications'::regclass)
  UNION ALL SELECT 3, 'rien pour le public ni les comptes connectes', NOT has_table_privilege('anon', 'public.reseaux_publications', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.reseaux_publications', 'SELECT')
) t
ORDER BY n;

-- RETOUR EN ARRIERE (validations, dates et textes modifies perdus) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.reseaux_publications;
-- COMMIT;
