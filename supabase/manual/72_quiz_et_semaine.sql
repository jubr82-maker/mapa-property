-- =====================================================================
-- SQL 72 : quiz et calendrier de la semaine des reseaux (27 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 71.
-- Strictement additif et rejouable. Sans ce script : seul le quiz
-- d'exemple est visible dans l'admin et rien ne peut etre enregistre.
--
--   quiz : question, reponses et explication en fr, en, de ; source du
--     chiffre ; « brouillon » tant que Julien n'a pas valide. Seul un quiz
--     « valide » a une page publique.
--   publications_semaine : jour, heure, format, mode, etapes faites, et
--     resultat d'une story note a la main (pourcentages A, B, C, D).
--     « code » : code du lien suivi de la publication (SQL 73).
--
-- Aucune donnee personnelle. Acces : RLS active, aucune politique ; seul le
-- serveur (service_role) lit et ecrit.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.quiz (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9][a-z0-9-]{2,58}[a-z0-9]$'),
  statut text NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon', 'valide')),
  contenu jsonb NOT NULL,
  bonne smallint NOT NULL CHECK (bonne BETWEEN 0 AND 3),
  source text NOT NULL DEFAULT '' CHECK (char_length(source) <= 200),
  cree_le timestamptz NOT NULL DEFAULT now(),
  maj_le timestamptz NOT NULL DEFAULT now(),
  valide_le timestamptz,
  CHECK (statut = 'brouillon' OR valide_le IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.publications_semaine (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{6,12}$'),
  quiz_id uuid REFERENCES public.quiz(id) ON DELETE SET NULL,
  titre text NOT NULL DEFAULT '' CHECK (char_length(titre) <= 120),
  format text NOT NULL CHECK (format IN ('story_quiz', 'story_fin', 'carrousel', 'reel')),
  langue text NOT NULL DEFAULT 'fr' CHECK (langue IN ('fr', 'en', 'de')),
  mode text NOT NULL CHECK (mode IN ('business_suite', 'instagram_main')),
  jour date NOT NULL,
  heure text NOT NULL CHECK (heure ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  etapes text[] NOT NULL DEFAULT '{}' CHECK (etapes <@ ARRAY['telecharger', 'copier', 'publier']::text[]),
  publiee_le timestamptz,
  resultats jsonb,
  resultats_le timestamptz,
  cree_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS publications_semaine_jour_idx ON public.publications_semaine (jour, heure);
CREATE INDEX IF NOT EXISTS publications_semaine_quiz_idx ON public.publications_semaine (quiz_id);

ALTER TABLE public.quiz ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publications_semaine ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.quiz, public.publications_semaine FROM PUBLIC;
REVOKE ALL ON TABLE public.quiz, public.publications_semaine FROM anon;
REVOKE ALL ON TABLE public.quiz, public.publications_semaine FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.quiz TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.publications_semaine TO service_role;

COMMIT;

-- Controle (lecture seule) : tout doit dire « present ».
WITH t(nom) AS (VALUES ('quiz'), ('publications_semaine'))
SELECT verification, CASE WHEN ok THEN 'present' ELSE 'absent' END AS resultat
FROM (
  SELECT 1 AS n, 'table ' || nom AS verification, to_regclass('public.' || nom) IS NOT NULL AS ok FROM t
  UNION ALL
  SELECT 2, 'RLS activee sur ' || nom, COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.' || nom)), false) FROM t
  UNION ALL
  SELECT 3, 'aucun droit pour anon sur ' || nom, NOT has_table_privilege('anon', 'public.' || nom, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') FROM t
  UNION ALL
  SELECT 4, 'aucun droit pour authenticated sur ' || nom, NOT has_table_privilege('authenticated', 'public.' || nom, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') FROM t
  UNION ALL
  SELECT 5, 'lecture et ajout par le serveur sur ' || nom, has_table_privilege('service_role', 'public.' || nom, 'SELECT') AND has_table_privilege('service_role', 'public.' || nom, 'INSERT') FROM t
) c
ORDER BY n, verification;

-- RETOUR EN ARRIERE (quiz et calendrier perdus) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.publications_semaine;
-- DROP TABLE IF EXISTS public.quiz;
-- COMMIT;
