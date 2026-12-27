-- =====================================================================
-- SQL 74 : suivi des visites d'estimation, envois uniques, raisons et
-- tarifs de la visite (27 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 73.
-- Additif et rejouable : lance une deuxieme fois, ou apres une version plus
-- ancienne ou incomplete de ce fichier, il ajoute seulement ce qui manque.
-- Sans ce script : les demandes arrivent comme avant, mais aucun avis de
-- valeur, rapport ecrit, e-mail d'affinage ni relance ne peut partir de
-- l'admin, aucun choix ne peut etre note, la raison ne peut pas changer, et
-- le site affiche « Tarif communique sur demande » (sauf si les quatre tarifs
-- sont saisis dans Pilotage).
--
--   estimation_visite_journal : une ligne datee par evenement (facturee,
--     paye, non paye, devis envoye, visite planifiee, refusee ou de nouveau a
--     planifier, tarif accepte confirme par Julien). La derniere ligne
--     « facturee », « paye » ou « non_paye » donne l'etat de facturation, et
--     numero_facture garde le numero de la facture de la comptabilite.
--     Aucune donnee personnelle, aucun montant : le tarif accepte est dans la
--     demande elle-meme. Supprimee avec la demande.
--   estimation_envois : une seule ligne par demande et par e-mail (avis,
--     rapport, affinage, relance). L'envoi est reserve par une mise a jour
--     « pret » vers « en_cours » : la base n'accepte qu'un gagnant, donc
--     jamais deux e-mails. « non_confirme » : l'envoi est termine, mais le
--     serveur d'e-mail n'a pas confirme. rouvert_le : date de la seule
--     reouverture permise.
--   estimation_envois_journal : chaque choix de Julien sur un envoi non
--     confirme (bien parti, ou rouvert) ou sur un brouillon Outlook supprime
--     sans etre envoye, avec sa date.
--   estimation_raisons_journal : chaque changement de raison (ancienne,
--     nouvelle, date). Une raison est un choix de liste, jamais un texte.
--   crm_envois, crm_envois_journal : les memes tables pour les relances des
--     contacts du CRM.
--   email_log.copie_envoyes : la copie de l'e-mail dans « Elements envoyes »
--     a reussi (true), a echoue (false), ou n'est pas activee (vide).
--   reglages_prix : les quatre tarifs de la visite (350, 500 et 650 euros HT,
--     TVA 17 %) y sont poses s'ils n'y sont pas encore. Un tarif deja change
--     dans Pilotage n'est jamais touche.
--
--   estimation_changer(...) : la seule fonction qui change la raison, la
--     facturation, la visite, le devis ou la confirmation du tarif. Elle
--     verrouille la demande, verifie ce que l'ecran montrait, puis ecrit le
--     choix ET sa ligne de journal ensemble : tout, ou rien.
--     Facturation : A facturer, puis Facturee (numero de facture obligatoire),
--     puis Payee. Jamais de saut ; retour d'un seul cran.
--   envoi_trancher(...) : « Il est bien parti », « Rien n'est parti, autoriser
--     un nouvel envoi » ou « J'ai supprime le brouillon sans l'envoyer », avec
--     sa ligne de journal : tout, ou rien. Une seule reouverture en tout.
--   Deux declencheurs refusent qu'une demande soit a la fois en Vente et
--     notee facturee ou payee, quel que soit le chemin de l'ecriture. Le
--     premier refuse aussi un saut dans la facturation ou une facture sans
--     numero.
--
-- Acces : RLS active, aucune politique ; seul le serveur (service_role)
-- travaille ici, apres controle de la session admin. Une ligne d'un journal ne
-- se modifie pas. Rien pour anon ni pour les comptes connectes.
-- =====================================================================
BEGIN;

-- ---------------------------------------------------------------------
-- 1. Tables, puis chaque colonne separement (table deja la, mais incomplete).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.estimation_visite_journal (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY);
ALTER TABLE public.estimation_visite_journal ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE public.estimation_visite_journal ADD COLUMN IF NOT EXISTS estimation_id uuid NOT NULL;
ALTER TABLE public.estimation_visite_journal ADD COLUMN IF NOT EXISTS evenement text NOT NULL;
ALTER TABLE public.estimation_visite_journal ADD COLUMN IF NOT EXISTS le timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.estimation_visite_journal ADD COLUMN IF NOT EXISTS numero_facture text;

CREATE TABLE IF NOT EXISTS public.estimation_envois (estimation_id uuid NOT NULL, genre text NOT NULL, PRIMARY KEY (estimation_id, genre));
ALTER TABLE public.estimation_envois ADD COLUMN IF NOT EXISTS estimation_id uuid NOT NULL;
ALTER TABLE public.estimation_envois ADD COLUMN IF NOT EXISTS genre text NOT NULL;
ALTER TABLE public.estimation_envois ADD COLUMN IF NOT EXISTS etat text NOT NULL DEFAULT 'pret';
ALTER TABLE public.estimation_envois ADD COLUMN IF NOT EXISTS le timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.estimation_envois ADD COLUMN IF NOT EXISTS rouvert_le timestamptz;

CREATE TABLE IF NOT EXISTS public.estimation_envois_journal (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY);
ALTER TABLE public.estimation_envois_journal ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE public.estimation_envois_journal ADD COLUMN IF NOT EXISTS estimation_id uuid NOT NULL;
ALTER TABLE public.estimation_envois_journal ADD COLUMN IF NOT EXISTS genre text NOT NULL;
ALTER TABLE public.estimation_envois_journal ADD COLUMN IF NOT EXISTS evenement text NOT NULL;
ALTER TABLE public.estimation_envois_journal ADD COLUMN IF NOT EXISTS le timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.estimation_raisons_journal (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY);
ALTER TABLE public.estimation_raisons_journal ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE public.estimation_raisons_journal ADD COLUMN IF NOT EXISTS estimation_id uuid NOT NULL;
ALTER TABLE public.estimation_raisons_journal ADD COLUMN IF NOT EXISTS ancienne text;
ALTER TABLE public.estimation_raisons_journal ADD COLUMN IF NOT EXISTS nouvelle text NOT NULL;
ALTER TABLE public.estimation_raisons_journal ADD COLUMN IF NOT EXISTS le timestamptz NOT NULL DEFAULT now();

CREATE TABLE IF NOT EXISTS public.crm_envois (contact_id uuid NOT NULL, genre text NOT NULL, PRIMARY KEY (contact_id, genre));
ALTER TABLE public.crm_envois ADD COLUMN IF NOT EXISTS contact_id uuid NOT NULL;
ALTER TABLE public.crm_envois ADD COLUMN IF NOT EXISTS genre text NOT NULL;
ALTER TABLE public.crm_envois ADD COLUMN IF NOT EXISTS etat text NOT NULL DEFAULT 'pret';
ALTER TABLE public.crm_envois ADD COLUMN IF NOT EXISTS le timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.crm_envois ADD COLUMN IF NOT EXISTS rouvert_le timestamptz;

CREATE TABLE IF NOT EXISTS public.crm_envois_journal (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY);
ALTER TABLE public.crm_envois_journal ADD COLUMN IF NOT EXISTS id bigint GENERATED ALWAYS AS IDENTITY;
ALTER TABLE public.crm_envois_journal ADD COLUMN IF NOT EXISTS contact_id uuid NOT NULL;
ALTER TABLE public.crm_envois_journal ADD COLUMN IF NOT EXISTS genre text NOT NULL;
ALTER TABLE public.crm_envois_journal ADD COLUMN IF NOT EXISTS evenement text NOT NULL;
ALTER TABLE public.crm_envois_journal ADD COLUMN IF NOT EXISTS le timestamptz NOT NULL DEFAULT now();

ALTER TABLE IF EXISTS public.email_log ADD COLUMN IF NOT EXISTS copie_envoyes boolean;

-- Cle unique des envois : sans elle, deux e-mails seraient possibles.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.estimation_envois'::regclass AND contype = 'p') THEN
    ALTER TABLE public.estimation_envois ADD PRIMARY KEY (estimation_id, genre);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.crm_envois'::regclass AND contype = 'p') THEN
    ALTER TABLE public.crm_envois ADD PRIMARY KEY (contact_id, genre);
  END IF;
END $$;

-- ---------------------------------------------------------------------
-- 2. Contraintes : retirees puis remises, pour prendre la derniere liste.
-- ---------------------------------------------------------------------
-- « rapport_envoye » : evenement d'une toute premiere version de ce fichier.
-- Il reste permis, pour qu'une ancienne ligne n'arrete jamais le script.
ALTER TABLE public.estimation_visite_journal
  DROP CONSTRAINT IF EXISTS estimation_visite_journal_estimation_id_fkey,
  DROP CONSTRAINT IF EXISTS estimation_visite_journal_evenement_check,
  DROP CONSTRAINT IF EXISTS estimation_visite_journal_numero_check,
  ADD CONSTRAINT estimation_visite_journal_estimation_id_fkey FOREIGN KEY (estimation_id) REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  ADD CONSTRAINT estimation_visite_journal_evenement_check CHECK (evenement IN ('facturee', 'paye', 'non_paye', 'devis_envoye', 'visite_planifiee', 'visite_refusee', 'visite_a_planifier', 'tarif_confirme', 'rapport_envoye')),
  ADD CONSTRAINT estimation_visite_journal_numero_check CHECK (numero_facture IS NULL OR (evenement = 'facturee' AND numero_facture ~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,39}$' AND numero_facture ~ '[0-9]'));
ALTER TABLE public.estimation_envois
  DROP CONSTRAINT IF EXISTS estimation_envois_estimation_id_fkey,
  DROP CONSTRAINT IF EXISTS estimation_envois_genre_check,
  DROP CONSTRAINT IF EXISTS estimation_envois_etat_check,
  ADD CONSTRAINT estimation_envois_estimation_id_fkey FOREIGN KEY (estimation_id) REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  ADD CONSTRAINT estimation_envois_genre_check CHECK (genre IN ('avis', 'rapport', 'affinage', 'relance_annee_3m', 'relance_plus_tard_6m', 'relance_valeur_6m', 'relance_parti_3m', 'relance_parti_6m')),
  ADD CONSTRAINT estimation_envois_etat_check CHECK (etat IN ('pret', 'brouillon', 'en_cours', 'non_confirme', 'envoye'));
ALTER TABLE public.estimation_envois_journal
  DROP CONSTRAINT IF EXISTS estimation_envois_journal_estimation_id_fkey,
  DROP CONSTRAINT IF EXISTS estimation_envois_journal_genre_check,
  DROP CONSTRAINT IF EXISTS estimation_envois_journal_evenement_check,
  ADD CONSTRAINT estimation_envois_journal_estimation_id_fkey FOREIGN KEY (estimation_id) REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  ADD CONSTRAINT estimation_envois_journal_genre_check CHECK (genre IN ('avis', 'rapport', 'affinage', 'relance_annee_3m', 'relance_plus_tard_6m', 'relance_valeur_6m', 'relance_parti_3m', 'relance_parti_6m')),
  ADD CONSTRAINT estimation_envois_journal_evenement_check CHECK (evenement IN ('confirme_parti', 'rouvert', 'brouillon_abandonne'));
ALTER TABLE public.estimation_raisons_journal
  DROP CONSTRAINT IF EXISTS estimation_raisons_journal_estimation_id_fkey,
  DROP CONSTRAINT IF EXISTS estimation_raisons_journal_ancienne_check,
  DROP CONSTRAINT IF EXISTS estimation_raisons_journal_nouvelle_check,
  ADD CONSTRAINT estimation_raisons_journal_estimation_id_fkey FOREIGN KEY (estimation_id) REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  ADD CONSTRAINT estimation_raisons_journal_ancienne_check CHECK (ancienne IS NULL OR ancienne IN ('3_mois', '6_mois', 'annee', 'achat_vente', 'plus_tard', 'succession', 'separation', 'banque', 'valeur_seule')),
  ADD CONSTRAINT estimation_raisons_journal_nouvelle_check CHECK (nouvelle IN ('3_mois', '6_mois', 'annee', 'achat_vente', 'succession', 'separation', 'banque', 'valeur_seule'));
ALTER TABLE public.crm_envois
  DROP CONSTRAINT IF EXISTS crm_envois_contact_id_fkey,
  DROP CONSTRAINT IF EXISTS crm_envois_genre_check,
  DROP CONSTRAINT IF EXISTS crm_envois_etat_check,
  ADD CONSTRAINT crm_envois_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
  ADD CONSTRAINT crm_envois_genre_check CHECK (genre IN ('crm_parti_3m', 'crm_parti_6m')),
  ADD CONSTRAINT crm_envois_etat_check CHECK (etat IN ('pret', 'en_cours', 'non_confirme', 'envoye'));
ALTER TABLE public.crm_envois_journal
  DROP CONSTRAINT IF EXISTS crm_envois_journal_contact_id_fkey,
  DROP CONSTRAINT IF EXISTS crm_envois_journal_genre_check,
  DROP CONSTRAINT IF EXISTS crm_envois_journal_evenement_check,
  ADD CONSTRAINT crm_envois_journal_contact_id_fkey FOREIGN KEY (contact_id) REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
  ADD CONSTRAINT crm_envois_journal_genre_check CHECK (genre IN ('crm_parti_3m', 'crm_parti_6m')),
  ADD CONSTRAINT crm_envois_journal_evenement_check CHECK (evenement IN ('confirme_parti', 'rouvert'));

-- Ancienne ligne « rapport_envoye » : le rapport est deja parti, il ne repart pas.
INSERT INTO public.estimation_envois (estimation_id, genre, etat, le)
  SELECT j.estimation_id, 'rapport', 'envoye', max(j.le) FROM public.estimation_visite_journal j WHERE j.evenement = 'rapport_envoye' GROUP BY j.estimation_id
  ON CONFLICT (estimation_id, genre) DO NOTHING;

CREATE INDEX IF NOT EXISTS estimation_visite_journal_idx ON public.estimation_visite_journal (estimation_id, id DESC);
CREATE INDEX IF NOT EXISTS estimation_envois_journal_idx ON public.estimation_envois_journal (estimation_id, id DESC);
CREATE INDEX IF NOT EXISTS estimation_raisons_journal_idx ON public.estimation_raisons_journal (estimation_id, id DESC);
CREATE INDEX IF NOT EXISTS crm_envois_journal_idx ON public.crm_envois_journal (contact_id, id DESC);

-- ---------------------------------------------------------------------
-- 3. Acces : le serveur seulement. service_role aussi est remis a zero :
--    Supabase lui donne tous les droits d'office sur une nouvelle table.
-- ---------------------------------------------------------------------
ALTER TABLE public.estimation_visite_journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estimation_envois ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estimation_envois_journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estimation_raisons_journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_envois ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_envois_journal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.estimation_visite_journal, public.estimation_envois, public.estimation_envois_journal, public.estimation_raisons_journal, public.crm_envois, public.crm_envois_journal FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.estimation_visite_journal, public.estimation_envois_journal, public.estimation_raisons_journal, public.crm_envois_journal TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.estimation_envois, public.crm_envois TO service_role;

-- ---------------------------------------------------------------------
-- 4. Jamais « Vente » et « Facturee » (ou « Payee ») en meme temps. Les deux
--    declencheurs verrouillent la meme ligne de estimation_requests : deux
--    ecritures simultanees passent l'une apres l'autre. Le premier garde aussi
--    l'ordre de la facturation, meme pour une ligne ajoutee sans la fonction.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.estimation_facture_sans_vente()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_raison text;
  v_avant text;
BEGIN
  IF NEW.evenement IN ('facturee', 'paye', 'non_paye') THEN
    SELECT r.inputs->>'delaiVente' INTO v_raison FROM public.estimation_requests r WHERE r.id = NEW.estimation_id FOR UPDATE;
    IF NEW.evenement <> 'non_paye' AND v_raison IN ('3_mois', '6_mois', 'annee', 'achat_vente', 'plus_tard') THEN
      RAISE EXCEPTION 'vente_facturee' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'INSERT' THEN
      SELECT j.evenement INTO v_avant FROM public.estimation_visite_journal j
        WHERE j.estimation_id = NEW.estimation_id AND j.evenement IN ('facturee', 'paye', 'non_paye') ORDER BY j.id DESC LIMIT 1;
      -- Paye et non paye viennent seulement de « facturee » ; facturee, jamais d'elle-meme.
      IF (NEW.evenement = 'facturee') = (COALESCE(v_avant, 'non_paye') = 'facturee') THEN
        RAISE EXCEPTION 'facturation_ordre' USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    IF NEW.evenement = 'facturee' AND NEW.numero_facture IS NULL THEN
      RAISE EXCEPTION 'facture_numero' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS estimation_facture_sans_vente ON public.estimation_visite_journal;
CREATE TRIGGER estimation_facture_sans_vente BEFORE INSERT OR UPDATE ON public.estimation_visite_journal
  FOR EACH ROW EXECUTE FUNCTION public.estimation_facture_sans_vente();

CREATE OR REPLACE FUNCTION public.estimation_vente_sans_facture()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_facture text;
BEGIN
  IF NEW.inputs->>'delaiVente' IN ('3_mois', '6_mois', 'annee', 'achat_vente', 'plus_tard')
     AND NEW.inputs->>'delaiVente' IS DISTINCT FROM OLD.inputs->>'delaiVente' THEN
    SELECT j.evenement INTO v_facture FROM public.estimation_visite_journal j
      WHERE j.estimation_id = NEW.id AND j.evenement IN ('facturee', 'paye', 'non_paye') ORDER BY j.id DESC LIMIT 1;
    IF v_facture IN ('facturee', 'paye') THEN
      RAISE EXCEPTION 'vente_facturee' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS estimation_vente_sans_facture ON public.estimation_requests;
CREATE TRIGGER estimation_vente_sans_facture BEFORE UPDATE OF inputs ON public.estimation_requests
  FOR EACH ROW EXECUTE FUNCTION public.estimation_vente_sans_facture();

-- ---------------------------------------------------------------------
-- 5. Le seul chemin d'un choix de Julien sur une demande.
--    p_quoi : raison, facturation, visite, devis, tarif.
--    p_vu : ce que l'ecran montrait ; different en base : un autre onglet a
--    gagne, rien ne change.
--    p_numero : numero de la facture, seulement pour noter « Facturee ».
--    Reponse : « ok », ou la raison du refus. Toute erreur annule tout.
--    L'ancienne version a quatre valeurs est retiree : elle permettait un saut.
-- ---------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.estimation_changer(uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.estimation_changer(p_id uuid, p_quoi text, p_vu text, p_nouveau text, p_numero text DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_inputs jsonb;
  v_raison text;
  v_facture text;
  v_visite text;
  v_rapport text;
  v_numero text;
  v_vente boolean;
  c_ventes constant text[] := ARRAY['3_mois', '6_mois', 'annee', 'achat_vente', 'plus_tard'];
  c_convenances constant text[] := ARRAY['succession', 'separation', 'banque', 'valeur_seule'];
BEGIN
  -- Une seule operation a la fois sur cette demande : la suivante attend ici.
  SELECT r.inputs INTO v_inputs FROM public.estimation_requests r WHERE r.id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'introuvable'; END IF;
  v_raison := COALESCE(v_inputs->>'delaiVente', '');
  v_vente := v_raison = ANY (c_ventes);
  SELECT CASE j.evenement WHEN 'paye' THEN 'payee' WHEN 'facturee' THEN 'facturee' ELSE 'a_facturer' END INTO v_facture
    FROM public.estimation_visite_journal j
    WHERE j.estimation_id = p_id AND j.evenement IN ('facturee', 'paye', 'non_paye') ORDER BY j.id DESC LIMIT 1;
  v_facture := COALESCE(v_facture, 'a_facturer');

  IF p_quoi = 'raison' THEN
    IF p_nouveau IS NULL OR p_nouveau = 'plus_tard' OR NOT (p_nouveau = ANY (c_ventes || c_convenances)) THEN RETURN 'valeurs'; END IF;
    IF v_raison <> COALESCE(p_vu, '') THEN RETURN 'autre_onglet'; END IF;
    IF v_raison = p_nouveau THEN RETURN 'raison_identique'; END IF;
    SELECT e.etat INTO v_rapport FROM public.estimation_envois e WHERE e.estimation_id = p_id AND e.genre = 'rapport';
    IF v_rapport = 'envoye' THEN RETURN 'raison_verrouillee'; END IF;
    IF v_rapport IN ('en_cours', 'non_confirme') THEN RETURN 'raison_envoi'; END IF;
    IF p_nouveau = ANY (c_ventes) AND v_facture <> 'a_facturer' THEN RETURN 'raison_facturee'; END IF;
    UPDATE public.estimation_requests SET inputs = jsonb_set(COALESCE(inputs, '{}'::jsonb), '{delaiVente}', to_jsonb(p_nouveau)) WHERE id = p_id;
    INSERT INTO public.estimation_raisons_journal (estimation_id, ancienne, nouvelle)
      VALUES (p_id, CASE WHEN v_raison = ANY (c_ventes || c_convenances) THEN v_raison END, p_nouveau);
    RETURN 'ok';
  END IF;

  IF p_quoi = 'facturation' THEN
    IF p_nouveau IS NULL OR p_nouveau NOT IN ('a_facturer', 'facturee', 'payee') THEN RETURN 'valeurs'; END IF;
    IF v_vente AND p_nouveau <> 'a_facturer' THEN RETURN 'facturation_vente'; END IF;
    IF NOT (v_raison = ANY (c_convenances)) THEN RETURN 'valeurs'; END IF;
    IF v_facture <> COALESCE(p_vu, '') OR v_facture = p_nouveau THEN RETURN 'autre_onglet'; END IF;
    -- Un seul cran a la fois, dans les deux sens : tout passe par « facturee ».
    IF v_facture <> 'facturee' AND p_nouveau <> 'facturee' THEN RETURN 'facturation_ordre'; END IF;
    IF p_nouveau = 'facturee' THEN
      -- Retour depuis « payee » : la facture garde son numero.
      IF v_facture = 'payee' THEN
        SELECT j.numero_facture INTO v_numero FROM public.estimation_visite_journal j
          WHERE j.estimation_id = p_id AND j.evenement = 'facturee' ORDER BY j.id DESC LIMIT 1;
      END IF;
      v_numero := COALESCE(v_numero, btrim(p_numero));
      IF v_numero IS NULL OR v_numero !~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,39}$' OR v_numero !~ '[0-9]' THEN RETURN 'facture_numero'; END IF;
    END IF;
    INSERT INTO public.estimation_visite_journal (estimation_id, evenement, numero_facture)
      VALUES (p_id, CASE p_nouveau WHEN 'payee' THEN 'paye' WHEN 'facturee' THEN 'facturee' ELSE 'non_paye' END, v_numero);
    RETURN 'ok';
  END IF;

  IF p_quoi = 'visite' THEN
    IF p_nouveau IS NULL OR p_nouveau NOT IN ('a_planifier', 'planifiee', 'refusee') OR v_inputs->>'visiteDemandee' IS DISTINCT FROM 'true' THEN RETURN 'valeurs'; END IF;
    SELECT replace(j.evenement, 'visite_', '') INTO v_visite FROM public.estimation_visite_journal j
      WHERE j.estimation_id = p_id AND j.evenement IN ('visite_planifiee', 'visite_refusee', 'visite_a_planifier') ORDER BY j.id DESC LIMIT 1;
    v_visite := COALESCE(v_visite, 'a_planifier');
    IF v_visite <> COALESCE(p_vu, '') OR v_visite = p_nouveau THEN RETURN 'autre_onglet'; END IF;
    INSERT INTO public.estimation_visite_journal (estimation_id, evenement) VALUES (p_id, 'visite_' || p_nouveau);
    RETURN 'ok';
  END IF;

  IF p_quoi = 'devis' THEN
    IF v_vente THEN RETURN 'valeurs'; END IF;
    IF EXISTS (SELECT 1 FROM public.estimation_visite_journal j WHERE j.estimation_id = p_id AND j.evenement = 'devis_envoye') THEN RETURN 'autre_onglet'; END IF;
    INSERT INTO public.estimation_visite_journal (estimation_id, evenement) VALUES (p_id, 'devis_envoye');
    RETURN 'ok';
  END IF;

  IF p_quoi = 'tarif' THEN
    -- Seulement un tarif vraiment accepte par le client, et seulement s'il restait a confirmer.
    IF v_vente OR v_inputs->'visiteTarif'->>'ht' IS NULL OR v_inputs->>'visiteTarifEcart' IS DISTINCT FROM 'true' THEN RETURN 'valeurs'; END IF;
    IF EXISTS (SELECT 1 FROM public.estimation_visite_journal j WHERE j.estimation_id = p_id AND j.evenement = 'tarif_confirme') THEN RETURN 'autre_onglet'; END IF;
    INSERT INTO public.estimation_visite_journal (estimation_id, evenement) VALUES (p_id, 'tarif_confirme');
    RETURN 'ok';
  END IF;

  RETURN 'valeurs';
END;
$$;

-- ---------------------------------------------------------------------
-- 6. Envoi non confirme : le choix de Julien et sa ligne de journal.
--    Un envoi « en_cours » n'est jamais rouvert, quel que soit son age. S'il
--    dure depuis plus de 15 minutes, Julien peut seulement dire qu'il est
--    bien parti.
--    « brouillon_abandonne » : le brouillon de l'avis a ete supprime dans
--    Outlook sans etre envoye. Meme limite : une seule reouverture en tout.
--    Un brouillon depose avant ce script n'a que son statut dans
--    estimation_avis : il compte aussi.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.envoi_trancher(p_id uuid, p_genre text, p_choix text)
RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_crm boolean := COALESCE(p_genre, '') IN ('crm_parti_3m', 'crm_parti_6m');
  v_etat text;
  v_le timestamptz;
  v_rouvert timestamptz;
  v_statut text;
BEGIN
  IF p_choix = 'brouillon_abandonne' THEN
    IF p_genre IS DISTINCT FROM 'avis' THEN RETURN 'valeurs'; END IF;
    PERFORM 1 FROM public.estimation_requests r WHERE r.id = p_id FOR UPDATE;
    IF NOT FOUND THEN RETURN 'introuvable'; END IF;
    SELECT a.statut INTO v_statut FROM public.estimation_avis a WHERE a.estimation_id = p_id FOR UPDATE;
    INSERT INTO public.estimation_envois (estimation_id, genre) VALUES (p_id, 'avis') ON CONFLICT (estimation_id, genre) DO NOTHING;
    SELECT e.etat, e.rouvert_le INTO v_etat, v_rouvert FROM public.estimation_envois e WHERE e.estimation_id = p_id AND e.genre = 'avis' FOR UPDATE;
    IF v_etat = 'envoye' OR v_statut = 'envoye' THEN RETURN 'deja_envoye'; END IF;
    IF v_etat <> 'brouillon' AND NOT (v_etat = 'pret' AND COALESCE(v_statut, '') = 'brouillon_outlook') THEN RETURN 'autre_onglet'; END IF;
    IF v_rouvert IS NOT NULL THEN RETURN 'deja_rouvert'; END IF;
    UPDATE public.estimation_envois SET etat = 'pret', le = now(), rouvert_le = now() WHERE estimation_id = p_id AND genre = 'avis';
    UPDATE public.estimation_avis SET statut = 'a_faire', valide_le = NULL WHERE estimation_id = p_id AND statut = 'brouillon_outlook';
    INSERT INTO public.estimation_envois_journal (estimation_id, genre, evenement) VALUES (p_id, 'avis', p_choix);
    RETURN 'ok';
  END IF;
  IF p_choix IS NULL OR p_choix NOT IN ('confirme_parti', 'rouvert') THEN RETURN 'valeurs'; END IF;
  IF v_crm THEN
    SELECT e.etat, e.le, e.rouvert_le INTO v_etat, v_le, v_rouvert FROM public.crm_envois e WHERE e.contact_id = p_id AND e.genre = p_genre FOR UPDATE;
  ELSE
    -- La demande d'abord, comme estimation_changer : jamais deux verrous croises.
    PERFORM 1 FROM public.estimation_requests r WHERE r.id = p_id FOR UPDATE;
    SELECT e.etat, e.le, e.rouvert_le INTO v_etat, v_le, v_rouvert FROM public.estimation_envois e WHERE e.estimation_id = p_id AND e.genre = p_genre FOR UPDATE;
  END IF;
  IF v_etat IS NULL THEN RETURN 'valeurs'; END IF;
  IF v_etat = 'envoye' THEN RETURN 'deja_envoye'; END IF;
  IF v_etat = 'brouillon' THEN RETURN 'brouillon_existe'; END IF;
  IF v_etat = 'pret' THEN RETURN 'autre_onglet'; END IF;
  IF v_etat = 'en_cours' AND (p_choix = 'rouvert' OR v_le > now() - interval '15 minutes') THEN RETURN 'envoi_en_cours'; END IF;
  IF p_choix = 'rouvert' AND v_rouvert IS NOT NULL THEN RETURN 'deja_rouvert'; END IF;

  IF v_crm THEN
    UPDATE public.crm_envois SET etat = CASE p_choix WHEN 'rouvert' THEN 'pret' ELSE 'envoye' END, rouvert_le = CASE p_choix WHEN 'rouvert' THEN now() ELSE rouvert_le END
      WHERE contact_id = p_id AND genre = p_genre;
    INSERT INTO public.crm_envois_journal (contact_id, genre, evenement) VALUES (p_id, p_genre, p_choix);
    RETURN 'ok';
  END IF;
  UPDATE public.estimation_envois SET etat = CASE p_choix WHEN 'rouvert' THEN 'pret' ELSE 'envoye' END, rouvert_le = CASE p_choix WHEN 'rouvert' THEN now() ELSE rouvert_le END
    WHERE estimation_id = p_id AND genre = p_genre;
  -- La date de l'e-mail d'affinage est aussi gardee dans la demande.
  IF p_genre = 'affinage' AND p_choix = 'confirme_parti' THEN
    UPDATE public.estimation_requests SET refinement_sent_at = COALESCE(refinement_sent_at, v_le) WHERE id = p_id;
  END IF;
  INSERT INTO public.estimation_envois_journal (estimation_id, genre, evenement) VALUES (p_id, p_genre, p_choix);
  RETURN 'ok';
END;
$$;

REVOKE ALL ON FUNCTION public.estimation_facture_sans_vente() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.estimation_vente_sans_facture() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.estimation_changer(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.envoi_trancher(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.estimation_changer(uuid, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.envoi_trancher(uuid, text, text) TO service_role;

-- ---------------------------------------------------------------------
-- 7. Tarifs decides par Julien le 27 dec. 2026 ; un tarif deja regle reste
--    comme il est. Table absente (SQL des reglages non lance) : rien.
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.reglages_prix') IS NOT NULL THEN
    INSERT INTO public.reglages_prix (genre, cle, valeur) VALUES
      ('montant', 'visite_appartement_ht', 350),
      ('montant', 'visite_maison_ht', 500),
      ('montant', 'visite_grand_ht', 650),
      ('divers', 'visite_tva', 17)
    ON CONFLICT (genre, cle) DO NOTHING;
  END IF;
END $$;

COMMIT;

-- Controle (lecture seule) : tout doit dire « present ». Ce qui manque est
-- ecrit « absent », sans jamais arreter la requete.
WITH t(nom, journal) AS (VALUES
  ('estimation_visite_journal', true), ('estimation_envois', false), ('estimation_envois_journal', true),
  ('estimation_raisons_journal', true), ('crm_envois', false), ('crm_envois_journal', true)
), k(tbl, col) AS (VALUES
  ('estimation_visite_journal', 'id'), ('estimation_visite_journal', 'estimation_id'), ('estimation_visite_journal', 'evenement'), ('estimation_visite_journal', 'le'), ('estimation_visite_journal', 'numero_facture'),
  ('estimation_envois', 'estimation_id'), ('estimation_envois', 'genre'), ('estimation_envois', 'etat'), ('estimation_envois', 'le'), ('estimation_envois', 'rouvert_le'),
  ('estimation_envois_journal', 'id'), ('estimation_envois_journal', 'estimation_id'), ('estimation_envois_journal', 'genre'), ('estimation_envois_journal', 'evenement'), ('estimation_envois_journal', 'le'),
  ('estimation_raisons_journal', 'id'), ('estimation_raisons_journal', 'estimation_id'), ('estimation_raisons_journal', 'ancienne'), ('estimation_raisons_journal', 'nouvelle'), ('estimation_raisons_journal', 'le'),
  ('crm_envois', 'contact_id'), ('crm_envois', 'genre'), ('crm_envois', 'etat'), ('crm_envois', 'le'), ('crm_envois', 'rouvert_le'),
  ('crm_envois_journal', 'id'), ('crm_envois_journal', 'contact_id'), ('crm_envois_journal', 'genre'), ('crm_envois_journal', 'evenement'), ('crm_envois_journal', 'le'),
  ('email_log', 'copie_envoyes')
), f(sig) AS (VALUES ('public.estimation_changer(uuid,text,text,text,text)'), ('public.envoi_trancher(uuid,text,text)')
), g(nom, tbl) AS (VALUES ('estimation_facture_sans_vente', 'estimation_visite_journal'), ('estimation_vente_sans_facture', 'estimation_requests')
), c(nom, tbl, valeur) AS (VALUES
  ('estimation_visite_journal_evenement_check', 'estimation_visite_journal', 'tarif_confirme'),
  ('estimation_visite_journal_numero_check', 'estimation_visite_journal', 'numero_facture'),
  ('estimation_envois_journal_evenement_check', 'estimation_envois_journal', 'brouillon_abandonne'),
  ('estimation_envois_genre_check', 'estimation_envois', 'relance_valeur_6m'),
  ('estimation_envois_etat_check', 'estimation_envois', 'non_confirme'),
  ('crm_envois_etat_check', 'crm_envois', 'non_confirme'))
SELECT verification, CASE WHEN ok THEN 'present' ELSE 'absent' END AS resultat
FROM (
  SELECT 1 AS n, 'table ' || nom AS verification, to_regclass('public.' || nom) IS NOT NULL AS ok FROM t
  UNION ALL
  SELECT 2, 'colonne ' || tbl || '.' || col, EXISTS (SELECT 1 FROM information_schema.columns i WHERE i.table_schema = 'public' AND i.table_name = tbl AND i.column_name = col) FROM k
  UNION ALL
  SELECT 3, 'RLS activee sur ' || nom, COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.' || nom)), false) FROM t
  UNION ALL
  SELECT 4, 'aucun droit pour ' || r || ' sur ' || nom, COALESCE(NOT has_table_privilege(r, to_regclass('public.' || nom), 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'), false) FROM t, (VALUES ('anon'), ('authenticated')) x(r)
  UNION ALL
  SELECT 5, 'lecture et ajout par le serveur sur ' || nom, COALESCE(has_table_privilege('service_role', to_regclass('public.' || nom), 'SELECT') AND has_table_privilege('service_role', to_regclass('public.' || nom), 'INSERT'), false) FROM t
  UNION ALL
  SELECT 6, 'aucune modification ni suppression par le serveur sur ' || nom, COALESCE(NOT has_table_privilege('service_role', to_regclass('public.' || nom), 'UPDATE, DELETE, TRUNCATE'), false) FROM t WHERE journal
  UNION ALL
  SELECT 7, 'modification permise, suppression refusee au serveur sur ' || nom, COALESCE(has_table_privilege('service_role', to_regclass('public.' || nom), 'UPDATE') AND NOT has_table_privilege('service_role', to_regclass('public.' || nom), 'DELETE, TRUNCATE'), false) FROM t WHERE NOT journal
  UNION ALL
  SELECT 8, 'une seule ligne par e-mail dans ' || nom, EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('public.' || nom) AND contype = 'p' AND array_length(conkey, 1) = 2) FROM t WHERE NOT journal
  UNION ALL
  SELECT 9, 'liste a jour dans ' || nom, EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('public.' || tbl) AND conname = nom AND pg_get_constraintdef(oid) LIKE '%' || valeur || '%') FROM c
  UNION ALL
  SELECT 10, 'fonction ' || sig || ', serveur seulement', COALESCE(has_function_privilege('service_role', to_regprocedure(sig), 'EXECUTE') AND NOT has_function_privilege('anon', to_regprocedure(sig), 'EXECUTE') AND NOT has_function_privilege('authenticated', to_regprocedure(sig), 'EXECUTE'), false) FROM f
  UNION ALL
  SELECT 11, 'declencheur ' || nom || ' (jamais Vente et Facturee)', EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = to_regclass('public.' || tbl) AND tgname = nom AND tgenabled <> 'D') FROM g
  UNION ALL
  SELECT 12, 'tarifs de la visite : les quatre valeurs', CASE WHEN to_regclass('public.reglages_prix') IS NULL THEN false ELSE
    (xpath('/row/c/text()', query_to_xml('SELECT count(*) AS c FROM public.reglages_prix WHERE (genre, cle) IN ((''montant'', ''visite_appartement_ht''), (''montant'', ''visite_maison_ht''), (''montant'', ''visite_grand_ht''), (''divers'', ''visite_tva'')) AND valeur > 0', false, true, '')))[1]::text = '4' END
) verif
ORDER BY n, verification;

-- RETOUR EN ARRIERE (dates de facturation, de visite et d'envoi, choix et
-- historique des raisons perdus ; les tarifs restent dans reglages_prix, car
-- Julien a pu les changer depuis) :
-- BEGIN;
-- DROP TRIGGER IF EXISTS estimation_vente_sans_facture ON public.estimation_requests;
-- DROP FUNCTION IF EXISTS public.estimation_changer(uuid, text, text, text, text);
-- DROP FUNCTION IF EXISTS public.envoi_trancher(uuid, text, text);
-- DROP TABLE IF EXISTS public.crm_envois_journal;
-- DROP TABLE IF EXISTS public.crm_envois;
-- DROP TABLE IF EXISTS public.estimation_raisons_journal;
-- DROP TABLE IF EXISTS public.estimation_envois_journal;
-- DROP TABLE IF EXISTS public.estimation_envois;
-- DROP TABLE IF EXISTS public.estimation_visite_journal;
-- DROP FUNCTION IF EXISTS public.estimation_vente_sans_facture();
-- DROP FUNCTION IF EXISTS public.estimation_facture_sans_vente();
-- ALTER TABLE IF EXISTS public.email_log DROP COLUMN IF EXISTS copie_envoyes;
-- COMMIT;
