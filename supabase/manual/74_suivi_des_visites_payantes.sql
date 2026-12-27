-- =====================================================================
-- SQL 74 : suivi des visites d'estimation, envois uniques, raisons et
-- tarifs de la visite (27 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 73.
-- Strictement additif et rejouable. Sans ce script : les demandes arrivent
-- comme avant, mais aucun avis de valeur ni rapport ecrit ne peut partir de
-- l'admin, chaque demande sans projet de vente reste « a facturer », la
-- raison ne peut pas changer, et le site affiche « Tarif communique sur
-- demande » (sauf si les quatre tarifs sont saisis dans Pilotage).
--
--   estimation_visite_journal : une ligne datee par evenement (facturee,
--     paye, non paye, devis envoye, visite planifiee, refusee ou de nouveau a
--     planifier). La derniere ligne « facturee », « paye » ou « non_paye »
--     donne l'etat de facturation, la derniere ligne « visite_... » celui de
--     la visite. Aucune donnee personnelle, aucun montant : le tarif accepte
--     est dans la demande elle-meme. Supprimee avec la demande.
--   estimation_envois : une seule ligne par demande et par document (avis ou
--     rapport). L'envoi est reserve par une mise a jour « pret » vers
--     « en_cours » : la base n'accepte qu'un gagnant, donc jamais deux
--     e-mails. rouvert_le : date de la seule reouverture permise d'un envoi
--     non confirme. Aucune donnee personnelle. Supprimee avec la demande.
--   estimation_envois_journal : chaque choix de Julien sur un envoi non
--     confirme (bien parti, ou rouvert), avec sa date.
--   estimation_raisons_journal : chaque changement de raison (ancienne,
--     nouvelle, date). Une raison est un choix de liste, jamais un texte.
--   reglages_prix : les quatre tarifs de la visite (350, 500 et 650 euros HT,
--     TVA 17 %) y sont poses s'ils n'y sont pas encore. Un tarif deja change
--     dans Pilotage n'est jamais touche. Le site ne garde plus aucun tarif
--     dans son code : cette table est la seule source.
--
-- Acces : RLS active, aucune politique ; seul le serveur (service_role)
-- travaille ici, apres controle de la session admin. Une ligne d'un journal ne
-- se modifie pas. Rien pour anon ni pour les comptes connectes.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.estimation_visite_journal (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  estimation_id uuid NOT NULL REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  evenement text NOT NULL CHECK (evenement IN ('facturee', 'paye', 'non_paye', 'devis_envoye', 'visite_planifiee', 'visite_refusee', 'visite_a_planifier')),
  le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estimation_visite_journal_idx ON public.estimation_visite_journal (estimation_id, id DESC);

CREATE TABLE IF NOT EXISTS public.estimation_envois (
  estimation_id uuid NOT NULL REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  genre text NOT NULL CHECK (genre IN ('avis', 'rapport')),
  etat text NOT NULL DEFAULT 'pret' CHECK (etat IN ('pret', 'brouillon', 'en_cours', 'envoye')),
  le timestamptz NOT NULL DEFAULT now(),
  rouvert_le timestamptz,
  PRIMARY KEY (estimation_id, genre)
);

CREATE TABLE IF NOT EXISTS public.estimation_envois_journal (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  estimation_id uuid NOT NULL REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  genre text NOT NULL CHECK (genre IN ('avis', 'rapport')),
  evenement text NOT NULL CHECK (evenement IN ('confirme_parti', 'rouvert')),
  le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estimation_envois_journal_idx ON public.estimation_envois_journal (estimation_id, id DESC);

CREATE TABLE IF NOT EXISTS public.estimation_raisons_journal (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  estimation_id uuid NOT NULL REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  ancienne text CHECK (ancienne IS NULL OR ancienne IN ('3_mois', '6_mois', 'annee', 'achat_vente', 'plus_tard', 'succession', 'separation', 'banque', 'valeur_seule')),
  nouvelle text NOT NULL CHECK (nouvelle IN ('3_mois', '6_mois', 'annee', 'achat_vente', 'succession', 'separation', 'banque', 'valeur_seule')),
  le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estimation_raisons_journal_idx ON public.estimation_raisons_journal (estimation_id, id DESC);

ALTER TABLE public.estimation_visite_journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estimation_envois ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estimation_envois_journal ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estimation_raisons_journal ENABLE ROW LEVEL SECURITY;

-- service_role aussi : Supabase lui donne tous les droits d'office sur une nouvelle table.
REVOKE ALL ON TABLE public.estimation_visite_journal, public.estimation_envois, public.estimation_envois_journal, public.estimation_raisons_journal FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.estimation_visite_journal, public.estimation_envois_journal, public.estimation_raisons_journal TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.estimation_envois TO service_role;

-- Tarifs decides par Julien le 27 dec. 2026 ; un tarif deja regle reste comme il est.
INSERT INTO public.reglages_prix (genre, cle, valeur) VALUES
  ('montant', 'visite_appartement_ht', 350),
  ('montant', 'visite_maison_ht', 500),
  ('montant', 'visite_grand_ht', 650),
  ('divers', 'visite_tva', 17)
ON CONFLICT (genre, cle) DO NOTHING;

COMMIT;

-- Controle (lecture seule) : tout doit dire « present ».
WITH t(nom, journal) AS (VALUES ('estimation_visite_journal', true), ('estimation_envois', false), ('estimation_envois_journal', true), ('estimation_raisons_journal', true))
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
  SELECT 6, 'aucune modification ni suppression par le serveur sur ' || nom, NOT has_table_privilege('service_role', 'public.' || nom, 'UPDATE, DELETE, TRUNCATE') FROM t WHERE journal
  UNION ALL
  SELECT 7, 'envois : modification permise, suppression refusee au serveur', has_table_privilege('service_role', 'public.estimation_envois', 'UPDATE') AND NOT has_table_privilege('service_role', 'public.estimation_envois', 'DELETE, TRUNCATE')
  UNION ALL
  SELECT 8, 'envois : une seule ligne par demande et par document', EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('public.estimation_envois') AND contype = 'p' AND array_length(conkey, 1) = 2)
  UNION ALL
  SELECT 9, 'envois : date de la reouverture', EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = to_regclass('public.estimation_envois') AND attname = 'rouvert_le' AND NOT attisdropped)
  UNION ALL
  SELECT 10, 'journal : visite planifiee, refusee et facturee acceptees', EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = to_regclass('public.estimation_visite_journal') AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%visite_planifiee%' AND pg_get_constraintdef(oid) LIKE '%facturee%')
  UNION ALL
  SELECT 11, 'tarifs de la visite : les quatre valeurs', (SELECT count(*) = 4 FROM public.reglages_prix WHERE (genre, cle) IN (('montant', 'visite_appartement_ht'), ('montant', 'visite_maison_ht'), ('montant', 'visite_grand_ht'), ('divers', 'visite_tva')) AND valeur > 0)
) c
ORDER BY n, verification;

-- RETOUR EN ARRIERE (dates de facturation, de visite et d'envoi, choix et
-- historique des raisons perdus ; les tarifs restent dans reglages_prix, car
-- Julien a pu les changer depuis) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.estimation_raisons_journal;
-- DROP TABLE IF EXISTS public.estimation_envois_journal;
-- DROP TABLE IF EXISTS public.estimation_envois;
-- DROP TABLE IF EXISTS public.estimation_visite_journal;
-- COMMIT;
