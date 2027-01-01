-- =====================================================================
-- 93 OFF-MARKET ET PACK VIDEO
-- À exécuter par Julien après test local par Claude, après le SQL 92
-- MAPA Property. Ecrit le 2027-01-01. Pas encore execute, pas encore teste
-- sur une vraie base.
-- A executer APRES la mise en ligne de la branche fixe-20270101.
-- MODIFIE uniquement answer_fr, answer_en, answer_de de public.faqs :
--   1. page elena, question sur le Pack Video : texte du SQL 91, avec le
--      moment du paiement pour un mandat autonome ;
--   2. la phrase sans source sur les ventes off-market, et elle seule,
--      partout ou elle existe (formes exactes de lib/elena/elena-qa.json).
-- Sauvegarde des anciens textes dans public.sauvegarde_textes_20261227.
-- Rejouable : la seconde execution ne sauvegarde rien et ne change rien.
-- Apres execution : bouton Rafraichir le site, dans l'admin.
-- =====================================================================

BEGIN;

DROP TABLE IF EXISTS pg_temp.textes_93;
CREATE TEMP TABLE textes_93 (page_key text NOT NULL, question_fr text NOT NULL, answer_fr text NOT NULL, answer_en text NOT NULL, answer_de text NOT NULL, PRIMARY KEY (page_key, question_fr));
INSERT INTO pg_temp.textes_93 (page_key, question_fr, answer_fr, answer_en, answer_de) VALUES
  ('elena', 'Qu''est-ce que le Pack Vidéo ?',
   'Une option : tournage professionnel, drone si pertinent, post-production et fichiers haute définition. Appartement jusqu''à 150 m² : 750 € HT + TVA 17 %. Appartement de plus de 150 m² : sur devis. Maison jusqu''à 350 m² : 1 250 € HT + TVA 17 %. Maison de plus de 350 m² : sur devis. Avec un mandat exclusif, semi-exclusif ou simple, le Pack Vidéo est payable à la signature du mandat, puis entièrement déduit de nos honoraires à l''acte si la vente se fait. Avec un mandat autonome : même tarif, payable à la signature du mandat, sans publication sur les réseaux de MAPA Property et sans publicité payante, et le Pack Vidéo n''est pas déduit des honoraires.',
   'An option: professional filming, drone where relevant, post-production and high-definition files. Flat up to 150 m²: €750 excl. VAT + VAT 17%. Flat over 150 m²: by quotation. House up to 350 m²: €1,250 excl. VAT + VAT 17%. House over 350 m²: by quotation. With an exclusive, semi-exclusive or simple mandate, the Video Pack is payable when the mandate is signed, then fully deducted from our fees at the notarial deed if the sale goes through. With an autonomous mandate: same price, payable when the mandate is signed, without publication on MAPA Property''s social media and without paid advertising, and the Video Pack is not deducted from the fees.',
   'Eine Option: professioneller Dreh, Drohne falls sinnvoll, Nachbearbeitung und hochauflösende Dateien. Wohnung bis 150 m²: 750 € netto + MwSt. 17 %. Wohnung über 150 m²: auf Angebot. Haus bis 350 m²: 1 250 € netto + MwSt. 17 %. Haus über 350 m²: auf Angebot. Bei einem exklusiven, halb-exklusiven oder einfachen Mandat ist das Videopaket bei Unterzeichnung des Mandats zahlbar und wird danach vollständig von unserem Honorar bei der notariellen Urkunde abgezogen, wenn der Verkauf zustande kommt. Bei einem autonomen Mandat: gleicher Preis, zahlbar bei Unterzeichnung des Mandats, ohne Veröffentlichung in den sozialen Netzwerken von MAPA Property und ohne bezahlte Werbung, und das Videopaket wird nicht vom Honorar abgezogen.');

DROP TABLE IF EXISTS pg_temp.phrases_93;
CREATE TEMP TABLE phrases_93 (rang int PRIMARY KEY, ancien_fr text NOT NULL, nouveau_fr text NOT NULL, ancien_en text NOT NULL, nouveau_en text NOT NULL, ancien_de text NOT NULL, nouveau_de text NOT NULL);
INSERT INTO pg_temp.phrases_93 (rang, ancien_fr, nouveau_fr, ancien_en, nouveau_en, ancien_de, nouveau_de) VALUES
  (1,
   'Au Luxembourg comme en Europe, de plus en plus de biens se vendent en off-market : ils ne sont jamais',
   'Environ une vente de logement sur dix se fait sans annonce publique en Europe, et environ une sur trois dans le haut de gamme, selon les chiffres récents disponibles. Ces biens ne sont jamais',
   'In Luxembourg as in Europe, more and more properties are sold off-market: they are never',
   'Around one home sale in ten takes place without a public listing in Europe, and around one in three in the high-end segment, according to the recent figures available. These properties are never',
   'In Luxemburg wie in Europa werden immer mehr Immobilien off-market verkauft: Sie werden nirgends',
   'Etwa jeder zehnte Wohnungsverkauf in Europa erfolgt ohne öffentliche Anzeige, im gehobenen Segment etwa jeder dritte, nach den neuesten verfügbaren Zahlen. Diese Immobilien werden nirgends'),
  (2,
   'De plus en plus de biens se vendent en off-market, sans jamais être publiés : le mandat',
   'Environ une vente de logement sur dix se fait sans annonce publique en Europe, et environ une sur trois dans le haut de gamme, selon les chiffres récents disponibles. Le mandat',
   'More and more properties are sold off-market without ever being published: the search',
   'Around one home sale in ten takes place without a public listing in Europe, and around one in three in the high-end segment, according to the recent figures available. The search',
   'Immer mehr Immobilien werden off-market verkauft, ohne je veröffentlicht zu werden: Der Suchauftrag',
   'Etwa jeder zehnte Wohnungsverkauf in Europa erfolgt ohne öffentliche Anzeige, im gehobenen Segment etwa jeder dritte, nach den neuesten verfügbaren Zahlen. Der Suchauftrag'),
  (3,
   'De plus en plus de biens se vendent en off-market : confiez-nous',
   'Environ une vente de logement sur dix se fait sans annonce publique en Europe, et environ une sur trois dans le haut de gamme, selon les chiffres récents disponibles. Confiez-nous',
   'More and more properties are sold off-market: entrust us',
   'Around one home sale in ten takes place without a public listing in Europe, and around one in three in the high-end segment, according to the recent figures available. Entrust us',
   'Immer mehr Immobilien werden off-market verkauft: Vertrauen',
   'Etwa jeder zehnte Wohnungsverkauf in Europa erfolgt ohne öffentliche Anzeige, im gehobenen Segment etwa jeder dritte, nach den neuesten verfügbaren Zahlen. Vertrauen');

