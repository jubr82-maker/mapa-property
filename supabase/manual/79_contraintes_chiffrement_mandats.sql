-- =====================================================================
-- SQL 79 : la base refuse un mandat ou une recherche en clair
-- (audit du 28 dec. 2026, defauts A1 et A2)
--
-- A QUOI IL SERT
--   Une fois les anciennes lignes chiffrees, chaque champ personnel de
--   mandats et de property_search_private doit etre vide ou chiffre
--   (« f1:... »). La base refuse desormais toute autre valeur.
--
-- QUAND LE LANCER
--   EN DERNIER : apres le SQL 78, la mise en ligne du site, et
--   scripts/chiffrer-existant.mts --appliquer termine sans echec. Un nouvel
--   essai du script doit afficher 0 a chiffrer pour les deux tables.
--   Lance trop tot, il s'arrete tout seul et ne change rien.
--
-- CE QU'IL CHANGE
--   Une contrainte par champ, et une pour les notes de l'historique.
--
-- CE QU'IL NE CHANGE PAS
--   Aucune ligne, aucune regle d'acces.
--
-- CONSEQUENCE A CONNAITRE
--   Si la variable FIELD_ENCRYPTION_KEY disparait du site, creer ou modifier
--   un mandat ou une recherche est refuse, avec un message, au lieu d'etre
--   enregistre en clair. Aucune demande de client n'est perdue : seul l'admin
--   ecrit dans ces deux tables, et le lead d'origine reste intact.
--
-- COMMENT VERIFIER
--   Le tableau final : toutes les contraintes a « verifiee ».
--
-- COMMENT REVENIR EN ARRIERE
--   Voir la fin du fichier (en commentaire).
--
-- Relancable sans risque. Coller le fichier ENTIER, puis Run.
-- =====================================================================
BEGIN;

CREATE TEMP TABLE champs_a_proteger (nom_table TEXT, champs TEXT[]) ON COMMIT DROP;
INSERT INTO champs_a_proteger VALUES
  ('mandats', ARRAY['client_name', 'client_email', 'client_phone', 'client_city', 'bien_adresse', 'notes', 'admin_notes']),
  ('property_search_private', ARRAY['client_name', 'client_email', 'client_phone', 'current_address', 'notes']);

DO $$
DECLARE
  l RECORD;
  c TEXT;
  regle TEXT;
  contrainte TEXT;
  n BIGINT;
BEGIN
  FOR l IN SELECT * FROM champs_a_proteger LOOP
    IF to_regclass('public.' || l.nom_table) IS NULL THEN
      RAISE NOTICE 'table % absente : ignoree', l.nom_table;
      CONTINUE;
    END IF;
    FOREACH c IN ARRAY l.champs || ARRAY['workflow_history'] LOOP
      -- Colonne absente (l'historique n'existe que dans mandats) : rien a proteger.
      CONTINUE WHEN NOT EXISTS (SELECT 1 FROM information_schema.columns
                                 WHERE table_schema = 'public' AND table_name = l.nom_table AND column_name = c);
      IF c = 'workflow_history' THEN
        -- Chaque note et chaque raison de l'historique : absente, vide ou chiffree.
        regle := 'NOT jsonb_path_exists(workflow_history, ''$[*].note ? (@.type() == "string" && !(@ starts with "f1:") && !(@ like_regex "^\\s*$"))'')'
              || ' AND NOT jsonb_path_exists(workflow_history, ''$[*].reason ? (@.type() == "string" && !(@ starts with "f1:") && !(@ like_regex "^\\s*$"))'')';
      ELSE
        regle := format('%I IS NULL OR %I LIKE ''f1:%%'' OR %I ~ ''^\s*$''', c, c, c);
      END IF;

      -- Compte seulement : aucune valeur n'est affichee.
      EXECUTE format('SELECT count(*) FROM public.%I WHERE NOT (%s)', l.nom_table, regle) INTO n;
      IF n > 0 THEN
        RAISE EXCEPTION '% ligne(s) encore en clair dans %.%. Lancer d''abord scripts/chiffrer-existant.mts --appliquer. Rien n''a ete change.', n, l.nom_table, c;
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
-- Tableau final : 13 lignes attendues (8 pour mandats, 5 pour les recherches)
-- ---------------------------------------------------------------------
SELECT conrelid::regclass::text AS nom_table, conname AS contrainte,
       CASE WHEN convalidated THEN 'verifiee' ELSE 'A VERIFIER' END AS etat
FROM pg_constraint
WHERE conrelid IN (to_regclass('public.mandats'), to_regclass('public.property_search_private'))
  AND conname LIKE '%\_chiffre'
ORDER BY 1, 2;

-- ---------------------------------------------------------------------
-- RETOUR EN ARRIERE (les donnees restent chiffrees, la base accepte de
-- nouveau le clair) :
--   ALTER TABLE public.mandats
--     DROP CONSTRAINT IF EXISTS mandats_client_name_chiffre, DROP CONSTRAINT IF EXISTS mandats_client_email_chiffre,
--     DROP CONSTRAINT IF EXISTS mandats_client_phone_chiffre, DROP CONSTRAINT IF EXISTS mandats_client_city_chiffre,
--     DROP CONSTRAINT IF EXISTS mandats_bien_adresse_chiffre, DROP CONSTRAINT IF EXISTS mandats_notes_chiffre,
--     DROP CONSTRAINT IF EXISTS mandats_admin_notes_chiffre, DROP CONSTRAINT IF EXISTS mandats_workflow_history_chiffre;
--   ALTER TABLE public.property_search_private
--     DROP CONSTRAINT IF EXISTS property_search_private_client_name_chiffre, DROP CONSTRAINT IF EXISTS property_search_private_client_email_chiffre,
--     DROP CONSTRAINT IF EXISTS property_search_private_client_phone_chiffre, DROP CONSTRAINT IF EXISTS property_search_private_current_address_chiffre,
--     DROP CONSTRAINT IF EXISTS property_search_private_notes_chiffre;
-- ---------------------------------------------------------------------
