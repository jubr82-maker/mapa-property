-- =====================================================================
-- SQL 73 : compteur de clics des liens suivis /l/<code> (27 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 72.
-- Strictement additif et rejouable. Sans ce script : les liens menent deja
-- a la bonne page, mais aucun clic n'est compte.
--
--   liens_clics : un nombre par code et par jour. Ni adresse IP, ni
--     appareil, ni heure precise, ni aucune donnee personnelle.
--   lien_clic(code) : ajoute 1 au compteur du jour (heure de Luxembourg).
--
-- Acces : RLS active, aucune politique ; table et fonction reservees au
-- serveur (service_role).
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.liens_clics (
  code text NOT NULL CHECK (code ~ '^[a-z0-9_-]{4,80}$'),
  jour date NOT NULL,
  nombre integer NOT NULL DEFAULT 0 CHECK (nombre >= 0),
  PRIMARY KEY (code, jour)
);
CREATE INDEX IF NOT EXISTS liens_clics_jour_idx ON public.liens_clics (jour);

ALTER TABLE public.liens_clics ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.liens_clics FROM PUBLIC;
REVOKE ALL ON TABLE public.liens_clics FROM anon;
REVOKE ALL ON TABLE public.liens_clics FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.liens_clics TO service_role;

CREATE OR REPLACE FUNCTION public.lien_clic(p_code text)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $$
  INSERT INTO public.liens_clics AS c (code, jour, nombre)
  VALUES (p_code, (now() AT TIME ZONE 'Europe/Luxembourg')::date, 1)
  ON CONFLICT (code, jour) DO UPDATE SET nombre = c.nombre + 1;
$$;
REVOKE ALL ON FUNCTION public.lien_clic(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.lien_clic(text) FROM anon;
REVOKE ALL ON FUNCTION public.lien_clic(text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.lien_clic(text) TO service_role;

COMMIT;

-- Controle (lecture seule) : tout doit dire « present ».
SELECT verification, CASE WHEN ok THEN 'present' ELSE 'absent' END AS resultat
FROM (
  SELECT 1 AS n, 'table liens_clics' AS verification, to_regclass('public.liens_clics') IS NOT NULL AS ok
  UNION ALL
  SELECT 2, 'RLS activee sur liens_clics', COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.liens_clics')), false)
  UNION ALL
  SELECT 3, 'aucun droit pour ' || r || ' sur liens_clics', NOT has_table_privilege(r, 'public.liens_clics', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') FROM (VALUES ('anon'), ('authenticated')) x(r)
  UNION ALL
  SELECT 4, 'fonction lien_clic', to_regprocedure('public.lien_clic(text)') IS NOT NULL
  UNION ALL
  SELECT 5, 'fonction lien_clic fermee a ' || r, NOT has_function_privilege(r, 'public.lien_clic(text)', 'EXECUTE') FROM (VALUES ('anon'), ('authenticated')) x(r)
  UNION ALL
  SELECT 6, 'fonction lien_clic ouverte au serveur', has_function_privilege('service_role', 'public.lien_clic(text)', 'EXECUTE')
) c
ORDER BY n, verification;

-- RETOUR EN ARRIERE (compteurs perdus) :
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.lien_clic(text);
-- DROP TABLE IF EXISTS public.liens_clics;
-- COMMIT;
