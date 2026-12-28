-- NOTE COMME DEJA EXECUTE le 23/12/2026 : copie exacte de docs/kyc-refonte/sql-propose.sql, rangee ici le 28/12/2026 (audit, G22). Ne pas relancer.
-- =====================================================================
-- Exécuté le 23/12/2026, 17 éléments présents
--
-- Refonte KYC, etape 1 sur 5 : SQL execute par Julien (texte identique)
-- 23 decembre 2026
--
-- A NE PAS placer dans supabase/migrations. A relire puis a executer par
-- Julien seulement, dans l'editeur SQL de Supabase, apres sa decision.
--
-- STRICTEMENT ADDITIF :
--   - une nouvelle table : public.kyc_parcours_attentes (statut « en
--     attente » d'une question du parcours, par dossier) ;
--   - cinq nouvelles colonnes FACULTATIVES sur public.kyc_dossiers
--     (pour_autrui, financement, vr_pret_documente,
--     vr_comptes_societe_verifies, niveau_risque_mode) ;
--   - contraintes CHECK sur ces nouvelles colonnes seulement ;
--   - RLS activee sur la nouvelle table, memes regles que les tables de
--     conformite existantes (public.is_mapa_admin(), SQL 49) ;
--   - aucune modification d'une colonne, d'une contrainte, d'une donnee
--     ou d'une regle existante. Aucun DROP, RENAME, ALTER TYPE, UPDATE,
--     DELETE.
-- Rejouable : IF NOT EXISTS partout, regle creee seulement si absente.
-- Retour en arriere exact : docs/kyc-refonte/sql-retour.sql
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 0. Verifications prealables (rien n'est ecrit si elles echouent)
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NULL THEN
    RAISE EXCEPTION 'Fonction public.is_mapa_admin() absente : rien n''est fait.';
  END IF;
  IF to_regclass('public.kyc_dossiers') IS NULL THEN
    RAISE EXCEPTION 'Table public.kyc_dossiers absente (SQL 49) : rien n''est fait.';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Questions « en attente » du parcours (une ligne par dossier et par
--    question). « Je n'ai pas encore l'info » : ligne presente et
--    levee_le vide. Reponse donnee ensuite : levee_le rempli (la ligne
--    reste, l'historique complet est dans journal_acces_conformite).
--    Aucune ligne : la question n'a jamais ete mise en attente.
--    Aucune donnee personnelle : des codes et des dates.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kyc_parcours_attentes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dossier_id UUID NOT NULL REFERENCES public.kyc_dossiers (id) ON DELETE RESTRICT,
  question TEXT NOT NULL,
  depuis_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT NOT NULL,
  levee_le TIMESTAMPTZ,
  CONSTRAINT kyc_parcours_attentes_unique UNIQUE (dossier_id, question),
  CONSTRAINT kyc_parcours_attentes_question CHECK (question IN (
    'role', 'forme', 'prix', 'rencontre', 'pourautrui', 'pouvoirs',
    'fiche', 'piece', 'original', 'expiration', 'domicile', 'profession', 'rcs', 'statuts',
    'rbe', 'ube',
    'filtrage', 'presse',
    'financement', 'justif', 'compte', 'titre', 'recoit',
    'signal_ppe', 'signal_pays_haut_risque', 'signal_information_defavorable', 'signal_montage_complexe',
    'signal_jamais_rencontre', 'signal_paiement_tiers', 'signal_prix_anormal', 'signal_financement_incoherent',
    'vr', 'decision')),
  CONSTRAINT kyc_parcours_attentes_par CHECK (char_length(par) BETWEEN 1 AND 200),
  CONSTRAINT kyc_parcours_attentes_dates CHECK (levee_le IS NULL OR levee_le >= depuis_le)
);

-- ---------------------------------------------------------------------
-- 2. Reponses du parcours sans colonne aujourd'hui (kyc_dossiers)
--    Toutes facultatives (vide = pas encore repondu).
-- ---------------------------------------------------------------------
-- A. « Agit-il pour autrui ? » : true = Oui, false = Non, pour elle-meme.
ALTER TABLE public.kyc_dossiers ADD COLUMN IF NOT EXISTS pour_autrui BOOLEAN;

-- E. Financement de l'achat (liste fermee de la maquette).
ALTER TABLE public.kyc_dossiers ADD COLUMN IF NOT EXISTS financement TEXT
  CONSTRAINT kyc_dossiers_financement_liste
  CHECK (financement IS NULL OR financement IN ('pret_bancaire', 'fonds_propres', 'pret_societe', 'vente_bien', 'mixte'));

-- G. Deux choix de la vigilance renforcee sans colonne aujourd'hui.
ALTER TABLE public.kyc_dossiers ADD COLUMN IF NOT EXISTS vr_pret_documente BOOLEAN;
ALTER TABLE public.kyc_dossiers ADD COLUMN IF NOT EXISTS vr_comptes_societe_verifies BOOLEAN;

-- F. Tracabilite du niveau de risque : calcule par le parcours (auto) ou
--    retenu a la main avec une justification ecrite (manuel). Vide pour
--    les niveaux retenus avant ce SQL.
ALTER TABLE public.kyc_dossiers ADD COLUMN IF NOT EXISTS niveau_risque_mode TEXT
  CONSTRAINT kyc_dossiers_niveau_risque_mode_liste
  CHECK (niveau_risque_mode IS NULL OR niveau_risque_mode IN ('auto', 'manuel'));

-- ---------------------------------------------------------------------
-- 3. Regles d'acces (RLS) de la nouvelle table : administrateur en double
--    authentification, comme kyc_dossiers (regle mapa49_admin_tout).
-- ---------------------------------------------------------------------
ALTER TABLE public.kyc_parcours_attentes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kyc_parcours_attentes FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.kyc_parcours_attentes TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'kyc_parcours_attentes' AND policyname = 'mapa61_admin_tout'
  ) THEN
    CREATE POLICY mapa61_admin_tout ON public.kyc_parcours_attentes FOR ALL TO authenticated
      USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()));
  END IF;
