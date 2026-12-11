-- =====================================================================
-- SQL 55 : documents exacts (11 dec. 2026).
-- A executer par Julien APRES le SQL 54, dans l'editeur SQL de Supabase.
-- Rejouable sans risque (ADD COLUMN IF NOT EXISTS, contraintes supprimees
-- puis recreees, une seule transaction). Aucune donnee existante n'est
-- modifiee : seulement des colonnes nouvelles, vides.
-- La table properties (lisible par le public) n'est PAS touchee.
--
-- Contenu :
--   1. crm_affaires (table reservee a l'admin, is_mapa_admin()) :
--      adresse exacte du bien en 4 champs chiffres par le site (« f1: »),
--      compromis ou bail (signe, prevu), acte ou entree dans les lieux
--      (date, « le » ou « au plus tard le »), champs coches « inconnu pour
--      l'instant ».
--   2. kyc_dossiers : compte au nom du client (vendeur : compte qui recoit
--      le prix ; acquereur, locataire : compte qui paie), titulaire et
--      raison chiffres (« f1: »). Table reservee a l'admin (SQL 49).
--   3. Veille reglementaire : une ligne nouvelle (liste UE modifiee le
--      7 decembre 2026, pas encore en vigueur), ajoutee seulement si absente.
-- Controle final : un tableau, une ligne par point, OK ou ERREUR.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name = 'fiche_complete') THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 54 (contact complet) et les fichiers de securite (is_mapa_admin).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Affaires : le bien, le compromis, l'acte
-- ---------------------------------------------------------------------
ALTER TABLE public.crm_affaires
  ADD COLUMN IF NOT EXISTS bien_rue TEXT,
  ADD COLUMN IF NOT EXISTS bien_code_postal TEXT,
  ADD COLUMN IF NOT EXISTS bien_localite TEXT,
  ADD COLUMN IF NOT EXISTS bien_pays TEXT,
  ADD COLUMN IF NOT EXISTS compromis_etat TEXT,
  ADD COLUMN IF NOT EXISTS date_acte_prevue DATE,
  ADD COLUMN IF NOT EXISTS acte_precision TEXT,
  ADD COLUMN IF NOT EXISTS champs_inconnus TEXT[] NOT NULL DEFAULT '{}';

-- Adresse exacte : jamais en clair (chiffree par le site, prefixe f1:).
ALTER TABLE public.crm_affaires DROP CONSTRAINT IF EXISTS crm_affaires_bien_adresse_chiffree;
ALTER TABLE public.crm_affaires ADD CONSTRAINT crm_affaires_bien_adresse_chiffree
  CHECK ((bien_rue IS NULL OR bien_rue LIKE 'f1:%')
         AND (bien_code_postal IS NULL OR bien_code_postal LIKE 'f1:%')
         AND (bien_localite IS NULL OR bien_localite LIKE 'f1:%')
         AND (bien_pays IS NULL OR bien_pays LIKE 'f1:%'));
-- Compromis (ou bail) : signe ou prevu ; date dans date_compromis_prevue.
ALTER TABLE public.crm_affaires DROP CONSTRAINT IF EXISTS crm_affaires_compromis_etat;
ALTER TABLE public.crm_affaires ADD CONSTRAINT crm_affaires_compromis_etat
  CHECK (compromis_etat IS NULL OR compromis_etat IN ('signe', 'prevu'));
-- Acte (ou entree dans les lieux) : « le » ou « au plus tard le ».
ALTER TABLE public.crm_affaires DROP CONSTRAINT IF EXISTS crm_affaires_acte_precision;
ALTER TABLE public.crm_affaires ADD CONSTRAINT crm_affaires_acte_precision
  CHECK (acte_precision IS NULL OR acte_precision IN ('le', 'au_plus_tard'));
-- Champs « inconnu pour l'instant » : liste fermee.
ALTER TABLE public.crm_affaires DROP CONSTRAINT IF EXISTS crm_affaires_champs_inconnus;
ALTER TABLE public.crm_affaires ADD CONSTRAINT crm_affaires_champs_inconnus
  CHECK (champs_inconnus <@ ARRAY['adresse', 'date_compromis', 'date_acte', 'prix', 'notaire']::TEXT[]);
CREATE INDEX IF NOT EXISTS crm_affaires_date_acte_prevue ON public.crm_affaires (date_acte_prevue) WHERE date_acte_prevue IS NOT NULL;

-- ---------------------------------------------------------------------
-- 2. Dossier KYC : compte au nom du client
-- ---------------------------------------------------------------------
ALTER TABLE public.kyc_dossiers
  ADD COLUMN IF NOT EXISTS compte_recoit_au_nom BOOLEAN,
  ADD COLUMN IF NOT EXISTS compte_titulaire TEXT,
  ADD COLUMN IF NOT EXISTS compte_raison TEXT;
ALTER TABLE public.kyc_dossiers DROP CONSTRAINT IF EXISTS kyc_dossiers_compte_titulaire_chiffre;
ALTER TABLE public.kyc_dossiers ADD CONSTRAINT kyc_dossiers_compte_titulaire_chiffre
  CHECK (compte_titulaire IS NULL OR compte_titulaire LIKE 'f1:%');
