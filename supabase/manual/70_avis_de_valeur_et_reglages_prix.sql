-- =====================================================================
-- SQL 70 : avis de valeur prepares et reglages des prix (27 dec. 2026).
-- A executer par Julien dans l'editeur SQL de Supabase, APRES le SQL 69.
-- Strictement additif et rejouable. Sans ce script : les demandes
-- d'estimation sont enregistrees comme avant, l'avis est calcule a
-- l'ouverture de la demande mais ne peut pas etre enregistre.
--
--   estimation_avis : un avis par demande (calcul ligne par ligne, statut,
--     echeance). Aucune donnee personnelle : ni nom, ni e-mail, ni adresse.
--     Supprime avec la demande.
--   reglages_prix : ajustement par commune, ponderations par defaut,
--     montants des annexes, fourchette, propositions refusees.
--   reglages_prix_historique : chaque changement, date, avec motif.
--   prix_officiels_imports et prix_officiels_lignes : fichiers de prix de
--     l'Observatoire de l'Habitat importes par Julien (source, periode).
--
-- Acces : RLS active, aucune politique ; seul le serveur (service_role) lit
-- et ecrit, apres controle de la session admin. Rien pour anon ni pour les
-- comptes connectes.
-- =====================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.estimation_avis (
  estimation_id uuid PRIMARY KEY REFERENCES public.estimation_requests(id) ON DELETE CASCADE,
  avis jsonb NOT NULL,
  langue text NOT NULL DEFAULT 'fr' CHECK (langue IN ('fr', 'en', 'de', 'lb')),
  statut text NOT NULL DEFAULT 'a_faire' CHECK (statut IN ('a_faire', 'brouillon_outlook', 'envoye')),
  recu_le timestamptz NOT NULL DEFAULT now(),
  echeance timestamptz NOT NULL,
  valide_le timestamptz,
  maj_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS estimation_avis_statut_idx ON public.estimation_avis (statut, echeance);
CREATE INDEX IF NOT EXISTS estimation_avis_valide_idx ON public.estimation_avis (valide_le DESC);

CREATE TABLE IF NOT EXISTS public.reglages_prix (
  genre text NOT NULL CHECK (genre IN ('commune', 'ponderation', 'montant', 'divers', 'refus')),
  cle text NOT NULL CHECK (char_length(cle) BETWEEN 1 AND 80),
  valeur numeric NOT NULL,
  maj_le timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (genre, cle)
);

CREATE TABLE IF NOT EXISTS public.reglages_prix_historique (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  genre text NOT NULL,
  cle text NOT NULL,
  ancienne numeric,
  nouvelle numeric NOT NULL,
  motif text CHECK (motif IS NULL OR char_length(motif) <= 300),
  change_le timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reglages_prix_historique_idx ON public.reglages_prix_historique (genre, cle, change_le DESC);

CREATE TABLE IF NOT EXISTS public.prix_officiels_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  genre text NOT NULL CHECK (genre IN ('appartement', 'vefa', 'maison', 'terrain')),
  periode text NOT NULL CHECK (char_length(periode) BETWEEN 1 AND 80),
  source text NOT NULL CHECK (char_length(source) BETWEEN 1 AND 200),
  fichier text CHECK (fichier IS NULL OR char_length(fichier) <= 200),
  nombre integer NOT NULL CHECK (nombre > 0),
  importe_le timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.prix_officiels_lignes (
  import_id uuid NOT NULL REFERENCES public.prix_officiels_imports(id) ON DELETE CASCADE,
  commune text NOT NULL CHECK (char_length(commune) BETWEEN 1 AND 80),
  prix numeric NOT NULL CHECK (prix > 0),
  PRIMARY KEY (import_id, commune)
);

ALTER TABLE public.estimation_avis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reglages_prix ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reglages_prix_historique ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prix_officiels_imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prix_officiels_lignes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.estimation_avis, public.reglages_prix, public.reglages_prix_historique, public.prix_officiels_imports, public.prix_officiels_lignes FROM PUBLIC;
REVOKE ALL ON TABLE public.estimation_avis, public.reglages_prix, public.reglages_prix_historique, public.prix_officiels_imports, public.prix_officiels_lignes FROM anon;
REVOKE ALL ON TABLE public.estimation_avis, public.reglages_prix, public.reglages_prix_historique, public.prix_officiels_imports, public.prix_officiels_lignes FROM authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.estimation_avis TO service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.reglages_prix TO service_role;
GRANT SELECT, INSERT ON TABLE public.reglages_prix_historique TO service_role;
-- Suppression permise pour un import seulement : il est retire si ses lignes n'ont pas pu suivre.
GRANT SELECT, INSERT, DELETE ON TABLE public.prix_officiels_imports TO service_role;
GRANT SELECT, INSERT ON TABLE public.prix_officiels_lignes TO service_role;

COMMIT;

-- Controle (lecture seule) : tout doit dire « present ».
WITH t(nom) AS (VALUES ('estimation_avis'), ('reglages_prix'), ('reglages_prix_historique'), ('prix_officiels_imports'), ('prix_officiels_lignes'))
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
) c
ORDER BY n, verification;

-- RETOUR EN ARRIERE (avis prepares, reglages et imports perdus) :
-- BEGIN;
-- DROP TABLE IF EXISTS public.prix_officiels_lignes;
-- DROP TABLE IF EXISTS public.prix_officiels_imports;
-- DROP TABLE IF EXISTS public.reglages_prix_historique;
-- DROP TABLE IF EXISTS public.reglages_prix;
-- DROP TABLE IF EXISTS public.estimation_avis;
-- COMMIT;