DROP TABLE IF EXISTS pg_temp.nouveaux_93;
CREATE TEMP TABLE nouveaux_93 AS
SELECT x.id, x.pack, x.answer_fr, x.answer_en, x.answer_de
FROM (
  SELECT f.id,
         (t.question_fr IS NOT NULL) AS pack,
         coalesce(t.answer_fr, replace(replace(replace(f.answer_fr, p1.ancien_fr, p1.nouveau_fr), p2.ancien_fr, p2.nouveau_fr), p3.ancien_fr, p3.nouveau_fr)) AS answer_fr,
         coalesce(t.answer_en, replace(replace(replace(f.answer_en, p1.ancien_en, p1.nouveau_en), p2.ancien_en, p2.nouveau_en), p3.ancien_en, p3.nouveau_en)) AS answer_en,
         coalesce(t.answer_de, replace(replace(replace(f.answer_de, p1.ancien_de, p1.nouveau_de), p2.ancien_de, p2.nouveau_de), p3.ancien_de, p3.nouveau_de)) AS answer_de,
         f.answer_fr AS avant_fr, f.answer_en AS avant_en, f.answer_de AS avant_de
  FROM public.faqs f
  LEFT JOIN pg_temp.textes_93 t ON t.page_key = f.page_key AND t.question_fr = f.question_fr
  CROSS JOIN (SELECT * FROM pg_temp.phrases_93 WHERE rang = 1) p1
  CROSS JOIN (SELECT * FROM pg_temp.phrases_93 WHERE rang = 2) p2
  CROSS JOIN (SELECT * FROM pg_temp.phrases_93 WHERE rang = 3) p3
) x
WHERE x.pack
   OR x.answer_fr IS DISTINCT FROM x.avant_fr
   OR x.answer_en IS DISTINCT FROM x.avant_en
   OR x.answer_de IS DISTINCT FROM x.avant_de;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_fr', f.answer_fr, now()
FROM public.faqs f JOIN pg_temp.nouveaux_93 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_en', f.answer_en, now()
FROM public.faqs f JOIN pg_temp.nouveaux_93 n ON n.id = f.id
WHERE f.answer_en IS DISTINCT FROM n.answer_en;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_de', f.answer_de, now()
FROM public.faqs f JOIN pg_temp.nouveaux_93 n ON n.id = f.id
WHERE f.answer_de IS DISTINCT FROM n.answer_de;

UPDATE public.faqs f SET
  answer_fr = n.answer_fr,
  answer_en = n.answer_en,
  answer_de = n.answer_de,
  updated_at = now()
FROM pg_temp.nouveaux_93 n
WHERE n.id = f.id
  AND (f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de);

COMMIT;

SELECT '1. question du Pack Video introuvable' AS controle,
       count(*)::text AS resultat, '0' AS attendu
FROM pg_temp.textes_93 t
WHERE NOT EXISTS (SELECT 1 FROM public.faqs f WHERE f.question_fr = t.question_fr AND f.page_key = t.page_key)
UNION ALL
SELECT '2. lignes visees dont le texte n''est pas le nouveau', count(*)::text, '0'
FROM public.faqs f JOIN pg_temp.nouveaux_93 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de
UNION ALL
SELECT '3. lignes qui contiennent encore la phrase sans source', count(*)::text, '0'
FROM public.faqs f
WHERE f.answer_fr ILIKE '%de plus en plus de biens se vendent%'
   OR f.answer_en ILIKE '%more and more properties are sold%'
   OR f.answer_de ILIKE '%immer mehr Immobilien%verkauft%'
UNION ALL
SELECT '4. lignes off-market changees cette fois', count(*)::text, 'pour information, 0 si rejoue'
FROM pg_temp.nouveaux_93 WHERE NOT pack
UNION ALL
SELECT '5. ligne du Pack Video visee', count(*)::text, '1'
FROM pg_temp.nouveaux_93 WHERE pack
ORDER BY 1;
