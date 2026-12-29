-- =====================================================================
-- 86 DONNEES OFFICIELLES DU MARCHE
-- MAPA Property, prepare le 30 decembre 2026. NE PAS EXECUTER avant une
-- relecture et un essai. NON EXECUTE par Claude.
--
-- CREE une table, ne touche a aucune table existante. Elle recoit les prix
-- publies par l'Observatoire de l'Habitat (data.public.lu, licence CC0) :
--   appartements_existants  prix de vente enregistres, par commune
--   appartements_vefa       ventes en etat futur d'achevement, par commune
--   appartements_affines    prix hors annexes, par commune
--   appartements_annonces   prix annonces, par commune
--   terrains                prix des terrains, par commune
--   maisons_region          prix des maisons, par region
-- Une ligne = un jeu, une zone, un trimestre. Aucune donnee personnelle.
-- Lecture publique, ecriture admin seulement (public.is_mapa_admin()).
--
-- Les valeurs viennent ensuite du fichier data/opendata/sortie/
-- import-marche.sql, produit par « pnpm import:marche ».
-- Rejouable. Mode d'emploi : coller le fichier ENTIER, Run. Un seul tableau,
-- 6 lignes OK attendues.
-- Retour arriere : DROP TABLE public.marche_officiel_valeurs;
-- =====================================================================

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NULL THEN
    RAISE EXCEPTION 'Fonction public.is_mapa_admin() absente : rien n''est fait.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.marche_officiel_valeurs (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  jeu TEXT NOT NULL,
  -- Commune : nom officiel du registre. maisons_region : nom de la region.
  zone TEXT NOT NULL,
  trimestre TEXT NOT NULL,
  valeur NUMERIC NOT NULL,
  valeur_min NUMERIC,
  valeur_max NUMERIC,
  -- Vide quand le fichier officiel ne donne pas le nombre de ventes.
  nb_ventes INTEGER,
  unite TEXT NOT NULL,
  source TEXT NOT NULL,
  publie_le DATE NOT NULL,
  importe_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT marche_officiel_unique UNIQUE (jeu, zone, trimestre),
  CONSTRAINT marche_officiel_jeu CHECK (jeu IN ('appartements_existants', 'appartements_vefa', 'appartements_affines', 'appartements_annonces', 'terrains', 'maisons_region')),
  CONSTRAINT marche_officiel_zone CHECK (char_length(zone) BETWEEN 1 AND 120),
  CONSTRAINT marche_officiel_trimestre CHECK (trimestre ~ '^[0-9]{4}T[1-4]$'),
  CONSTRAINT marche_officiel_unite CHECK (unite IN ('eur_m2', 'eur_are', 'eur')),
  CONSTRAINT marche_officiel_source CHECK (char_length(source) BETWEEN 1 AND 300),
  CONSTRAINT marche_officiel_valeurs_positives CHECK (
    valeur > 0 AND valeur <> 'NaN'::numeric
    AND (valeur_min IS NULL OR (valeur_min > 0 AND valeur_min <= valeur))
    AND (valeur_max IS NULL OR valeur_max >= valeur)
    AND (nb_ventes IS NULL OR nb_ventes >= 0)
  )
);
-- La contrainte unique (jeu, zone, trimestre) sert aussi d'index de lecture.

COMMENT ON TABLE public.marche_officiel_valeurs IS 'Prix officiels du marche (Observatoire de l''Habitat, CC0). Aucune donnee personnelle.';

ALTER TABLE public.marche_officiel_valeurs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS mapa86_lecture_publique ON public.marche_officiel_valeurs;
CREATE POLICY mapa86_lecture_publique ON public.marche_officiel_valeurs
  FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS mapa86_admin_ajout ON public.marche_officiel_valeurs;
CREATE POLICY mapa86_admin_ajout ON public.marche_officiel_valeurs
  FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_mapa_admin()));

DROP POLICY IF EXISTS mapa86_admin_modif ON public.marche_officiel_valeurs;
CREATE POLICY mapa86_admin_modif ON public.marche_officiel_valeurs
  FOR UPDATE TO authenticated USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()));

DROP POLICY IF EXISTS mapa86_admin_suppr ON public.marche_officiel_valeurs;
CREATE POLICY mapa86_admin_suppr ON public.marche_officiel_valeurs
  FOR DELETE TO authenticated USING ((SELECT public.is_mapa_admin()));

REVOKE ALL ON public.marche_officiel_valeurs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.marche_officiel_valeurs TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.marche_officiel_valeurs TO authenticated;
-- Lecture seule pour le serveur : la sauvegarde de chaque jour en a besoin.
REVOKE ALL ON public.marche_officiel_valeurs FROM service_role;
GRANT SELECT ON public.marche_officiel_valeurs TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- CONTROLE (lecture seule) : OK ou ERREUR par point.
WITH points(ordre, point, ok) AS (
  SELECT 1, 'table presente', to_regclass('public.marche_officiel_valeurs') IS NOT NULL
  UNION ALL
  SELECT 2, 'RLS active', COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.marche_officiel_valeurs')), false)
  UNION ALL
  SELECT 3, 'quatre regles d''acces', (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'marche_officiel_valeurs') = 4
  UNION ALL
  SELECT 4, 'lecture publique', has_table_privilege('anon', 'public.marche_officiel_valeurs', 'SELECT')
  UNION ALL
  SELECT 5, 'aucune ecriture publique',
         NOT has_table_privilege('anon', 'public.marche_officiel_valeurs', 'INSERT')
         AND NOT has_table_privilege('anon', 'public.marche_officiel_valeurs', 'UPDATE')
         AND NOT has_table_privilege('anon', 'public.marche_officiel_valeurs', 'DELETE')
  UNION ALL
  SELECT 6, 'ecriture reservee a is_mapa_admin()',
         NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'marche_officiel_valeurs' AND cmd <> 'SELECT'
                     AND COALESCE(qual, '') || COALESCE(with_check, '') !~ 'is_mapa_admin')
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat FROM points ORDER BY ordre;
