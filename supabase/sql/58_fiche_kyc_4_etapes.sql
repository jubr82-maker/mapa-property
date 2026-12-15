-- =====================================================================
-- SQL 58 : fiche client KYC en 4 etapes (15 dec. 2026).
-- A executer par Julien APRES le SQL 57, dans l'editeur SQL de Supabase.
-- Rejouable sans risque (ADD COLUMN IF NOT EXISTS, contraintes supprimees
-- puis recreees, une seule transaction). Rien n'est efface : listes
-- fermees elargies (valeurs ajoutees, aucune retiree), colonnes nouvelles
-- (vides). La fiche s'affiche aussi sans ce SQL : la comparaison avec le
-- registre des beneficiaires et le motif d'un refus attendent alors
-- « Mise a jour de la base a faire ».
--
-- Contenu :
--   1. Controles manuels d'un contact : nouveau controle
--      « rbe_comparaison » (beneficiaires de la fiche compares a l'extrait
--      du registre : « rien_trouve » identique, « a_signaler » different,
--      a signaler au LBR dans les 30 jours, loi RBE du 13/01/2019, art. 8).
--   2. Motif d'un refus (liste fermee) : sur le dossier de conformite et,
--      pour un client sans affaire, sur le contact (avec la date).
-- Controle final : un tableau, une ligne par point, OK ou ERREUR
-- (7 lignes OK attendues).
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.crm_controles_manuels') IS NULL
     OR to_regclass('public.kyc_dossiers') IS NULL
     OR to_regclass('public.crm_imports') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 54 (contact complet) et le SQL 57 (import Apimo).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Controles manuels : comparaison avec le registre des beneficiaires
-- ---------------------------------------------------------------------
ALTER TABLE public.crm_controles_manuels DROP CONSTRAINT IF EXISTS crm_controles_manuels_controle_check;
ALTER TABLE public.crm_controles_manuels DROP CONSTRAINT IF EXISTS crm_controles_manuels_controle_liste;
ALTER TABLE public.crm_controles_manuels ADD CONSTRAINT crm_controles_manuels_controle_liste
  CHECK (controle IN ('presse', 'vigilance_pays', 'vigilance_ppe', 'rbe_comparaison'));
ALTER TABLE public.crm_controles_manuels DROP CONSTRAINT IF EXISTS crm_controles_manuels_resultat;
ALTER TABLE public.crm_controles_manuels ADD CONSTRAINT crm_controles_manuels_resultat CHECK (
  (controle IN ('presse', 'rbe_comparaison') AND resultat IN ('rien_trouve', 'a_signaler'))
  OR (controle NOT IN ('presse', 'rbe_comparaison') AND resultat = 'fait'));

-- ---------------------------------------------------------------------
-- 2. Motif d'un refus (liste fermee)
-- ---------------------------------------------------------------------
ALTER TABLE public.kyc_dossiers ADD COLUMN IF NOT EXISTS motif_refus TEXT;
ALTER TABLE public.kyc_dossiers DROP CONSTRAINT IF EXISTS kyc_dossiers_motif_refus;
ALTER TABLE public.kyc_dossiers ADD CONSTRAINT kyc_dossiers_motif_refus CHECK (
  motif_refus IS NULL OR motif_refus IN ('sanctions_confirmee', 'identite_non_verifiee', 'origine_fonds_non_justifiee', 'documents_non_fournis', 'pays_appel_action', 'soupcon'));

ALTER TABLE public.crm_contacts ADD COLUMN IF NOT EXISTS kyc_refus_motif TEXT;
ALTER TABLE public.crm_contacts ADD COLUMN IF NOT EXISTS kyc_refus_le TIMESTAMPTZ;
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_kyc_refus;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_kyc_refus CHECK (
  (kyc_refus_motif IS NULL AND kyc_refus_le IS NULL)
  OR (kyc_refus_le IS NOT NULL AND kyc_refus_motif IN ('sanctions_confirmee', 'identite_non_verifiee', 'origine_fonds_non_justifiee', 'documents_non_fournis', 'pays_appel_action', 'soupcon')));

COMMIT;

-- ---------------------------------------------------------------------
-- Controle final (7 lignes OK attendues)
-- ---------------------------------------------------------------------
WITH points(ordre, point, ok, detail) AS (
  SELECT 1, 'controles manuels : rbe_comparaison accepte',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_controles_manuels'::regclass AND k.conname = 'crm_controles_manuels_controle_liste'
                 AND pg_get_constraintdef(k.oid) LIKE '%rbe_comparaison%' AND pg_get_constraintdef(k.oid) LIKE '%vigilance_ppe%'),
         'contrainte'
  UNION ALL
  SELECT 2, 'controles manuels : resultats identique ou different pour le registre',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_controles_manuels'::regclass AND k.conname = 'crm_controles_manuels_resultat'
                 AND pg_get_constraintdef(k.oid) LIKE '%rbe_comparaison%'),
         'contrainte'
  UNION ALL
  SELECT 3, 'controles manuels : note toujours chiffree (f1:)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_controles_manuels'::regclass AND pg_get_constraintdef(k.oid) LIKE '%f1:%'),
         'contrainte'
  UNION ALL
  SELECT 4, 'colonne kyc_dossiers.motif_refus (liste fermee)',
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'motif_refus')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.kyc_dossiers'::regclass AND k.conname = 'kyc_dossiers_motif_refus'),
         'ajoutee'
  UNION ALL
  SELECT 5, 'colonnes crm_contacts.kyc_refus_motif et kyc_refus_le (liste fermee)',
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'kyc_refus_motif')
         AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'kyc_refus_le')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_contacts'::regclass AND k.conname = 'crm_contacts_kyc_refus'),
         'ajoutees'
  UNION ALL
  SELECT 6, 'contacts : regles d''acces toujours actives (RLS)',
         (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.crm_contacts'::regclass),
         'RLS'
  UNION ALL
  SELECT 7, 'dossiers : regles d''acces toujours actives (RLS)',
         (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.kyc_dossiers'::regclass),
         'RLS'
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision ; aucun refus enregistre seulement) :
--   ALTER TABLE public.crm_contacts DROP COLUMN IF EXISTS kyc_refus_motif, DROP COLUMN IF EXISTS kyc_refus_le;
--   ALTER TABLE public.kyc_dossiers DROP COLUMN IF EXISTS motif_refus;
