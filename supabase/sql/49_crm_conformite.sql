-- =====================================================================
-- 49 CHANTIER 2A : FONDATIONS DU CRM ET DE LA CONFORMITE ANTI-BLANCHIMENT
-- MAPA Property, prepare le 2026-12-09. NON EXECUTE par Claude.
--
-- Cree (si absent), sans toucher a aucune donnee existante :
--   - les listes fermees (domaines SQL), identiques a lib/conformite/listes.ts ;
--   - les references sans trou ni doublon, par annee : C-AAAA-NNNN (contact),
--     B-AAAA-NNNN (bien), A-AAAA-NNNN (affaire), KYC-AAAA-NNNN (dossier),
--     AL-AAAA-NNN (alerte) ; une reference ne se modifie jamais ;
--   - la colonne reference sur public.properties, remplie pour les biens
--     existants (annee de creation du bien, ordre de creation) ;
--   - les tables crm_contacts, crm_affaires, crm_parties, kyc_dossiers,
--     kyc_beneficiaires, kyc_pieces, kyc_filtrages, sanctions_listes,
--     sanctions_entrees, kyc_alertes, conformite_reglages, les six registres,
--     journal_acces_conformite (non modifiable), envois_documents_client ;
--   - un espace de stockage prive « conformite » pour les pieces chiffrees.
--
-- Acces : regles d'acces (RLS) activees partout, reservees a
-- public.is_mapa_admin() (compte admin ET double authentification). Les
-- alertes internes : seulement le responsable du controle et son suppleant
-- (adresses dans conformite_reglages), jamais depuis le dossier client.
-- Rien pour le public (anon).
--
-- Champs personnels : chiffres par le site AVANT ecriture (prefixe « f1: »,
-- lib/conformite/chiffrement.ts). La base refuse toute valeur en clair dans
-- ces colonnes (contrainte « f1: »).
--
-- MODE D'EMPLOI (fichiers 39 a 48 deja executes)
--   1. Coller ce fichier ENTIER dans l'editeur SQL Supabase, puis Run.
--   2. Resultat : UN seul tableau ; chaque ligne doit afficher OK. Les lignes
--      ERREUR sont en haut.
--   3. Puis renseigner l'adresse du responsable du controle (Frederic Mannis)
--      avec la requete « APRES EXECUTION » en fin de fichier.
-- Rejouable sans erreur : rien n'est recree ni renumerote.
-- Retour arriere : en fin de fichier, en commentaire.
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- 0. Prerequis
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.is_mapa_admin()') IS NULL THEN
    RAISE EXCEPTION 'Fonction public.is_mapa_admin() absente : executer d''abord les fichiers de securite (05_bloc_B).';
  END IF;
  IF to_regclass('public.properties') IS NULL THEN
    RAISE EXCEPTION 'Table public.properties absente.';
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 1. Listes fermees (domaines). Memes valeurs que lib/conformite/listes.ts
--    (LISTES_SQL) : verifie par scripts/test-chantier2a-sql.mts.
--    Rejouable : un domaine existant recoit la liste a jour.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  d RECORD;
  valeurs TEXT;
BEGIN
  FOR d IN SELECT * FROM (VALUES
    ('crm_type_contact', ARRAY['personne_physique', 'societe']),
    ('crm_langue', ARRAY['fr', 'en', 'de']),
    ('crm_source_contact', ARRAY['site_internet', 'portail_immobilier', 'appel_entrant', 'recommandation', 'reseau_personnel', 'agence_partenaire', 'panneau_vitrine', 'reprise_dossier', 'autre']),
    ('crm_type_affaire', ARRAY['vente', 'location_10000_plus', 'location_inferieure']),
    ('crm_statut_affaire', ARRAY['en_cours', 'compromis_signe', 'bail_signe', 'acte_signe', 'abandonnee']),
    ('crm_role', ARRAY['vendeur', 'acquereur', 'bailleur', 'locataire', 'mandataire']),
    ('kyc_etat_partie', ARRAY['fait', 'a_faire', 'sans_objet']),
    ('kyc_mode_rencontre', ARRAY['en_personne', 'a_distance']),
    ('kyc_objet', ARRAY['residence', 'investissement', 'autre']),
    ('kyc_niveau_risque', ARRAY['faible', 'moyen', 'eleve']),
    ('kyc_decision', ARRAY['accepter', 'sous_conditions', 'suspendre', 'refuser']),
    ('kyc_validateur', ARRAY['responsable', 'suppleant']),
    ('kyc_type_piece_identite', ARRAY['carte_identite', 'passeport', 'titre_sejour']),
    ('kyc_type_controle', ARRAY['capital', 'droits_vote', 'capital_et_votes', 'autre_controle', 'dirigeant_principal']),
    ('kyc_pouvoir_signature', ARRAY['statuts', 'decision', 'procuration']),
    ('kyc_type_piece', ARRAY['piece_identite', 'justificatif_domicile', 'titre_sejour', 'procuration_mandataire', 'extrait_rcs', 'extrait_rbe', 'statuts_coordonnes', 'pouvoir_signataire', 'identite_beneficiaire', 'organigramme', 'comptes_annuels', 'titre_propriete', 'certificat_energetique', 'extrait_cadastral', 'compte_reception_prix', 'documents_copropriete', 'autorisation_batir', 'pret_hypothecaire', 'acte_succession_donation', 'accord_conjoint', 'questionnaire_client', 'preuve_fonds_propres', 'accord_pret', 'origine_apport', 'identite_payeur_tiers', 'compte_reception_loyers', 'reglement_copropriete', 'justificatifs_revenus', 'attestation_employeur', 'garant', 'notice_donnees_remise']),
    ('kyc_statut_piece', ARRAY['recue', 'manque', 'sans_objet']),
    ('kyc_source_filtrage', ARRAY['sanctions_ue', 'sanctions_onu', 'ppe', 'pays_haut_risque', 'presse_defavorable', 'rbe']),
    ('kyc_resultat_filtrage', ARRAY['aucune_correspondance', 'a_examiner', 'confirmee']),
    ('kyc_reponse_ppe', ARRAY['non', 'oui_lui_meme', 'oui_famille', 'oui_proche_associe', 'sans_reponse']),
    ('sanctions_liste', ARRAY['ue', 'onu']),
    ('sanctions_type_entree', ARRAY['personne', 'entite']),
    ('kyc_decision_alerte', ARRAY['en_analyse', 'declaration_crf', 'pas_de_declaration']),
    ('kyc_statut_alerte', ARRAY['ouverte', 'close']),
    ('reg_type_formation', ARRAY['premier_dossier', 'annuelle', 'changement_loi']),
    ('reg_autorite', ARRAY['aed', 'crf', 'ministere_finances', 'cnpd', 'parquet_police', 'autre']),
    ('reg_gravite_incident', ARRAY['faible', 'moyenne', 'grave']),
    ('reg_resultat_controle', ARRAY['conforme', 'corrections_demandees', 'non_conforme']),
    ('reg_etat_reprise', ARRAY['a_reprendre', 'en_cours', 'complet', 'impossible']),
    ('journal_objet', ARRAY['dossier', 'piece', 'alerte', 'contact', 'export_registres', 'envoi_documents']),
    ('journal_action', ARRAY['ouverture', 'telechargement', 'export', 'envoi', 'refus']),
    ('envoi_resultat', ARRAY['envoye', 'echec'])
  ) AS t(nom, vals) LOOP
    SELECT string_agg(quote_literal(v), ', ') INTO valeurs FROM unnest(d.vals) AS v;
    IF to_regtype('public.' || d.nom) IS NULL THEN
      EXECUTE format('CREATE DOMAIN public.%I AS text CONSTRAINT %I CHECK (VALUE IN (%s))', d.nom, d.nom || '_valeurs', valeurs);
    ELSE
      EXECUTE format('ALTER DOMAIN public.%I DROP CONSTRAINT IF EXISTS %I', d.nom, d.nom || '_valeurs');
      EXECUTE format('ALTER DOMAIN public.%I ADD CONSTRAINT %I CHECK (VALUE IN (%s))', d.nom, d.nom || '_valeurs', valeurs);
    END IF;
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 2. References par annee, sans trou ni doublon
--    Un compteur par prefixe et par annee (heure de Luxembourg), incremente
--    sous verrou dans la MEME transaction que l'ajout : un ajout annule
--    annule aussi son numero (pas de trou), deux ajouts simultanes
--    attendent l'un l'autre (pas de doublon).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conformite_compteurs (
  prefixe TEXT NOT NULL CHECK (prefixe IN ('C', 'B', 'A', 'KYC', 'AL')),
  annee INTEGER NOT NULL CHECK (annee BETWEEN 2000 AND 2999),
  dernier INTEGER NOT NULL CHECK (dernier >= 0),
  PRIMARY KEY (prefixe, annee)
);
ALTER TABLE public.conformite_compteurs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.conformite_compteurs FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mapa_reference_suivante(p_prefixe TEXT, p_chiffres INTEGER)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  a INTEGER := extract(year FROM (now() AT TIME ZONE 'Europe/Luxembourg'))::int;
  n INTEGER;
