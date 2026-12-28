-- =====================================================================
-- Suppression définitive. Une copie chiffrée existe dans les sauvegardes de nuit tant qu'elles sont conservées.
-- =====================================================================
-- 48b ETAPE 1D : SUPPRESSION DES ANCIENNES COPIES DE TABLES
-- MAPA Property, prepare le 2026-12-09. NON EXECUTE par Claude.
-- A N'EXECUTER QU'APRES CONFIRMATION EXPLICITE DE JULIEN, et seulement
-- apres le fichier 48. Fichier separe du 48 : rien ici n'est necessaire au
-- site.
--
-- Supprime ces dix anciennes copies, qui contiennent des donnees
-- personnelles de visiteurs ou de clients et ne servent plus :
--   public.chatbot_logs_sauvegarde_20261005
--   public.property_views_sauvegarde_20261005
--   public.tracking_events_sauvegarde_20261005
--   public.tmp_property_images_import_sauvegarde_20261005
--   public.leads_backup_20261002
--   public.estimation_requests_backup_20261002
--   public.mandats_backup_20261002
--   public.offmarket_requests_backup_20261002
--   public.leads_notifications_backup_20261002
--   public.mapa_historical_sales_sauvegarde_agent_20261006
--     (adresses, prix et notes des ventes, copie faite avant le SQL 13)
-- Les deux dernieres ont ete ajoutees par l'audit du 28 decembre 2026 (A11).
-- Deja lance avant cette date : le relancer, les huit premieres s'affichent
-- ABSENTE et les deux dernieres sont supprimees.
-- Aucune autre table n'est touchee. Les tables d'origine (leads, mandats...)
-- restent intactes.
--
-- Avant toute suppression, le fichier releve pour chacune son nombre de
-- lignes et verifie qu'aucune vue, fonction ni regle ne depend d'elle :
--   vue          vue ou vue materialisee qui lit la table ;
--   fonction     fonction dont le texte cite la table ;
--   regle        regle d'acces (RLS) d'une AUTRE table qui la cite, cle
--                etrangere d'une autre table vers elle, regle de reecriture
--                d'une autre table qui la cite.
-- S'il y en a une seule, pour n'importe laquelle des dix : le fichier ne
-- supprime RIEN et le signale dans le tableau final (colonne action).
-- Suppression sans CASCADE : Postgres refuse aussi toute dependance oubliee.
--
-- MODE D'EMPLOI
--   1. Pour voir seulement les nombres de lignes et les dependances, SANS
--      rien supprimer : selectionner et executer le bloc « INVENTAIRE »
--      ci-dessous seul.
--   2. Apres confirmation : coller ce fichier ENTIER dans l'editeur SQL
--      Supabase, puis Run. Resultat : UN tableau, une ligne par copie, avec
--      son nombre de lignes avant suppression, ses dependances et l'action
--      faite (SUPPRIMEE, ABSENTE ou NON SUPPRIMEE).
-- Rejouable sans erreur : une copie deja supprimee s'affiche ABSENTE.
-- Pas de retour arriere en base : seule la sauvegarde de nuit en garde une
-- copie, tant qu'elle est conservee.
-- =====================================================================

