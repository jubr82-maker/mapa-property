-- =====================================================================
-- SQL 63 : alertes de securite suivies et notifications du telephone
-- (25 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 62.
-- Strictement additif et rejouable. Sans ce script, les e-mails d'alerte
-- partent comme avant ; la page « Alertes securite » dit que la mise a jour
-- de la base est a faire.
--
--   1. securite_alertes : une anomalie a marquer « Vu » puis « Resolu ».
--      Aucune donnee de client : type, codes, nombres, qui a vu et quand.
--   2. push_abonnements : appareils inscrits aux notifications.
-- Les deux tables sont reservees au serveur (cle de service) : RLS active,
-- aucune regle. Controle final : 6 lignes OK attendues.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.securite_evenements') IS NULL OR to_regclass('public.cron_runs') IS NULL THEN
    RAISE EXCEPTION 'Executer d''abord le SQL 56 (barriere IA).';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.securite_alertes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type ~ '^[a-z_]{3,40}$'),
  ouverte_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  detail JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(detail) = 'object' AND detail::text !~ '@' AND length(detail::text) <= 1000),
  occurrences INTEGER NOT NULL DEFAULT 1,
  derniere_notification_le TIMESTAMPTZ,
  notifications INTEGER NOT NULL DEFAULT 0,
  relais_le TIMESTAMPTZ,
  relais_mode TEXT CHECK (relais_mode IN ('notification', 'email', 'echec')),
  vu_le TIMESTAMPTZ,
  vu_par TEXT,
  resolu_le TIMESTAMPTZ,
  resolu_par TEXT,
  note TEXT CHECK (note IS NULL OR length(note) <= 300),
  CHECK (resolu_le IS NULL OR (vu_le IS NOT NULL AND note IS NOT NULL))
);
-- Une seule alerte non vue par type.
CREATE UNIQUE INDEX IF NOT EXISTS securite_alertes_une_ouverte ON public.securite_alertes (type) WHERE vu_le IS NULL;
CREATE INDEX IF NOT EXISTS securite_alertes_date_idx ON public.securite_alertes (ouverte_le DESC);

CREATE TABLE IF NOT EXISTS public.push_abonnements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  endpoint TEXT NOT NULL UNIQUE CHECK (endpoint LIKE 'https://%' AND length(endpoint) <= 1000),
  p256dh TEXT NOT NULL CHECK (length(p256dh) <= 100),
  auth TEXT NOT NULL CHECK (length(auth) <= 40),
  compte TEXT NOT NULL,
  nom TEXT NOT NULL CHECK (length(nom) <= 60),
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  dernier_envoi_le TIMESTAMPTZ,
  retire_le TIMESTAMPTZ
);

ALTER TABLE public.securite_alertes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_abonnements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.securite_alertes, public.push_abonnements FROM PUBLIC, anon, authenticated;

COMMIT;

SELECT n, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat
FROM (
  SELECT 1 AS n, 'table securite_alertes' AS point, to_regclass('public.securite_alertes') IS NOT NULL AS ok
  UNION ALL SELECT 2, 'table push_abonnements', to_regclass('public.push_abonnements') IS NOT NULL
  UNION ALL SELECT 3, 'une seule alerte non vue par type', to_regclass('public.securite_alertes_une_ouverte') IS NOT NULL
  UNION ALL SELECT 4, 'RLS active sur les deux tables', (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.securite_alertes'::regclass, 'public.push_abonnements'::regclass))
  UNION ALL SELECT 5, 'securite_alertes : rien pour le public ni les comptes', NOT has_table_privilege('anon', 'public.securite_alertes', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.securite_alertes', 'SELECT')
  UNION ALL SELECT 6, 'push_abonnements : rien pour le public ni les comptes', NOT has_table_privilege('anon', 'public.push_abonnements', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.push_abonnements', 'SELECT')
) t
ORDER BY n;

-- RETOUR EN ARRIERE (alertes et appareils perdus ; faire d'abord celui du SQL 64) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.push_abonnements;
-- DROP TABLE IF EXISTS public.securite_alertes;
-- COMMIT;
