-- =====================================================================
-- SQL 59 : import Apimo complet (15 dec. 2026) : demandes, langue,
-- telephones, references.
-- A executer par Julien APRES le SQL 57 (et le SQL 58), dans l'editeur SQL
-- de Supabase. Tant qu'il n'est pas passe, l'ecran « Importer des contacts »
-- affiche « Mise a jour de la base a faire » et n'importe rien.
-- Rejouable sans risque (IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
-- contraintes et regles supprimees puis recreees, une seule transaction).
-- Rien n'est efface : colonnes nouvelles, tables nouvelles (vides), listes
-- fermees seulement elargies (valeurs ajoutees, aucune retiree).
--
-- Contenu :
--   1. Contacts : reference Apimo du contact (unique), « numero a
--      verifier », « langue a corriger » (langue « fr » mise par erreur par
--      l'import du 15/12/2026 et jamais changee a la main depuis : la
--      prochaine fois que le fichier donne la langue, « Completer la fiche »
--      la corrige ; une langue saisie a la main n'est jamais touchee).
--   2. Lots d'import : genre du fichier (demandes ou contacts), nombre de
--      demandes creees, langue lue dans le fichier.
--   3. crm_demandes_valeurs : valeurs des listes fermees des demandes
--      (type, categorie, etape, origine, origine precise), construites
--      depuis les fichiers importes.
--   4. crm_demandes : une ligne par demande (source « apimo », bientot
--      « site »), reliee au contact, unique par source et reference ;
--      message et demande CHIFFRES par le site (« f1: ») ; dates avec heure.
--   5. Regles d'acces : administrateur seulement (is_mapa_admin()), rien
--      pour le public.
-- Controle final : un tableau, une ligne par point, OK ou ERREUR
-- (16 lignes OK attendues).
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NULL
     OR to_regclass('public.crm_imports') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'import_lot_id') THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 57 (import Apimo).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Contacts : reference Apimo, numero a verifier, langue a corriger
-- ---------------------------------------------------------------------
ALTER TABLE public.crm_contacts
  ADD COLUMN IF NOT EXISTS reference_apimo TEXT,
  ADD COLUMN IF NOT EXISTS telephone_a_verifier BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS langue_a_corriger BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_reference_apimo;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_reference_apimo
  CHECK (reference_apimo IS NULL OR char_length(reference_apimo) BETWEEN 1 AND 120);
-- Une reference Apimo, un seul contact.
CREATE UNIQUE INDEX IF NOT EXISTS crm_contacts_reference_apimo_unique ON public.crm_contacts (reference_apimo) WHERE reference_apimo IS NOT NULL;

-- 2. Lots d'import (avant les contacts : le point 1 bis lit langue_lue).
ALTER TABLE public.crm_imports
  ADD COLUMN IF NOT EXISTS genre TEXT,
  ADD COLUMN IF NOT EXISTS demandes_creees INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS langue_lue BOOLEAN;
ALTER TABLE public.crm_imports DROP CONSTRAINT IF EXISTS crm_imports_genre;
ALTER TABLE public.crm_imports ADD CONSTRAINT crm_imports_genre CHECK (genre IS NULL OR genre IN ('contacts', 'demandes'));
ALTER TABLE public.crm_imports DROP CONSTRAINT IF EXISTS crm_imports_demandes_creees;
ALTER TABLE public.crm_imports ADD CONSTRAINT crm_imports_demandes_creees CHECK (demandes_creees >= 0);

-- 1 bis. Langue mise par erreur : contacts crees par un import d'AVANT cette
-- correction (langue_lue vide : langue imposee « fr »), toujours en « fr », et
-- jamais enregistres a la main depuis (aucune ligne « modification » au
-- journal). Rejouable : les imports d'apres ont langue_lue = true.
UPDATE public.crm_contacts c
   SET langue_a_corriger = true
 WHERE c.langue_a_corriger = false
   AND c.langue = 'fr'
   AND c.import_lot_id IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.crm_imports i WHERE i.id = c.import_lot_id AND i.langue_lue IS NOT TRUE)
   AND NOT EXISTS (SELECT 1 FROM public.journal_acces_conformite j WHERE j.cible_id = c.id AND j.objet = 'contact' AND j.action = 'modification');

-- ---------------------------------------------------------------------
-- 3. Valeurs des listes fermees des demandes
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_demandes_valeurs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  liste TEXT NOT NULL CHECK (liste IN ('type', 'categorie', 'etape', 'origine', 'origine_precise')),
  valeur TEXT NOT NULL CHECK (char_length(valeur) BETWEEN 1 AND 120),
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  import_lot_id UUID REFERENCES public.crm_imports (id) ON DELETE SET NULL,
  CONSTRAINT crm_demandes_valeurs_unique UNIQUE (liste, valeur)
);

