-- =====================================================================
-- 80f : EFFACER LES ANCIENS PRIX EXACTS DES FICHES OFF-MARKET
-- MAPA Property, audit du 28 decembre 2026 (controle neutre BC, N1 et C24).
-- A lancer par Julien. NON EXECUTE par Claude.
--
-- A QUOI IL SERT
--   Avant l'audit, une fiche off-market passee de « prix exact » a une
--   fourchette, un texte libre ou « sur demande » gardait l'ancien prix exact
--   dans la colonne price_display. Le code du site ne le fait plus, et le SQL
--   80c cache ces montants aux visiteurs. Ce fichier les retire de la table :
--   sans lui, ils redeviendraient lisibles si la vue publique etait un jour
--   remise a son ancienne version.
--
-- CE QU'IL CHANGE
--   - copie des montants effaces dans offmarket_prix_sauvegarde_80f (regles
--     d'acces actives, aucun droit pour un visiteur ni un compte connecte,
--     lecture par la cle du serveur pour la sauvegarde de la nuit) ;
--   - price_display vide, seulement s'il contient un chiffre et si le mode de
--     prix est « fourchette », « sur demande », ou « texte libre » avec un
--     autre texte que price_display ;
--   - la date de derniere modification de ces fiches (reglage automatique de
--     la table).
--
-- CE QU'IL NE CHANGE PAS
--   Les fiches en « prix exact » et celles sans mode de prix. Le prix interne
--   (price_estimate), les bornes, le texte libre, le mode, la publication.
--   Aucune fiche effacee, aucun droit change sur la table des fiches.
--
-- QUAND LE LANCER
--   APRES la mise en ligne du code et APRES le SQL 80c. D'abord, regarder les
--   fiches citees par le 80c (« le site montrait un ancien montant ») : pour
--   une fiche qui doit montrer son prix, choisir « prix exact » dans l'admin
--   et l'enregistrer avant ce fichier.
--
-- COMMENT VERIFIER
--   Coller le fichier ENTIER dans l'editeur SQL, puis Run : aucune « ERREUR »
--   dans le tableau de fin. Les prix du site ne changent pas. La ligne « a
--   regarder » cite les fiches qui n'avaient aucun autre montant.
--
-- RETOUR EN ARRIERE
--   Voir la fin du fichier (en commentaire).
--
-- Relancable sans risque : une copie deja faite n'est jamais ecrasee.
-- =====================================================================
BEGIN;

DO $$
BEGIN
  IF to_regclass('public.properties_offmarket') IS NULL THEN
    RAISE EXCEPTION 'Table properties_offmarket absente : rien n''a ete modifie';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.offmarket_prix_sauvegarde_80f (
  id            UUID NOT NULL,
  reference     TEXT,
  price_mode    TEXT,
  price_display TEXT NOT NULL,
  copie_le      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id, price_display)
);
ALTER TABLE public.offmarket_prix_sauvegarde_80f ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.offmarket_prix_sauvegarde_80f FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.offmarket_prix_sauvegarde_80f TO service_role;

INSERT INTO public.offmarket_prix_sauvegarde_80f (id, reference, price_mode, price_display)
SELECT id, reference, price_mode, price_display
FROM public.properties_offmarket
WHERE price_display ~ '[0-9]'
  AND (price_mode IN ('range', 'on_request', 'on_demand')
    OR (price_mode = 'custom' AND btrim(price_display) IS DISTINCT FROM btrim(price_custom_text)))
ON CONFLICT DO NOTHING;

-- Seulement ce qui est dans la copie.
UPDATE public.properties_offmarket t
SET price_display = NULL
FROM public.offmarket_prix_sauvegarde_80f s
WHERE s.id = t.id
  AND s.price_display = t.price_display
  AND (t.price_mode IN ('range', 'on_request', 'on_demand')
    OR (t.price_mode = 'custom' AND btrim(t.price_display) IS DISTINCT FROM btrim(t.price_custom_text)));

COMMIT;

-- ---------------------------------------------------------------------
-- VERIFICATION (seul tableau affiche). Aucun prix n'y est montre.
-- ---------------------------------------------------------------------
WITH lignes AS (
  SELECT 1 AS ordre, 'anciens montants restants'::text AS controle, count(*)::text AS nombre,
         CASE WHEN count(*) = 0 THEN 'OK' ELSE 'ERREUR' END AS resultat
  FROM public.properties_offmarket
  WHERE price_display ~ '[0-9]'
    AND (price_mode IN ('range', 'on_request', 'on_demand')
      OR (price_mode = 'custom' AND btrim(price_display) IS DISTINCT FROM btrim(price_custom_text)))
  UNION ALL
  SELECT 2, 'fiches dans la copie', count(DISTINCT id)::text, 'OK' FROM public.offmarket_prix_sauvegarde_80f
  UNION ALL
  SELECT 3, 'copie protegee', '',
         CASE WHEN NOT c.relrowsecurity THEN 'ERREUR : regles inactives'
              WHEN has_table_privilege('anon', c.oid, 'SELECT') OR has_table_privilege('authenticated', c.oid, 'SELECT') THEN 'ERREUR : lisible'
              ELSE 'OK' END
  FROM pg_class c WHERE c.oid = to_regclass('public.offmarket_prix_sauvegarde_80f')
  UNION ALL
  SELECT 4, 'a regarder : fiches sans aucun autre montant', count(DISTINCT t.id)::text,
         CASE WHEN count(*) = 0 THEN 'OK' ELSE 'A REGARDER : ' || string_agg(DISTINCT t.reference, ', ') END
  FROM public.properties_offmarket t
  JOIN public.offmarket_prix_sauvegarde_80f s ON s.id = t.id
  WHERE t.price_display IS NULL AND t.price_estimate IS NULL AND t.price_min IS NULL AND t.price_max IS NULL
)
SELECT controle, nombre, resultat FROM lignes ORDER BY ordre;

-- ---------------------------------------------------------------------
-- APRES VERIFICATION : supprimer la copie. Definitif.
--   DROP TABLE IF EXISTS public.offmarket_prix_sauvegarde_80f;
--
-- RETOUR EN ARRIERE (tant que la copie existe). La derniere valeur copiee
-- revient, seulement dans les fiches restees vides et dont le mode n'a pas
-- change :
--   UPDATE public.properties_offmarket t SET price_display = s.price_display
--     FROM (SELECT DISTINCT ON (id) id, price_mode, price_display
--           FROM public.offmarket_prix_sauvegarde_80f ORDER BY id, copie_le DESC) s
--     WHERE s.id = t.id AND t.price_display IS NULL AND t.price_mode = s.price_mode;
-- ---------------------------------------------------------------------