-- ---------------------------------------------------------------------
-- INVENTAIRE (lecture seule) : nombre de lignes et dependances de chaque
-- copie. Rempli avant toute suppression.
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS pg_temp.copies_48b;
CREATE TEMP TABLE copies_48b AS
WITH copies(ordre, nom) AS (
  VALUES
    (1, 'chatbot_logs_sauvegarde_20261005'),
    (2, 'property_views_sauvegarde_20261005'),
    (3, 'tracking_events_sauvegarde_20261005'),
    (4, 'tmp_property_images_import_sauvegarde_20261005'),
    (5, 'leads_backup_20261002'),
    (6, 'estimation_requests_backup_20261002'),
    (7, 'mandats_backup_20261002'),
    (8, 'offmarket_requests_backup_20261002'),
    (9, 'leads_notifications_backup_20261002'),
    (10, 'mapa_historical_sales_sauvegarde_agent_20261006')
),
t AS (
  SELECT c.ordre, c.nom, to_regclass('public.' || c.nom) AS oid_table
  FROM copies c
)
SELECT t.ordre,
       t.nom,
       t.oid_table IS NOT NULL AS existe,
       CASE WHEN t.oid_table IS NULL THEN NULL
            ELSE (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM public.%I', t.nom), false, true, '')))[1]::text::bigint
       END AS lignes,
       -- Vues et vues materialisees qui lisent la copie.
       COALESCE((SELECT string_agg(DISTINCT v.oid::regclass::text, ', ')
                 FROM pg_depend d
                 JOIN pg_rewrite rw ON rw.oid = d.objid
                 JOIN pg_class v ON v.oid = rw.ev_class
                 WHERE d.classid = 'pg_rewrite'::regclass
                   AND d.refclassid = 'pg_class'::regclass
                   AND d.refobjid = t.oid_table
                   AND v.oid <> t.oid_table), '') AS vues,
       -- Fonctions (hors schemas du systeme) dont le texte cite la copie.
       COALESCE((SELECT string_agg(DISTINCT p.oid::regprocedure::text, ', ')
                 FROM pg_proc p
                 JOIN pg_namespace n ON n.oid = p.pronamespace
                 WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
                   AND n.nspname NOT LIKE 'pg_toast%'
                   AND p.prosrc ~* ('\m' || t.nom || '\M')), '') AS fonctions,
       -- Regles d'autres tables : RLS qui cite la copie, cle etrangere vers
       -- elle, regle de reecriture qui la cite.
       concat_ws(', ',
         (SELECT string_agg(DISTINCT po.schemaname || '.' || po.tablename || ' : ' || po.policyname, ', ')
          FROM pg_policies po
          WHERE po.tablename <> t.nom
            AND (COALESCE(po.qual, '') ~* ('\m' || t.nom || '\M') OR COALESCE(po.with_check, '') ~* ('\m' || t.nom || '\M'))),
         (SELECT string_agg(DISTINCT k.conrelid::regclass::text || ' : ' || k.conname, ', ')
          FROM pg_constraint k
          WHERE k.contype = 'f' AND k.confrelid = t.oid_table AND k.conrelid <> t.oid_table),
         (SELECT string_agg(DISTINCT ru.schemaname || '.' || ru.tablename || ' : ' || ru.rulename, ', ')
          FROM pg_rules ru
          WHERE ru.tablename <> t.nom AND ru.definition ~* ('\m' || t.nom || '\M'))
       ) AS regles,
       CASE WHEN t.oid_table IS NULL THEN 'ABSENTE' ELSE 'A SUPPRIMER' END::text AS action
FROM t;

UPDATE copies_48b
SET action = 'NON SUPPRIMEE : dependance trouvee'
WHERE existe AND (vues <> '' OR fonctions <> '' OR regles <> '');

-- Affichage de l'inventaire (utile quand ce bloc est execute seul).
SELECT nom AS copie, existe, lignes, vues, fonctions, regles, action
FROM copies_48b
ORDER BY ordre;

-- ---------------------------------------------------------------------
-- SUPPRESSION : tout ou rien. Une seule dependance, pour n'importe quelle
-- copie : rien n'est supprime.
-- ---------------------------------------------------------------------
BEGIN;

DO $$
DECLARE
  r RECORD;
  bloquees INTEGER;
BEGIN
  SELECT count(*) INTO bloquees FROM copies_48b WHERE action LIKE 'NON SUPPRIMEE%';
  IF bloquees > 0 THEN
    UPDATE copies_48b
    SET action = 'NON SUPPRIMEE : une autre copie a une dependance, rien n''est supprime'
    WHERE action = 'A SUPPRIMER';
    RAISE WARNING 'Aucune suppression : % copie(s) avec une dependance (voir le tableau).', bloquees;
    RETURN;
  END IF;
  FOR r IN SELECT nom, lignes FROM copies_48b WHERE action = 'A SUPPRIMER' ORDER BY ordre LOOP
    RAISE NOTICE 'Suppression de public.% (% lignes)', r.nom, r.lignes;
    EXECUTE format('DROP TABLE public.%I RESTRICT', r.nom);
    UPDATE copies_48b SET action = 'SUPPRIMEE' WHERE nom = r.nom;
  END LOOP;
END $$;

COMMIT;

-- ---------------------------------------------------------------------
-- RESULTAT (seul tableau affiche) : une ligne par copie.
-- ---------------------------------------------------------------------
SELECT nom AS copie,
       CASE WHEN existe THEN 'oui' ELSE 'non' END AS existait,
       lignes AS lignes_avant_suppression,
       NULLIF(concat_ws(' ; ',
         NULLIF('vues : ' || vues, 'vues : '),
         NULLIF('fonctions : ' || fonctions, 'fonctions : '),
         NULLIF('regles : ' || regles, 'regles : ')), '') AS dependances,
       action,
       CASE WHEN action IN ('SUPPRIMEE', 'ABSENTE') THEN 'OK' ELSE 'A VERIFIER' END AS resultat
FROM copies_48b
ORDER BY (action IN ('SUPPRIMEE', 'ABSENTE')), ordre;