-- ---------------------------------------------------------------------
-- 4. Demandes
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_demandes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  contact_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  reference_source TEXT NOT NULL CHECK (char_length(reference_source) BETWEEN 1 AND 120),
  agence TEXT CHECK (agence IS NULL OR char_length(agence) <= 200),
  utilisateur TEXT CHECK (utilisateur IS NULL OR char_length(utilisateur) <= 200),
  type TEXT,
  categorie TEXT,
  etape TEXT,
  origine TEXT,
  origine_precise TEXT,
  produit TEXT CHECK (produit IS NULL OR char_length(produit) <= 300),
  produit_id TEXT CHECK (produit_id IS NULL OR char_length(produit_id) <= 60),
  bien_id UUID REFERENCES public.properties (id) ON DELETE SET NULL,
  ville TEXT CHECK (ville IS NULL OR char_length(ville) <= 200),
  demande TEXT,
  langue_origine TEXT CHECK (langue_origine IS NULL OR char_length(langue_origine) <= 60),
  message TEXT,
  recue_le TIMESTAMPTZ,
  ouverte_le TIMESTAMPTZ,
  assignee_le TIMESTAMPTZ,
  cloturee_le TIMESTAMPTZ,
  creee_le TIMESTAMPTZ,
  maj_le TIMESTAMPTZ,
  import_lot_id UUID REFERENCES public.crm_imports (id) ON DELETE RESTRICT,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_demandes_contact ON public.crm_demandes (contact_id, recue_le DESC);
CREATE INDEX IF NOT EXISTS crm_demandes_lot ON public.crm_demandes (import_lot_id) WHERE import_lot_id IS NOT NULL;

-- Contraintes a part (rejouables) : source en liste fermee (prete pour « site »),
-- une demande par source et reference (un nouvel import ne cree pas de double),
-- message et demande toujours chiffres (prefixe f1:).
ALTER TABLE public.crm_demandes DROP CONSTRAINT IF EXISTS crm_demandes_source;
ALTER TABLE public.crm_demandes ADD CONSTRAINT crm_demandes_source CHECK (source IN ('apimo', 'site'));
ALTER TABLE public.crm_demandes DROP CONSTRAINT IF EXISTS crm_demandes_unique;
ALTER TABLE public.crm_demandes ADD CONSTRAINT crm_demandes_unique UNIQUE (source, reference_source);
ALTER TABLE public.crm_demandes DROP CONSTRAINT IF EXISTS crm_demandes_textes_chiffres;
ALTER TABLE public.crm_demandes ADD CONSTRAINT crm_demandes_textes_chiffres
  CHECK ((message IS NULL OR message LIKE 'f1:%') AND (demande IS NULL OR demande LIKE 'f1:%'));

-- Listes fermees : type, categorie, etape, origine et origine precise d'une
-- demande sont des valeurs de crm_demandes_valeurs (refus sinon).
CREATE OR REPLACE FUNCTION public.mapa_demande_listes() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  l TEXT;
  v TEXT;
BEGIN
  FOREACH l IN ARRAY ARRAY['type', 'categorie', 'etape', 'origine', 'origine_precise'] LOOP
    v := CASE l WHEN 'type' THEN NEW.type WHEN 'categorie' THEN NEW.categorie WHEN 'etape' THEN NEW.etape WHEN 'origine' THEN NEW.origine ELSE NEW.origine_precise END;
    IF v IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.crm_demandes_valeurs x WHERE x.liste = l AND x.valeur = v) THEN
      RAISE EXCEPTION 'Valeur hors liste fermee (%)', l USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS mapa_demande_listes ON public.crm_demandes;
CREATE TRIGGER mapa_demande_listes BEFORE INSERT OR UPDATE ON public.crm_demandes
  FOR EACH ROW EXECUTE FUNCTION public.mapa_demande_listes();

-- ---------------------------------------------------------------------
-- 5. Regles d'acces : administrateur seulement, rien pour le public.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  p RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['crm_demandes', 'crm_demandes_valeurs'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', t);
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname LIKE 'mapa59_%' LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('CREATE POLICY mapa59_admin_tout ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()))', t);
    EXECUTE format('REVOKE TRUNCATE ON public.%I FROM authenticated', t);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.mapa_demande_listes() FROM PUBLIC, anon;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou ERREUR par point
