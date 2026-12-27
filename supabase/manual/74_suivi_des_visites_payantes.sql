-- =====================================================================
-- SQL 74 : suivi des visites d'estimation et envois uniques (27 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 73.
-- Strictement additif et rejouable. Sans ce script : le site continue comme
-- avant, mais aucun avis de valeur ni rapport ecrit ne peut partir de
-- l'admin, et chaque demande sans projet de vente reste « non payee ».
--
--   estimation_visite_journal : une ligne datee par evenement (paye, non
--     paye, devis envoye, visite planifiee, refusee ou de nouveau a
--     planifier). La derniere ligne « paye » ou « non_paye » donne l'etat du
--     paiement, la derniere ligne « visite_... » celui de la visite. Aucune
--     donnee personnelle, aucun montant : le tarif accepte est dans la
--     demande elle-meme. Supprimee avec la demande.
--   estimation_envois : une seule ligne par demande et par document (avis ou
--     rapport). L'envoi est reserve par une mise a jour « pret » vers
--     « en_cours » : la base n'accepte qu'un gagnant, donc jamais deux
--     e-mails. Aucune donnee personnelle. Supprimee avec la demande.
--
-- Acces : RLS active, aucune politique ; seul le serveur (service_role)
-- travaille ici, apres controle de la session admin. Une ligne du journal ne
-- se modifie pas. Rien pour anon ni pour les comptes connectes.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.estimation_visite_journal (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  estimation_id uuid NOT NULL REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  evenement text NOT NULL CHECK (evenement IN ('paye', 'non_paye', 'devis_envoye', 'visite_planifiee', 'visite_refusee', 'visite_a_planifier')),
  le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estimation_visite_journal_idx ON public.estimation_visite_journal (estimation_id, id DESC);

CREATE TABLE IF NOT EXISTS public.estimation_envois (
  estimation_id uuid NOT NULL REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  genre text NOT NULL CHECK (genre IN ('avis', 'rapport')),
  etat text NOT NULL DEFAULT 'pret' CHECK (etat IN ('pret', 'brouillon', 'en_cours', 'envoye')),
  le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (estimation_id, genre)
);

ALTER TABLE public.estimation_visite_journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estimation_envois ENABLE ROW LEVEL SECURITY;

-- service_role aussi : Supabase lui donne tous les droits d'office sur une nouvelle table.
REVOKE ALL ON TABLE public.estimation_visite_journal, public.estimation_envois FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.estimation_visite_journal TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.estimation_envois TO service_role;

COMMIT;

-- Controle (lecture seule) : tout doit dire « present ».
WITH t(nom) AS (VALUES ('estimation_visite_journal'), ('estimation_envois'))
SELECT verification, CASE WHEN ok THEN 'present' ELSE 'absent' END AS resultat
FROM (
  SELECT 1 AS n, 'table ' || nom AS verification, to_regclass('public.' || nom) IS NOT NULL AS ok FROM t
  UNION ALL
  SELECT 2, 'RLS activee sur ' || nom, COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.' || nom)), false) FROM t
  UNION ALL
  SELECT 3, 'aucun droit pour anon sur ' || nom, NOT has_table_privilege('anon', 'public.' || nom, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') FROM t
  UNION ALL
  SELECT 4, 'aucun droit pour authenticated sur ' || nom, NOT has_table_privilege('authenticated', 'public.' || nom, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') FROM t
  UNION ALL
  SELECT 5, 'lecture et ajout par le serveur sur ' || nom, has_table_privilege('service_role', 'public.' || nom, 'SELECT') AND has_table_privilege('service_role', 'public.' || nom, 'INSERT') FROM t
  UNION ALL
  SELECT 6, 'journal : aucune modification ni suppression par le serveur', NOT has_table_privilege('service_role', 'public.estimation_visite_journal', 'UPDATE, DELETE, TRUNCATE')
  UNION ALL
  SELECT 7, 'envois : modification permise, suppression refusee au serveur', has_table_privilege('service_role', 'public.estimation_envois', 'UPDATE') AND NOT has_table_privilege('service_role', 'public.estimation_envois', 'DELETE, TRUNCATE')
  UNION ALL
  SELECT 8, 'envois : une seule ligne par demande et par document', EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('public.estimation_envois') AND contype = 'p' AND array_length(conkey, 1) = 2)
  UNION ALL
  SELECT 9, 'journal : visite planifiee ou refusee acceptee', EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('public.estimation_visite_journal') AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%visite_planifiee%')
) c
ORDER BY n, verification;

-- RETOUR EN ARRIERE (dates de paiement, de visite et d'envoi perdues) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.estimation_envois;
-- DROP TABLE IF EXISTS public.estimation_visite_journal;
-- COMMIT;