BEGIN
  INSERT INTO public.conformite_compteurs AS c (prefixe, annee, dernier)
  VALUES (p_prefixe, a, 1)
  ON CONFLICT (prefixe, annee) DO UPDATE SET dernier = c.dernier + 1
  RETURNING c.dernier INTO n;
  -- lpad coupe un nombre trop long : au-dela de 9999, le nombre s'allonge.
  RETURN p_prefixe || '-' || a || '-' || CASE WHEN length(n::text) >= p_chiffres THEN n::text ELSE lpad(n::text, p_chiffres, '0') END;
END $$;
REVOKE ALL ON FUNCTION public.mapa_reference_suivante(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;

-- Ajout dans une table du CRM : la reference est TOUJOURS attribuee par la
-- base (une valeur envoyee par le site est ignoree).
CREATE OR REPLACE FUNCTION public.mapa_attribuer_reference()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  NEW := jsonb_populate_record(NEW, jsonb_build_object('reference', public.mapa_reference_suivante(TG_ARGV[0], TG_ARGV[1]::int)));
  RETURN NEW;
END $$;

-- Garde : une reference attribuee ne change jamais. Une reference vide ne
-- se remplit que par la base (declencheur) ou par ce fichier.
CREATE OR REPLACE FUNCTION public.mapa_garde_reference()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF OLD.reference IS NOT NULL AND NEW.reference IS DISTINCT FROM OLD.reference THEN
    RAISE EXCEPTION 'La reference % ne peut pas etre modifiee.', OLD.reference USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.reference IS NULL AND NEW.reference IS NOT NULL
     AND pg_trigger_depth() <= 1
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    RAISE EXCEPTION 'Une reference est attribuee par la base seulement.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- Fin de conservation : fin de la relation + 5 ans.
CREATE OR REPLACE FUNCTION public.mapa_fin_conservation(p_fin_relation DATE)
RETURNS DATE
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT CASE WHEN p_fin_relation IS NULL THEN NULL ELSE (p_fin_relation + INTERVAL '5 years')::date END
$$;

-- Prochaine revue : 2 ans si faible, 1 an si moyen, 6 mois si eleve.
CREATE OR REPLACE FUNCTION public.mapa_prochaine_revue(p_niveau TEXT, p_depuis DATE)
RETURNS DATE
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT CASE p_niveau
    WHEN 'faible' THEN (p_depuis + INTERVAL '2 years')::date
    WHEN 'moyen' THEN (p_depuis + INTERVAL '1 year')::date
    WHEN 'eleve' THEN (p_depuis + INTERVAL '6 months')::date
    ELSE NULL END
$$;

CREATE OR REPLACE FUNCTION public.mapa_conformite_modifie_le()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  NEW.modifie_le := now();
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------------
-- 3. Reference des biens (B-AAAA-NNNN) sur la table existante
--    Colonne ajoutee seulement si absente ; biens existants numerotes par
--    annee de creation, dans l'ordre de creation. Un nouveau bien recoit sa
--    reference juste apres son ajout (un ajout qui devient une mise a jour,
--    comme la synchronisation Apimo, ne consomme aucun numero).
-- ---------------------------------------------------------------------
ALTER TABLE public.properties ADD COLUMN IF NOT EXISTS reference TEXT;

DO $$
DECLARE
  expr_date TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns
             WHERE table_schema = 'public' AND table_name = 'properties' AND column_name = 'created_at') THEN
    expr_date := 'COALESCE(p.created_at, now())';
  ELSE
    expr_date := 'now()';
  END IF;
  EXECUTE format($q$
    WITH a_numeroter AS (
      SELECT p.id,
             extract(year FROM (%1$s AT TIME ZONE 'Europe/Luxembourg'))::int AS annee,
             %1$s AS cree
      FROM public.properties p
      WHERE p.reference IS NULL
    ),
    numerotes AS (
      SELECT x.id, x.annee,
             COALESCE((SELECT c.dernier FROM public.conformite_compteurs c WHERE c.prefixe = 'B' AND c.annee = x.annee), 0)
               + row_number() OVER (PARTITION BY x.annee ORDER BY x.cree, x.id) AS n
      FROM a_numeroter x
    )
    UPDATE public.properties p
    SET reference = 'B-' || n.annee || '-' || CASE WHEN length(n.n::text) >= 4 THEN n.n::text ELSE lpad(n.n::text, 4, '0') END
    FROM numerotes n
    WHERE n.id = p.id
  $q$, expr_date);

  INSERT INTO public.conformite_compteurs AS c (prefixe, annee, dernier)
  SELECT 'B', split_part(reference, '-', 2)::int, max(split_part(reference, '-', 3)::int)
  FROM public.properties
  WHERE reference ~ '^B-[0-9]{4}-[0-9]{4,}$'
  GROUP BY 2
  ON CONFLICT (prefixe, annee) DO UPDATE SET dernier = GREATEST(c.dernier, EXCLUDED.dernier);
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS properties_reference_unique ON public.properties (reference);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'properties_reference_format' AND conrelid = 'public.properties'::regclass) THEN
    ALTER TABLE public.properties ADD CONSTRAINT properties_reference_format CHECK (reference IS NULL OR reference ~ '^B-[0-9]{4}-[0-9]{4,}$');
  END IF;
END $$;

-- Ajout d'un bien : reference envoyee ignoree (copie d'un bien), puis
-- attribuee apres l'ajout.
CREATE OR REPLACE FUNCTION public.mapa_bien_reference_vide()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin') THEN
    NEW.reference := NULL;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.mapa_bien_reference_apres_ajout()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.reference IS NULL THEN
    UPDATE public.properties SET reference = public.mapa_reference_suivante('B', 4)
    WHERE id = NEW.id AND reference IS NULL;
  END IF;
  RETURN NULL;
END $$;

