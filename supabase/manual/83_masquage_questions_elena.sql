-- =====================================================================
-- SQL 83 : masquer mieux les anciennes questions posees a Elena
-- (audit du 28 dec. 2026, defauts B1 et B12)
--
-- A QUOI IL SERT
--   Le site masque les numeros de telephone d'une question avant de
--   l'enregistrer. L'ancienne regle en laissait passer (« 621 - 123 - 456 »,
--   « 621,123,456 »). Le code du site est corrige ; ce fichier corrige la
--   copie de la regle dans la base (fonction pii_mask du SQL 45) et masque
--   les lignes deja enregistrees.
--
-- CE QU'IL CHANGE
--   1. La fonction pii_mask : six regles de telephone en plus, les anciennes
--      regles gardees telles quelles.
--   2. La fonction elena_mask_logs : elle lit aussi la reponse d'Elena.
--   3. Les lignes de chatbot_logs (question, answer) et de elena_unanswered
--      (question_masked) ou une donnee personnelle est reconnue. Avant, leur
--      ancien texte est copie dans elena_textes_sauvegarde_83 (regles d'acces
--      actives, aucun droit pour un visiteur ni pour un compte connecte,
--      lecture par la cle serveur pour la sauvegarde de la nuit).
--
-- CE QU'IL NE CHANGE PAS
--   Aucune ligne effacee, aucune regle d'acces, aucune duree. La duree de
--   conservation de elena_unanswered est une decision de Julien (fin du
--   fichier).
--
-- QUAND
--   Quand vous voulez, avant ou apres la mise en ligne. Le SQL 45 doit deja
--   etre lance ; sinon ce fichier cree lui-meme les deux fonctions.
--
-- COMMENT VERIFIER
--   Le tableau final : quatre lignes, toutes OK.
--
-- COMMENT REVENIR EN ARRIERE
--   Voir la fin du fichier (en commentaire).
--
-- ATTENTION : la copie est EN CLAIR. La supprimer apres verification (ligne
-- en fin de fichier).
--
-- Relancable sans risque : un texte deja masque ne change plus, et une copie
-- deja faite n'est jamais ecrasee. Coller le fichier ENTIER dans l'editeur
-- SQL de Supabase, puis Run.
-- =====================================================================
BEGIN;

