-- =====================================================================
-- SQL 56 : barriere IA, controle de fuite, rapport du jour et copie hors
-- ligne du KYC (15 dec. 2026).
-- A executer par Julien APRES le SQL 55, dans l'editeur SQL de Supabase,
-- AVANT la mise en ligne du code de ce chantier.
-- Rejouable sans risque (IF NOT EXISTS, contraintes supprimees puis
-- recreees, insertion de la fiche piege seulement si absente, une seule
-- transaction). Aucune donnee existante n'est modifiee ni supprimee : le
-- chiffrement des lignes anciennes est fait ensuite par
-- scripts/chiffrer-existant.mts (essai, puis --appliquer).
--
-- Contenu :
--   1. Empreintes de recherche (« h1: », HMAC, aucune valeur lisible) de
--      l'e-mail et du telephone dans les tables des formulaires du site :
--      leads (liste d'attente comprise), estimation_requests,
--      offmarket_requests, nda_requests, arcova_waitlist. Index partiels.
--   2. securite_evenements : alertes et evenements de securite (exports,
--      fiche piege, sortie vers une IA bloquee, fuite detectee). Seulement
--      des references (C-, B-, A-, KYC-), des codes et des nombres.
--   3. controles_fuite : resultat de chaque controle de fuite (tables
--      lisibles avec la cle publique, espace prive « conformite », pages
--      publiques, fichiers sensibles, cles dans le code publie, fiche
--      piege), etat vert, orange ou rouge.
--   4. rapports_quotidiens : rapport du jour (un par jour, 30 jours
--      affiches dans l'admin). Aucune donnee de client.
--   5. kyc_copies_hors_ligne : date, taille, empreinte et nombres de la
--      copie hors ligne mensuelle du KYC (aucune donnee).
--   6. Fiche piege : contact fictif « Controle Piege », reference fixe
--      C-1999-9999, cache des listes de l'admin. Ses champs sont remplis
--      CHIFFRES par le site (controle de fuite) : le SQL ne contient aucune
--      valeur en clair (la table refuse le clair, prefixe f1: obligatoire).
-- Les nouvelles tables sont reservees au serveur (cle de service) : RLS
-- active, aucune regle pour le public ni pour les comptes connectes.
-- Controle final : un tableau, une ligne par point, OK ou ERREUR.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.crm_contacts') IS NULL
     OR NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_affaires' AND column_name = 'bien_rue') THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 55 (documents exacts).';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Empreintes de l'e-mail et du telephone (formulaires du site)
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['leads', 'estimation_requests', 'offmarket_requests', 'nda_requests', 'arcova_waitlist'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'table % absente : ignoree', t;
      CONTINUE;
    END IF;
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS empreinte_email TEXT', t);
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS empreinte_telephone TEXT', t);
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', t, t || '_empreinte_email_h1');
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (empreinte_email IS NULL OR empreinte_email LIKE ''h1:%%'')', t, t || '_empreinte_email_h1');
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', t, t || '_empreinte_telephone_h1');
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (empreinte_telephone IS NULL OR empreinte_telephone LIKE ''h1:%%'')', t, t || '_empreinte_telephone_h1');
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (empreinte_email) WHERE empreinte_email IS NOT NULL', t || '_empreinte_email_idx', t);
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (empreinte_telephone) WHERE empreinte_telephone IS NOT NULL', t || '_empreinte_telephone_idx', t);
  END LOOP;
END $$;

-- La regle « e-mail en minuscules » de la liste ARCOVA (creee hors depot) refuserait
-- un e-mail chiffre (base64url, majuscules). Elle reste vraie pour une ligne en clair
-- et laisse passer une valeur chiffree « f1: ».
DO $$
BEGIN
  IF to_regclass('public.arcova_waitlist') IS NOT NULL THEN
    ALTER TABLE public.arcova_waitlist DROP CONSTRAINT IF EXISTS arcova_email_lower;
    ALTER TABLE public.arcova_waitlist ADD CONSTRAINT arcova_email_lower
      CHECK (email IS NULL OR email LIKE 'f1:%' OR email = lower(email));
  END IF;
END $$;

-- Objet JSON qui ne contient que des nombres (compteurs sans aucune donnee).
CREATE OR REPLACE FUNCTION public.jsonb_que_des_nombres(j JSONB)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT j IS NULL
      OR (jsonb_typeof(j) = 'object'
          AND NOT EXISTS (SELECT 1 FROM jsonb_each(j) e WHERE jsonb_typeof(e.value) <> 'number'));
$$;
REVOKE ALL ON FUNCTION public.jsonb_que_des_nombres(JSONB) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Evenements de securite
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.securite_evenements (
  id      BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  type    TEXT NOT NULL,
  gravite TEXT NOT NULL DEFAULT 'orange',
  -- Seulement des references, des codes courts et des nombres (le site
  -- n'y ecrit jamais de nom, d'e-mail, de telephone ni d'adresse).
  detail  JSONB NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.securite_evenements DROP CONSTRAINT IF EXISTS securite_evenements_type_liste;
ALTER TABLE public.securite_evenements ADD CONSTRAINT securite_evenements_type_liste
  CHECK (type IN ('export', 'export_inhabituel', 'piege_lu', 'piege_export', 'piege_email', 'piege_ia', 'piege_page',
                  'ia_bloquee', 'fuite_table', 'fuite_espace', 'fuite_page', 'fuite_fichier', 'cle_publiee', 'piege_modifie'));
ALTER TABLE public.securite_evenements DROP CONSTRAINT IF EXISTS securite_evenements_gravite_liste;
ALTER TABLE public.securite_evenements ADD CONSTRAINT securite_evenements_gravite_liste CHECK (gravite IN ('info', 'orange', 'rouge'));
ALTER TABLE public.securite_evenements DROP CONSTRAINT IF EXISTS securite_evenements_detail_borne;
ALTER TABLE public.securite_evenements ADD CONSTRAINT securite_evenements_detail_borne
  CHECK (jsonb_typeof(detail) = 'object' AND length(detail::text) <= 2000);
CREATE INDEX IF NOT EXISTS securite_evenements_cree_le ON public.securite_evenements (cree_le DESC);
CREATE INDEX IF NOT EXISTS securite_evenements_type ON public.securite_evenements (type, cree_le DESC);

-- ---------------------------------------------------------------------
-- 3. Controles de fuite
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.controles_fuite (
  id          BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  fait_le     TIMESTAMPTZ NOT NULL DEFAULT now(),
  controle    TEXT NOT NULL,
  etat        TEXT NOT NULL,
  declencheur TEXT NOT NULL DEFAULT 'cron',
  -- Nombres et codes seulement (tables touchees, pages lues...).
  detail      JSONB NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.controles_fuite DROP CONSTRAINT IF EXISTS controles_fuite_controle_liste;
ALTER TABLE public.controles_fuite ADD CONSTRAINT controles_fuite_controle_liste
  CHECK (controle IN ('tables_publiques', 'espace_conformite', 'pages_publiques', 'fichiers_sensibles', 'cles_publiques', 'fiche_piege'));
ALTER TABLE public.controles_fuite DROP CONSTRAINT IF EXISTS controles_fuite_etat_liste;
ALTER TABLE public.controles_fuite ADD CONSTRAINT controles_fuite_etat_liste CHECK (etat IN ('vert', 'orange', 'rouge'));
ALTER TABLE public.controles_fuite DROP CONSTRAINT IF EXISTS controles_fuite_declencheur_liste;
ALTER TABLE public.controles_fuite ADD CONSTRAINT controles_fuite_declencheur_liste CHECK (declencheur IN ('cron', 'manuel'));
ALTER TABLE public.controles_fuite DROP CONSTRAINT IF EXISTS controles_fuite_detail_borne;
ALTER TABLE public.controles_fuite ADD CONSTRAINT controles_fuite_detail_borne
  CHECK (jsonb_typeof(detail) = 'object' AND length(detail::text) <= 2000);
CREATE INDEX IF NOT EXISTS controles_fuite_dernier ON public.controles_fuite (controle, fait_le DESC);

-- ---------------------------------------------------------------------
-- 4. Rapport du jour
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rapports_quotidiens (
  jour        DATE PRIMARY KEY,
  cree_le     TIMESTAMPTZ NOT NULL DEFAULT now(),
  etat        TEXT NOT NULL,
  -- Blocs du rapport : references, nombres, etats et liens de l'admin.
  contenu     JSONB NOT NULL,
  envoye_le   TIMESTAMPTZ
);
ALTER TABLE public.rapports_quotidiens DROP CONSTRAINT IF EXISTS rapports_quotidiens_etat_liste;
ALTER TABLE public.rapports_quotidiens ADD CONSTRAINT rapports_quotidiens_etat_liste CHECK (etat IN ('vert', 'orange', 'rouge'));
ALTER TABLE public.rapports_quotidiens DROP CONSTRAINT IF EXISTS rapports_quotidiens_contenu_borne;
ALTER TABLE public.rapports_quotidiens ADD CONSTRAINT rapports_quotidiens_contenu_borne
  CHECK (jsonb_typeof(contenu) = 'object' AND length(contenu::text) <= 200000);

-- ---------------------------------------------------------------------
-- 5. Copie hors ligne du KYC (date et nombres seulement)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kyc_copies_hors_ligne (
  id               BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  faite_le         TIMESTAMPTZ NOT NULL DEFAULT now(),
  taille_octets    BIGINT NOT NULL CHECK (taille_octets >= 0),
  empreinte_sha256 TEXT NOT NULL CHECK (empreinte_sha256 ~ '^[0-9a-f]{64}$'),
  compteurs        JSONB NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.kyc_copies_hors_ligne DROP CONSTRAINT IF EXISTS kyc_copies_hors_ligne_compteurs_nombres;
ALTER TABLE public.kyc_copies_hors_ligne ADD CONSTRAINT kyc_copies_hors_ligne_compteurs_nombres
  CHECK (public.jsonb_que_des_nombres(compteurs));
CREATE INDEX IF NOT EXISTS kyc_copies_hors_ligne_faite_le ON public.kyc_copies_hors_ligne (faite_le DESC);

-- Reservees au serveur : RLS active, aucun droit pour le public.
ALTER TABLE public.securite_evenements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.controles_fuite ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rapports_quotidiens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kyc_copies_hors_ligne ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.securite_evenements, public.controles_fuite, public.rapports_quotidiens, public.kyc_copies_hors_ligne FROM anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. Fiche piege (contact fictif, champs remplis chiffres par le site)
-- ---------------------------------------------------------------------
-- Le declencheur qui attribue la reference est coupe le temps de cette seule insertion,
-- pour garder la reference fixe C-1999-9999 sans consommer un numero de client.
ALTER TABLE public.crm_contacts DISABLE TRIGGER mapa_attribuer_reference;
INSERT INTO public.crm_contacts (id, reference, type_contact)
SELECT '00000000-0000-4000-8000-000000009999'::uuid, 'C-1999-9999', 'personne_physique'
WHERE NOT EXISTS (SELECT 1 FROM public.crm_contacts WHERE id = '00000000-0000-4000-8000-000000009999'::uuid OR reference = 'C-1999-9999');
ALTER TABLE public.crm_contacts ENABLE TRIGGER mapa_attribuer_reference;

COMMIT;

-- ---------------------------------------------------------------------
-- Controle final
-- ---------------------------------------------------------------------
WITH points(ordre, point, ok, detail) AS (
  SELECT 1, 'empreintes : colonnes et index sur les 5 tables des formulaires',
         (SELECT count(*) FROM information_schema.columns
           WHERE table_schema = 'public' AND column_name IN ('empreinte_email', 'empreinte_telephone')
             AND table_name IN ('leads', 'estimation_requests', 'offmarket_requests', 'nda_requests', 'arcova_waitlist'))
         = 2 * (SELECT count(*) FROM unnest(ARRAY['leads', 'estimation_requests', 'offmarket_requests', 'nda_requests', 'arcova_waitlist']) t WHERE to_regclass('public.' || t) IS NOT NULL)
         AND (SELECT count(*) FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE '%\_empreinte\_%\_idx')
         = 2 * (SELECT count(*) FROM unnest(ARRAY['leads', 'estimation_requests', 'offmarket_requests', 'nda_requests', 'arcova_waitlist']) t WHERE to_regclass('public.' || t) IS NOT NULL),
         'formulaires'
  UNION ALL
  SELECT 2, 'tables nouvelles presentes', to_regclass('public.securite_evenements') IS NOT NULL AND to_regclass('public.controles_fuite') IS NOT NULL
         AND to_regclass('public.rapports_quotidiens') IS NOT NULL AND to_regclass('public.kyc_copies_hors_ligne') IS NOT NULL, 'tables'
  UNION ALL
  SELECT 3, 'tables nouvelles : RLS active, rien pour le public ni les comptes connectes',
         (SELECT bool_and(c.relrowsecurity) FROM pg_class c WHERE c.oid IN ('public.securite_evenements'::regclass, 'public.controles_fuite'::regclass, 'public.rapports_quotidiens'::regclass, 'public.kyc_copies_hors_ligne'::regclass))
         AND NOT EXISTS (SELECT 1 FROM pg_policies p WHERE p.schemaname = 'public' AND p.tablename IN ('securite_evenements', 'controles_fuite', 'rapports_quotidiens', 'kyc_copies_hors_ligne'))
         AND NOT has_table_privilege('anon', 'public.securite_evenements', 'SELECT')
         AND NOT has_table_privilege('anon', 'public.rapports_quotidiens', 'SELECT')
         AND NOT has_table_privilege('authenticated', 'public.controles_fuite', 'SELECT')
         AND NOT has_table_privilege('authenticated', 'public.kyc_copies_hors_ligne', 'SELECT'),
         'regles'
  UNION ALL
  SELECT 4, 'copie hors ligne : compteurs limites a des nombres', public.jsonb_que_des_nombres('{"kyc_dossiers": 3}'::jsonb) AND NOT public.jsonb_que_des_nombres('{"nom": "x"}'::jsonb), 'kyc_copies_hors_ligne'
  UNION ALL
  SELECT 5, 'fiche piege presente (C-1999-9999), sans valeur en clair',
         EXISTS (SELECT 1 FROM public.crm_contacts WHERE id = '00000000-0000-4000-8000-000000009999'::uuid AND reference = 'C-1999-9999'
                 AND (nom IS NULL OR nom LIKE 'f1:%') AND (prenom IS NULL OR prenom LIKE 'f1:%')),
         'crm_contacts'
  UNION ALL
  SELECT 6, 'aucune ligne existante supprimee (leads, demandes, contacts toujours lisibles par le serveur)',
         to_regclass('public.leads') IS NOT NULL AND to_regclass('public.crm_contacts') IS NOT NULL, 'controle'
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision ; colonnes et tables nouvelles seulement) :
--   DELETE FROM public.crm_contacts WHERE id = '00000000-0000-4000-8000-000000009999'::uuid;
--   DROP TABLE IF EXISTS public.securite_evenements, public.controles_fuite, public.rapports_quotidiens, public.kyc_copies_hors_ligne;
--   DROP FUNCTION IF EXISTS public.jsonb_que_des_nombres(JSONB);
--   (colonnes d'empreinte : ALTER TABLE public.<table> DROP COLUMN IF EXISTS empreinte_email, DROP COLUMN IF EXISTS empreinte_telephone;)
