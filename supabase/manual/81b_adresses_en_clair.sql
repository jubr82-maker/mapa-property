-- =====================================================================
-- SQL 81b : retirer les adresses en clair des preferences e-mail
-- (audit du 28 dec. 2026, defaut A12, seconde moitie)
--
-- A QUOI IL SERT
--   Apres la reprise, chaque ligne de email_preferences porte l'empreinte et
--   le texte chiffre de l'adresse. L'adresse en clair ne sert plus.
--
-- CE QU'IL CHANGE
--   - copie des adresses dans email_preferences_sauvegarde_81b (aucun droit
--     pour un visiteur ni un compte connecte) ;
--   - colonne email videe quand l'empreinte et le texte chiffre sont la ;
--   - meme regle, automatique, pour chaque nouvelle ligne.
--
-- CE QU'IL NE CHANGE PAS
--   Aucun choix, aucun lien, aucun droit. Une ligne ecrite un jour sans la cle
--   garde son adresse en clair, et la reprise la chiffrera.
--
-- QUAND LE LANCER, dans cet ordre exact :
--   1. site en ligne, avec aRefuse et contactDepuisInscription (lib/crm) lus
--      par lirePreference : demande faite au lot 1, voir
--      docs/audit-20261228/etat-lot-5.md. SANS CELA, NE PAS LANCER : un refus
--      ne serait plus vu par les relances ;
--   2. SQL 81 ;
--   3. scripts/chiffrer-preferences.mts : essai, puis --appliquer, puis un
--      nouvel essai (attendu : 0 a chiffrer) ;
--   4. ce fichier. Il s'arrete tout seul s'il reste une ligne non reprise.
--
-- COMMENT VERIFIER : le tableau final, trois lignes OK.
-- COMMENT REVENIR EN ARRIERE : voir la fin du fichier (en commentaire).
--
-- Relancable sans risque. Coller le fichier ENTIER dans l'editeur SQL de
-- Supabase, puis Run.
-- =====================================================================
BEGIN;

DO $$
DECLARE
  n INTEGER;
BEGIN
  IF to_regclass('public.email_preferences_jetons') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 81.';
  END IF;
  SELECT count(*) INTO n FROM public.email_preferences WHERE email_empreinte IS NULL OR email_chiffre IS NULL;
  IF n > 0 THEN
    RAISE EXCEPTION '% ligne(s) pas encore chiffree(s) : lancer d''abord scripts/chiffrer-preferences.mts --appliquer.', n;
  END IF;
  IF to_regclass('public.email_preferences_sauvegarde_81b') IS NULL THEN
    CREATE TABLE public.email_preferences_sauvegarde_81b AS SELECT id, email FROM public.email_preferences WHERE email IS NOT NULL;
  END IF;
END $$;
ALTER TABLE public.email_preferences_sauvegarde_81b ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.email_preferences_sauvegarde_81b FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.email_preferences_sauvegarde_81b TO service_role;

CREATE OR REPLACE FUNCTION public.email_preferences_proteger_adresse()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.email_empreinte IS NOT NULL AND NEW.email_chiffre IS NOT NULL THEN
    NEW.email := NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.email_preferences_proteger_adresse() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS email_preferences_proteger_adresse ON public.email_preferences;
CREATE TRIGGER email_preferences_proteger_adresse
  BEFORE INSERT OR UPDATE ON public.email_preferences
  FOR EACH ROW EXECUTE FUNCTION public.email_preferences_proteger_adresse();

UPDATE public.email_preferences SET email = NULL WHERE email IS NOT NULL;

COMMIT;

NOTIFY pgrst, 'reload schema';

SELECT 'aucune adresse en clair' AS point, CASE WHEN NOT EXISTS (SELECT 1 FROM public.email_preferences WHERE email IS NOT NULL) THEN 'OK' ELSE 'ERREUR' END AS resultat
UNION ALL
SELECT 'regle automatique active', CASE WHEN EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.email_preferences'::regclass AND tgname = 'email_preferences_proteger_adresse' AND tgenabled <> 'D') THEN 'OK' ELSE 'ERREUR' END
UNION ALL
SELECT 'copie protegee', CASE WHEN NOT has_table_privilege('anon', 'public.email_preferences_sauvegarde_81b', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.email_preferences_sauvegarde_81b', 'SELECT') THEN 'OK' ELSE 'ERREUR' END;

-- ---------------------------------------------------------------------
-- A LA FIN (une page de preferences ouverte avec succes) : supprimer les
-- copies en clair. Definitif.
--   DROP TABLE IF EXISTS public.email_preferences_sauvegarde_81b;
--   DROP TABLE IF EXISTS public.email_preferences_sauvegarde_81;
--
-- RETOUR EN ARRIERE (tant que la copie existe) :
--   BEGIN;
--   DROP TRIGGER IF EXISTS email_preferences_proteger_adresse ON public.email_preferences;
--   UPDATE public.email_preferences ep SET email = s.email
--     FROM public.email_preferences_sauvegarde_81b s WHERE s.id = ep.id;
--   COMMIT;
--   Une adresse arrivee apres ce fichier reste seulement chiffree : le site la lit.
-- ---------------------------------------------------------------------