-- ---------------------------------------------------------------------
WITH points(ordre, point, ok, detail) AS (
  SELECT 1, 'colonne crm_contacts.reference_apimo, unique',
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'reference_apimo')
         AND EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'crm_contacts' AND indexname = 'crm_contacts_reference_apimo_unique'),
         'colonne et index unique'
  UNION ALL
  SELECT 2, 'colonne crm_contacts.telephone_a_verifier', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'telephone_a_verifier'), 'ajoutee'
  UNION ALL
  SELECT 3, 'colonne crm_contacts.langue_a_corriger', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'langue_a_corriger'), 'ajoutee'
  UNION ALL
  SELECT 4, 'langue a corriger : seulement des contacts importes avant la correction, en fr',
         NOT EXISTS (SELECT 1 FROM public.crm_contacts c WHERE c.langue_a_corriger AND (c.import_lot_id IS NULL OR c.langue <> 'fr')),
         'verifie'
  UNION ALL
  SELECT 5, 'lots d''import : genre, demandes creees, langue lue',
         (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_imports' AND column_name IN ('genre', 'demandes_creees', 'langue_lue')) = 3,
         '3 colonnes'
  UNION ALL
  SELECT 6, 'table crm_demandes_valeurs : presente, RLS active, rien pour le public',
         k.oid IS NOT NULL AND k.relrowsecurity AND NOT has_table_privilege('anon', k.oid, 'SELECT') AND NOT has_table_privilege('anon', k.oid, 'INSERT'),
         CASE WHEN k.oid IS NULL THEN 'absente' WHEN NOT k.relrowsecurity THEN 'RLS non active' ELSE 'protegee' END
  FROM (SELECT to_regclass('public.crm_demandes_valeurs') AS oid) x LEFT JOIN pg_class k ON k.oid = x.oid
  UNION ALL
  SELECT 7, 'table crm_demandes : presente, RLS active, rien pour le public',
         k.oid IS NOT NULL AND k.relrowsecurity AND NOT has_table_privilege('anon', k.oid, 'SELECT') AND NOT has_table_privilege('anon', k.oid, 'INSERT'),
         CASE WHEN k.oid IS NULL THEN 'absente' WHEN NOT k.relrowsecurity THEN 'RLS non active' ELSE 'protegee' END
  FROM (SELECT to_regclass('public.crm_demandes') AS oid) x LEFT JOIN pg_class k ON k.oid = x.oid
  UNION ALL
  SELECT 8, 'regles des deux tables : reservees a is_mapa_admin()',
         (SELECT count(*) FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename IN ('crm_demandes', 'crm_demandes_valeurs')) = 2
         AND NOT EXISTS (SELECT 1 FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename IN ('crm_demandes', 'crm_demandes_valeurs')
                         AND COALESCE(po.qual, '') || COALESCE(po.with_check, '') !~ 'is_mapa_admin'),
         '2 regles attendues'
  UNION ALL
  SELECT 9, 'demandes : source en liste fermee (apimo, site)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_demandes'::regclass AND k.conname = 'crm_demandes_source'
                 AND pg_get_constraintdef(k.oid) LIKE '%apimo%' AND pg_get_constraintdef(k.oid) LIKE '%site%'),
         'contrainte'
  UNION ALL
  SELECT 10, 'demandes : une seule par source et reference (pas de double a un nouvel import)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_demandes'::regclass AND k.conname = 'crm_demandes_unique' AND k.contype = 'u'),
         'contrainte'
  UNION ALL
  SELECT 11, 'demandes : message et demande toujours chiffres (prefixe f1:)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_demandes'::regclass AND k.conname = 'crm_demandes_textes_chiffres'
                 AND pg_get_constraintdef(k.oid) LIKE '%f1:%'),
         'contrainte'
  UNION ALL
  SELECT 12, 'aucun message ni demande en clair',
         NOT EXISTS (SELECT 1 FROM public.crm_demandes WHERE (message IS NOT NULL AND message NOT LIKE 'f1:%') OR (demande IS NOT NULL AND demande NOT LIKE 'f1:%')),
         'verifie'
  UNION ALL
  SELECT 13, 'demandes : type, categorie, etape, origine en listes fermees',
         EXISTS (SELECT 1 FROM pg_trigger g WHERE g.tgrelid = 'public.crm_demandes'::regclass AND g.tgname = 'mapa_demande_listes' AND NOT g.tgisinternal),
         'declencheur'
  UNION ALL
  SELECT 14, 'listes des demandes : 5 listes fermees, une valeur une fois',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_demandes_valeurs'::regclass AND k.conname = 'crm_demandes_valeurs_unique')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_demandes_valeurs'::regclass AND k.contype = 'c' AND pg_get_constraintdef(k.oid) LIKE '%origine_precise%'),
         'contraintes'
  UNION ALL
  SELECT 15, 'demandes : reliees au contact (suppression du contact = suppression de ses demandes)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_demandes'::regclass AND k.contype = 'f' AND k.confrelid = 'public.crm_contacts'::regclass AND k.confdeltype = 'c'),
         'cle etrangere'
  UNION ALL
  SELECT 16, 'contacts : regles d''acces toujours actives (RLS)',
         (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.crm_contacts'::regclass),
         'RLS'
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision ; aucune demande importee seulement) :
--   DROP TABLE IF EXISTS public.crm_demandes RESTRICT;
--   DROP TABLE IF EXISTS public.crm_demandes_valeurs RESTRICT;
--   DROP FUNCTION IF EXISTS public.mapa_demande_listes();
--   ALTER TABLE public.crm_imports DROP COLUMN IF EXISTS genre, DROP COLUMN IF EXISTS demandes_creees, DROP COLUMN IF EXISTS langue_lue;
--   ALTER TABLE public.crm_contacts DROP COLUMN IF EXISTS reference_apimo, DROP COLUMN IF EXISTS telephone_a_verifier, DROP COLUMN IF EXISTS langue_a_corriger;
