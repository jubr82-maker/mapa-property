-- =====================================================================
-- SQL 57 : import des contacts Apimo dans le CRM (15 dec. 2026).
-- A executer par Julien APRES le SQL 56, dans l'editeur SQL de Supabase.
-- Rejouable sans risque (IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
-- contraintes et regles supprimees puis recreees, une seule transaction).
-- Rien n'est efface : listes fermees completees (valeurs ajoutees, aucune
-- retiree), colonnes nouvelles (vides), table nouvelle (vide).
--
-- Contenu :
--   1. Listes fermees : origine « import_apimo » (source du contact et
--      origine de la reprise), actions du journal « import » et
--      « annulation_import ».
--   2. crm_imports : un lot par import (numero IMP-AAAA-NNNN, date, par
--      qui, nom du fichier CHIFFRE par le site « f1: », nombres, etat).
--      Detail du lot : identifiants et empreintes « h1: » seulement,
--      jamais une valeur de contact. Jamais supprime (trace des imports et
--      des annulations).
--   3. Contacts : lot d'import, date d'import, « consentement a demander »
--      (un contact importe n'a aucun consentement suppose).
--   4. Regles d'acces : administrateur seulement (is_mapa_admin()).
-- Controle final : un tableau, une ligne par point, OK ou ERREUR
-- (13 lignes OK attendues).
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'fiche_complete')
     OR to_regclass('public.securite_evenements') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 54 (contact complet) et le SQL 56 (barriere IA).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Listes fermees (valeurs ajoutees, aucune retiree)
-- ---------------------------------------------------------------------
DO $$
DECLARE
  d RECORD;
  valeurs TEXT;
BEGIN
  FOR d IN SELECT * FROM (VALUES
    ('crm_source_contact', ARRAY['site_internet', 'portail_immobilier', 'appel_entrant', 'recommandation', 'reseau_personnel', 'agence_partenaire', 'panneau_vitrine', 'reprise_dossier', 'autre', 'import_apimo']),
    ('crm_origine_reprise', ARRAY['leads', 'estimations', 'mandats', 'import_apimo']),
    ('journal_action', ARRAY['ouverture', 'telechargement', 'export', 'envoi', 'refus', 'creation', 'modification', 'fusion', 'reprise', 'import', 'annulation_import'])
  ) AS t(nom, vals) LOOP
    SELECT string_agg(quote_literal(v), ', ') INTO valeurs FROM unnest(d.vals) AS v;
    IF to_regtype('public.' || d.nom) IS NULL THEN
      RAISE EXCEPTION 'Domaine % absent : executer d''abord les SQL 49 et 50.', d.nom;
    END IF;
    EXECUTE format('ALTER DOMAIN public.%I DROP CONSTRAINT IF EXISTS %I', d.nom, d.nom || '_valeurs');
    EXECUTE format('ALTER DOMAIN public.%I ADD CONSTRAINT %I CHECK (VALUE IN (%s))', d.nom, d.nom || '_valeurs', valeurs);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 2. Lots d'import
-- ---------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.crm_imports_numero;
REVOKE ALL ON SEQUENCE public.crm_imports_numero FROM PUBLIC, anon;

CREATE TABLE IF NOT EXISTS public.crm_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  numero TEXT NOT NULL DEFAULT ('IMP-' || to_char(now() AT TIME ZONE 'Europe/Luxembourg', 'YYYY') || '-' || lpad(nextval('public.crm_imports_numero')::text, 4, '0')),
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT NOT NULL CHECK (char_length(par) BETWEEN 1 AND 200),
  fichier_nom TEXT CHECK (fichier_nom IS NULL OR fichier_nom LIKE 'f1:%'),
  fichier_type TEXT NOT NULL CHECK (fichier_type IN ('csv', 'xlsx')),
  lignes_total INTEGER NOT NULL DEFAULT 0 CHECK (lignes_total BETWEEN 0 AND 20000),
  crees INTEGER NOT NULL DEFAULT 0 CHECK (crees >= 0),
  completes INTEGER NOT NULL DEFAULT 0 CHECK (completes >= 0),
  ignores INTEGER NOT NULL DEFAULT 0 CHECK (ignores >= 0),
  vides INTEGER NOT NULL DEFAULT 0 CHECK (vides >= 0),
  erreurs INTEGER NOT NULL DEFAULT 0 CHECK (erreurs >= 0),
  statut TEXT NOT NULL DEFAULT 'en_cours' CHECK (statut IN ('en_cours', 'termine', 'annule')),
  termine_le TIMESTAMPTZ,
  annule_le TIMESTAMPTZ,
  annule_par TEXT,
  supprimes INTEGER NOT NULL DEFAULT 0 CHECK (supprimes >= 0),
  gardes INTEGER NOT NULL DEFAULT 0 CHECK (gardes >= 0),
  -- Identifiants des contacts crees, empreintes des champs ajoutes : jamais une valeur.
  details JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  CONSTRAINT crm_imports_numero_unique UNIQUE (numero),
  CONSTRAINT crm_imports_annulation CHECK ((statut = 'annule') = (annule_le IS NOT NULL) AND ((annule_le IS NULL) = (annule_par IS NULL)))
);
CREATE INDEX IF NOT EXISTS crm_imports_cree_le ON public.crm_imports (cree_le DESC);

-- Nom du fichier : refus de toute valeur en clair (contrainte a part, rejouable).
ALTER TABLE public.crm_imports DROP CONSTRAINT IF EXISTS crm_imports_fichier_nom_chiffre;
ALTER TABLE public.crm_imports ADD CONSTRAINT crm_imports_fichier_nom_chiffre
  CHECK (fichier_nom IS NULL OR fichier_nom LIKE 'f1:%');

