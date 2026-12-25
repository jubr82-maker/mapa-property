-- =====================================================================
-- SQL 68 : vendeurs du CRM partis ailleurs, delai et villages d'un
-- acquereur (26 dec. 2026, defauts 16 et 12 du controle neutre).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 67.
-- Strictement additif et rejouable. Sans ce script : la fiche contact dit
-- que la base est a mettre a jour, aucune relance « parti ailleurs » n'est
-- proposee pour un contact du CRM, et le delai et les villages d'une
-- inscription ne sont pas gardes (la fiche est creee quand meme).
--
--   1. crm_vendeurs_partis : contact vendeur ou bailleur marque « parti
--      ailleurs », avec la date.
--   2. crm_vendeurs_relances : relance a 3 puis a 6 mois, decision de
--      Julien (envoyee ou ecartee), une seule fois par palier.
--   3. crm_recherche_details : delai et villages precis d'un acquereur venu
--      du formulaire avant-premiere (la fiche contact ne connait que les
--      communes).
-- Tables reservees au serveur : RLS active, aucune regle.
-- Controle final : 4 lignes OK attendues.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.crm_contacts') IS NULL THEN
    RAISE EXCEPTION 'Table crm_contacts absente : executer d''abord le SQL 49.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.crm_vendeurs_partis (
  contact_id UUID PRIMARY KEY REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
  depuis_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT
);

CREATE TABLE IF NOT EXISTS public.crm_vendeurs_relances (
  contact_id UUID NOT NULL REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
  palier TEXT NOT NULL CHECK (palier IN ('parti_3m', 'parti_6m')),
  decision TEXT NOT NULL CHECK (decision IN ('envoyee', 'ecartee')),
  decidee_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT,
  PRIMARY KEY (contact_id, palier)
);

CREATE TABLE IF NOT EXISTS public.crm_recherche_details (
  contact_id UUID PRIMARY KEY REFERENCES public.crm_contacts(id) ON DELETE CASCADE,
  delai TEXT CHECK (delai IS NULL OR delai IN ('3_mois', 'annee', 'plus_tard')),
  villages TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(villages) <= 10 AND array_to_string(villages, '') !~ '[<>{}]'),
  source TEXT NOT NULL DEFAULT 'avant_premiere' CHECK (source IN ('avant_premiere')),
  cree_le TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.crm_vendeurs_partis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_vendeurs_relances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_recherche_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_vendeurs_partis, public.crm_vendeurs_relances, public.crm_recherche_details FROM PUBLIC, anon, authenticated;

COMMIT;

SELECT n, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat
FROM (
  SELECT 1 AS n, 'trois tables' AS point,
    (SELECT count(*) = 3 FROM pg_tables WHERE schemaname = 'public' AND tablename IN ('crm_vendeurs_partis', 'crm_vendeurs_relances', 'crm_recherche_details')) AS ok
  UNION ALL SELECT 2, 'RLS active sur les trois tables',
    (SELECT count(*) = 3 FROM pg_class WHERE relrowsecurity AND oid IN ('public.crm_vendeurs_partis'::regclass, 'public.crm_vendeurs_relances'::regclass, 'public.crm_recherche_details'::regclass))
  UNION ALL SELECT 3, 'aucune regle d''acces public',
    (SELECT count(*) = 0 FROM pg_policies WHERE schemaname = 'public' AND tablename IN ('crm_vendeurs_partis', 'crm_vendeurs_relances', 'crm_recherche_details'))
  UNION ALL SELECT 4, 'rien pour le public ni les comptes connectes',
    NOT has_table_privilege('anon', 'public.crm_vendeurs_partis', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.crm_vendeurs_partis', 'SELECT')
    AND NOT has_table_privilege('anon', 'public.crm_recherche_details', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.crm_recherche_details', 'SELECT')
) t
ORDER BY n;

-- RETOUR EN ARRIERE (statuts, relances decidees, delais et villages perdus) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.crm_recherche_details;
-- DROP TABLE IF EXISTS public.crm_vendeurs_relances;
-- DROP TABLE IF EXISTS public.crm_vendeurs_partis;
-- COMMIT;
