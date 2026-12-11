-- =====================================================================
-- SQL 53 : fiche contact (11 dec. 2026).
-- A executer par Julien APRES le SQL 52, dans l'editeur SQL de Supabase,
-- puis le SQL 54.
-- Rejouable sans risque (ADD COLUMN IF NOT EXISTS, contraintes supprimees
-- puis recreees, une seule transaction). Aucune donnee existante n'est
-- modifiee : uniquement des colonnes nouvelles, vides.
--
-- Contenu :
--   1. Adresse en 4 champs (numero et rue, code postal, ville, pays),
--      chiffres par le site (prefixe « f1: »), jamais en clair. L'ancienne
--      colonne « adresse » reste (adresse sur une ligne, chiffree).
--   2. Bloc « Ce qu'il vend ou loue » (vendeur, bailleur) : types de bien
--      (liste fermee), commune, prix souhaite.
-- Le charge du contact reste dans « charge_par » (liste fermee verifiee
-- par le site : Julien Brebion, Frederic Mannis).
-- Controle final : un tableau, une ligne par point, OK ou ERREUR.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.crm_contacts') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'roles') THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 49 et le SQL 50 (CRM).';
  END IF;
END $$;

ALTER TABLE public.crm_contacts
  ADD COLUMN IF NOT EXISTS adresse_rue TEXT,
  ADD COLUMN IF NOT EXISTS adresse_code_postal TEXT,
  ADD COLUMN IF NOT EXISTS adresse_ville TEXT,
  ADD COLUMN IF NOT EXISTS adresse_pays TEXT,
  ADD COLUMN IF NOT EXISTS vend_types_bien TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS vend_commune TEXT,
  ADD COLUMN IF NOT EXISTS vend_prix NUMERIC(14,2);

ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_adresse_4_champs_chiffree;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_adresse_4_champs_chiffree
  CHECK ((adresse_rue IS NULL OR adresse_rue LIKE 'f1:%')
         AND (adresse_code_postal IS NULL OR adresse_code_postal LIKE 'f1:%')
         AND (adresse_ville IS NULL OR adresse_ville LIKE 'f1:%')
         AND (adresse_pays IS NULL OR adresse_pays LIKE 'f1:%'));
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_vend_types_liste;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_vend_types_liste
  CHECK (vend_types_bien <@ ARRAY['maison', 'appartement', 'terrain', 'bureau', 'commerce', 'immeuble']::text[]);
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_vend_bornes;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_vend_bornes
  CHECK ((vend_prix IS NULL OR vend_prix >= 0) AND (vend_commune IS NULL OR (length(vend_commune) <= 80 AND vend_commune !~ '[<>{}]')));

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou ERREUR par point
-- ---------------------------------------------------------------------
WITH colonnes(ordre, col) AS (
  VALUES (1, 'adresse_rue'), (2, 'adresse_code_postal'), (3, 'adresse_ville'), (4, 'adresse_pays'),
         (5, 'vend_types_bien'), (6, 'vend_commune'), (7, 'vend_prix')
),
points(ordre, point, ok, detail) AS (
  SELECT c.ordre, 'colonne crm_contacts.' || c.col,
         EXISTS (SELECT 1 FROM information_schema.columns x WHERE x.table_schema = 'public' AND x.table_name = 'crm_contacts' AND x.column_name = c.col),
         'ajoutee'
  FROM colonnes c
  UNION ALL
  SELECT 8, 'adresse en 4 champs : refus de toute valeur en clair (prefixe f1:)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_contacts'::regclass AND k.conname = 'crm_contacts_adresse_4_champs_chiffree'),
         'contrainte'
  UNION ALL
  SELECT 9, 'ce qu''il vend : types de bien en liste fermee, prix positif',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_contacts'::regclass AND k.conname = 'crm_contacts_vend_types_liste')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_contacts'::regclass AND k.conname = 'crm_contacts_vend_bornes'),
         'contraintes'
  UNION ALL
  SELECT 10, 'contacts : regles d''acces toujours actives (RLS)',
         (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.crm_contacts'::regclass),
         'RLS'
  UNION ALL
  SELECT 11, 'aucune adresse existante en clair dans les nouvelles colonnes',
         NOT EXISTS (SELECT 1 FROM public.crm_contacts WHERE adresse_rue IS NOT NULL AND adresse_rue NOT LIKE 'f1:%'),
         'verifie'
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision) :
--   ALTER TABLE public.crm_contacts DROP COLUMN IF EXISTS adresse_rue, DROP COLUMN IF EXISTS adresse_code_postal,
--     DROP COLUMN IF EXISTS adresse_ville, DROP COLUMN IF EXISTS adresse_pays, DROP COLUMN IF EXISTS vend_types_bien,
--     DROP COLUMN IF EXISTS vend_commune, DROP COLUMN IF EXISTS vend_prix;
