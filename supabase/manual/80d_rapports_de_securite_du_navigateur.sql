-- =====================================================================
-- 80d : RAPPORTS DE SECURITE DU NAVIGATEUR, LES PLUS RARES LAISSENT LA PLACE
-- MAPA Property, audit du 28 decembre 2026 (defaut F36). A lancer par Julien.
-- NON EXECUTE par Claude.
--
-- A QUOI IL SERT
--   La table csp_reports note les sites que la politique de securite aurait
--   bloques. L'adresse qui recoit ces rapports est publique : un inconnu
--   pouvait remplir les 500 lignes avec de faux noms, et plus aucun vrai
--   rapport n'entrait. Maintenant, quand la table est pleine, la ligne la
--   plus rare (puis la plus ancienne) est effacee pour laisser la place.
--
-- CE QU'IL CHANGE
--   La fonction csp_report_add seulement.
--
-- CE QU'IL NE CHANGE PAS
--   La table, ses droits et ses lignes. Aucune donnee de visiteur dedans : un
--   nom de regle, un nom de site, un compteur et deux dates.
--
-- QUAND LE LANCER
--   Avant ou apres la mise en ligne, apres le SQL 45. Relancable sans risque.
--
-- COMMENT VERIFIER
--   Coller le fichier entier dans l'editeur SQL, puis Run : une seule ligne,
--   « OK ».
--
-- RETOUR EN ARRIERE
--   Relancer la partie 4 du fichier supabase/sql/45_securite.sql.
-- =====================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.csp_reports') IS NULL THEN
    RAISE EXCEPTION 'Table csp_reports absente : lancer d''abord le SQL 45. Rien n''a ete modifie';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.csp_report_add(p_directive TEXT, p_source TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_directive TEXT := left(p_directive, 40);
  v_source    TEXT := left(p_source, 200);
  v_trop      INTEGER;
BEGIN
  IF COALESCE(v_directive, '') = '' OR COALESCE(v_source, '') = '' THEN
    RETURN;
  END IF;
  UPDATE public.csp_reports c
  SET hits = LEAST(c.hits + 1, 1000000), last_seen = now()
  WHERE c.directive = v_directive AND c.source = v_source;
  IF FOUND THEN
    RETURN;
  END IF;
  SELECT count(*) - 499 INTO v_trop FROM public.csp_reports;
  IF v_trop > 0 THEN
    DELETE FROM public.csp_reports c
    WHERE (c.directive, c.source) IN (
      SELECT x.directive, x.source FROM public.csp_reports x
      ORDER BY x.hits ASC, x.last_seen ASC
      LIMIT v_trop
    );
  END IF;
  INSERT INTO public.csp_reports AS c (directive, source)
  VALUES (v_directive, v_source)
  ON CONFLICT (directive, source) DO UPDATE SET hits = LEAST(c.hits + 1, 1000000), last_seen = now();
END;
$$;

REVOKE ALL ON FUNCTION public.csp_report_add(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.csp_report_add(TEXT, TEXT) TO service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- VERIFICATION (seul tableau affiche)
-- ---------------------------------------------------------------------
SELECT 'fonction csp_report_add' AS controle,
       CASE WHEN pg_get_functiondef('public.csp_report_add(text,text)'::regprocedure) NOT ILIKE '%ORDER BY x.hits%' THEN 'ERREUR : ancienne version'
            WHEN has_function_privilege('anon', 'public.csp_report_add(text,text)', 'EXECUTE') THEN 'ERREUR : ouverte au public'
            ELSE 'OK' END AS resultat;
