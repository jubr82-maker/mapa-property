-- =====================================================================
-- 87 BAROMETRE DE LA DEMANDE
-- MAPA Property, prepare le 30 decembre 2026. NE PAS EXECUTER avant une
-- relecture et un essai. NON EXECUTE par Claude.
--
-- CREE deux fonctions de lecture. Aucune table creee ni modifiee, aucune
-- ligne ecrite. La fonction compte, sur les 12 derniers mois, les demandes
-- reelles par commune, vente ou location, type de bien et tranche de prix.
--
-- Demandes comptees :
--   a) crm_demandes : date recue_le, sinon creee_le ;
--   b) leads de type « property_request » dont property_ref est le slug
--      d'un bien (demande envoyee depuis la page d'un bien).
-- La commune, le type et le prix viennent du BIEN demande. Sans bien relie,
-- une demande du CRM garde sa ville et sa categorie, sans tranche de prix.
--
-- Double compte evite : une demande du site peut revenir par l'import
-- Apimo. Pour un meme bien et un meme jour (heure de Luxembourg), une
-- demande du site ne compte que si elle depasse le nombre de demandes deja
-- presentes dans le CRM. Le total peut donc etre un peu trop bas, jamais
-- gonfle par ces doublons d'un meme jour.
-- Demande du CRM SANS bien relie : impossible de savoir si elle est aussi
-- comptee comme demande du site. Elle n'entre donc jamais dans les memes
-- lignes : elle est rangee a part, tranche « bien non relié ». A mesurer
-- avant de se servir des chiffres :
--   SELECT count(*) FILTER (WHERE bien_id IS NULL) AS sans_bien, count(*) AS total
--   FROM public.crm_demandes;
-- Limites restantes : un doublon importe avec la date d'un autre jour compte
-- deux fois ; plusieurs demandes d'une meme personne comptent chacune ; les
-- essais et les messages indesirables non effaces comptent aussi. Une ligne
-- « pas assez de données » dit qu'il existe entre 1 et 4 demandes : ne pas
-- publier ce tableau tel quel.
-- Non compte : demandes off-market, et leads dont le bien n'existe plus.
--
-- Vie privee : aucun nom, aucune coordonnee, aucun message n'est lu.
-- « nombre » est vide sous 5 demandes (affichage « pas assez de données »).
-- Une ville non reconnue n'est jamais affichee telle quelle.
-- Prix : prix ACTUEL du bien, pas celui du jour de la demande.
--
-- Les correspondances (localite vers commune, type vers famille) sont
-- fournies par le site : lib/pilotage/barometre-demande.ts
-- (lireBarometre). Appelee sans elles, la fonction range tout dans
-- « à préciser ». Exemple d'appel, a la main :
--   SELECT * FROM public.mapa_barometre_demande(
--     '{"dudelange": "Dudelange", "budersberg": "Dudelange"}'::jsonb,
--     '{"appartement": "appartement", "studio": "appartement"}'::jsonb);
--
-- Rejouable. Mode d'emploi : coller le fichier ENTIER, Run. Un seul tableau,
-- 6 lignes OK attendues.
-- Retour arriere :
--   DROP FUNCTION public.mapa_barometre_demande(jsonb, jsonb);
--   DROP FUNCTION public.mapa_barometre_cle(text);
-- =====================================================================

BEGIN;

DO $$
DECLARE
  manque TEXT;
BEGIN
  SELECT string_agg(v.t || '.' || v.c, ', ') INTO manque
  FROM (VALUES
    ('crm_demandes', 'bien_id'), ('crm_demandes', 'ville'), ('crm_demandes', 'categorie'), ('crm_demandes', 'type'),
    ('crm_demandes', 'recue_le'), ('crm_demandes', 'creee_le'),
    ('leads', 'type'), ('leads', 'property_ref'), ('leads', 'created_at'),
    ('properties', 'id'), ('properties', 'slug'), ('properties', 'city'), ('properties', 'property_type'),
    ('properties', 'transaction'), ('properties', 'price'), ('properties', 'price_on_demand'), ('properties', 'listing_data')
  ) AS v(t, c)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns k
    WHERE k.table_schema = 'public' AND k.table_name = v.t AND k.column_name = v.c
  );
  IF manque IS NOT NULL THEN
    RAISE EXCEPTION 'Colonnes absentes : %. Rien n''est fait.', manque;
  END IF;
