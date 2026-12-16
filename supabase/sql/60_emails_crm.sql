-- =====================================================================
-- SQL 60 : e-mails clients, liste des contacts et croisements (16 dec. 2026).
-- A executer par Julien APRES le SQL 59, dans l'editeur SQL de Supabase.
-- Rejouable sans erreur (IF NOT EXISTS, ADD COLUMN IF NOT EXISTS,
-- contraintes et regles supprimees puis recreees, une seule transaction).
-- Rien n'est efface : listes fermees seulement elargies, colonnes et tables
-- nouvelles (vides).
--
-- Contenu :
--   1. Listes fermees : langue « lb » (luxembourgeois) ; actions du journal
--      « accord_envois », « refus_envois », « anonymisation » ; objet du
--      journal « email_modele ».
--   2. Contacts : case « Saluer par le prenom », anonymisation (date, par qui).
--   3. email_modeles_textes : textes modifies par Julien (objet, paragraphes)
--      par modele et par langue ; absent = texte valide du site.
--   4. email_reglages : cadence d'envoi (20 par minute par defaut).
--   5. email_envois et email_envoi_destinataires : un envoi = un modele et
--      une liste de contacts ; une ligne par contact (etat, raison d'ecart,
--      empreinte du lien signe, choix « garder le contact »). Aucun nom,
--      aucune adresse : seulement l'identifiant du contact.
--   6. crm_vues_contacts : vues enregistrees de la liste des contacts
--      (filtres CHIFFRES par le site « f1: », la recherche peut porter un nom).
--   7. bien_avant_premiere : avant-premiere de 24 h d'un bien (rien n'est
--      publie tout seul : Julien publie).
--   8. email_choix_enregistrer : SEULE porte d'entree publique (anon), par
--      lien signe : enregistre le choix (oui ou non) lie a un jeton valide
--      (12 mois) et rien d'autre. Refus definitif. Trace au journal.
--   9. Regles d'acces : administrateur seulement (is_mapa_admin()).
-- Controle final : un tableau, une ligne par point, OK ou ERREUR
-- (18 lignes OK attendues).
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NULL OR to_regclass('public.crm_demandes') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 59 (import Apimo complet).';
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
    ('crm_langue', ARRAY['fr', 'en', 'de', 'lb']),
    ('journal_objet', ARRAY['dossier', 'piece', 'alerte', 'contact', 'export_registres', 'envoi_documents', 'affaire', 'registre', 'email_modele']),
    ('journal_action', ARRAY['ouverture', 'telechargement', 'export', 'envoi', 'refus', 'creation', 'modification', 'fusion', 'reprise', 'import', 'annulation_import', 'accord_envois', 'refus_envois', 'anonymisation'])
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
-- 2. Contacts : saluer par le prenom, anonymisation
-- ---------------------------------------------------------------------
ALTER TABLE public.crm_contacts
  ADD COLUMN IF NOT EXISTS saluer_prenom BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS anonymise_le TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS anonymise_par TEXT;
ALTER TABLE public.crm_contacts DROP CONSTRAINT IF EXISTS crm_contacts_anonymise_par;
ALTER TABLE public.crm_contacts ADD CONSTRAINT crm_contacts_anonymise_par CHECK (anonymise_par IS NULL OR char_length(anonymise_par) BETWEEN 1 AND 200);

-- ---------------------------------------------------------------------
-- 3. Textes des modeles modifies par Julien
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.email_modeles_textes (
  modele TEXT NOT NULL CHECK (modele ~ '^[a-z][a-z-]{1,40}$'),
  langue TEXT NOT NULL CHECK (langue IN ('fr', 'en', 'de', 'lb')),
  objet TEXT NOT NULL CHECK (char_length(objet) BETWEEN 1 AND 300),
  paragraphes JSONB NOT NULL CHECK (jsonb_typeof(paragraphes) = 'array' AND jsonb_array_length(paragraphes) BETWEEN 1 AND 12),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_par TEXT NOT NULL CHECK (char_length(modifie_par) BETWEEN 1 AND 200),
  PRIMARY KEY (modele, langue)
);

