-- =====================================================================
-- SQL 51 : avant la mise en ligne du chantier 2B (dec. 2026).
-- A executer par Julien APRES le SQL 50, dans l'editeur SQL de Supabase.
-- Rejouable sans risque (regle du domaine supprimee puis recreee, dans une
-- seule transaction). Aucune ligne n'est ajoutee, modifiee ou supprimee.
--
-- Contenu :
--   1. Couleurs de l'admin : valeur « creme » (Creme d'origine, la palette
--      d'avant le chantier 2B) ajoutee au domaine admin_fond_ecran
--      (onglet « Mes couleurs », colonne admin_nav_prefs.fond).
--   2. Types de biens : partie « projet » (nouvelle famille de champs du
--      modele d'annonce) acceptee par listing_templates_part_check.
-- Controle final : un tableau, une ligne par point, OK ou ERREUR.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regtype('public.admin_fond_ecran') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public' AND table_name = 'admin_nav_prefs' AND column_name = 'fond') THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 50 (domaine admin_fond_ecran et colonne admin_nav_prefs.fond).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Couleurs de l'admin : « creme » en plus des six valeurs du SQL 50.
--    Meme forme que le SQL 50 : le test scripts/test-chantier2a-sql.mts
--    compare la liste a lib/conformite/listes.ts (FONDS_ECRAN). La
--    nouvelle liste contient toutes les anciennes valeurs : les lignes
--    deja enregistrees restent valides (PostgreSQL les verifie a l'ajout
--    de la regle ; une ligne hors liste annulerait toute la transaction).
-- ---------------------------------------------------------------------
DO $$
DECLARE
  d RECORD;
  valeurs TEXT;
BEGIN
  FOR d IN SELECT * FROM (VALUES
    ('admin_fond_ecran', ARRAY['creme', 'gris', 'blanc', 'perle', 'brume', 'sauge', 'rose'])
  ) AS t(nom, vals) LOOP
    SELECT string_agg(quote_literal(v), ', ') INTO valeurs FROM unnest(d.vals) AS v;
    EXECUTE format('ALTER DOMAIN public.%I DROP CONSTRAINT IF EXISTS %I', d.nom, d.nom || '_valeurs');
    EXECUTE format('ALTER DOMAIN public.%I ADD CONSTRAINT %I CHECK (VALUE IN (%s))', d.nom, d.nom || '_valeurs', valeurs);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 2. Types de biens
--    Aucune contrainte SQL n'existe sur properties.property_type (texte
--    libre ; la liste fermee est tenue par le site, lib/taxonomy). Le CRM
--    garde ses six types larges (crm_contacts_types_bien_liste, SQL 50).
--    Le modele d'annonce a une nouvelle partie « projet » (famille Neuf et
--    projets) : la regle listing_templates_part_check (SQL 18) ne la
--    connait pas, l'enregistrement du bloc serait refuse. La nouvelle liste
--    contient toutes les anciennes parties : aucune ligne ne change.
--    Liste identique a TEMPLATE_PARTS (lib/listing/families.ts), verifiee
--    par scripts/test-types-biens.mts.
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.listing_templates') IS NOT NULL THEN
    ALTER TABLE public.listing_templates DROP CONSTRAINT IF EXISTS listing_templates_part_check;
    ALTER TABLE public.listing_templates ADD CONSTRAINT listing_templates_part_check
      CHECK (part IN ('title', 'tronc', 'appartement', 'maison', 'villa', 'prestige', 'terrain', 'projet', 'commercial', 'parking', 'penthouse', 'search_title', 'search'));
  END IF;
END $$;

COMMIT;

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou ERREUR par point
-- ---------------------------------------------------------------------
WITH regles AS (
  SELECT pg_get_constraintdef(k.oid) AS def
  FROM pg_constraint k
  JOIN pg_type ty ON ty.oid = k.contypid
  JOIN pg_namespace n ON n.oid = ty.typnamespace
  WHERE n.nspname = 'public' AND ty.typname = 'admin_fond_ecran' AND k.contype = 'c'
),
points(ordre, point, ok, detail) AS (
  SELECT 1, 'couleurs : « creme » accepte par le domaine admin_fond_ecran',
         EXISTS (SELECT 1 FROM regles WHERE def LIKE '%''creme''%'),
         'Creme d''origine'
  UNION ALL
  SELECT 2, 'couleurs : les six valeurs du SQL 50 toujours acceptees',
         EXISTS (SELECT 1 FROM regles
                 WHERE def LIKE '%''gris''%' AND def LIKE '%''blanc''%' AND def LIKE '%''perle''%'
                   AND def LIKE '%''brume''%' AND def LIKE '%''sauge''%' AND def LIKE '%''rose''%'),
         'gris, blanc, perle, brume, sauge, rose'
  UNION ALL
  SELECT 3, 'couleurs : une seule regle sur le domaine',
         (SELECT count(*) FROM regles) = 1,
         (SELECT count(*) FROM regles)::text || ' regle(s)'
  UNION ALL
  SELECT 4, 'couleurs : choix deja enregistres tous valides, aucun modifie',
         NOT EXISTS (SELECT 1 FROM public.admin_nav_prefs p
                     WHERE p.fond IS NOT NULL
                       AND p.fond::text NOT IN ('creme', 'gris', 'blanc', 'perle', 'brume', 'sauge', 'rose')),
         (SELECT count(*) FROM public.admin_nav_prefs p WHERE p.fond IS NOT NULL)::text || ' choix enregistre(s)'
  UNION ALL
  SELECT 5, 'modele d''annonce : partie « projet » acceptee, anciennes parties gardees',
         to_regclass('public.listing_templates') IS NULL
         OR EXISTS (SELECT 1 FROM pg_constraint k
                    WHERE k.conrelid = to_regclass('public.listing_templates') AND k.conname = 'listing_templates_part_check'
                      AND pg_get_constraintdef(k.oid) LIKE '%''projet''%'
                      AND pg_get_constraintdef(k.oid) LIKE '%''tronc''%'
                      AND pg_get_constraintdef(k.oid) LIKE '%''penthouse''%'
                      AND pg_get_constraintdef(k.oid) LIKE '%''search_title''%'),
         CASE WHEN to_regclass('public.listing_templates') IS NULL THEN 'table absente, rien a faire' ELSE 'listing_templates_part_check' END
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision ; seulement si aucun
-- administrateur n'a choisi « creme », sinon la regle serait refusee) :
--   ALTER DOMAIN public.admin_fond_ecran DROP CONSTRAINT IF EXISTS admin_fond_ecran_valeurs;
--   ALTER DOMAIN public.admin_fond_ecran ADD CONSTRAINT admin_fond_ecran_valeurs
--     CHECK (VALUE IN ('gris', 'blanc', 'perle', 'brume', 'sauge', 'rose'));
