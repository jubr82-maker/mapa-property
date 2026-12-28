-- =====================================================================
-- 80c : VUE PUBLIQUE OFF-MARKET, PRIX SUR DEMANDE ET DETAIL DES IMMEUBLES
-- MAPA Property, audit du 28 decembre 2026 (defauts C24 et A46).
-- A lancer par Julien. NON EXECUTE par Claude.
--
-- A QUOI IL SERT
--   La vue properties_offmarket_public peut etre lue directement par tout
--   visiteur, sans passer par le site. Elle laissait lire :
--   1. pour un bien « prix sur demande », trois textes qui peuvent contenir
--      le prix (price_label, price_display, price_custom_text) ;
--   2. le prix exact d'un bien affiche avec une fourchette ;
--   3. le detail des immeubles (commerces, bureaux, logements), confidentiel
--      jusqu'a la signature du NDA ;
--   4. l'ancien prix exact (price_display) d'un bien passe ensuite en
--      fourchette, en texte libre ou en « sur demande ». La page elle-meme
--      pouvait l'afficher.
--
-- CE QUE LA PAGE AFFICHE (relu dans app/[locale]/off-market, les cartes et
-- lib/data.ts) : pays, ville affichee, reference, titre, accroche,
-- description, points forts, surfaces, chambres, salles de bain, energie,
-- video, vente ou location, et le prix :
--      prix sur demande : aucun montant ;
--      fourchette       : minimum et maximum, si les deux sont remplis ;
--      prix exact       : le prix estime ;
--      sinon            : price_display s'il contient un nombre.
--   La page n'affiche jamais le texte libre lui-meme (price_custom_text).
--   La composition d'un immeuble n'est affichee nulle part.
--
-- QUAND price_display RESTE LISIBLE (rien d'autre)
--   - mode « prix exact » sans prix estime, ou fiche sans mode de prix : c'est
--     le seul montant de la fiche ;
--   - mode « texte libre », si price_display repete exactement le texte libre
--     de la fiche : montant voulu, affiche aujourd'hui.
--
-- CE QU'IL CHANGE
--   La definition de la vue seulement : un montant que la page n'affiche pas
--   n'y est plus, et la composition devient un simple nombre
--   ({"nombre": 3}).
--
-- CE QU'IL NE CHANGE PAS
--   Aucune ligne, aucune table, aucun droit. Memes colonnes, meme ordre, memes
--   biens. Les pages affichent la meme chose, sauf un cas voulu : un ancien
--   montant qui ne va plus avec le mode de prix devient « Prix sur demande ».
--   ATTENTION : « sur demande » est aussi la valeur mise toute seule aux fiches
--   d'avant les modes de prix (mai 2026). Si l'une d'elles montre son prix
--   aujourd'hui et doit le garder : l'ouvrir dans l'admin, choisir « prix
--   exact », saisir le prix, enregistrer. Le tableau de fin cite ces fiches.
--
-- QUAND LE LANCER
--   Des que possible, avant ou apres la mise en ligne, et AVANT le 80f, qui
--   efface les anciens montants de la table. Relancable sans risque ; a
--   relancer si une premiere version de ce fichier a deja ete lancee. Les pages
--   du site sont gardees en memoire : enregistrer ensuite une fiche off-market
--   dans l'admin les remet a jour.
--
-- COMMENT VERIFIER
--   1. Coller le fichier ENTIER dans l'editeur SQL, puis Run : le tableau de
--      fin ne doit contenir aucune « ERREUR ».
--   2. Ouvrir la page off-market du site et une fiche : memes prix qu'avant,
--      sauf les fiches citees par « le site montrait un ancien montant ».
--   3. La ligne « montant possible dans un texte public » cite les fiches
--      affichees « prix sur demande » dont le TITRE, l'accroche ou la
--      description contient un montant : ces textes restent publics, les
--      corriger dans l'admin.
--
-- RETOUR EN ARRIERE
--   Relancer seulement la partie 2 de
--   supabase/migrations/20260908_offmarket_transaction.sql. Cela remontre les
--   prix et le detail des immeubles : seulement si une page est cassee.
-- =====================================================================

BEGIN;

DO $$
BEGIN
  IF to_regclass('public.properties_offmarket_public') IS NULL THEN
    RAISE EXCEPTION 'Vue properties_offmarket_public absente : rien n''a ete modifie';
  END IF;
END $$;

CREATE OR REPLACE VIEW public.properties_offmarket_public AS
SELECT
  id,
  reference,
  country,
  COALESCE(city_label, 'Confidentiel') AS city_anonymized,
  property_type,
  sub_type,
  COALESCE(surface_hab, 0)             AS surface_habitable,
  surface_utile,
  surface_ponderee,
  surface_terrain,
  bedrooms                              AS chambres,
  bureaux,
  bathrooms                             AS salles_de_bain,
  douches,
  wc,
  cuisine,
  cuisine_m2,
  locaux_stockage,
  buanderie,
  dressing,
  terrasse_m2,
  balcon_m2,
  jardin_m2,
  has_piscine,
  parking_exterieur,
  parking_interieur,
  box,
  garage,
  energy_class                          AS classe_energetique,

  title,
  title_en,
  title_de,
  COALESCE(short_pitch, '')             AS short_description,
  short_pitch_en,
  short_pitch_de,
  description,
  description_en,
  description_de,
  highlights,
  highlights_en,
  highlights_de,

  price_mode,
  -- Les pages ne lisent plus price_label ni price_custom_text : jamais de montant.
  'Prix sur demande'::text AS price_label,
  -- price_display : seulement quand la page s'en sert et qu'il va avec le mode
  -- de prix choisi. Dans tout autre cas, c'est un ancien montant : NULL.
  CASE
    WHEN price_on_demand IS TRUE THEN NULL
    WHEN price_mode = 'exact' AND price_estimate > 0 THEN NULL
    WHEN price_mode = 'exact' OR price_mode IS NULL THEN price_display
    WHEN price_mode = 'custom' AND btrim(price_display) = btrim(price_custom_text) THEN price_display
  END AS price_display,
  NULL::text AS price_custom_text,
  price_on_demand,
  CASE WHEN price_on_demand IS NOT TRUE AND price_mode = 'exact' THEN price_estimate END AS price_estimate,
  CASE WHEN price_on_demand IS NOT TRUE AND price_mode = 'range' AND price_min > 0 AND price_max > 0 THEN price_min END AS price_min,
  CASE WHEN price_on_demand IS NOT TRUE AND price_mode = 'range' AND price_min > 0 AND price_max > 0 THEN price_max END AS price_max,

  CASE WHEN photos_locked THEN NULL ELSE cover_image_url END AS cover_image_url,
  CASE WHEN photos_locked THEN NULL ELSE gallery_urls END    AS gallery_urls,
  CASE WHEN photos_locked THEN NULL ELSE video_url END       AS video_url,

  status,
  created_at,
  display_order,
  is_coup_de_coeur,
  CASE WHEN jsonb_typeof(composition_commerces) = 'array' THEN jsonb_build_object('nombre', jsonb_array_length(composition_commerces)) END AS composition_commerces,
  CASE WHEN jsonb_typeof(composition_bureaux) = 'array' THEN jsonb_build_object('nombre', jsonb_array_length(composition_bureaux)) END     AS composition_bureaux,
  CASE WHEN jsonb_typeof(composition_logements) = 'array' THEN jsonb_build_object('nombre', jsonb_array_length(composition_logements)) END AS composition_logements,

  transaction
FROM public.properties_offmarket
WHERE is_published = TRUE AND status = 'published';

COMMIT;

-- ---------------------------------------------------------------------
-- VERIFICATION (seul tableau affiche). Aucun prix n'y est montre.
-- ---------------------------------------------------------------------
WITH v AS (
  SELECT *, (price_on_demand IS TRUE OR price_mode = 'on_demand') AS masque
  FROM public.properties_offmarket_public
),
lignes AS (
  SELECT 1 AS ordre, 'biens off-market publies'::text AS controle, count(*)::text AS nombre, 'OK'::text AS resultat FROM v
  UNION ALL
  SELECT 2, 'prix sur demande avec un montant encore lisible', count(*)::text, CASE WHEN count(*) = 0 THEN 'OK' ELSE 'ERREUR' END
  FROM v WHERE masque AND concat(price_label, price_display, price_custom_text, price_estimate, price_min, price_max) ~ '[0-9]'
  UNION ALL
  SELECT 3, 'ancien prix exact encore lisible (fourchette, texte libre, sur demande)', count(*)::text, CASE WHEN count(*) = 0 THEN 'OK' ELSE 'ERREUR' END
  FROM v JOIN public.properties_offmarket t ON t.id = v.id
  WHERE v.price_display ~ '[0-9]' AND v.price_mode IN ('range', 'custom', 'on_request')
    AND NOT (v.price_mode = 'custom' AND btrim(t.price_display) IS NOT DISTINCT FROM btrim(t.price_custom_text))
  UNION ALL
  SELECT 4, 'detail d''un immeuble encore lisible', count(*)::text, CASE WHEN count(*) = 0 THEN 'OK' ELSE 'ERREUR' END
  FROM v WHERE 'array' IN (jsonb_typeof(composition_commerces), jsonb_typeof(composition_bureaux), jsonb_typeof(composition_logements))
  UNION ALL
  SELECT 5, 'la vue reste lisible par le site', '', CASE WHEN has_table_privilege('anon', 'public.properties_offmarket_public', 'SELECT') THEN 'OK' ELSE 'ERREUR : droit de lecture absent' END
  UNION ALL
  SELECT 6, 'a regarder : le site montrait un ancien montant, il dit maintenant « Prix sur demande »', count(*)::text,
         CASE WHEN count(*) = 0 THEN 'OK' ELSE 'A REGARDER : ' || string_agg(t.reference, ', ') END
  FROM v JOIN public.properties_offmarket t ON t.id = v.id
  WHERE NOT coalesce(v.masque, false) AND t.price_display ~ '[1-9]'
    AND (t.price_mode = 'on_request'
      OR (t.price_mode = 'range' AND NOT (coalesce(t.price_min, 0) > 0 AND coalesce(t.price_max, 0) > 0))
      OR (t.price_mode = 'custom' AND btrim(t.price_display) IS DISTINCT FROM btrim(t.price_custom_text)))
  UNION ALL
  SELECT 7, 'a regarder : montant possible dans un texte public', count(*)::text,
         CASE WHEN count(*) = 0 THEN 'OK' ELSE 'A REGARDER : ' || string_agg(reference, ', ') END
  FROM v WHERE masque AND concat_ws(' ', title, title_en, title_de, short_description, short_pitch_en, short_pitch_de, description, description_en, description_de) ~* '([0-9][0-9 .,''’]{4,}\s*(€|eur))|(€\s*[0-9])'
)
SELECT controle, nombre, resultat FROM lignes ORDER BY ordre;
