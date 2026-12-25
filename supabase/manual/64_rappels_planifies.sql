-- =====================================================================
-- SQL 64 : rappels des alertes toutes les 10 minutes (25 dec. 2026).
-- A executer par Julien APRES le SQL 63, APRES la mise en ligne du code et
-- APRES avoir range le secret. Vercel gratuit n'autorise qu'un passage par
-- jour : c'est donc Supabase qui appelle le site.
--
-- LE SECRET N'EST JAMAIS ECRIT DANS CE FICHIER. Avant de l'executer :
--   1. Creer une longue valeur au hasard (32 caracteres au moins).
--   2. Vercel, Settings, Environment Variables : ALERTES_CRON_SECRET.
--   3. Supabase, Integrations, Vault, ajouter un secret :
--      nom alertes_cron_secret, meme valeur.
-- Ne jamais y mettre le secret des taches Vercel, qui lance la sauvegarde.
--
-- Le site est appele toutes les 10 minutes si une alerte n'est pas vue, et
-- une fois par heure sinon (surveillance de la sauvegarde et du controle).
-- Controle final : 5 lignes OK attendues.
-- =====================================================================
BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

DO $$
BEGIN
  IF to_regclass('public.securite_alertes') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 63.';
  END IF;
  IF to_regclass('vault.decrypted_secrets') IS NULL THEN
    RAISE EXCEPTION 'Vault absent : l''activer dans Supabase (Integrations, Vault).';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'alertes_cron_secret' AND length(decrypted_secret) >= 32) THEN
    RAISE EXCEPTION 'Secret alertes_cron_secret absent du Vault, ou de moins de 32 caracteres.';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.appeler_rappels_alertes()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  secret TEXT;
BEGIN
  IF extract(minute FROM now()) >= 10
     AND NOT EXISTS (SELECT 1 FROM public.securite_alertes WHERE vu_le IS NULL) THEN
    RETURN;
  END IF;
  SELECT decrypted_secret INTO secret FROM vault.decrypted_secrets WHERE name = 'alertes_cron_secret' LIMIT 1;
  IF secret IS NULL THEN
    RETURN;
  END IF;
  PERFORM net.http_post(
    url := 'https://mapaproperty.lu/api/cron/alertes',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
END $$;
REVOKE ALL ON FUNCTION public.appeler_rappels_alertes() FROM PUBLIC, anon, authenticated;

-- Meme nom : la tache est remplacee, jamais doublee.
SELECT cron.schedule('mapa-rappels-alertes', '*/10 * * * *', 'SELECT public.appeler_rappels_alertes()');

COMMIT;

SELECT n, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat
FROM (
  SELECT 1 AS n, 'extensions pg_cron et pg_net' AS point, (SELECT count(*) = 2 FROM pg_extension WHERE extname IN ('pg_cron', 'pg_net')) AS ok
  UNION ALL SELECT 2, 'secret present dans le Vault (valeur jamais affichee)', EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'alertes_cron_secret')
  UNION ALL SELECT 3, 'une seule tache, toutes les 10 minutes', (SELECT count(*) = 1 FROM cron.job WHERE jobname = 'mapa-rappels-alertes' AND schedule = '*/10 * * * *' AND active)
  UNION ALL SELECT 4, 'fonction interdite au public', NOT has_function_privilege('anon', 'public.appeler_rappels_alertes()', 'EXECUTE')
  UNION ALL SELECT 5, 'fonction interdite aux comptes connectes', NOT has_function_privilege('authenticated', 'public.appeler_rappels_alertes()', 'EXECUTE')
) t
ORDER BY n;

-- Une heure plus tard, reponses du site (200 attendu ; 401 : les deux secrets different) :
-- SELECT created, status_code FROM net._http_response ORDER BY created DESC LIMIT 5;

-- RETOUR EN ARRIERE :
-- BEGIN;
-- SELECT cron.unschedule('mapa-rappels-alertes');
-- DROP FUNCTION IF EXISTS public.appeler_rappels_alertes();
-- COMMIT;
-- Puis supprimer le secret alertes_cron_secret dans le Vault.