REVOKE ALL ON FUNCTION public.mapa_attribuer_reference() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mapa_garde_reference() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mapa_bien_reference_vide() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mapa_bien_reference_apres_ajout() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mapa_conformite_modifie_le() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mapa_bien_reference_vide ON public.properties;
CREATE TRIGGER mapa_bien_reference_vide BEFORE INSERT ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.mapa_bien_reference_vide();
DROP TRIGGER IF EXISTS mapa_bien_reference_apres_ajout ON public.properties;
CREATE TRIGGER mapa_bien_reference_apres_ajout AFTER INSERT ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.mapa_bien_reference_apres_ajout();
DROP TRIGGER IF EXISTS mapa_garde_reference ON public.properties;
CREATE TRIGGER mapa_garde_reference BEFORE UPDATE OF reference ON public.properties
  FOR EACH ROW EXECUTE FUNCTION public.mapa_garde_reference();

-- ---------------------------------------------------------------------
-- 4. Reglages de la conformite (une seule ligne)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.conformite_reglages (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  responsable_nom TEXT NOT NULL DEFAULT 'Frédéric Mannis',
  responsable_fonction TEXT NOT NULL DEFAULT 'gérant',
  responsable_email TEXT CHECK (responsable_email IS NULL OR responsable_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  suppleant_nom TEXT NOT NULL DEFAULT 'Julien Brebion',
  suppleant_email TEXT CHECK (suppleant_email IS NULL OR suppleant_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  nomination_signee_le DATE,
  goaml_acces_le DATE,
  politique_version TEXT,
  politique_approuvee_le DATE,
  evaluation_risques_le DATE,
  -- Reglage bloquant : aucun document anglais ou allemand n'est genere
  -- pour un envoi tant que Julien n'a pas valide la traduction.
  traduction_en_validee BOOLEAN NOT NULL DEFAULT false,
  traduction_de_validee BOOLEAN NOT NULL DEFAULT false,
  -- Seuil de ressemblance des noms pour le filtrage des sanctions (0 a 1).
  seuil_ressemblance NUMERIC(4,3) NOT NULL DEFAULT 0.850 CHECK (seuil_ressemblance BETWEEN 0.5 AND 1),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.conformite_reglages (id, suppleant_email) VALUES (1, 'j.brebion@mapagroup.org')
ON CONFLICT (id) DO NOTHING;

-- Les deux adresses qui ouvrent les alertes ne se changent que par SQL.
CREATE OR REPLACE FUNCTION public.mapa_garde_reglages_adresses()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin')
     AND (NEW.responsable_email IS DISTINCT FROM OLD.responsable_email
          OR NEW.suppleant_email IS DISTINCT FROM OLD.suppleant_email) THEN
    RAISE EXCEPTION 'Les adresses du responsable et du suppleant se changent par SQL seulement.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  NEW.modifie_le := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.mapa_garde_reglages_adresses() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mapa_garde_reglages_adresses ON public.conformite_reglages;
CREATE TRIGGER mapa_garde_reglages_adresses BEFORE UPDATE ON public.conformite_reglages
  FOR EACH ROW EXECUTE FUNCTION public.mapa_garde_reglages_adresses();

-- Responsable du controle ou suppleant (pour les alertes internes).
CREATE OR REPLACE FUNCTION public.is_conformite_responsable()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT COALESCE(public.is_mapa_admin(), false)
     AND EXISTS (
       SELECT 1 FROM public.conformite_reglages r
       WHERE r.id = 1
         AND lower(COALESCE(auth.email(), '')) <> ''
         AND lower(auth.email()) IN (lower(COALESCE(r.responsable_email, '')), lower(COALESCE(r.suppleant_email, '')))
     )
$$;
REVOKE ALL ON FUNCTION public.is_conformite_responsable() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_conformite_responsable() TO authenticated;

-- ---------------------------------------------------------------------
-- 5. CRM : contacts, affaires, parties
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE CHECK (reference ~ '^C-[0-9]{4}-[0-9]{4,}$'),
  type_contact public.crm_type_contact NOT NULL,
  -- Champs personnels : chiffres par le site (« f1: »), jamais en clair.
  nom TEXT CHECK (nom IS NULL OR nom LIKE 'f1:%'),
  prenom TEXT CHECK (prenom IS NULL OR prenom LIKE 'f1:%'),
  telephone TEXT CHECK (telephone IS NULL OR telephone LIKE 'f1:%'),
  email TEXT CHECK (email IS NULL OR email LIKE 'f1:%'),
  adresse TEXT CHECK (adresse IS NULL OR adresse LIKE 'f1:%'),
  date_naissance TEXT CHECK (date_naissance IS NULL OR date_naissance LIKE 'f1:%'),
  lieu_naissance TEXT CHECK (lieu_naissance IS NULL OR lieu_naissance LIKE 'f1:%'),
  nationalite TEXT CHECK (nationalite IS NULL OR nationalite LIKE 'f1:%'),
  -- Empreintes de recherche (HMAC) : doublons sans dechiffrer.
  empreinte_telephone TEXT CHECK (empreinte_telephone IS NULL OR empreinte_telephone LIKE 'h1:%'),
  empreinte_email TEXT CHECK (empreinte_email IS NULL OR empreinte_email LIKE 'h1:%'),
  langue public.crm_langue NOT NULL DEFAULT 'fr',
  source public.crm_source_contact,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS crm_contacts_empreinte_telephone ON public.crm_contacts (empreinte_telephone) WHERE empreinte_telephone IS NOT NULL;
CREATE INDEX IF NOT EXISTS crm_contacts_empreinte_email ON public.crm_contacts (empreinte_email) WHERE empreinte_email IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.crm_affaires (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE CHECK (reference ~ '^A-[0-9]{4}-[0-9]{4,}$'),
  property_id UUID REFERENCES public.properties (id) ON DELETE RESTRICT,
  type_affaire public.crm_type_affaire NOT NULL,
  -- Vente : prix ; location : loyer mensuel (euros).
  prix NUMERIC(14,2) CHECK (prix IS NULL OR prix >= 0),
  date_compromis_prevue DATE,
  statut public.crm_statut_affaire NOT NULL DEFAULT 'en_cours',
  notaire TEXT CHECK (notaire IS NULL OR notaire LIKE 'f1:%'),
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crm_affaires_seuil_location CHECK (
    prix IS NULL
    OR (type_affaire = 'location_10000_plus' AND prix >= 10000)
    OR (type_affaire = 'location_inferieure' AND prix < 10000)
    OR type_affaire = 'vente'
  )
);
CREATE INDEX IF NOT EXISTS crm_affaires_property_id ON public.crm_affaires (property_id);

CREATE TABLE IF NOT EXISTS public.crm_parties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  affaire_id UUID NOT NULL REFERENCES public.crm_affaires (id) ON DELETE RESTRICT,
  contact_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  role public.crm_role NOT NULL,
  -- Societe representee par ce contact, le cas echeant.
  societe_representee_id UUID REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  -- Achat finance par un pret (liste des pieces a fournir).
  avec_pret BOOLEAN,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT crm_parties_unique UNIQUE (affaire_id, contact_id, role),
  CONSTRAINT crm_parties_pas_soi_meme CHECK (societe_representee_id IS NULL OR societe_representee_id <> contact_id)
);
CREATE INDEX IF NOT EXISTS crm_parties_contact_id ON public.crm_parties (contact_id);
CREATE INDEX IF NOT EXISTS crm_parties_societe ON public.crm_parties (societe_representee_id);

-- ---------------------------------------------------------------------
-- 6. Dossiers de conformite (modele 04, un par partie)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kyc_dossiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE CHECK (reference ~ '^KYC-[0-9]{4}-[0-9]{4,}$'),
  partie_id UUID NOT NULL UNIQUE REFERENCES public.crm_parties (id) ON DELETE RESTRICT,
  -- Etat des parties A a H du modele 04.
  etat_a_partie_operation public.kyc_etat_partie NOT NULL DEFAULT 'a_faire',
  etat_b_identite public.kyc_etat_partie NOT NULL DEFAULT 'a_faire',
  etat_c_beneficiaires public.kyc_etat_partie NOT NULL DEFAULT 'a_faire',
  etat_d_filtrage public.kyc_etat_partie NOT NULL DEFAULT 'a_faire',
  etat_e_origine_fonds public.kyc_etat_partie NOT NULL DEFAULT 'a_faire',
  etat_f_risque public.kyc_etat_partie NOT NULL DEFAULT 'a_faire',
  etat_g_vigilance_renforcee public.kyc_etat_partie NOT NULL DEFAULT 'a_faire',
  etat_h_decision public.kyc_etat_partie NOT NULL DEFAULT 'a_faire',
  mode_rencontre public.kyc_mode_rencontre,
  objet public.kyc_objet,
  -- Piece d'identite : type en clair, numero et expiration chiffres.
  piece_type public.kyc_type_piece_identite,
  piece_numero TEXT CHECK (piece_numero IS NULL OR piece_numero LIKE 'f1:%'),
  piece_expiration TEXT CHECK (piece_expiration IS NULL OR piece_expiration LIKE 'f1:%'),
  -- Personne politiquement exposee : reponse du client, controle fait et
  -- preuve PDF (pas d'outil automatique pour l'instant).
  ppe_reponse public.kyc_reponse_ppe NOT NULL DEFAULT 'sans_reponse',
  ppe_reponse_detail TEXT CHECK (ppe_reponse_detail IS NULL OR ppe_reponse_detail LIKE 'f1:%'),
  ppe_controle_fait BOOLEAN NOT NULL DEFAULT false,
  ppe_preuve_chemin TEXT,
  -- Les 8 signaux de la partie F (true = oui, false = non, vide = pas encore repondu).
  signal_ppe BOOLEAN,
  signal_pays_haut_risque BOOLEAN,
  signal_information_defavorable BOOLEAN,
  signal_montage_complexe BOOLEAN,
  signal_jamais_rencontre BOOLEAN,
  signal_paiement_tiers BOOLEAN,
  signal_prix_anormal BOOLEAN,
  signal_financement_incoherent BOOLEAN,
  niveau_risque public.kyc_niveau_risque,
  justification_risque TEXT,
  -- Partie G : vigilance renforcee.
  vr_origine_patrimoine BOOLEAN NOT NULL DEFAULT false,
  vr_justificatifs_supplementaires BOOLEAN NOT NULL DEFAULT false,
  vr_raison_economique BOOLEAN NOT NULL DEFAULT false,
  vr_accord_gerant BOOLEAN NOT NULL DEFAULT false,
  vr_accord_gerant_le DATE,
  vr_suivi_renforce BOOLEAN NOT NULL DEFAULT false,
  -- Partie H : decision.
  decision public.kyc_decision,
  conditions_decision TEXT,
  valide_par public.kyc_validateur,
  valide_le TIMESTAMPTZ,
  prochaine_revue DATE,
  refiltrage_avant_acte_le DATE,
  fin_relation DATE,
  fin_conservation DATE,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Justification obligatoire des qu'un niveau de risque est retenu.
  CONSTRAINT kyc_dossiers_justification CHECK (niveau_risque IS NULL OR length(btrim(COALESCE(justification_risque, ''))) >= 10),
  -- Un seul signal a « oui » : risque eleve (vigilance renforcee).
  CONSTRAINT kyc_dossiers_signal_eleve CHECK (
    niveau_risque IS NULL OR niveau_risque = 'eleve'
    OR NOT (COALESCE(signal_ppe, false) OR COALESCE(signal_pays_haut_risque, false) OR COALESCE(signal_information_defavorable, false)
            OR COALESCE(signal_montage_complexe, false) OR COALESCE(signal_jamais_rencontre, false) OR COALESCE(signal_paiement_tiers, false)
            OR COALESCE(signal_prix_anormal, false) OR COALESCE(signal_financement_incoherent, false))
  ),
  -- Une decision est toujours validee, datee, et suit un niveau de risque.
  CONSTRAINT kyc_dossiers_decision_validee CHECK (decision IS NULL OR (niveau_risque IS NOT NULL AND valide_par IS NOT NULL AND valide_le IS NOT NULL)),
  CONSTRAINT kyc_dossiers_ppe_preuve CHECK (NOT ppe_controle_fait OR ppe_preuve_chemin IS NOT NULL),
  CONSTRAINT kyc_dossiers_accord_gerant CHECK (NOT vr_accord_gerant OR vr_accord_gerant_le IS NOT NULL)
);

-- Fin de conservation (fin de relation + 5 ans) et prochaine revue
-- (calculee si vide) : toujours par la base.
CREATE OR REPLACE FUNCTION public.mapa_kyc_dates()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  NEW.fin_conservation := public.mapa_fin_conservation(NEW.fin_relation);
  IF NEW.prochaine_revue IS NULL AND NEW.niveau_risque IS NOT NULL THEN
    NEW.prochaine_revue := public.mapa_prochaine_revue(NEW.niveau_risque, COALESCE(NEW.valide_le, now())::date);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.mapa_kyc_dates() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mapa_kyc_dates ON public.kyc_dossiers;
CREATE TRIGGER mapa_kyc_dates BEFORE INSERT OR UPDATE ON public.kyc_dossiers
  FOR EACH ROW EXECUTE FUNCTION public.mapa_kyc_dates();

CREATE TABLE IF NOT EXISTS public.kyc_beneficiaires (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  societe_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  personne_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  pourcentage NUMERIC(5,2) CHECK (pourcentage IS NULL OR pourcentage BETWEEN 0 AND 100),
  type_controle public.kyc_type_controle NOT NULL,
  identite_verifiee BOOLEAN NOT NULL DEFAULT false,
  conforme_rbe BOOLEAN,
  rbe_extrait_depose BOOLEAN NOT NULL DEFAULT false,
  rbe_date DATE,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT kyc_beneficiaires_unique UNIQUE (societe_id, personne_id),
  CONSTRAINT kyc_beneficiaires_distincts CHECK (societe_id <> personne_id),
  CONSTRAINT kyc_beneficiaires_rbe_date CHECK (NOT rbe_extrait_depose OR rbe_date IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS kyc_beneficiaires_personne ON public.kyc_beneficiaires (personne_id);

CREATE TABLE IF NOT EXISTS public.kyc_pieces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dossier_id UUID NOT NULL REFERENCES public.kyc_dossiers (id) ON DELETE RESTRICT,
  type_piece public.kyc_type_piece NOT NULL,
  -- Chemin dans l'espace prive « conformite » ; contenu chiffre par le site.
  fichier_chemin TEXT CHECK (fichier_chemin IS NULL OR fichier_chemin ~ '^[A-Za-z0-9][A-Za-z0-9/_.-]{0,250}\.enc$'),
  date_reception DATE,
  statut public.kyc_statut_piece NOT NULL DEFAULT 'manque',
  bloquante BOOLEAN NOT NULL DEFAULT true,
  demandee_le DATE,
  relance_le DATE,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT kyc_pieces_reception CHECK (statut <> 'recue' OR date_reception IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS kyc_pieces_dossier ON public.kyc_pieces (dossier_id);

-- ---------------------------------------------------------------------
-- 7. Listes de sanctions (copie locale) et filtrages
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sanctions_listes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  liste public.sanctions_liste NOT NULL,
  telecharge_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  empreinte_sha256 TEXT NOT NULL CHECK (empreinte_sha256 ~ '^[0-9a-f]{64}$'),
  -- Version : date de publication lue dans le fichier, sinon date du telechargement.
  version TEXT NOT NULL,
  nb_entrees INTEGER NOT NULL CHECK (nb_entrees >= 0),
  source_url TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT sanctions_listes_unique UNIQUE (liste, empreinte_sha256)
);
-- Une seule version active par liste.
CREATE UNIQUE INDEX IF NOT EXISTS sanctions_listes_une_active ON public.sanctions_listes (liste) WHERE active;

CREATE TABLE IF NOT EXISTS public.sanctions_entrees (
  id BIGSERIAL PRIMARY KEY,
  liste_id UUID NOT NULL REFERENCES public.sanctions_listes (id) ON DELETE CASCADE,
  identifiant_source TEXT NOT NULL,
  type_entree public.sanctions_type_entree NOT NULL,
  nom_principal TEXT NOT NULL,
  -- Noms et variantes normalises (sans accent, majuscules, mots tries).
  noms_normalises TEXT[] NOT NULL DEFAULT '{}',
  dates_naissance TEXT[] NOT NULL DEFAULT '{}',
  nationalites TEXT[] NOT NULL DEFAULT '{}',
  programme TEXT
);
CREATE INDEX IF NOT EXISTS sanctions_entrees_liste ON public.sanctions_entrees (liste_id);

CREATE TABLE IF NOT EXISTS public.kyc_filtrages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dossier_id UUID NOT NULL REFERENCES public.kyc_dossiers (id) ON DELETE RESTRICT,
  -- Personne filtree : la partie, un signataire ou un beneficiaire effectif.
  contact_id UUID NOT NULL REFERENCES public.crm_contacts (id) ON DELETE RESTRICT,
  source public.kyc_source_filtrage NOT NULL,
  fait_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  resultat public.kyc_resultat_filtrage NOT NULL,
  version_liste TEXT,
  sanctions_liste_id UUID REFERENCES public.sanctions_listes (id) ON DELETE SET NULL,
  meilleur_score NUMERIC(4,3) CHECK (meilleur_score IS NULL OR meilleur_score BETWEEN 0 AND 1),
  preuve_chemin TEXT CHECK (preuve_chemin IS NULL OR preuve_chemin ~ '^[A-Za-z0-9][A-Za-z0-9/_.-]{0,250}\.enc$'),
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Filtrage sur une liste de sanctions : toujours avec la version utilisee.
  CONSTRAINT kyc_filtrages_version CHECK (source NOT IN ('sanctions_ue', 'sanctions_onu') OR version_liste IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS kyc_filtrages_dossier ON public.kyc_filtrages (dossier_id);
CREATE INDEX IF NOT EXISTS kyc_filtrages_contact ON public.kyc_filtrages (contact_id);
CREATE INDEX IF NOT EXISTS kyc_filtrages_liste ON public.kyc_filtrages (sanctions_liste_id);

-- ---------------------------------------------------------------------
-- 8. Alertes internes (modele 06) : responsable et suppleant seulement.
--    Le dossier client ne pointe jamais vers une alerte.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kyc_alertes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference TEXT NOT NULL UNIQUE CHECK (reference ~ '^AL-[0-9]{4}-[0-9]{3,}$'),
  signale_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  signale_par TEXT NOT NULL,
  dossier_id UUID REFERENCES public.kyc_dossiers (id) ON DELETE RESTRICT,
  affaire_id UUID REFERENCES public.crm_affaires (id) ON DELETE RESTRICT,
  personnes_concernees UUID[] NOT NULL DEFAULT '{}',
  faits TEXT CHECK (faits IS NULL OR faits LIKE 'f1:%'),
  operation_montant TEXT CHECK (operation_montant IS NULL OR operation_montant LIKE 'f1:%'),
  operation_suspendue BOOLEAN NOT NULL DEFAULT false,
  echeance_operation DATE,
  "analyse" TEXT CHECK ("analyse" IS NULL OR "analyse" LIKE 'f1:%'),
  decision public.kyc_decision_alerte NOT NULL DEFAULT 'en_analyse',
  motifs TEXT CHECK (motifs IS NULL OR motifs LIKE 'f1:%'),
  declaration_goaml_le DATE,
  reference_goaml TEXT,
  instructions_crf TEXT CHECK (instructions_crf IS NULL OR instructions_crf LIKE 'f1:%'),
  suite TEXT CHECK (suite IS NULL OR suite LIKE 'f1:%'),
  statut public.kyc_statut_alerte NOT NULL DEFAULT 'ouverte',
  cloture_le DATE,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Motifs obligatoires des que la decision est prise (dans les deux cas).
  CONSTRAINT kyc_alertes_motifs CHECK (decision = 'en_analyse' OR motifs IS NOT NULL),
  CONSTRAINT kyc_alertes_cloture CHECK (statut <> 'close' OR (cloture_le IS NOT NULL AND decision <> 'en_analyse'))
);
CREATE INDEX IF NOT EXISTS kyc_alertes_dossier ON public.kyc_alertes (dossier_id);
CREATE INDEX IF NOT EXISTS kyc_alertes_affaire ON public.kyc_alertes (affaire_id);

-- ---------------------------------------------------------------------
-- 9. Registres (memes onglets que le fichier 09)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.registre_formations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date_formation DATE NOT NULL,
  personne TEXT NOT NULL,
  type_formation public.reg_type_formation NOT NULL,
  theme TEXT NOT NULL,
  duree_heures NUMERIC(5,2) CHECK (duree_heures IS NULL OR duree_heures > 0),
  formateur TEXT,
  attestation_chemin TEXT,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.registre_controles_internes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date_controle DATE NOT NULL,
  controle_par TEXT NOT NULL,
  perimetre TEXT NOT NULL,
  nb_dossiers_examines INTEGER CHECK (nb_dossiers_examines IS NULL OR nb_dossiers_examines >= 0),
  constats TEXT,
  resultat public.reg_resultat_controle NOT NULL,
  corrections TEXT,
  corrige_le DATE,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.registre_demandes_autorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recue_le DATE NOT NULL,
  autorite public.reg_autorite NOT NULL,
  reference_autorite TEXT,
  objet TEXT NOT NULL,
  -- References des dossiers concernes (A-, KYC-), jamais de nom.
  references_concernees TEXT[] NOT NULL DEFAULT '{}',
  echeance DATE,
  repondue_le DATE,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.registre_incidents_donnees (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  survenu_le DATE,
  decouvert_le DATE NOT NULL,
  description TEXT NOT NULL,
  donnees_concernees TEXT,
  personnes_nombre INTEGER CHECK (personnes_nombre IS NULL OR personnes_nombre >= 0),
  gravite public.reg_gravite_incident NOT NULL,
  notifie_cnpd BOOLEAN NOT NULL DEFAULT false,
  notifie_cnpd_le DATE,
  personnes_informees BOOLEAN NOT NULL DEFAULT false,
  mesures TEXT,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT registre_incidents_cnpd CHECK (NOT notifie_cnpd OR notifie_cnpd_le IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS public.registre_veille (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  date_veille DATE NOT NULL,
  source TEXT NOT NULL,
  texte_reference TEXT NOT NULL,
  resume TEXT,
  impact TEXT,
  action_prevue TEXT,
  faite_le DATE,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.registre_reprise_dossiers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  affaire_id UUID REFERENCES public.crm_affaires (id) ON DELETE RESTRICT,
  ancienne_reference TEXT,
  annee INTEGER NOT NULL CHECK (annee >= 2024),
  date_operation DATE,
  etat public.reg_etat_reprise NOT NULL DEFAULT 'a_reprendre',
  pieces_manquantes TEXT,
  repris_le DATE,
  motif_impossible TEXT,
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  modifie_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT registre_reprise_motif CHECK (etat <> 'impossible' OR length(btrim(COALESCE(motif_impossible, ''))) > 0)
);
CREATE INDEX IF NOT EXISTS registre_reprise_affaire ON public.registre_reprise_dossiers (affaire_id);

-- ---------------------------------------------------------------------
-- 10. Journal des acces (non modifiable) et envois de documents
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.journal_acces_conformite (
  id BIGSERIAL PRIMARY KEY,
  le TIMESTAMPTZ NOT NULL DEFAULT now(),
  qui TEXT NOT NULL,
  objet public.journal_objet NOT NULL,
  action public.journal_action NOT NULL,
  cible_reference TEXT,
  cible_id UUID,
  -- Identifiant invisible d'un export (proprietes du fichier).
  export_id UUID,
  detail TEXT CHECK (detail IS NULL OR length(detail) <= 300)
);
CREATE INDEX IF NOT EXISTS journal_acces_conformite_le ON public.journal_acces_conformite (le);

CREATE OR REPLACE FUNCTION public.mapa_journal_non_modifiable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Le journal des acces a la conformite ne se modifie pas et ne se supprime pas.' USING ERRCODE = 'insufficient_privilege';
END $$;
REVOKE ALL ON FUNCTION public.mapa_journal_non_modifiable() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS mapa_journal_non_modifiable ON public.journal_acces_conformite;
CREATE TRIGGER mapa_journal_non_modifiable BEFORE UPDATE OR DELETE ON public.journal_acces_conformite
  FOR EACH ROW EXECUTE FUNCTION public.mapa_journal_non_modifiable();
DROP TRIGGER IF EXISTS mapa_journal_non_vidable ON public.journal_acces_conformite;
CREATE TRIGGER mapa_journal_non_vidable BEFORE TRUNCATE ON public.journal_acces_conformite
  FOR EACH STATEMENT EXECUTE FUNCTION public.mapa_journal_non_modifiable();

CREATE TABLE IF NOT EXISTS public.envois_documents_client (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  affaire_id UUID NOT NULL REFERENCES public.crm_affaires (id) ON DELETE RESTRICT,
  partie_id UUID NOT NULL REFERENCES public.crm_parties (id) ON DELETE RESTRICT,
  documents TEXT[] NOT NULL,
  langue public.crm_langue NOT NULL,
  envoye_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Toujours l'adresse de Julien : jamais le client.
  destinataire TEXT NOT NULL CHECK (lower(destinataire) = 'j.brebion@mapagroup.org'),
  resultat public.envoi_resultat NOT NULL,
  envoye_par TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS envois_documents_affaire ON public.envois_documents_client (affaire_id);
CREATE INDEX IF NOT EXISTS envois_documents_partie ON public.envois_documents_client (partie_id);

-- ---------------------------------------------------------------------
-- 11. Declencheurs communs : reference, garde, date de modification
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t RECORD;
BEGIN
  FOR t IN SELECT * FROM (VALUES
    ('crm_contacts', 'C', 4),
    ('crm_affaires', 'A', 4),
    ('kyc_dossiers', 'KYC', 4),
    ('kyc_alertes', 'AL', 3)
  ) AS x(tbl, prefixe, chiffres) LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS mapa_attribuer_reference ON public.%I', t.tbl);
    EXECUTE format('CREATE TRIGGER mapa_attribuer_reference BEFORE INSERT ON public.%I FOR EACH ROW EXECUTE FUNCTION public.mapa_attribuer_reference(%L, %L)', t.tbl, t.prefixe, t.chiffres::text);
    EXECUTE format('DROP TRIGGER IF EXISTS mapa_garde_reference ON public.%I', t.tbl);
    EXECUTE format('CREATE TRIGGER mapa_garde_reference BEFORE UPDATE OF reference ON public.%I FOR EACH ROW EXECUTE FUNCTION public.mapa_garde_reference()', t.tbl);
  END LOOP;

  FOR t IN SELECT unnest(ARRAY['crm_contacts', 'crm_affaires', 'crm_parties', 'kyc_dossiers', 'kyc_beneficiaires', 'kyc_pieces', 'kyc_alertes',
                               'registre_formations', 'registre_controles_internes', 'registre_demandes_autorites',
                               'registre_incidents_donnees', 'registre_veille', 'registre_reprise_dossiers']) AS tbl LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS mapa_conformite_modifie_le ON public.%I', t.tbl);
    EXECUTE format('CREATE TRIGGER mapa_conformite_modifie_le BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.mapa_conformite_modifie_le()', t.tbl);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------
-- 12. Regles d'acces (RLS) : administrateur en double authentification
-- ---------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
  p RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['crm_contacts', 'crm_affaires', 'crm_parties', 'kyc_dossiers', 'kyc_beneficiaires', 'kyc_pieces',
                           'kyc_filtrages', 'sanctions_listes', 'sanctions_entrees', 'kyc_alertes', 'conformite_reglages',
                           'registre_formations', 'registre_controles_internes', 'registre_demandes_autorites',
                           'registre_incidents_donnees', 'registre_veille', 'registre_reprise_dossiers',
                           'journal_acces_conformite', 'envois_documents_client', 'conformite_compteurs'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon', t);
    -- Regles de ce fichier : supprimees puis recreees (rejouable).
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname LIKE 'mapa49_%' LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
  END LOOP;

  -- Tables de travail : tout pour l'administrateur.
  FOREACH t IN ARRAY ARRAY['crm_contacts', 'crm_affaires', 'crm_parties', 'kyc_dossiers', 'kyc_beneficiaires', 'kyc_pieces',
                           'kyc_filtrages', 'sanctions_listes', 'sanctions_entrees',
                           'registre_formations', 'registre_controles_internes', 'registre_demandes_autorites',
                           'registre_incidents_donnees', 'registre_veille', 'registre_reprise_dossiers'] LOOP
    EXECUTE format('CREATE POLICY mapa49_admin_tout ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()))', t);
  END LOOP;

  -- Alertes : responsable et suppleant seulement.
  CREATE POLICY mapa49_responsables ON public.kyc_alertes FOR ALL TO authenticated
    USING ((SELECT public.is_conformite_responsable())) WITH CHECK ((SELECT public.is_conformite_responsable()));

  -- Reglages : lecture et mise a jour par l'administrateur (adresses : SQL seulement).
  CREATE POLICY mapa49_admin_lecture ON public.conformite_reglages FOR SELECT TO authenticated USING ((SELECT public.is_mapa_admin()));
  CREATE POLICY mapa49_admin_maj ON public.conformite_reglages FOR UPDATE TO authenticated USING ((SELECT public.is_mapa_admin())) WITH CHECK ((SELECT public.is_mapa_admin()));

  -- Journal et envois : lecture et ajout seulement.
  CREATE POLICY mapa49_admin_lecture ON public.journal_acces_conformite FOR SELECT TO authenticated USING ((SELECT public.is_mapa_admin()));
  CREATE POLICY mapa49_admin_ajout ON public.journal_acces_conformite FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_mapa_admin()));
  CREATE POLICY mapa49_admin_lecture ON public.envois_documents_client FOR SELECT TO authenticated USING ((SELECT public.is_mapa_admin()));
  CREATE POLICY mapa49_admin_ajout ON public.envois_documents_client FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_mapa_admin()));
  -- conformite_compteurs : aucune regle, seulement les fonctions de la base.
END $$;

REVOKE UPDATE, DELETE, TRUNCATE ON public.journal_acces_conformite FROM authenticated, service_role;
REVOKE UPDATE, DELETE, TRUNCATE ON public.envois_documents_client FROM authenticated;
REVOKE INSERT, DELETE, TRUNCATE ON public.conformite_reglages FROM authenticated;
REVOKE ALL ON public.conformite_compteurs FROM authenticated;

-- ---------------------------------------------------------------------
-- 13. Espace de stockage prive « conformite » (pieces chiffrees)
--     Jamais l'espace « documents », dont une regle de lecture est publique.
-- ---------------------------------------------------------------------
DO $$
DECLARE
  p RECORD;
BEGIN
  IF to_regclass('storage.buckets') IS NOT NULL THEN
    INSERT INTO storage.buckets (id, name, public) VALUES ('conformite', 'conformite', false)
    ON CONFLICT (id) DO UPDATE SET public = false;
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'mapa49_%' LOOP
      EXECUTE format('DROP POLICY %I ON storage.objects', p.policyname);
    END LOOP;
    BEGIN
      CREATE POLICY mapa49_conformite_admin ON storage.objects FOR ALL TO authenticated
        USING (bucket_id = 'conformite' AND (SELECT public.is_mapa_admin()))
        WITH CHECK (bucket_id = 'conformite' AND (SELECT public.is_mapa_admin()));
    EXCEPTION WHEN insufficient_privilege THEN
      -- Espace prive cree quand meme : sans regle, seul le serveur du site y accede.
      RAISE WARNING 'Regle de stockage non creee (droits insuffisants) : espace conformite accessible au serveur seulement.';
    END;
  END IF;
END $$;

COMMIT;

-- Le site voit tout de suite les nouvelles tables et colonnes.
NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- CONTROLE (seul tableau affiche, lecture seule) : OK ou ERREUR par point
-- ---------------------------------------------------------------------
WITH tables_attendues(ordre, tbl) AS (
  VALUES (1, 'crm_contacts'), (2, 'crm_affaires'), (3, 'crm_parties'), (4, 'kyc_dossiers'), (5, 'kyc_beneficiaires'),
         (6, 'kyc_pieces'), (7, 'kyc_filtrages'), (8, 'sanctions_listes'), (9, 'sanctions_entrees'), (10, 'kyc_alertes'),
         (11, 'conformite_reglages'), (12, 'registre_formations'), (13, 'registre_controles_internes'),
         (14, 'registre_demandes_autorites'), (15, 'registre_incidents_donnees'), (16, 'registre_veille'),
         (17, 'registre_reprise_dossiers'), (18, 'journal_acces_conformite'), (19, 'envois_documents_client'),
         (20, 'conformite_compteurs')
),
points(ordre, point, ok, detail) AS (
  SELECT t.ordre,
         'table ' || t.tbl || ' : presente, RLS active, rien pour le public',
         c.oid IS NOT NULL AND c.relrowsecurity
           AND NOT has_table_privilege('anon', c.oid, 'SELECT')
           AND NOT has_table_privilege('anon', c.oid, 'INSERT'),
         CASE WHEN c.oid IS NULL THEN 'absente'
              WHEN NOT c.relrowsecurity THEN 'RLS non active'
              WHEN has_table_privilege('anon', c.oid, 'SELECT') THEN 'lisible par le public'
              ELSE (SELECT count(*) FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename = t.tbl)::text || ' regle(s)' END
  FROM tables_attendues t
  LEFT JOIN pg_class c ON c.oid = to_regclass('public.' || t.tbl)
  UNION ALL
  SELECT 30, 'regles des tables : toutes reservees a is_mapa_admin() ou aux responsables',
         NOT EXISTS (SELECT 1 FROM pg_policies po
                     WHERE po.schemaname = 'public' AND po.tablename IN (SELECT tbl FROM tables_attendues)
                       AND COALESCE(po.qual, '') || COALESCE(po.with_check, '') !~ '(is_mapa_admin|is_conformite_responsable)'),
         'aucune regle ouverte'
  UNION ALL
  SELECT 31, 'alertes : regle reservee au responsable et au suppleant',
         EXISTS (SELECT 1 FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename = 'kyc_alertes' AND po.qual ~ 'is_conformite_responsable')
         AND NOT EXISTS (SELECT 1 FROM pg_policies po WHERE po.schemaname = 'public' AND po.tablename = 'kyc_alertes' AND COALESCE(po.qual, '') !~ 'is_conformite_responsable'),
         'is_conformite_responsable()'
  UNION ALL
  SELECT 32, 'listes fermees : 32 domaines presents',
         (SELECT count(*) FROM pg_type ty JOIN pg_namespace n ON n.oid = ty.typnamespace
          WHERE n.nspname = 'public' AND ty.typtype = 'd'
            AND ty.typname IN ('crm_type_contact', 'crm_langue', 'crm_source_contact', 'crm_type_affaire', 'crm_statut_affaire', 'crm_role',
                               'kyc_etat_partie', 'kyc_mode_rencontre', 'kyc_objet', 'kyc_niveau_risque', 'kyc_decision', 'kyc_validateur',
                               'kyc_type_piece_identite', 'kyc_type_controle', 'kyc_pouvoir_signature', 'kyc_type_piece', 'kyc_statut_piece',
                               'kyc_source_filtrage', 'kyc_resultat_filtrage', 'kyc_reponse_ppe', 'sanctions_liste', 'sanctions_type_entree',
                               'kyc_decision_alerte', 'kyc_statut_alerte', 'reg_type_formation', 'reg_autorite', 'reg_gravite_incident',
                               'reg_resultat_controle', 'reg_etat_reprise', 'journal_objet', 'journal_action', 'envoi_resultat')) = 32,
         (SELECT count(*) FROM pg_type ty JOIN pg_namespace n ON n.oid = ty.typnamespace
          WHERE n.nspname = 'public' AND ty.typtype = 'd' AND (ty.typname LIKE 'crm\_%' OR ty.typname LIKE 'kyc\_%' OR ty.typname LIKE 'reg\_%'
                OR ty.typname LIKE 'sanctions\_%' OR ty.typname LIKE 'journal\_%' OR ty.typname LIKE 'envoi\_%'))::text || ' domaine(s)'
  UNION ALL
  SELECT 33, 'biens : colonne reference presente et remplie pour chaque bien',
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'properties' AND column_name = 'reference')
         AND NOT EXISTS (SELECT 1 FROM public.properties WHERE reference IS NULL),
         (SELECT count(*) FROM public.properties WHERE reference IS NOT NULL)::text || ' bien(s) numerote(s), '
           || (SELECT count(*) FROM public.properties WHERE reference IS NULL)::text || ' sans reference'
  UNION ALL
  SELECT 34, 'biens : references uniques et au format B-AAAA-NNNN',
         (SELECT count(*) FROM public.properties WHERE reference IS NOT NULL) = (SELECT count(DISTINCT reference) FROM public.properties)
         AND NOT EXISTS (SELECT 1 FROM public.properties WHERE reference !~ '^B-[0-9]{4}-[0-9]{4,}$'),
         'index properties_reference_unique'
  UNION ALL
  SELECT 35, 'biens : compteur B au moins egal au dernier numero de chaque annee',
         NOT EXISTS (SELECT 1 FROM public.properties p
                     WHERE p.reference ~ '^B-'
                       AND split_part(p.reference, '-', 3)::int > COALESCE((SELECT c.dernier FROM public.conformite_compteurs c
                                                                             WHERE c.prefixe = 'B' AND c.annee = split_part(p.reference, '-', 2)::int), 0)),
         'pas de doublon au prochain bien'
  UNION ALL
  SELECT 36, 'references : attribution et garde sur les 5 tables',
         (SELECT count(*) FROM pg_trigger tg WHERE NOT tg.tgisinternal AND tg.tgname = 'mapa_garde_reference'
            AND tg.tgrelid IN (to_regclass('public.properties'), to_regclass('public.crm_contacts'), to_regclass('public.crm_affaires'),
                               to_regclass('public.kyc_dossiers'), to_regclass('public.kyc_alertes'))) = 5
         AND (SELECT count(*) FROM pg_trigger tg WHERE NOT tg.tgisinternal AND tg.tgname = 'mapa_attribuer_reference') = 4
         AND EXISTS (SELECT 1 FROM pg_trigger tg WHERE NOT tg.tgisinternal AND tg.tgname = 'mapa_bien_reference_apres_ajout'),
         'declencheurs mapa_attribuer_reference et mapa_garde_reference'
  UNION ALL
  SELECT 37, 'fonctions : reference suivante, fin de conservation (+5 ans), prochaine revue',
         to_regprocedure('public.mapa_reference_suivante(text, integer)') IS NOT NULL
         AND public.mapa_fin_conservation(DATE '2026-03-15') = DATE '2031-03-15'
         AND public.mapa_prochaine_revue('faible', DATE '2026-01-01') = DATE '2028-01-01'
         AND public.mapa_prochaine_revue('moyen', DATE '2026-01-01') = DATE '2027-01-01'
         AND public.mapa_prochaine_revue('eleve', DATE '2026-01-01') = DATE '2026-07-01',
         'calculs verifies sur des dates d''essai'
  UNION ALL
  SELECT 38, 'fonction de reference fermee au public et aux comptes connectes',
         NOT has_function_privilege('anon', 'public.mapa_reference_suivante(text, integer)', 'EXECUTE')
         AND NOT has_function_privilege('authenticated', 'public.mapa_reference_suivante(text, integer)', 'EXECUTE'),
         'appel direct impossible'
  UNION ALL
  SELECT 39, 'journal des acces : non modifiable, non supprimable',
         (SELECT count(*) FROM pg_trigger tg WHERE NOT tg.tgisinternal AND tg.tgrelid = to_regclass('public.journal_acces_conformite')
            AND tg.tgname IN ('mapa_journal_non_modifiable', 'mapa_journal_non_vidable')) = 2
         AND NOT has_table_privilege('authenticated', 'public.journal_acces_conformite', 'UPDATE')
         AND NOT has_table_privilege('authenticated', 'public.journal_acces_conformite', 'DELETE'),
         'declencheurs et droits retires'
  UNION ALL
  SELECT 40, 'envois de documents : destinataire limite a l''adresse de Julien',
         EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = to_regclass('public.envois_documents_client') AND k.contype = 'c'
                   AND pg_get_constraintdef(k.oid) ILIKE '%j.brebion@mapagroup.org%'),
         'contrainte sur destinataire'
  UNION ALL
  SELECT 41, 'champs personnels : refus de toute valeur en clair (prefixe f1:)',
         (SELECT count(*) FROM pg_constraint k WHERE k.contype = 'c' AND pg_get_constraintdef(k.oid) LIKE '%f1:%'
            AND k.conrelid IN (to_regclass('public.crm_contacts'), to_regclass('public.kyc_dossiers'), to_regclass('public.kyc_alertes'), to_regclass('public.crm_affaires'))) >= 18,
         (SELECT count(*) FROM pg_constraint k WHERE k.contype = 'c' AND pg_get_constraintdef(k.oid) LIKE '%f1:%')::text || ' contrainte(s)'
  UNION ALL
  SELECT 42, 'reglages : une ligne, suppleant Julien Brebion',
         (SELECT count(*) FROM public.conformite_reglages) = 1
         AND EXISTS (SELECT 1 FROM public.conformite_reglages WHERE suppleant_nom = 'Julien Brebion' AND responsable_nom = 'Frédéric Mannis'),
         'adresse du responsable : '
           || COALESCE((SELECT CASE WHEN responsable_email IS NULL THEN 'A RENSEIGNER (voir fin du fichier)' ELSE 'renseignee' END FROM public.conformite_reglages WHERE id = 1), 'absente')
  UNION ALL
  SELECT 43, 'traductions anglaise et allemande : bloquees tant que non validees',
         EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'conformite_reglages' AND column_name = 'traduction_en_validee'),
         COALESCE((SELECT 'anglais ' || CASE WHEN traduction_en_validee THEN 'valide' ELSE 'bloque' END
                      || ', allemand ' || CASE WHEN traduction_de_validee THEN 'valide' ELSE 'bloque' END
                   FROM public.conformite_reglages WHERE id = 1), 'absent')
  UNION ALL
  SELECT 44, 'stockage : espace conformite prive',
         to_regclass('storage.buckets') IS NULL
         OR EXISTS (SELECT 1 FROM storage.buckets b WHERE b.id = 'conformite' AND b.public = false),
         'jamais l''espace documents'
)
SELECT point, detail, CASE WHEN COALESCE(ok, false) THEN 'OK' ELSE 'ERREUR' END AS resultat
FROM points
ORDER BY COALESCE(ok, false), ordre;

