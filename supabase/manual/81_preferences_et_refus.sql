-- =====================================================================
-- SQL 81 : liens de desinscription proteges, et un « non » qui vaut partout
-- (audit du 28 dec. 2026, defauts A12, G3 et G35)
--
-- A QUOI IL SERT
--   1. La table email_preferences garde en clair le jeton du lien de
--      desinscription de chaque personne. Qui lirait la table pourrait changer
--      les choix de tout le monde. La base ne gardera plus que l'empreinte de
--      chaque jeton. LES LIENS DEJA ENVOYES CONTINUENT DE MARCHER.
--   2. Un « non » clique dans une campagne est note sur toutes les fiches de la
--      meme adresse, et reste possible apres 12 mois. Un « oui » trop ancien
--      est toujours refuse.
--   3. Deux colonnes pour l'adresse protegee (empreinte et texte chiffre),
--      remplies par le site et par scripts/chiffrer-preferences.mts.
--
-- CE QU'IL CHANGE
--   - copie de email_preferences dans email_preferences_sauvegarde_81 (aucun
--     droit pour un visiteur ni un compte connecte ; lecture par la cle
--     serveur, sinon la sauvegarde de la nuit echouerait) ;
--   - email_preferences : colonne id (nouvelle cle), jetons remplaces par leur
--     empreinte dans la table email_preferences_jetons ;
--   - trois fonctions refaites : email_preferences_get, email_preferences_set
--     (memes entrees, memes reponses) et email_choix_enregistrer.
--
-- CE QU'IL NE CHANGE PAS
--   Aucun choix deja fait, aucune adresse, aucune adresse de page, aucun droit
--   du public (trois fonctions par jeton, rien d'autre).
--
-- QUAND LE LANCER : APRES la mise en ligne du site. L'ancien site ne saurait
-- plus creer le lien des nouveaux e-mails.
-- Puis, dans cet ordre : scripts/chiffrer-preferences.mts (essai, puis
-- --appliquer), puis le SQL 81b.
--
-- COMMENT VERIFIER : le tableau final, sept lignes OK. Ouvrir ensuite le lien
-- « Gerer mes preferences » d'un ancien e-mail recu : la page s'affiche.
--
-- COMMENT REVENIR EN ARRIERE : voir la fin du fichier (en commentaire).
--
-- ATTENTION : la copie garde les anciens jetons en clair. La supprimer une fois
-- la verification faite (ligne en fin de fichier).
--
-- Relancable sans risque. Coller le fichier ENTIER dans l'editeur SQL de
-- Supabase, puis Run.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.email_preferences') IS NULL OR to_regclass('public.email_envoi_destinataires') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord les SQL 44 et 60.';
  END IF;
  -- 1. Copie de sauvegarde, une seule fois.
  IF to_regclass('public.email_preferences_sauvegarde_81') IS NULL THEN
    CREATE TABLE public.email_preferences_sauvegarde_81 AS TABLE public.email_preferences;
  END IF;
END $$;
ALTER TABLE public.email_preferences_sauvegarde_81 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_preferences_sauvegarde_81 FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.email_preferences_sauvegarde_81 TO service_role;

-- 2. Nouvelle cle, jeton facultatif, adresse protegee.
ALTER TABLE public.email_preferences
  ADD COLUMN IF NOT EXISTS id UUID NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS email_empreinte TEXT,
  ADD COLUMN IF NOT EXISTS email_chiffre TEXT;
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint k JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
    WHERE k.conrelid = 'public.email_preferences'::regclass AND k.contype = 'p' AND a.attname = 'id'
  ) THEN
    ALTER TABLE public.email_preferences DROP CONSTRAINT IF EXISTS email_preferences_pkey;
    ALTER TABLE public.email_preferences ADD CONSTRAINT email_preferences_pkey PRIMARY KEY (id);
  END IF;
