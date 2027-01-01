-- =====================================================================
-- 95 ESPACE PROPRIETAIRE PAR LIEN PRIVE
-- À exécuter par Julien après test local par Claude, après le SQL 94
-- MAPA Property. Ecrit le 2027-01-02. Pas encore execute, pas encore teste
-- sur une vraie base.
-- AJOUTE deux tables. Ne modifie rien d'existant. Rejouable. Sans ce
-- script : la page Suivi d'un bien dit que la mise a jour de la base est a
-- faire, et la page du proprietaire repond « lien non valable ».
--
--   liens_proprietaires : un lien prive par bien. Seule l'empreinte SHA-256
--     du jeton est gardee, jamais le jeton. Date de creation, de fin, de
--     revocation et de derniere ouverture. Un seul lien ouvert par bien.
--   avis_prix_proprietaires : l'avis de Julien sur le prix, montre au
--     proprietaire, en francais, en anglais et en allemand.
--
-- Acces : RLS active ; comptes connectes : administrateur avec double
-- authentification seulement (public.is_mapa_admin()) ; rien pour anon. La
-- page du proprietaire passe par le serveur du site, qui ne lit que le bien
-- du lien.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NULL THEN
    RAISE EXCEPTION 'Fonction public.is_mapa_admin() absente : rien n''est fait.';
  END IF;
  IF to_regclass('public.properties') IS NULL THEN
    RAISE EXCEPTION 'Table properties absente : rien n''est fait.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.liens_proprietaires (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  empreinte text NOT NULL CONSTRAINT liens_proprietaires_empreinte_unique UNIQUE CONSTRAINT liens_proprietaires_empreinte_sha256 CHECK (empreinte ~ '^[0-9a-f]{64}$'),
  cree_le timestamptz NOT NULL DEFAULT now(),
  expire_le timestamptz NOT NULL,
  revoque_le timestamptz,
  derniere_ouverture_le timestamptz,
  CONSTRAINT liens_proprietaires_duree CHECK (expire_le > cree_le AND expire_le <= cree_le + interval '7 months')
);
-- Un seul lien ouvert par bien : le nouveau remplace l'ancien.
CREATE UNIQUE INDEX IF NOT EXISTS liens_proprietaires_un_ouvert_idx ON public.liens_proprietaires (property_id) WHERE revoque_le IS NULL;
CREATE INDEX IF NOT EXISTS liens_proprietaires_bien_idx ON public.liens_proprietaires (property_id);

CREATE TABLE IF NOT EXISTS public.avis_prix_proprietaires (
  property_id uuid PRIMARY KEY REFERENCES public.properties(id) ON DELETE CASCADE,
  texte_fr text CONSTRAINT avis_prix_fr_court CHECK (char_length(texte_fr) BETWEEN 1 AND 2000),
  texte_en text CONSTRAINT avis_prix_en_court CHECK (char_length(texte_en) BETWEEN 1 AND 2000),
  texte_de text CONSTRAINT avis_prix_de_court CHECK (char_length(texte_de) BETWEEN 1 AND 2000),
  maj_le timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.liens_proprietaires ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.avis_prix_proprietaires ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.liens_proprietaires FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.avis_prix_proprietaires FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.liens_proprietaires TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.avis_prix_proprietaires TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.liens_proprietaires TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.avis_prix_proprietaires TO service_role;

DROP POLICY IF EXISTS mapa95_liens_admin ON public.liens_proprietaires;
CREATE POLICY mapa95_liens_admin ON public.liens_proprietaires FOR ALL TO authenticated
  USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()));
DROP POLICY IF EXISTS mapa95_avis_admin ON public.avis_prix_proprietaires;
CREATE POLICY mapa95_avis_admin ON public.avis_prix_proprietaires FOR ALL TO authenticated
  USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()));

COMMIT;

SELECT n || '. ' || point AS controle, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, 'OK' AS attendu
FROM (
  SELECT 1 AS n, 'deux tables presentes' AS point,
    to_regclass('public.liens_proprietaires') IS NOT NULL AND to_regclass('public.avis_prix_proprietaires') IS NOT NULL AS ok
  UNION ALL SELECT 2, 'RLS active sur les deux tables',
    (SELECT count(*) = 2 FROM pg_class WHERE relrowsecurity AND oid IN (to_regclass('public.liens_proprietaires'), to_regclass('public.avis_prix_proprietaires')))
  UNION ALL SELECT 3, 'une regle par table, reservee a is_mapa_admin()',
    (SELECT count(*) = 2 AND count(DISTINCT tablename) = 2 AND bool_and(roles = '{authenticated}' AND qual ILIKE '%is_mapa_admin()%' AND with_check ILIKE '%is_mapa_admin()%') FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('liens_proprietaires', 'avis_prix_proprietaires'))
  UNION ALL SELECT 4, 'rien pour le public',
    NOT EXISTS (
      SELECT 1 FROM unnest(ARRAY['public.liens_proprietaires', 'public.avis_prix_proprietaires']) AS t, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) AS d
      WHERE has_table_privilege('anon', t, d))
  UNION ALL SELECT 5, 'lecture et ecriture par le serveur',
    (SELECT bool_and(has_table_privilege('service_role', t, d)) FROM unnest(ARRAY['public.liens_proprietaires', 'public.avis_prix_proprietaires']) AS t, unnest(ARRAY['SELECT', 'INSERT', 'UPDATE']) AS d)
  UNION ALL SELECT 6, 'jeton jamais garde en clair : empreinte seule, controlee par la base',
    EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('public.liens_proprietaires') AND conname = 'liens_proprietaires_empreinte_sha256')
    AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'liens_proprietaires' AND column_name IN ('jeton', 'token', 'lien'))
  UNION ALL SELECT 7, 'duree limitee et un seul lien ouvert par bien',
    EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('public.liens_proprietaires') AND conname = 'liens_proprietaires_duree')
    AND to_regclass('public.liens_proprietaires_un_ouvert_idx') IS NOT NULL
  UNION ALL SELECT 8, 'bien supprime : lien et avis supprimes avec lui',
    (SELECT count(*) = 2 FROM pg_constraint WHERE contype = 'f' AND confdeltype = 'c' AND conrelid IN (to_regclass('public.liens_proprietaires'), to_regclass('public.avis_prix_proprietaires')))
) c
ORDER BY n;

-- RETOUR EN ARRIERE (liens et avis perdus) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.liens_proprietaires;
-- DROP TABLE IF EXISTS public.avis_prix_proprietaires;
-- COMMIT;