-- ---------------------------------------------------------------------
-- APRES EXECUTION (une fois) : adresse du responsable du controle.
-- Elle doit etre aussi dans la liste des administrateurs du site
-- (lib/admin/admin-emails.ts), sinon is_mapa_admin() la refuse.
--   UPDATE public.conformite_reglages SET responsable_email = 'ADRESSE_DE_FREDERIC' WHERE id = 1;
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- RETOUR ARRIERE (ne pas executer sauf decision ; tables vides seulement,
-- sinon les donnees de conformite sont perdues : 5 ans de conservation).
--   DROP TRIGGER IF EXISTS mapa_bien_reference_vide ON public.properties;
--   DROP TRIGGER IF EXISTS mapa_bien_reference_apres_ajout ON public.properties;
--   DROP TRIGGER IF EXISTS mapa_garde_reference ON public.properties;
--   ALTER TABLE public.properties DROP CONSTRAINT IF EXISTS properties_reference_format;
--   DROP INDEX IF EXISTS public.properties_reference_unique;
--   (la colonne properties.reference peut rester : le site l'ignore sans ce chantier)
--   DROP TABLE IF EXISTS public.envois_documents_client, public.journal_acces_conformite,
--     public.registre_reprise_dossiers, public.registre_veille, public.registre_incidents_donnees,
--     public.registre_demandes_autorites, public.registre_controles_internes, public.registre_formations,
--     public.kyc_alertes, public.kyc_filtrages, public.sanctions_entrees, public.sanctions_listes,
--     public.kyc_pieces, public.kyc_beneficiaires, public.kyc_dossiers, public.crm_parties,
--     public.crm_affaires, public.crm_contacts, public.conformite_reglages, public.conformite_compteurs RESTRICT;
-- ---------------------------------------------------------------------
