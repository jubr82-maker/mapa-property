-- =====================================================================
-- 80e : ESPACES DE FICHIERS, DEFINITION, TAILLES ET TYPES PERMIS
-- MAPA Property, audit du 28 decembre 2026 (defauts E24 et E25).
-- A lancer par Julien. NON EXECUTE par Claude.
--
-- A QUOI IL SERT
--   1. Les espaces de fichiers avaient ete crees a la main : leur definition
--      n'etait ecrite nulle part. Elle est ici, un espace absent est cree.
--   2. Aucun espace n'avait de limite dans la base : la taille et le type
--      n'etaient controles que par le site. Ils le sont aussi par la base.
--
-- ATTENTION AUX DEUX NOMS PRESQUE IDENTIQUES
--   « documents » (minuscule) : prive, documents de l'admin, chiffres.
--   « Documents » (majuscule) : public, conditions generales du site.
--   Ne jamais deposer un mandat a la main dans celui avec la majuscule.
--
-- CE QU'IL CHANGE (nouveaux depots seulement)
--   documents         : 10 Mo, fichier chiffre seulement
--   conformite        : 25 Mo
--   offmarket-photos  : 25 Mo, images seulement
--   property-images   : 25 Mo, images seulement
--   blog-covers       : 25 Mo, images seulement
--   Documents         : 25 Mo
--   tout autre espace : 25 Mo, ou 100 Mo si son nom contient « video »
--   Une limite deja posee a la main n'est jamais changee.
--
-- CE QU'IL NE CHANGE PAS
--   Aucun fichier, aucune regle d'acces, et jamais le choix public ou prive
--   d'un espace qui existe.
--
-- QUAND LE LANCER
--   APRES la mise en ligne : l'ancien site depose encore des documents non
--   chiffres dans « documents », ils seraient refuses. Relancable sans risque.
--
-- COMMENT VERIFIER
--   1. Coller le fichier entier dans l'editeur SQL, puis Run : que des « OK ».
--   2. Dans l'admin : deposer un document d'essai, une photo de bien et une
--      couverture d'article, puis les retirer.
--
-- RETOUR EN ARRIERE (retirer les « -- » puis executer)
-- UPDATE storage.buckets SET file_size_limit = NULL, allowed_mime_types = NULL;
-- =====================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('storage.buckets') IS NULL THEN
    RAISE EXCEPTION 'Stockage Supabase absent : rien n''a ete modifie';
  END IF;
END $$;

INSERT INTO storage.buckets (id, name, public) VALUES
  ('documents', 'documents', false),
  ('conformite', 'conformite', false),
  ('offmarket-photos', 'offmarket-photos', false),
  ('property-images', 'property-images', true),
  ('blog-covers', 'blog-covers', true),
  ('Documents', 'Documents', true)
ON CONFLICT (id) DO NOTHING;

UPDATE storage.buckets SET file_size_limit = 10485760 WHERE id = 'documents' AND file_size_limit IS NULL;
UPDATE storage.buckets SET file_size_limit = 104857600 WHERE id ILIKE '%video%' AND file_size_limit IS NULL;
UPDATE storage.buckets SET file_size_limit = 26214400 WHERE file_size_limit IS NULL;

UPDATE storage.buckets SET allowed_mime_types = ARRAY['application/octet-stream'] WHERE id = 'documents' AND allowed_mime_types IS NULL;
UPDATE storage.buckets SET allowed_mime_types = ARRAY['image/*'] WHERE id IN ('offmarket-photos', 'property-images', 'blog-covers') AND allowed_mime_types IS NULL;

COMMIT;

-- ---------------------------------------------------------------------
-- VERIFICATION (seul tableau affiche)
-- ---------------------------------------------------------------------
WITH attendu (id, est_public) AS (
  VALUES ('documents', false), ('conformite', false), ('offmarket-photos', false),
         ('property-images', true), ('blog-covers', true), ('Documents', true)
)
SELECT b.id AS espace,
       CASE WHEN b.public THEN 'public' ELSE 'prive' END AS acces,
       round(b.file_size_limit / 1048576.0)::text || ' Mo' AS taille,
       coalesce(array_to_string(b.allowed_mime_types, ', '), 'tous') AS types,
       CASE WHEN a.est_public IS FALSE AND b.public THEN 'ERREUR : doit etre prive'
            WHEN a.est_public AND NOT b.public THEN 'A VERIFIER : etait public'
            WHEN b.file_size_limit IS NULL THEN 'ERREUR : sans limite'
            ELSE 'OK' END AS resultat
FROM storage.buckets b LEFT JOIN attendu a ON a.id = b.id
ORDER BY b.id;
