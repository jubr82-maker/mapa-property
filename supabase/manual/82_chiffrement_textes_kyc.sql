-- =====================================================================
-- SQL 82 : la base refuse en clair les textes libres de la conformite
-- (audit du 28 dec. 2026, defaut A16)
--
-- A QUOI IL SERT
--   Quatre textes libres peuvent porter le nom d'un client : la
--   justification du risque et les conditions de la decision (kyc_dossiers),
--   la description d'un incident (registre_incidents_donnees) et l'objet
--   d'une demande d'autorite (registre_demandes_autorites). Le site les
--   chiffre maintenant. La base refuse desormais un texte en clair.
--
-- QUAND LE LANCER
--   APRES la mise en ligne, et EN DERNIER : une fois que
--   scripts/chiffrer-existant-kyc.mts --appliquer est termine sans echec et
--   qu'un nouvel essai du script affiche 0 a chiffrer partout.
--   Lance trop tot, il s'arrete tout seul et ne change rien.
--   Pas encore lance : le site marche normalement.
--
-- CE QU'IL CHANGE
--   Une contrainte par champ (4 au total).
--
-- CE QU'IL NE CHANGE PAS
--   Aucune ligne, aucune regle d'acces. Pas de copie de sauvegarde : aucune
--   donnee n'est modifiee par ce fichier.
--
-- COMMENT VERIFIER
--   Le tableau final : 4 lignes, toutes « verifiee ».
--
-- COMMENT REVENIR EN ARRIERE
--   Voir la fin du fichier (en commentaire).
--
-- Relancable sans risque. Coller le fichier ENTIER, puis Run.
-- =====================================================================
BEGIN;

CREATE TEMP TABLE textes_a_proteger (nom_table TEXT, champs TEXT[]) ON COMMIT DROP;
INSERT INTO textes_a_proteger VALUES
  ('kyc_dossiers', ARRAY['justification_risque', 'conditions_decision']),
  ('registre_incidents_donnees', ARRAY['description']),
  ('registre_demandes_autorites', ARRAY['objet']);

DO $$
DECLARE
  l RECORD;
  c TEXT;
  regle TEXT;
  contrainte TEXT;
  n BIGINT;
BEGIN
  FOR l IN SELECT * FROM textes_a_proteger LOOP
    IF to_regclass('public.' || l.nom_table) IS NULL THEN
      RAISE NOTICE 'table % absente : ignoree', l.nom_table;
      CONTINUE;
    END IF;
    FOREACH c IN ARRAY l.champs LOOP
      regle := format('%I IS NULL OR %I LIKE ''f1:%%'' OR %I ~ ''^\s*$''', c, c, c);

      -- Compte seulement : aucune valeur n'est affichee.
      EXECUTE format('SELECT count(*) FROM public.%I WHERE NOT (%s)', l.nom_table, regle) INTO n;
      IF n > 0 THEN
        RAISE EXCEPTION '% ligne(s) encore en clair dans %.%. Lancer d''abord scripts/chiffrer-existant-kyc.mts --appliquer. Rien n''a ete change.', n, l.nom_table, c;
      END IF;

      contrainte := l.nom_table || '_' || c || '_chiffre';
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', l.nom_table, contrainte);
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (%s) NOT VALID', l.nom_table, contrainte, regle);
      EXECUTE format('ALTER TABLE public.%I VALIDATE CONSTRAINT %I', l.nom_table, contrainte);
    END LOOP;
  END LOOP;
END $$;

COMMIT;

-- ---------------------------------------------------------------------
-- Tableau final : 4 lignes attendues
-- ---------------------------------------------------------------------
SELECT conrelid::regclass::text AS nom_table, conname AS contrainte,
       CASE WHEN convalidated THEN 'verifiee' ELSE 'A VERIFIER' END AS etat
FROM pg_constraint
WHERE conname IN ('kyc_dossiers_justification_risque_chiffre', 'kyc_dossiers_conditions_decision_chiffre',
                  'registre_incidents_donnees_description_chiffre', 'registre_demandes_autorites_objet_chiffre')
ORDER BY 1, 2;

-- ---------------------------------------------------------------------
-- RETOUR EN ARRIERE (les donnees restent chiffrees, la base accepte de
-- nouveau le clair) :
--   ALTER TABLE public.kyc_dossiers
--     DROP CONSTRAINT IF EXISTS kyc_dossiers_justification_risque_chiffre,
--     DROP CONSTRAINT IF EXISTS kyc_dossiers_conditions_decision_chiffre;
--   ALTER TABLE public.registre_incidents_donnees DROP CONSTRAINT IF EXISTS registre_incidents_donnees_description_chiffre;
--   ALTER TABLE public.registre_demandes_autorites DROP CONSTRAINT IF EXISTS registre_demandes_autorites_objet_chiffre;
-- ---------------------------------------------------------------------