-- ---------------------------------------------------------------------
-- 4. Reglages des envois (une seule ligne)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.email_reglages (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  cadence_par_minute INTEGER NOT NULL DEFAULT 20 CHECK (cadence_par_minute BETWEEN 1 AND 60),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_par TEXT
);
INSERT INTO public.email_reglages (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- 5. Envois et destinataires
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.email_envois (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  modele TEXT NOT NULL CHECK (modele ~ '^[a-z][a-z-]{1,40}$'),
  statut TEXT NOT NULL DEFAULT 'brouillon' CHECK (statut IN ('brouillon', 'en_cours', 'termine', 'annule')),
  origine TEXT NOT NULL DEFAULT 'manuel' CHECK (origine IN ('manuel', 'fete', 'bien', 'avant_premiere')),
  -- Fete preparee automatiquement : une seule par fete et par annee (ex. « fin-annee-2026 »).
  fete_cle TEXT CHECK (fete_cle IS NULL OR fete_cle ~ '^[a-z-]{2,40}-[0-9]{4}$'),
  bien_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  cree_par TEXT NOT NULL CHECK (char_length(cree_par) BETWEEN 1 AND 200),
  test_le TIMESTAMPTZ,
  lance_le TIMESTAMPTZ,
  lance_par TEXT,
  termine_le TIMESTAMPTZ,
  dernier_envoi_le TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS email_envois_fete_unique ON public.email_envois (fete_cle) WHERE fete_cle IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_envois_cree_le ON public.email_envois (cree_le DESC);

CREATE TABLE IF NOT EXISTS public.email_envoi_destinataires (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  envoi_id UUID NOT NULL REFERENCES public.email_envois (id) ON DELETE CASCADE,
  contact_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE CASCADE,
  langue TEXT NOT NULL CHECK (langue IN ('fr', 'en', 'de', 'lb')),
  etat TEXT NOT NULL DEFAULT 'a_envoyer' CHECK (etat IN ('a_envoyer', 'en_cours', 'envoye', 'echec', 'ecarte')),
  -- Raison d'un ecart (liste fermee, codes du site) : jamais une valeur du contact.
  raison TEXT CHECK (raison IS NULL OR raison ~ '^[a-z0-9_]{2,40}$'),
  -- Lien signe : seulement l'empreinte (SHA-256) du jeton, jamais le jeton.
  jeton_empreinte TEXT CHECK (jeton_empreinte IS NULL OR jeton_empreinte ~ '^[0-9a-f]{64}$'),
  jeton_expire_le TIMESTAMPTZ,
  envoye_le TIMESTAMPTZ,
  echec_code TEXT CHECK (echec_code IS NULL OR char_length(echec_code) <= 100),
  choix TEXT CHECK (choix IS NULL OR choix IN ('oui', 'non')),
  choix_le TIMESTAMPTZ,
  CONSTRAINT email_envoi_destinataires_unique UNIQUE (envoi_id, contact_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS email_envoi_destinataires_jeton ON public.email_envoi_destinataires (jeton_empreinte) WHERE jeton_empreinte IS NOT NULL;
CREATE INDEX IF NOT EXISTS email_envoi_destinataires_contact ON public.email_envoi_destinataires (contact_id, envoye_le DESC);
CREATE INDEX IF NOT EXISTS email_envoi_destinataires_envoi ON public.email_envoi_destinataires (envoi_id, etat);

-- ---------------------------------------------------------------------
-- 6. Vues enregistrees de la liste des contacts
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_vues_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nom TEXT NOT NULL CHECK (char_length(nom) BETWEEN 1 AND 60),
  filtres TEXT NOT NULL CHECK (filtres IS NULL OR filtres LIKE 'f1:%'),
  cree_par TEXT NOT NULL CHECK (char_length(cree_par) BETWEEN 1 AND 200),
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 7. Avant-premiere de 24 h d'un bien
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bien_avant_premiere (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bien_id UUID NOT NULL REFERENCES public.properties (id) ON DELETE CASCADE,
  envoi_id UUID REFERENCES public.email_envois (id) ON DELETE SET NULL,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  cree_par TEXT NOT NULL CHECK (char_length(cree_par) BETWEEN 1 AND 200),
  publier_apres TIMESTAMPTZ NOT NULL,
  statut TEXT NOT NULL DEFAULT 'en_attente' CHECK (statut IN ('en_attente', 'publie', 'annule'))
);
CREATE UNIQUE INDEX IF NOT EXISTS bien_avant_premiere_en_attente ON public.bien_avant_premiere (bien_id) WHERE statut = 'en_attente';

-- ---------------------------------------------------------------------
-- 8. Porte publique : enregistrer le choix d'un lien signe
-- ---------------------------------------------------------------------
-- Le jeton (43 caracteres base64url) n'est jamais garde : seule son
-- empreinte SHA-256 est en base. Valable 12 mois. Oui : accord donne
-- (date) ; non : refus, plus aucun envoi. Refus definitif : un « oui »
-- venu d'un ancien e-mail ne l'annule pas. Une ligne au journal par clic.
-- Renvoie : 'oui', 'non', 'refus' (deja refuse), 'expire' ou 'inconnu'.
CREATE OR REPLACE FUNCTION public.email_choix_enregistrer(p_jeton TEXT, p_choix TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dest RECORD;
  v_refus BOOLEAN;
BEGIN
  IF p_jeton IS NULL OR p_jeton !~ '^[A-Za-z0-9_-]{43}$' OR p_choix IS NULL OR p_choix NOT IN ('oui', 'non') THEN
    RETURN 'inconnu';
  END IF;
  SELECT d.id, d.contact_id, d.jeton_expire_le INTO v_dest
  FROM public.email_envoi_destinataires d
  WHERE d.jeton_empreinte = encode(sha256(convert_to(p_jeton, 'UTF8')), 'hex');
  IF NOT FOUND THEN
    RETURN 'inconnu';
  END IF;
  IF v_dest.jeton_expire_le IS NULL OR v_dest.jeton_expire_le < now() THEN
    RETURN 'expire';
  END IF;
  SELECT (c.consentement_offres IS FALSE) INTO v_refus FROM public.crm_contacts c WHERE c.id = v_dest.contact_id;
  IF v_refus AND p_choix = 'oui' THEN
    INSERT INTO public.journal_acces_conformite (qui, objet, action, cible_id, detail)
    VALUES ('lien_signe', 'contact', 'accord_envois', v_dest.contact_id, 'refus_deja_donne');
    RETURN 'refus';
  END IF;
  UPDATE public.email_envoi_destinataires SET choix = p_choix, choix_le = now() WHERE id = v_dest.id;
  UPDATE public.crm_contacts
     SET consentement_offres = (p_choix = 'oui'), consentement_le = current_date, consentement_a_demander = false
   WHERE id = v_dest.contact_id;
  INSERT INTO public.journal_acces_conformite (qui, objet, action, cible_id, detail)
  VALUES ('lien_signe', 'contact', CASE WHEN p_choix = 'oui' THEN 'accord_envois' ELSE 'refus_envois' END, v_dest.contact_id, 'choix_par_lien');
  RETURN p_choix;
END;
$$;
REVOKE ALL ON FUNCTION public.email_choix_enregistrer(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_choix_enregistrer(TEXT, TEXT) TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 9. Regles d'acces : administrateur seulement, rien pour le public.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  p RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['email_modeles_textes', 'email_reglages', 'email_envois', 'email_envoi_destinataires', 'crm_vues_contacts', 'bien_avant_premiere'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', t);
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname LIKE 'mapa60_%' LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
    EXECUTE format('CREATE POLICY mapa60_admin_tout ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()))', t);
    EXECUTE format('REVOKE TRUNCATE ON public.%I FROM authenticated', t);
  END LOOP;
END $$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou ERREUR par point
-- ---------------------------------------------------------------------
WITH points(ordre, point, ok, detail) AS (
  SELECT 1, 'langue « lb » dans la liste fermee des langues',
         EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_type ty ON ty.oid = k.contypid WHERE ty.typname = 'crm_langue' AND pg_get_constraintdef(k.oid) LIKE '%''lb''%'),
         'fr, en, de, lb'
  UNION ALL
  SELECT 2, 'journal : actions accord, refus, anonymisation ; objet email_modele',
         EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_type ty ON ty.oid = k.contypid WHERE ty.typname = 'journal_action' AND pg_get_constraintdef(k.oid) LIKE '%anonymisation%' AND pg_get_constraintdef(k.oid) LIKE '%refus_envois%')
         AND EXISTS (SELECT 1 FROM pg_constraint k JOIN pg_type ty ON ty.oid = k.contypid WHERE ty.typname = 'journal_objet' AND pg_get_constraintdef(k.oid) LIKE '%email_modele%'),
         'listes elargies'
  UNION ALL
  SELECT 3, 'contacts : saluer par le prenom, anonymisation',
         (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'crm_contacts' AND column_name IN ('saluer_prenom', 'anonymise_le', 'anonymise_par')) = 3,
         '3 colonnes'
  UNION ALL
  SELECT 4, 'reglages : une ligne, cadence 1 a 60 par minute',
         (SELECT count(*) FROM public.email_reglages) = 1 AND (SELECT cadence_par_minute BETWEEN 1 AND 60 FROM public.email_reglages WHERE id = 1),
         'une ligne'
  UNION ALL
  SELECT 4 + n.i, 'table ' || n.t || ' : presente, RLS active, rien pour le public',
         k.oid IS NOT NULL AND k.relrowsecurity AND NOT has_table_privilege('anon', k.oid, 'SELECT') AND NOT has_table_privilege('anon', k.oid, 'INSERT') AND NOT has_table_privilege('anon', k.oid, 'UPDATE'),
         CASE WHEN k.oid IS NULL THEN 'absente' WHEN NOT k.relrowsecurity THEN 'RLS non active' ELSE 'protegee' END
  FROM (VALUES (1, 'email_modeles_textes'), (2, 'email_reglages'), (3, 'email_envois'), (4, 'email_envoi_destinataires'), (5, 'crm_vues_contacts'), (6, 'bien_avant_premiere')) AS n(i, t)
  LEFT JOIN pg_class k ON k.oid = to_regclass('public.' || n.t)
  UNION ALL
  SELECT 11, 'regles des six tables : reservees a is_mapa_admin()',
         (SELECT count(*) FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename IN ('email_modeles_textes', 'email_reglages', 'email_envois', 'email_envoi_destinataires', 'crm_vues_contacts', 'bien_avant_premiere')) = 6
         AND NOT EXISTS (SELECT 1 FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename IN ('email_modeles_textes', 'email_reglages', 'email_envois', 'email_envoi_destinataires', 'crm_vues_contacts', 'bien_avant_premiere')
                         AND COALESCE(po.qual, '') || COALESCE(po.with_check, '') !~ 'is_mapa_admin'),
         '6 regles attendues'
  UNION ALL
  SELECT 12, 'vues enregistrees : filtres toujours chiffres (prefixe f1:)',
         NOT EXISTS (SELECT 1 FROM public.crm_vues_contacts WHERE filtres NOT LIKE 'f1:%'),
         'verifie'
  UNION ALL
  SELECT 13, 'liens signes : empreinte seulement, unique',
         EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'email_envoi_destinataires' AND indexname = 'email_envoi_destinataires_jeton'),
         'index unique'
  UNION ALL
  SELECT 14, 'un destinataire une seule fois par envoi',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = 'public.email_envoi_destinataires'::regclass AND k.conname = 'email_envoi_destinataires_unique' AND k.contype = 'u'),
         'contrainte'
  UNION ALL
  SELECT 15, 'porte publique : email_choix_enregistrer, executable par anon, SECURITY DEFINER',
         EXISTS (SELECT 1 FROM pg_proc pr WHERE pr.oid = to_regprocedure('public.email_choix_enregistrer(text, text)') AND pr.prosecdef)
         AND has_function_privilege('anon', 'public.email_choix_enregistrer(text, text)', 'EXECUTE'),
         'fonction'
  UNION ALL
  SELECT 16, 'porte publique : aucun autre acces anon aux contacts',
         NOT has_table_privilege('anon', 'public.crm_contacts', 'SELECT') AND NOT has_table_privilege('anon', 'public.crm_contacts', 'UPDATE'),
         'verifie'
  UNION ALL
  SELECT 17, 'fetes : une seule preparation par fete et par annee',
         EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'email_envois' AND indexname = 'email_envois_fete_unique'),
         'index unique'
  UNION ALL
  SELECT 18, 'contacts : regles d''acces toujours actives (RLS)',
         (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.crm_contacts'::regclass),
         'RLS'
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat, detail
FROM points
ORDER BY ordre;

-- RETOUR ARRIERE (ne pas executer sauf decision ; aucun envoi fait seulement) :
--   DROP FUNCTION IF EXISTS public.email_choix_enregistrer(TEXT, TEXT);
--   DROP TABLE IF EXISTS public.bien_avant_premiere RESTRICT;
--   DROP TABLE IF EXISTS public.crm_vues_contacts RESTRICT;
--   DROP TABLE IF EXISTS public.email_envoi_destinataires RESTRICT;
--   DROP TABLE IF EXISTS public.email_envois RESTRICT;
--   DROP TABLE IF EXISTS public.email_reglages RESTRICT;
--   DROP TABLE IF EXISTS public.email_modeles_textes RESTRICT;
--   ALTER TABLE public.crm_contacts DROP COLUMN IF EXISTS saluer_prenom, DROP COLUMN IF EXISTS anonymise_le, DROP COLUMN IF EXISTS anonymise_par;