END $$;
ALTER TABLE public.email_preferences ALTER COLUMN token DROP NOT NULL;
ALTER TABLE public.email_preferences ALTER COLUMN email DROP NOT NULL;
ALTER TABLE public.email_preferences DROP CONSTRAINT IF EXISTS email_preferences_adresse_protegee;
ALTER TABLE public.email_preferences ADD CONSTRAINT email_preferences_adresse_protegee CHECK (
  (email_empreinte IS NULL OR email_empreinte LIKE 'h1:%')
  AND (email_chiffre IS NULL OR email_chiffre LIKE 'f1:%')
  AND (email IS NOT NULL OR (email_empreinte IS NOT NULL AND email_chiffre IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS email_preferences_empreinte ON public.email_preferences (email_empreinte) WHERE email_empreinte IS NOT NULL;

-- 3. Empreintes des jetons (SHA-256), plusieurs liens possibles par personne.
CREATE TABLE IF NOT EXISTS public.email_preferences_jetons (
  jeton_empreinte TEXT PRIMARY KEY CHECK (jeton_empreinte ~ '^[0-9a-f]{64}$'),
  preference_id   UUID NOT NULL REFERENCES public.email_preferences (id) ON DELETE CASCADE,
  cree_le         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS email_preferences_jetons_preference ON public.email_preferences_jetons (preference_id);
ALTER TABLE public.email_preferences_jetons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_preferences_jetons FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.email_preferences_jetons TO service_role;

-- Jeton ecrit par le site : garde en empreinte, puis efface de la ligne.
CREATE OR REPLACE FUNCTION public.email_preferences_proteger_jeton()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.email_preferences_jetons (jeton_empreinte, preference_id)
  VALUES (encode(sha256(convert_to(NEW.token, 'UTF8')), 'hex'), NEW.id)
  ON CONFLICT (jeton_empreinte) DO NOTHING;
  UPDATE public.email_preferences SET token = NULL WHERE id = NEW.id;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.email_preferences_proteger_jeton() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS email_preferences_proteger_jeton ON public.email_preferences;
CREATE TRIGGER email_preferences_proteger_jeton
  AFTER INSERT OR UPDATE OF token ON public.email_preferences
  FOR EACH ROW WHEN (NEW.token IS NOT NULL)
  EXECUTE FUNCTION public.email_preferences_proteger_jeton();

-- Jetons deja envoyes : le declencheur garde leur empreinte et les efface.
UPDATE public.email_preferences SET token = token WHERE token IS NOT NULL;

-- 4. Porte publique : le jeton du lien est cherche par son empreinte.
CREATE OR REPLACE FUNCTION public.email_preferences_get(p_token TEXT)
RETURNS TABLE (email TEXT, topics TEXT[], unsubscribed_all BOOLEAN, unsubscribed_at TIMESTAMPTZ)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(ep.email, ep.email_chiffre), ep.topics, ep.unsubscribed_all, ep.unsubscribed_at
  FROM public.email_preferences_jetons j
  JOIN public.email_preferences ep ON ep.id = j.preference_id
  WHERE p_token ~ '^[A-Za-z0-9_-]{32}$' AND j.jeton_empreinte = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.email_preferences_set(p_token TEXT, p_topics TEXT[], p_unsubscribe_all BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_topics TEXT[];
  v_count  INTEGER;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[A-Za-z0-9_-]{32}$' THEN
    RETURN false;
  END IF;
  -- Sujets de la liste fermee seulement ; desinscription totale = aucun sujet.
  SELECT COALESCE(array_agg(t ORDER BY t), ARRAY[]::TEXT[]) INTO v_topics
  FROM unnest(COALESCE(p_topics, ARRAY[]::TEXT[])) AS t
  WHERE t IN ('biens', 'offmarket', 'journal', 'marche');
  UPDATE public.email_preferences
  SET topics           = CASE WHEN COALESCE(p_unsubscribe_all, false) THEN ARRAY[]::TEXT[] ELSE v_topics END,
      unsubscribed_all = COALESCE(p_unsubscribe_all, false),
      unsubscribed_at  = CASE WHEN COALESCE(p_unsubscribe_all, false) THEN now() ELSE NULL END,
      updated_at       = now()
  WHERE id = (SELECT j.preference_id FROM public.email_preferences_jetons j WHERE j.jeton_empreinte = encode(sha256(convert_to(p_token, 'UTF8')), 'hex'));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count = 1;
END;
$$;

-- 5. Choix d'une campagne. « non » : toutes les fiches de la meme adresse, sans
-- limite de temps. « oui » : la fiche du destinataire seulement, 12 mois, et
-- jamais apres un refus donne sur une fiche de la meme adresse.
-- Renvoie : 'oui', 'non', 'refus' (deja refuse), 'expire' ou 'inconnu'.
CREATE OR REPLACE FUNCTION public.email_choix_enregistrer(p_jeton TEXT, p_choix TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_dest RECORD;
  v_empreinte TEXT;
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
  IF (v_dest.jeton_expire_le IS NULL OR v_dest.jeton_expire_le < now()) AND p_choix = 'oui' THEN
    RETURN 'expire';
  END IF;
  SELECT c.empreinte_email INTO v_empreinte FROM public.crm_contacts c WHERE c.id = v_dest.contact_id;
  v_refus := EXISTS (
    SELECT 1 FROM public.crm_contacts c
    WHERE c.consentement_offres IS FALSE AND (c.id = v_dest.contact_id OR (v_empreinte IS NOT NULL AND c.empreinte_email = v_empreinte))
  );
  IF v_refus AND p_choix = 'oui' THEN
    INSERT INTO public.journal_acces_conformite (qui, objet, action, cible_id, detail)
    VALUES ('lien_signe', 'contact', 'accord_envois', v_dest.contact_id, 'refus_deja_donne');
    RETURN 'refus';
  END IF;
  UPDATE public.email_envoi_destinataires SET choix = p_choix, choix_le = now() WHERE id = v_dest.id;
  UPDATE public.crm_contacts
     SET consentement_offres = (p_choix = 'oui'), consentement_le = current_date, consentement_a_demander = false
   WHERE id = v_dest.contact_id OR (p_choix = 'non' AND v_empreinte IS NOT NULL AND empreinte_email = v_empreinte);
  INSERT INTO public.journal_acces_conformite (qui, objet, action, cible_id, detail)
  VALUES ('lien_signe', 'contact', CASE WHEN p_choix = 'oui' THEN 'accord_envois' ELSE 'refus_envois' END, v_dest.contact_id, 'choix_par_lien');
  RETURN p_choix;
END;
$$;

REVOKE ALL ON FUNCTION public.email_preferences_get(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.email_preferences_set(TEXT, TEXT[], BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.email_choix_enregistrer(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.email_preferences_get(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.email_preferences_set(TEXT, TEXT[], BOOLEAN) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.email_choix_enregistrer(TEXT, TEXT) TO anon, authenticated, service_role;

COMMIT;

-- Le site voit tout de suite les nouvelles colonnes.
NOTIFY pgrst, 'reload schema';

-- ---------------------------------------------------------------------
-- Tableau final (des noms et des etats seulement, aucune donnee)
-- ---------------------------------------------------------------------
WITH points(ordre, point, ok) AS (
  SELECT 1, 'copie protegee',
         (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.email_preferences_sauvegarde_81'::regclass)
         AND NOT has_table_privilege('anon', 'public.email_preferences_sauvegarde_81', 'SELECT')
         AND NOT has_table_privilege('authenticated', 'public.email_preferences_sauvegarde_81', 'SELECT')
  UNION ALL
  SELECT 2, 'aucun jeton en clair dans email_preferences', NOT EXISTS (SELECT 1 FROM public.email_preferences WHERE token IS NOT NULL)
  UNION ALL
  SELECT 3, 'chaque lien deja envoye marche encore',
         NOT EXISTS (SELECT 1 FROM public.email_preferences_sauvegarde_81 s
                      JOIN public.email_preferences ep ON ep.email = s.email
                     WHERE s.token IS NOT NULL AND NOT EXISTS (
                       SELECT 1 FROM public.email_preferences_jetons j WHERE j.preference_id = ep.id AND j.jeton_empreinte = encode(sha256(convert_to(s.token, 'UTF8')), 'hex')))
  UNION ALL
  SELECT 4, 'empreintes fermees au public',
         (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.email_preferences_jetons'::regclass)
         AND NOT has_table_privilege('anon', 'public.email_preferences_jetons', 'SELECT')
         AND NOT has_table_privilege('authenticated', 'public.email_preferences_jetons', 'SELECT')
  UNION ALL
  SELECT 5, 'declencheur des jetons actif',
         EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.email_preferences'::regclass AND tgname = 'email_preferences_proteger_jeton' AND tgenabled <> 'D')
  UNION ALL
  SELECT 6, 'email_preferences toujours fermee au public',
         NOT has_table_privilege('anon', 'public.email_preferences', 'SELECT') AND NOT has_table_privilege('anon', 'public.email_preferences', 'UPDATE')
  UNION ALL
  SELECT 7, 'trois portes publiques par jeton',
         has_function_privilege('anon', 'public.email_preferences_get(text)', 'EXECUTE')
         AND has_function_privilege('anon', 'public.email_preferences_set(text,text[],boolean)', 'EXECUTE')
         AND has_function_privilege('anon', 'public.email_choix_enregistrer(text,text)', 'EXECUTE')
)
SELECT point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat FROM points ORDER BY ordre;

-- ---------------------------------------------------------------------
-- A LA FIN (tableau OK et un ancien lien ouvert avec succes) : supprimer la
-- copie, qui garde les anciens jetons en clair. Definitif.
--   DROP TABLE IF EXISTS public.email_preferences_sauvegarde_81;
--
-- RETOUR EN ARRIERE (seulement en cas de probleme, tant que la copie existe et
-- AVANT le SQL 81b). Les liens crees depuis le SQL 81 ne marcheront plus ; les
-- choix faits depuis sont gardes.
--   BEGIN;
--   DROP TRIGGER IF EXISTS email_preferences_proteger_jeton ON public.email_preferences;
--   UPDATE public.email_preferences ep SET token = s.token
--     FROM public.email_preferences_sauvegarde_81 s WHERE s.email = ep.email;
--   COMMIT;
--   Puis relancer, dans supabase/sql/44_etape0.sql, les deux fonctions
--   email_preferences_get et email_preferences_set, et dans
--   supabase/sql/60_emails_crm.sql la fonction email_choix_enregistrer.
--   Les colonnes ajoutees et la table des empreintes peuvent rester.
-- ---------------------------------------------------------------------
