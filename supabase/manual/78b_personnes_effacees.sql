-- =====================================================================
-- 78b PERSONNES EFFACEES : UN IMPORT OU UNE REPRISE NE LES RAMENE PAS
-- MAPA Property, prepare le 2026-12-28 (audit, defaut A8). NON EXECUTE par
-- Claude.
--
-- A quoi ca sert : quand une personne est effacee, le fichier Apimo et les
-- anciennes demandes peuvent encore la contenir. Cette table garde son
-- EMPREINTE (calculee avec la cle du site : on ne peut pas retrouver le nom,
-- l'e-mail ni le telephone) et la date. L'import et la reprise ignorent les
-- lignes qui portent cette empreinte, sauf une demande recue APRES
-- l'effacement.
--
-- Ce que ca change : cree la table public.effacements, vide.
-- Ce que ca ne change pas : aucune table existante, aucune donnee.
--
-- QUAND : AVANT la mise en ligne, apres le SQL 78. Si la mise en ligne passe
-- d'abord, rien ne casse : l'anonymisation, l'outil d'effacement, l'import
-- Apimo et la reprise s'arretent avec un message, sans rien ecrire.
--
-- MODE D'EMPLOI : coller ce fichier ENTIER dans l'editeur SQL de Supabase,
-- puis Run. Resultat : un seul tableau, quatre lignes OK. Rejouable.
-- =====================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.effacements (
  empreinte TEXT PRIMARY KEY CHECK (empreinte LIKE 'h1:%' AND length(empreinte) <= 200),
  efface_le TIMESTAMPTZ NOT NULL
);

ALTER TABLE public.effacements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.effacements FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.effacements TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- CONTROLE (lecture seule)
SELECT n, point, CASE WHEN ok THEN 'OK' ELSE 'A VERIFIER' END AS resultat
FROM (
  SELECT 1 AS n, 'table effacements' AS point, to_regclass('public.effacements') IS NOT NULL AS ok
  UNION ALL SELECT 2, 'RLS active', (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.effacements'::regclass)
  UNION ALL SELECT 3, 'aucune regle d''acces', NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'effacements')
  UNION ALL SELECT 4, 'rien pour le public ni les comptes connectes',
    NOT has_table_privilege('anon', 'public.effacements', 'SELECT, INSERT, UPDATE, DELETE')
    AND NOT has_table_privilege('authenticated', 'public.effacements', 'SELECT, INSERT, UPDATE, DELETE')
) t
ORDER BY n;

-- RETOUR EN ARRIERE (les personnes effacees pourraient revenir par un import) :
--   DROP TABLE IF EXISTS public.effacements;