-- ---------------------------------------------------------------------
-- 1. Regles de masquage. Meme ordre que lib/security/mask-pii.ts. Les six
--    regles ajoutees sont marquees « audit ».
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.pii_mask(p_text TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $mask$
DECLARE
  s TEXT := p_text;
BEGIN
  IF s IS NULL THEN
    RETURN NULL;
  END IF;
  s := regexp_replace(s, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g');
  s := regexp_replace(s, '\y(?=[A-Z]{2}\d{2}[A-Z0-9 ]{0,32}\d)[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\y', '[iban]', 'gi');
  s := regexp_replace(s, '\y(num[eé]ro de compte|n[°o] de compte|compte bancaire|account (?:number|no\.?)|bank account|kontonummer|konto(?:nr\.?)?)(?![a-z])\s*:?\s*[A-Z0-9][A-Z0-9 .-]{5,}', '\1 [iban]', 'gi');
  s := regexp_replace(s, '\y\d{1,4}\s?(?:bis|ter|[a-z])?,?\s+(?:rue|route|avenue|av\.|boulevard|bd|chemin|place|all[ée]e|impasse|quai|cit[ée]|square|street|st\.|road|rd\.|lane|drive)\y[^,.;\n]{0,60}(?:,?\s*(?:L-?)?\d{4,5}\s+[[:alpha:]][[:alpha:]-]+(?:[ -][[:alpha:]][[:alpha:]-]+)*)?', '[adresse]', 'gi');
  s := regexp_replace(s, '\y[A-ZÄÖÜ][[:alpha:]-]*(?:stra(?:ss|ß)e|str\.|weg|platz|gasse|allee|ring|damm)\s+\d{1,4}\s?[a-z]?\y(?:,?\s*(?:L-?)?\d{4,5}\s+[A-ZÄÖÜ][[:alpha:]-]+)?', '[adresse]', 'g');
  s := regexp_replace(s, '\y\d{1,4}[A-Za-z]?\s+(?:[A-Z][[:alpha:]''-]+\s+){1,3}(?:Street|St\.|Road|Rd\.|Avenue|Lane|Drive|Way|Close|Court)\y', '[adresse]', 'g');
  s := regexp_replace(s, '\yL-\d{4}\s+[A-ZÀ-Ü][[:alpha:]-]+', '[adresse]', 'g');
  s := regexp_replace(s, '(?<![+\d])\y(?!00)\d(?:[ .-]?\d){11,}\y', '[iban]', 'g');
  -- audit : indicatif (+352, 00352), tout separateur
  s := regexp_replace(s, '(?:\+|\y00(?!0))[^[:alnum:]€$£%]{0,3}\d(?:[^[:alnum:]€$£%]{0,3}\d){7,14}', '[téléphone]', 'g');
  -- audit : portable luxembourgeois (« 621 - 123 - 456 »), jamais « 621 000 »
  s := regexp_replace(s, '(?<![[:alnum:]])(?!6[2-9][18][ .]?000)6[^[:alnum:]€$£%]{0,3}[2-9][^[:alnum:]€$£%]{0,3}[18](?:[^[:alnum:]€$£%]{0,3}\d){6}(?!\d)', '[téléphone]', 'g');
  -- audit : numero national qui commence par 0 (« 06 / 12 / 34 / 56 / 78 »)
  s := regexp_replace(s, '(?<![[:alnum:]])0[^[:alnum:]€$£%]{0,3}[1-9](?:[^[:alnum:]€$£%]{0,3}\d){7,9}(?!\d)', '[téléphone]', 'g');
  -- audit : fixe a 8 chiffres (« 26 - 123 - 456 »), jamais « 250 000 - 300 000 »
  s := regexp_replace(s, '(?<![[:alnum:].,])(?!\d{3}[ .]\d{3})2\d(?:[^[:alnum:]€$£%]{0,3}\d){6}(?!\d)(?!\s*(?:€|eur|m2|m²|%|k€))', '[téléphone]', 'gi');
  -- audit : deux par deux (« 51 - 23 - 45 »)
  s := regexp_replace(s, '(?<![[:alnum:].,])[2-9]\d(?:[^[:alnum:]€$£%]{1,3}\d{2}){2,3}(?![[:alnum:]])(?!\s*(?:€|eur|m2|m²|%|k€))', '[téléphone]', 'gi');
  -- audit : six chiffres colles qui ne sont pas un prix rond (« 261234 »)
  s := regexp_replace(s, '(?<![[:alnum:].,/-])[2-9]\d{3}(?!00|50)\d{2}(?![[:alnum:]])(?!\s*(?:€|eur|m2|m²|%|k€))', '[téléphone]', 'gi');
  s := regexp_replace(s, '(?:\+|\y00)?\d(?:[\s./-]?\(?\d\)?){7,14}(?!\s*(?:€|eur\y|euros?\y|chf\y|\$|£|m2|m²|ha\y|k€|%))', '[téléphone]', 'gi');
  s := regexp_replace(s, '(?<![\d.,])\y\d{2}[ .]\d{2}[ .]\d{2}(?:[ .]\d{1,2})?\y(?![ .]?\d)(?!\s*(?:€|eur\y|euros?\y|m2|m²|%))', '[téléphone]', 'gi');
  s := regexp_replace(s, '\y(je m[''’]appelle|mon nom est|mon nom c''est|moi c''est|mon pr[ée]nom est|je suis monsieur|je suis madame|ich heiße|ich heisse|mein name ist|mein vorname ist|ich bin herr|ich bin frau|my name is|my name''s|i am called|i''m called|this is mr\.?|this is mrs\.?|this is ms\.?)\s+[[:alpha:]''’-]+(?:\s+(?!(?:et|and|und|je|i|ich)\y)[[:alpha:]][[:alpha:]''’-]+){0,2}', '\1 [nom]', 'gi');
  s := regexp_replace(s, '\y(I''m|I am|Ich bin|ich bin|Je suis|je suis)\s+(?!(?:Luxembourg|Luxemburg|MAPA|Eléna|Elena|Käufer|Verkäufer|Mieter|Vermieter|Eigentümer|Interessent|Interessentin)\y)[A-ZÀ-ÖØ-Þ][[:alpha:]''’-]+(?:\s+[A-ZÀ-ÖØ-Þ][[:alpha:]''’-]+)?', '\1 [nom]', 'g');
  RETURN s;
END;
$mask$;

CREATE OR REPLACE FUNCTION public.elena_mask_logs()
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  IF to_regclass('public.chatbot_logs') IS NULL THEN
    RETURN 0;
  END IF;
  UPDATE public.chatbot_logs
  SET question = public.pii_mask(question), answer = public.pii_mask(answer)
  WHERE question IS DISTINCT FROM public.pii_mask(question)
     OR answer IS DISTINCT FROM public.pii_mask(answer);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.pii_mask(TEXT) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.elena_mask_logs() FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Copie des seuls textes qui vont changer
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.elena_textes_sauvegarde_83 (
  origine   TEXT NOT NULL,
  ligne     TEXT NOT NULL,
  champ     TEXT NOT NULL,
  ancien    TEXT,
  copie_le  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (origine, ligne, champ)
);
ALTER TABLE public.elena_textes_sauvegarde_83 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.elena_textes_sauvegarde_83 FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.elena_textes_sauvegarde_83 TO service_role;

-- ---------------------------------------------------------------------
-- 3. Masquage des lignes deja enregistrees
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.chatbot_logs') IS NOT NULL THEN
    INSERT INTO public.elena_textes_sauvegarde_83 (origine, ligne, champ, ancien)
    SELECT 'chatbot_logs', l.id::text, 'question', l.question FROM public.chatbot_logs l
    WHERE l.question IS DISTINCT FROM public.pii_mask(l.question)
    UNION ALL
    SELECT 'chatbot_logs', l.id::text, 'answer', l.answer FROM public.chatbot_logs l
    WHERE l.answer IS DISTINCT FROM public.pii_mask(l.answer)
    ON CONFLICT DO NOTHING;
    PERFORM public.elena_mask_logs();
  END IF;

  IF to_regclass('public.elena_unanswered') IS NOT NULL THEN
    INSERT INTO public.elena_textes_sauvegarde_83 (origine, ligne, champ, ancien)
    SELECT 'elena_unanswered', q.id::text, 'question_masked', q.question_masked FROM public.elena_unanswered q
    WHERE q.question_masked IS DISTINCT FROM left(public.pii_mask(q.question_masked), 500)
    ON CONFLICT DO NOTHING;
    UPDATE public.elena_unanswered
    SET question_masked = left(public.pii_mask(question_masked), 500)
    WHERE question_masked IS DISTINCT FROM left(public.pii_mask(question_masked), 500);
  END IF;
END $$;

COMMIT;

-- ---------------------------------------------------------------------
-- Tableau final (des etats seulement, aucun texte)
-- ---------------------------------------------------------------------
SELECT 'regle : numero a tirets espaces' AS point,
       CASE WHEN public.pii_mask('Rappelez-moi au 621 - 000 - 001') = 'Rappelez-moi au [téléphone]' THEN 'OK' ELSE 'ERREUR' END AS resultat
UNION ALL
SELECT 'regle : un prix reste lisible',
       CASE WHEN public.pii_mask('entre 450 000 et 621 000 €') = 'entre 450 000 et 621 000 €' THEN 'OK' ELSE 'ERREUR' END
UNION ALL
SELECT 'copie protegee',
       CASE WHEN NOT c.relrowsecurity THEN 'ERREUR : regles inactives'
            WHEN has_table_privilege('anon', c.oid, 'SELECT') OR has_table_privilege('authenticated', c.oid, 'SELECT') THEN 'ERREUR : lisible'
            ELSE 'OK' END
FROM pg_class c WHERE c.oid = to_regclass('public.elena_textes_sauvegarde_83')
UNION ALL
SELECT 'fonctions fermees au public',
       CASE WHEN has_function_privilege('anon', 'public.pii_mask(text)', 'EXECUTE') OR has_function_privilege('anon', 'public.elena_mask_logs()', 'EXECUTE') THEN 'ERREUR' ELSE 'OK' END;

-- ---------------------------------------------------------------------
-- APRES VERIFICATION : supprimer la copie en clair. Definitif.
--   DROP TABLE IF EXISTS public.elena_textes_sauvegarde_83;
--
-- DUREE DE elena_unanswered (decision de Julien, aujourd'hui sans limite) :
-- choisir le nombre de mois, puis executer cette ligne avec ce nombre.
--   DELETE FROM public.elena_unanswered WHERE created_at < now() - INTERVAL 'N months';
--
-- RETOUR EN ARRIERE (tant que la copie existe) :
--   UPDATE public.chatbot_logs l SET question = s.ancien FROM public.elena_textes_sauvegarde_83 s
--     WHERE s.origine = 'chatbot_logs' AND s.champ = 'question' AND s.ligne = l.id::text;
--   UPDATE public.chatbot_logs l SET answer = s.ancien FROM public.elena_textes_sauvegarde_83 s
--     WHERE s.origine = 'chatbot_logs' AND s.champ = 'answer' AND s.ligne = l.id::text;
--   UPDATE public.elena_unanswered q SET question_masked = s.ancien FROM public.elena_textes_sauvegarde_83 s
--     WHERE s.origine = 'elena_unanswered' AND s.ligne = q.id::text;
--   Puis relancer la partie « pii_mask » et « elena_mask_logs » du SQL 45.
-- ---------------------------------------------------------------------
