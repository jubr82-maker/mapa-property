-- =====================================================================
-- 74a. LECTURE SEULE : textes publics a relire (27 dec. 2026)
-- =====================================================================
-- But : trouver, dans les textes que les visiteurs lisent et qui viennent de
-- la base, les phrases sur l'estimation a corriger (fourchette en ligne,
-- estimation instantanee, gratuite « dans le cadre d'un mandat », expertise).
--
-- Ce fichier ne modifie RIEN : un seul SELECT, aucune ecriture. Copier le
-- resultat et l'envoyer : les corrections seront ecrites ensuite.
--
-- Tables lues (contenu public seulement, d'apres les fichiers SQL du depot) :
--   faqs                        23_faq.sql, 37_elena_reponses.sql (FAQ et Elena)
--   blog_posts                  25_seo_blog_langues.sql
--   blog_standard_ending        27_blog_fin_article.sql
--   listing_templates           execution/17_modeles_annonces.sql (fin des annonces)
--   site_content                20260513_cms_site_content.sql
--   city_experiences            46_etape1b.sql
--   city_photos                 46_etape1b.sql (textes des photos)
--   property_searches           execution/18_recherches_en_cours.sql (recherches
--                               publiees seulement : ni en pause, ni trouvees)
--   properties                  titres et descriptions des biens publies
--   properties_offmarket_public vue publique, titres et descriptions
-- Aucune table de clients (contacts, demandes, estimations, dossiers, avis).
-- Seules les colonnes de texte publiees sont lues : la liste est fermee
-- (colonne « cle » ci-dessous).
--
-- Colonnes du resultat : table, ligne (identifiant), colonne, langue, mots
-- trouves, publie (oui, non ou vide), texte complet.
-- « mandat » et « gratuit » sont des mots courants : beaucoup de lignes seront
-- justes. Elles sont listees pour etre relues, pas pour etre toutes changees.
-- =====================================================================

WITH textes AS (
  SELECT 'faqs' AS nom_table, x.id::text AS ligne, e.key AS cle, e.value AS texte, x.published::text AS publie,
         x.page_key AS repere
  FROM public.faqs x CROSS JOIN LATERAL jsonb_each_text(to_jsonb(x)) e
  WHERE e.key ~ '^(question|answer|variants|button_label)_(fr|en|de)$'

  UNION ALL
  SELECT 'blog_posts', x.id::text, e.key, e.value, to_jsonb(x) ->> 'is_published', to_jsonb(x) ->> 'slug'
  FROM public.blog_posts x CROSS JOIN LATERAL jsonb_each_text(to_jsonb(x)) e
  WHERE e.key ~ '^(title|excerpt|content|faq|meta_title|meta_description)(_(fr|en|de))?$'

  UNION ALL
  SELECT 'blog_standard_ending', x.id::text, e.key, e.value, 'true', 'fin des articles'
  FROM public.blog_standard_ending x CROSS JOIN LATERAL jsonb_each_text(to_jsonb(x)) e
  WHERE e.key ~ '^(heading|text_commune|text_general|signature)_(fr|en|de)$'

  UNION ALL
  SELECT 'listing_templates', concat_ws(' ', to_jsonb(x) ->> 'lang', to_jsonb(x) ->> 'part'), e.key, e.value, NULL, to_jsonb(x) ->> 'lang'
  FROM public.listing_templates x CROSS JOIN LATERAL jsonb_each_text(to_jsonb(x)) e
  WHERE e.key = 'body'

  UNION ALL
  SELECT 'site_content', x.id::text, e.key, e.value, 'true', concat_ws(' ', x.key, x.locale)
  FROM public.site_content x CROSS JOIN LATERAL jsonb_each_text(to_jsonb(x)) e
  WHERE e.key = 'content'

  UNION ALL
  SELECT 'city_experiences', x.city_slug, e.key, e.value, 'true', x.city_slug
  FROM public.city_experiences x CROSS JOIN LATERAL jsonb_each_text(to_jsonb(x)) e
  WHERE e.key ~ '^text_(fr|en|de)$'

  UNION ALL
  SELECT 'city_photos', x.id::text, e.key, e.value, (NOT x.hidden)::text, x.city_slug
  FROM public.city_photos x CROSS JOIN LATERAL jsonb_each_text(to_jsonb(x)) e
  WHERE e.key ~ '^alt_(fr|en|de)$'

  UNION ALL
  SELECT 'property_searches', x.reference, e.key, e.value, (x.status = 'published')::text, x.reference
  FROM public.property_searches x CROSS JOIN LATERAL jsonb_each_text(to_jsonb(x)) e
  WHERE e.key ~ '^(title|description|criteria)_(fr|en|de)$' AND x.status = 'published'

  UNION ALL
  SELECT 'properties', x.id::text, e.key, e.value, 'true', to_jsonb(x) ->> 'slug'
  FROM public.properties x CROSS JOIN LATERAL jsonb_each_text(to_jsonb(x)) e
  WHERE e.key ~ '^(title|description)_(fr|en|de)$' AND (to_jsonb(x) ->> 'is_published') = 'true'

  UNION ALL
  SELECT 'properties_offmarket_public', x.id::text, e.key, e.value, 'true', to_jsonb(x) ->> 'reference'
  FROM public.properties_offmarket_public x CROSS JOIN LATERAL jsonb_each_text(to_jsonb(x)) e
  WHERE e.key ~ '^(title|description|short_pitch)(_(fr|en|de))?$'
),
trouves AS (
  SELECT t.*,
         (SELECT string_agg(DISTINCT lower(m[1]), ', ' ORDER BY lower(m[1]))
          FROM regexp_matches(
            t.texte,
            -- fr, puis en, puis de
            '(fourchette|instantan|en ligne|gratuit|mandat|expertise'
            || '|price range|indicative range|instant|online|\mfree\M|appraisal|simulat'
            || '|spanne|sofort|kostenlos|auftrag|gutachten|rechner)',
            'gi') AS m) AS mots
  FROM textes t
  WHERE t.texte IS NOT NULL AND t.texte <> ''
)
SELECT nom_table AS "table",
       ligne,
       repere,
       cle AS colonne,
       COALESCE(substring(cle FROM '_(fr|en|de)$'), substring(repere FROM '\m(fr|en|de)\M'), '') AS langue,
       publie,
       mots,
       -- Les plus urgentes d'abord : une phrase sur l'estimation avec un de ces mots.
       CASE WHEN texte ~* '(estimation|estim|valuation|bewertung|schätzung|valeur)'
             AND mots ~ '(fourchette|instant|en ligne|gratuit|expertise|range|online|free|appraisal|simulat|spanne|sofort|kostenlos|gutachten|rechner)'
            THEN 'a relire en premier' ELSE 'a relire' END AS priorite,
       texte
FROM trouves
WHERE mots IS NOT NULL
ORDER BY priorite DESC, nom_table, repere, cle;

-- ---------------------------------------------------------------------
-- SECONDE LECTURE, FACULTATIVE. A lancer seule, et seulement apres les
-- fichiers 66 (publications) et 72 (quiz) : sinon la table n'existe pas.
-- ---------------------------------------------------------------------
-- SELECT 'quiz' AS "table", id::text AS ligne, 'contenu' AS colonne, statut, contenu::text AS texte
-- FROM public.quiz
-- WHERE contenu::text ~* '(fourchette|instantan|en ligne|gratuit|mandat|expertise|online|\mfree\M|appraisal|spanne|kostenlos|gutachten)'
-- UNION ALL
-- SELECT 'reseaux_publications', cle, 'textes', statut, textes::text
-- FROM public.reseaux_publications
-- WHERE textes::text ~* '(fourchette|instantan|en ligne|gratuit|mandat|expertise|online|\mfree\M|appraisal|spanne|kostenlos|gutachten)';
