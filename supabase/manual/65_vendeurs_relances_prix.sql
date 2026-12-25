-- =====================================================================
-- SQL 65 : suivi des vendeurs, relances a valider, prix annonces importes
-- (25 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 63.
-- Strictement additif et rejouable. Sans ce script : l'estimateur enregistre
-- deja le delai de vente et l'adresse (chiffree) dans la demande ; les
-- vendeurs a rappeler s'affichent ; les statuts, relances et imports disent
-- que la mise a jour de la base est a faire.
--
--   1. vendeurs_suivi : a rappeler, rappele, parti ailleurs, clos.
--   2. vendeurs_relances : decision prise pour chaque relance (envoyee ou
--      ecartee), une seule par vendeur et par palier.
--   3. observatoire_prix_annonces : prix ANNONCES importes a la main
--      (Observatoire de l'Habitat, licence CC0). Sans effet sur le calcul.
-- Tables reservees au serveur : RLS active, aucune regle.
-- Controle final : 5 lignes OK attendues.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.estimation_requests') IS NULL THEN
    RAISE EXCEPTION 'Table estimation_requests absente.';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.vendeurs_suivi (
  estimation_id UUID PRIMARY KEY REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  statut TEXT NOT NULL CHECK (statut IN ('a_rappeler', 'rappele', 'parti_ailleurs', 'clos')),
  statut_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT
);

CREATE TABLE IF NOT EXISTS public.vendeurs_relances (
  estimation_id UUID NOT NULL REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  palier TEXT NOT NULL CHECK (palier IN ('annee_3m', 'plus_tard_6m', 'valeur_6m', 'parti_3m', 'parti_6m')),
  decision TEXT NOT NULL CHECK (decision IN ('envoyee', 'ecartee')),
  decidee_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT,
  PRIMARY KEY (estimation_id, palier)
);

CREATE TABLE IF NOT EXISTS public.observatoire_prix_annonces (
  type TEXT NOT NULL CHECK (type IN ('appartement', 'maison')),
  periode TEXT NOT NULL CHECK (length(periode) BETWEEN 4 AND 40),
  commune TEXT NOT NULL,
  nb INTEGER,
  prix_m2 INTEGER CHECK (prix_m2 IS NULL OR prix_m2 BETWEEN 1000 AND 40000),
  publie_le DATE NOT NULL,
  importe_le TIMESTAMPTZ NOT NULL DEFAULT now(),
  par TEXT,
  PRIMARY KEY (type, periode, commune)
);

ALTER TABLE public.vendeurs_suivi ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendeurs_relances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.observatoire_prix_annonces ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vendeurs_suivi, public.vendeurs_relances, public.observatoire_prix_annonces FROM PUBLIC, anon, authenticated;

COMMIT;

SELECT n, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat
FROM (
  SELECT 1 AS n, 'table vendeurs_suivi' AS point, to_regclass('public.vendeurs_suivi') IS NOT NULL AS ok
  UNION ALL SELECT 2, 'table vendeurs_relances', to_regclass('public.vendeurs_relances') IS NOT NULL
  UNION ALL SELECT 3, 'table observatoire_prix_annonces', to_regclass('public.observatoire_prix_annonces') IS NOT NULL
  UNION ALL SELECT 4, 'RLS active sur les trois tables', (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.vendeurs_suivi'::regclass, 'public.vendeurs_relances'::regclass, 'public.observatoire_prix_annonces'::regclass))
  UNION ALL SELECT 5, 'rien pour le public ni les comptes connectes', NOT has_table_privilege('anon', 'public.vendeurs_suivi', 'SELECT') AND NOT has_table_privilege('authenticated', 'public.vendeurs_relances', 'SELECT') AND NOT has_table_privilege('anon', 'public.observatoire_prix_annonces', 'SELECT')
) t
ORDER BY n;

-- RETOUR EN ARRIERE (statuts, decisions et imports perdus) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.observatoire_prix_annonces;
-- DROP TABLE IF EXISTS public.vendeurs_relances;
-- DROP TABLE IF EXISTS public.vendeurs_suivi;
-- COMMIT;