ALTER TABLE public.kyc_dossiers DROP CONSTRAINT IF EXISTS kyc_dossiers_compte_raison_chiffre;
ALTER TABLE public.kyc_dossiers ADD CONSTRAINT kyc_dossiers_compte_raison_chiffre
  CHECK (compte_raison IS NULL OR compte_raison LIKE 'f1:%');

-- ---------------------------------------------------------------------
-- 3. Veille reglementaire (ligne nouvelle, ajoutee si absente)
-- ---------------------------------------------------------------------
INSERT INTO public.registre_veille (date_veille, source, texte_reference, resume, impact, action_prevue)
SELECT v.d, v.s, v.t, v.r, v.i, v.a
FROM (VALUES
  ('2026-12-11'::date, 'Commission européenne',
   'Modification de la liste UE adoptée le 7 décembre 2026, pas encore en vigueur : à surveiller',
   'Pays tiers à haut risque (règlement délégué (UE) 2016/1675) : modification adoptée, pas encore publiée ni en vigueur. Liste du site inchangée (version consolidée du 29/01/2026).',
   'Signal « pays à haut risque » à mettre à jour à l''entrée en vigueur.', 'À surveiller')
) AS v(d, s, t, r, i, a)
WHERE NOT EXISTS (SELECT 1 FROM public.registre_veille x WHERE x.texte_reference = v.t);

COMMIT;

-- =====================================================================
-- Controle final
-- =====================================================================
WITH colonnes(ordre, tbl, col) AS (
  VALUES (1, 'crm_affaires', 'bien_rue'), (2, 'crm_affaires', 'bien_code_postal'), (3, 'crm_affaires', 'bien_localite'),
         (4, 'crm_affaires', 'bien_pays'), (5, 'crm_affaires', 'compromis_etat'), (6, 'crm_affaires', 'date_acte_prevue'),
         (7, 'crm_affaires', 'acte_precision'), (8, 'crm_affaires', 'champs_inconnus'),
         (9, 'kyc_dossiers', 'compte_recoit_au_nom'), (10, 'kyc_dossiers', 'compte_titulaire'), (11, 'kyc_dossiers', 'compte_raison')
),
points(ordre, point, ok, detail) AS (
  SELECT c.ordre, 'colonne ' || c.tbl || '.' || c.col,
         EXISTS (SELECT 1 FROM information_schema.columns i WHERE i.table_schema = 'public' AND i.table_name = c.tbl AND i.column_name = c.col),
         'presente'
  FROM colonnes c
  UNION ALL
  SELECT 30, 'adresse exacte du bien : refus de toute valeur en clair (prefixe f1:)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_affaires'::regclass AND k.conname = 'crm_affaires_bien_adresse_chiffree'),
         'contrainte'
  UNION ALL
  SELECT 31, 'compromis, acte et champs inconnus : listes fermees',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_affaires'::regclass AND k.conname = 'crm_affaires_compromis_etat')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_affaires'::regclass AND k.conname = 'crm_affaires_acte_precision')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.crm_affaires'::regclass AND k.conname = 'crm_affaires_champs_inconnus'),
         'contraintes'
  UNION ALL
  SELECT 32, 'affaires : lecture et ecriture reservees a l''admin (is_mapa_admin), rien pour le public',
         (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.crm_affaires'::regclass)
         AND NOT has_table_privilege('anon', 'public.crm_affaires', 'SELECT')
         AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename = 'crm_affaires'
                         AND (p.qual IS NULL OR p.qual NOT LIKE '%is_mapa_admin%')),
         'regles'
  UNION ALL
  SELECT 33, 'table properties (publique) : aucune colonne d''adresse exacte ajoutee',
         NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'properties'
                     AND column_name IN ('bien_rue', 'bien_code_postal', 'bien_localite', 'bien_pays', 'adresse_exacte')),
         'properties'
  UNION ALL
  SELECT 34, 'compte au nom du client : titulaire et raison refuses en clair (prefixe f1:)',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.kyc_dossiers'::regclass AND k.conname = 'kyc_dossiers_compte_titulaire_chiffre')
         AND EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.kyc_dossiers'::regclass AND k.conname = 'kyc_dossiers_compte_raison_chiffre'),
         'contraintes'
  UNION ALL
  SELECT 35, 'veille : modification de la liste UE du 7 decembre 2026 notee',
         EXISTS (SELECT 1 FROM public.registre_veille WHERE texte_reference LIKE 'Modification de la liste UE adoptée le 7 décembre 2026%'),
         'registre_veille'
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision ; colonnes vides seulement) :
--   ALTER TABLE public.crm_affaires DROP COLUMN IF EXISTS bien_rue, DROP COLUMN IF EXISTS bien_code_postal,
--     DROP COLUMN IF EXISTS bien_localite, DROP COLUMN IF EXISTS bien_pays, DROP COLUMN IF EXISTS compromis_etat,
--     DROP COLUMN IF EXISTS date_acte_prevue, DROP COLUMN IF EXISTS acte_precision, DROP COLUMN IF EXISTS champs_inconnus;
--   ALTER TABLE public.kyc_dossiers DROP COLUMN IF EXISTS compte_recoit_au_nom, DROP COLUMN IF EXISTS compte_titulaire, DROP COLUMN IF EXISTS compte_raison;
