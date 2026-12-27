-- =====================================================================
-- SQL 74 : suivi des visites d'estimation (27 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 73.
-- Strictement additif et rejouable. Sans ce script : le site continue comme
-- avant, chaque demande sans projet de vente reste « non payee » et son
-- rapport ecrit ne peut pas partir.
--
--   estimation_visite_journal : une ligne datee par evenement (paye, non
--     paye, devis envoye, rapport envoye). La derniere ligne « paye » ou
--     « non_paye » donne l'etat du paiement. Aucune donnee personnelle, aucun
--     montant : le tarif accepte est dans la demande elle-meme.
--     Supprimee avec la demande.
--
-- Acces : RLS active, aucune politique ; seul le serveur (service_role) lit
-- et ajoute, apres controle de la session admin. Une ligne ne se modifie pas.
-- Rien pour anon ni pour les comptes connectes.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.estimation_visite_journal (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  estimation_id uuid NOT NULL REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  evenement text NOT NULL CHECK (evenement IN ('paye', 'non_paye', 'devis_envoye', 'rapport_envoye')),
  le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estimation_visite_journal_idx ON public.estimation_visite_journal (estimation_id, id DESC);

ALTER TABLE public.estimation_visite_journal ENABLE ROW LEVEL SECURITY;

-- service_role aussi : Supabase lui donne tous les droits d'office sur une nouvelle table.
REVOKE ALL ON TABLE public.estimation_visite_journal FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.estimation_visite_journal TO service_role;

COMMIT;

-- Controle (lecture seule) : tout doit dire « present ».
SELECT verification, CASE WHEN ok THEN 'present' ELSE 'absent' END AS resultat
FROM (
  SELECT 1 AS n, 'table estimation_visite_journal' AS verification, to_regclass('public.estimation_visite_journal') IS NOT NULL AS ok
  UNION ALL
  SELECT 2, 'RLS activee', COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.estimation_visite_journal')), false)
  UNION ALL
  SELECT 3, 'aucun droit pour anon', NOT has_table_privilege('anon', 'public.estimation_visite_journal', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
  UNION ALL
  SELECT 4, 'aucun droit pour authenticated', NOT has_table_privilege('authenticated', 'public.estimation_visite_journal', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
  UNION ALL
  SELECT 5, 'lecture et ajout par le serveur', has_table_privilege('service_role', 'public.estimation_visite_journal', 'SELECT') AND has_table_privilege('service_role', 'public.estimation_visite_journal', 'INSERT')
  UNION ALL
  SELECT 6, 'aucune modification ni suppression par le serveur', NOT has_table_privilege('service_role', 'public.estimation_visite_journal', 'UPDATE, DELETE, TRUNCATE')
) c
ORDER BY n;

-- RETOUR EN ARRIERE (dates de paiement et d'envoi perdues) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.estimation_visite_journal;
-- COMMIT;
