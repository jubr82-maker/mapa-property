-- =====================================================================
-- Refonte KYC, etape 1 sur 5 : RETOUR EN ARRIERE de sql-propose.sql
-- 23 decembre 2026 (NON EXECUTE)
--
-- Retire exactement ce que sql-propose.sql ajoute, et rien d'autre :
--   - la regle mapa61_admin_tout et la table public.kyc_parcours_attentes ;
--   - les cinq colonnes ajoutees a public.kyc_dossiers (leurs contraintes
--     kyc_dossiers_financement_liste et
--     kyc_dossiers_niveau_risque_mode_liste partent avec elles).
-- Aucune colonne, contrainte, regle ou donnee qui existait avant
-- sql-propose.sql n'est touchee.
--
-- ATTENTION : les reponses deja enregistrees dans ces colonnes et dans
-- cette table seront PERDUES. Avant de l'executer, faire une copie de
-- ces seules donnees si le nouveau parcours a deja servi.
-- =====================================================================

BEGIN;

DROP POLICY IF EXISTS mapa61_admin_tout ON public.kyc_parcours_attentes;
DROP TABLE IF EXISTS public.kyc_parcours_attentes;

ALTER TABLE public.kyc_dossiers DROP COLUMN IF EXISTS niveau_risque_mode;
ALTER TABLE public.kyc_dossiers DROP COLUMN IF EXISTS vr_comptes_societe_verifies;
ALTER TABLE public.kyc_dossiers DROP COLUMN IF EXISTS vr_pret_documente;
ALTER TABLE public.kyc_dossiers DROP COLUMN IF EXISTS financement;
ALTER TABLE public.kyc_dossiers DROP COLUMN IF EXISTS pour_autrui;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (lecture seule) : tout doit etre « absent ».
-- ---------------------------------------------------------------------
WITH attendus(ordre, element, present) AS (
  VALUES
    (1, 'table kyc_parcours_attentes',
        to_regclass('public.kyc_parcours_attentes') IS NOT NULL),
    (2, 'regle mapa61_admin_tout',
        EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'kyc_parcours_attentes' AND policyname = 'mapa61_admin_tout')),
    (3, 'contrainte kyc_parcours_attentes_question',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_parcours_attentes_question')),
    (4, 'colonne kyc_dossiers.pour_autrui',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'pour_autrui')),
    (5, 'colonne kyc_dossiers.financement',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'financement')),
    (6, 'contrainte kyc_dossiers_financement_liste',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_dossiers_financement_liste')),
    (7, 'colonne kyc_dossiers.vr_pret_documente',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'vr_pret_documente')),
    (8, 'colonne kyc_dossiers.vr_comptes_societe_verifies',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'vr_comptes_societe_verifies')),
    (9, 'colonne kyc_dossiers.niveau_risque_mode',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'niveau_risque_mode')),
    (10, 'contrainte kyc_dossiers_niveau_risque_mode_liste',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_dossiers_niveau_risque_mode_liste')),
    (11, 'contrainte kyc_parcours_attentes_unique',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_parcours_attentes_unique')),
    (12, 'contrainte kyc_parcours_attentes_par',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_parcours_attentes_par')),
    (13, 'contrainte kyc_parcours_attentes_dates',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_parcours_attentes_dates')),
    (14, 'cle etrangere kyc_parcours_attentes.dossier_id',
        to_regclass('public.kyc_parcours_attentes') IS NOT NULL
        AND EXISTS (SELECT 1 FROM pg_constraint WHERE contype = 'f' AND conrelid = to_regclass('public.kyc_parcours_attentes')))
)
SELECT ordre, element, CASE WHEN present THEN 'present' ELSE 'absent' END AS etat
FROM attendus
ORDER BY ordre;

COMMIT;