END $$;

-- Cle de comparaison : sans accents, majuscules, espaces ni ponctuation.
-- Memes caracteres que cleBarometre() du site (verifie par pnpm test:barometre).
CREATE OR REPLACE FUNCTION public.mapa_barometre_cle(p_texte TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT regexp_replace(lower(translate(p_texte,
    'àâäáãéèêëíìîïóòôöõúùûüçñÀÂÄÁÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇÑ',
    'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn')), '[^a-z0-9]', '', 'g')
$$;

CREATE OR REPLACE FUNCTION public.mapa_barometre_demande(p_lieux JSONB DEFAULT '{}'::jsonb, p_types JSONB DEFAULT '{}'::jsonb)
RETURNS TABLE (commune TEXT, operation TEXT, type_bien TEXT, tranche_prix TEXT, nombre INTEGER, affichage TEXT)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH demandes_crm AS (
    SELECT d.bien_id, d.ville, d.categorie, d.type AS sens,
           (COALESCE(d.recue_le, d.creee_le) AT TIME ZONE 'Europe/Luxembourg')::date AS jour
    FROM public.crm_demandes d
    WHERE COALESCE(d.recue_le, d.creee_le) >= now() - INTERVAL '12 months'
      AND COALESCE(d.recue_le, d.creee_le) <= now()
  ),
  crm_par_jour AS (
    SELECT c.bien_id, c.jour, count(*) AS n
    FROM demandes_crm c
    WHERE c.bien_id IS NOT NULL
    GROUP BY c.bien_id, c.jour
  ),
  demandes_site AS (
    SELECT b.id AS bien_id, x.jour,
           row_number() OVER (PARTITION BY b.id, x.jour ORDER BY l.created_at, l.id) AS rang
    FROM public.leads l
    JOIN public.properties b ON b.slug = l.property_ref
    CROSS JOIN LATERAL (SELECT (l.created_at AT TIME ZONE 'Europe/Luxembourg')::date AS jour) x
    WHERE l.type = 'property_request'
      AND l.created_at >= now() - INTERVAL '12 months'
      AND l.created_at <= now()
  ),
  toutes AS (
    SELECT c.bien_id, c.ville, c.categorie, c.sens FROM demandes_crm c
    UNION ALL
    SELECT s.bien_id, NULL, NULL, NULL
    FROM demandes_site s
    LEFT JOIN crm_par_jour j ON j.bien_id = s.bien_id AND j.jour = s.jour
    WHERE s.rang > COALESCE(j.n, 0)
  ),
  decrites AS (
    SELECT
      COALESCE(
        CASE WHEN b.id IS NOT NULL THEN COALESCE(
          p_lieux ->> public.mapa_barometre_cle(b.listing_data -> 'facts' ->> 'city_commune'),
          p_lieux ->> public.mapa_barometre_cle(b.city))
        ELSE p_lieux ->> public.mapa_barometre_cle(t.ville) END,
        'Commune à préciser ou hors Luxembourg') AS commune,
      CASE
        WHEN b.transaction = 'sale' THEN 'vente'
        WHEN b.transaction = 'rent' THEN 'location'
        WHEN public.mapa_barometre_cle(t.sens) IN ('achat', 'vente') THEN 'vente'
        WHEN public.mapa_barometre_cle(t.sens) = 'location' THEN 'location'
        ELSE 'à préciser'
      END AS operation,
      COALESCE(p_types ->> public.mapa_barometre_cle(CASE WHEN b.id IS NOT NULL THEN b.property_type ELSE t.categorie END), 'à préciser') AS type_bien,
      -- Rang de la tranche : 1 a 5 vente, 11 a 14 location, 90 et 91 sans prix, 92 sans bien.
      CASE
        WHEN b.id IS NULL THEN 92
        WHEN b.price_on_demand IS TRUE THEN 90
        WHEN b.price IS NULL OR b.price <= 0 THEN 91
        WHEN b.transaction = 'rent' THEN
          CASE WHEN b.price < 1500 THEN 11 WHEN b.price < 2500 THEN 12 WHEN b.price < 4000 THEN 13 ELSE 14 END
        WHEN b.price < 500000 THEN 1
        WHEN b.price < 750000 THEN 2
        WHEN b.price < 1000000 THEN 3
        WHEN b.price < 1500000 THEN 4
        ELSE 5
      END AS rang_prix
    FROM toutes t
    LEFT JOIN public.properties b ON b.id = t.bien_id
  ),
  comptees AS (
    SELECT q.commune, q.operation, q.type_bien, q.rang_prix, count(*)::integer AS n
    FROM decrites q
    GROUP BY q.commune, q.operation, q.type_bien, q.rang_prix
  )
  SELECT
    z.commune, z.operation, z.type_bien,
    CASE z.rang_prix
      WHEN 1 THEN 'moins de 500 000 €'
      WHEN 2 THEN '500 000 à 749 999 €'
      WHEN 3 THEN '750 000 à 999 999 €'
      WHEN 4 THEN '1 000 000 à 1 499 999 €'
      WHEN 5 THEN '1 500 000 € et plus'
      WHEN 11 THEN 'moins de 1 500 € par mois'
      WHEN 12 THEN '1 500 à 2 499 € par mois'
      WHEN 13 THEN '2 500 à 3 999 € par mois'
      WHEN 14 THEN '4 000 € et plus par mois'
      WHEN 90 THEN 'prix sur demande'
      WHEN 92 THEN 'bien non relié'
      ELSE 'prix inconnu'
    END,
    CASE WHEN z.n >= 5 THEN z.n END,
    CASE WHEN z.n >= 5 THEN z.n::text ELSE 'pas assez de données' END
  FROM comptees z
  ORDER BY z.commune, z.operation DESC, z.type_bien, z.rang_prix
$$;

COMMENT ON FUNCTION public.mapa_barometre_demande(jsonb, jsonb) IS 'Demandes des 12 derniers mois par commune, type et tranche de prix. Aucun chiffre sous 5 demandes, aucune donnee personnelle.';

-- SECURITY INVOKER : les regles d'acces des tables s'appliquent, un compte
-- connecte qui n'est pas administrateur ne voit aucune demande.
REVOKE ALL ON FUNCTION public.mapa_barometre_cle(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.mapa_barometre_demande(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mapa_barometre_cle(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.mapa_barometre_demande(jsonb, jsonb) TO authenticated, service_role;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- CONTROLE (lecture seule) : OK ou ERREUR par point.
WITH f AS (
  SELECT p.prosecdef, p.provolatile, p.proconfig
  FROM pg_proc p WHERE p.oid = to_regprocedure('public.mapa_barometre_demande(jsonb, jsonb)')
), points(ordre, point, ok) AS (
  SELECT 1, 'fonction presente', EXISTS (SELECT 1 FROM f)
  UNION ALL
  SELECT 2, 'lecture seule, avec les droits de celui qui appelle', EXISTS (SELECT 1 FROM f WHERE NOT f.prosecdef AND f.provolatile = 's' AND f.proconfig IS NOT NULL)
  UNION ALL
  SELECT 3, 'fermee au public', NOT has_function_privilege('anon', 'public.mapa_barometre_demande(jsonb, jsonb)', 'EXECUTE')
  UNION ALL
  SELECT 4, 'ouverte au serveur', has_function_privilege('service_role', 'public.mapa_barometre_demande(jsonb, jsonb)', 'EXECUTE')
  UNION ALL
  SELECT 5, 'cle de comparaison', public.mapa_barometre_cle('Esch-sur-Alzette') = 'eschsuralzette' AND public.mapa_barometre_cle('Pétange') = 'petange'
  UNION ALL
  SELECT 6, 'calcul lance, aucun chiffre sous 5 demandes', NOT EXISTS (SELECT 1 FROM public.mapa_barometre_demande() d WHERE d.nombre < 5)
)
SELECT ordre, point, CASE WHEN ok THEN 'OK' ELSE 'ERREUR' END AS resultat FROM points ORDER BY ordre;