-- ---------------------------------------------------------------------
-- 3. Contacts : lot, date d'import, consentement a demander
-- ---------------------------------------------------------------------
ALTER TABLE public.crm_contacts
  ADD COLUMN IF NOT EXISTS import_lot_id UUID REFERENCES public.crm_imports (id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS importe_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS consentement_a_demander BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_import;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_import
  CHECK ((import_lot_id IS NULL) = (importe_le IS NULL));
-- Un contact importe n'a jamais de consentement suppose a sa creation.
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_consentement_a_demander;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_consentement_a_demander
  CHECK (NOT consentement_a_demander OR consentement_offres IS NOT TRUE);
CREATE INDEX IF NOT EXISTS crm_contacts_import_lot ON public.crm_contacts (import_lot_id) WHERE import_lot_id IS NOT NULL;

-- ---------------------------------------------------------------------
-- 4. Regles d'acces : administrateur seulement, rien pour le public.
--    Lots : jamais supprimes par un compte connecte.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  p RECORD;
BEGIN
  ALTER TABLE public.crm_imports ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON public.crm_imports FROM PUBLIC, anon;
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'crm_imports' AND policyname LIKE 'mapa57_%' LOOP
    EXECUTE format('DROP POLICY %I ON public.crm_imports', p.policyname);
  END LOOP;
  CREATE POLICY mapa57_admin_tout ON public.crm_imports FOR ALL TO authenticated
    USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()));
  REVOKE DELETE, TRUNCATE ON public.crm_imports FROM authenticated;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou ERREUR par point
-- ---------------------------------------------------------------------
WITH points(ordre, point, ok, detail) AS (
  SELECT 1, 'liste des sources : import_apimo ajoute, anciennes valeurs gardees',
         EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_type ty ON ty.oid = k.contypid WHERE ty.typname = 'crm_source_contact'
                 AND pg_get_constraintdef(k.oid) LIKE '%import_apimo%' AND pg_get_constraintdef(k.oid) LIKE '%reprise_dossier%'),
         'domaine crm_source_contact'
  UNION ALL
  SELECT 2, 'origine de la reprise : import_apimo ajoute',
         EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_type ty ON ty.oid = k.contypid WHERE ty.typname = 'crm_origine_reprise'
                 AND pg_get_constraintdef(k.oid) LIKE '%import_apimo%' AND pg_get_constraintdef(k.oid) LIKE '%mandats%'),
         'domaine crm_origine_reprise'
  UNION ALL
  SELECT 3, 'journal : actions import et annulation_import',
         EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_type ty ON ty.oid = k.contypid WHERE ty.typname = 'journal_action'
                 AND pg_get_constraintdef(k.oid) LIKE '%annulation_import%' AND pg_get_constraintdef(k.oid) LIKE '%reprise%'),
         'domaine journal_action'
  UNION ALL
  SELECT 4, 'table crm_imports : presente, RLS active, rien pour le public',
         k.oid IS NOT NULL AND k.relrowsecurity AND NOT has_table_privilege('anon', k.oid, 'SELECT') AND NOT has_table_privilege('anon', k.oid, 'INSERT'),
         CASE WHEN k.oid IS NULL THEN 'absente' WHEN NOT k.relrowsecurity THEN 'RLS non active' ELSE 'protegee' END
  FROM (SELECT to_regclass('public.crm_imports') AS oid) x LEFT JOIN pg_class k ON k.oid = x.oid
  UNION ALL
  SELECT 5, 'regle de crm_imports : reservee a is_mapa_admin()',
         (SELECT count(*) FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename = 'crm_imports') = 1
         AND NOT EXISTS (SELECT 1 FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename = 'crm_imports'
                         AND COALESCE(po.qual, '') || COALESCE(po.with_check, '') !~ 'is_mapa_admin'),
         '1 regle attendue'
  UNION ALL
  SELECT 6, 'lots d''import : suppression retiree aux comptes connectes',
         NOT has_table_privilege('authenticated', 'public.crm_imports', 'DELETE'),
         'droits'
  UNION ALL
  SELECT 7, 'nom du fichier : refus de toute valeur en clair (prefixe f1:)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_imports'::regclass AND k.conname = 'crm_imports_fichier_nom_chiffre'),
         'contrainte'
  UNION ALL
  SELECT 8, 'aucun nom de fichier en clair',
         NOT EXISTS (SELECT 1 FROM public.crm_imports WHERE fichier_nom IS NOT NULL AND fichier_nom NOT LIKE 'f1:%'),
         'verifie'
  UNION ALL
  SELECT 9, 'colonne crm_contacts.import_lot_id', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'import_lot_id'), 'ajoutee'
  UNION ALL
  SELECT 10, 'colonne crm_contacts.importe_le', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'importe_le'), 'ajoutee'
  UNION ALL
  SELECT 11, 'colonne crm_contacts.consentement_a_demander', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'consentement_a_demander'), 'ajoutee'
  UNION ALL
  SELECT 12, 'contact importe : jamais de consentement suppose',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_contacts'::regclass AND k.conname = 'crm_contacts_consentement_a_demander')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_contacts'::regclass AND k.conname = 'crm_contacts_import'),
         'contraintes'
  UNION ALL
  SELECT 13, 'contacts : regles d''acces toujours actives (RLS)',
         (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.crm_contacts'::regclass),
         'RLS'
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision ; aucun contact importe seulement) :
--   ALTER TABLE public.crm_contacts DROP COLUMN IF EXISTS import_lot_id, DROP COLUMN IF EXISTS importe_le,
--     DROP COLUMN IF EXISTS consentement_a_demander;
--   DROP TABLE IF EXISTS public.crm_imports RESTRICT;
--   DROP SEQUENCE IF EXISTS public.crm_imports_numero;
