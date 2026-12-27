-- =====================================================================
-- SQL 71 : taches du jour de la page Aujourd'hui (27 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 70.
-- Strictement additif et rejouable. Sans ce script : la page affiche les
-- taches automatiques, mais aucune coche n'est gardee et l'ajout rapide
-- est ferme.
--
--   admin_taches : taches ajoutees a la main. Le texte est CHIFFRE par le
--     serveur (il peut citer un client) ; la base refuse un texte en clair.
--   admin_taches_cochees : taches automatiques cochees, par jour. La cle
--     designe une ligne (avis, affaire, dossier, publication), sans nom.
--
-- Acces : RLS active, aucune politique ; seul le serveur (service_role) lit
-- et ecrit, apres controle de la session admin.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.admin_taches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  libelle text NOT NULL CHECK (libelle LIKE 'f1:%' AND char_length(libelle) <= 2000),
  cree_le timestamptz NOT NULL DEFAULT now(),
  faite_le timestamptz
);
CREATE INDEX IF NOT EXISTS admin_taches_faite_idx ON public.admin_taches (faite_le, cree_le);

CREATE TABLE IF NOT EXISTS public.admin_taches_cochees (
  cle text NOT NULL CHECK (cle ~ '^[a-z]{3,12}:[A-Za-z0-9_-]{1,80}$'),
  jour date NOT NULL,
  coche_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (cle, jour)
);
CREATE INDEX IF NOT EXISTS admin_taches_cochees_jour_idx ON public.admin_taches_cochees (jour);

ALTER TABLE public.admin_taches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_taches_cochees ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_taches, public.admin_taches_cochees FROM PUBLIC;
REVOKE ALL ON TABLE public.admin_taches, public.admin_taches_cochees FROM anon;
REVOKE ALL ON TABLE public.admin_taches, public.admin_taches_cochees FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_taches TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_taches_cochees TO service_role;

COMMIT;

-- Controle (lecture seule) : tout doit dire « present ».
WITH t(nom) AS (VALUES ('admin_taches'), ('admin_taches_cochees'))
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

-- RETOUR EN ARRIERE (taches ajoutees et coches perdues) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.admin_taches_cochees;
-- DROP TABLE IF EXISTS public.admin_taches;
-- COMMIT;