END $$;

COMMIT;

-- Le site voit tout de suite la nouvelle table et les nouvelles colonnes.
NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (lecture seule, apres le COMMIT) : « present » ou
-- « absent » pour chaque nouvel element. Tout doit etre « present ».
-- ---------------------------------------------------------------------
WITH attendus(ordre, element, present) AS (
  VALUES
    (1, 'table kyc_parcours_attentes',
        to_regclass('public.kyc_parcours_attentes') IS NOT NULL),
    (2, 'RLS active sur kyc_parcours_attentes',
        EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'kyc_parcours_attentes' AND c.relrowsecurity)),
    (3, 'regle mapa61_admin_tout',
        EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'kyc_parcours_attentes' AND policyname = 'mapa61_admin_tout')),
    (4, 'contrainte kyc_parcours_attentes_question',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_parcours_attentes_question')),
    (5, 'colonne kyc_dossiers.pour_autrui',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'pour_autrui')),
    (6, 'colonne kyc_dossiers.financement',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'financement')),
    (7, 'contrainte kyc_dossiers_financement_liste',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_dossiers_financement_liste')),
    (8, 'colonne kyc_dossiers.vr_pret_documente',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'vr_pret_documente')),
    (9, 'colonne kyc_dossiers.vr_comptes_societe_verifies',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'vr_comptes_societe_verifies')),
    (10, 'colonne kyc_dossiers.niveau_risque_mode',
        EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'kyc_dossiers' AND column_name = 'niveau_risque_mode')),
    (11, 'contrainte kyc_dossiers_niveau_risque_mode_liste',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_dossiers_niveau_risque_mode_liste')),
    (12, 'contrainte kyc_parcours_attentes_unique',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_parcours_attentes_unique')),
    (13, 'contrainte kyc_parcours_attentes_par',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_parcours_attentes_par')),
    (14, 'contrainte kyc_parcours_attentes_dates',
        EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'kyc_parcours_attentes_dates')),
    (15, 'cle etrangere kyc_parcours_attentes.dossier_id',
        EXISTS (SELECT 1 FROM pg_constraint WHERE contype = 'f' AND conrelid = to_regclass('public.kyc_parcours_attentes'))),
    (16, 'aucun acces public (anon)',
        NOT has_table_privilege('anon', 'public.kyc_parcours_attentes', 'SELECT')),
    (17, 'acces admin connecte',
        has_table_privilege('authenticated', 'public.kyc_parcours_attentes', 'SELECT'))
)
SELECT ordre, element, CASE WHEN present THEN 'present' ELSE 'absent' END AS etat
FROM attendus
ORDER BY ordre;
