-- =====================================================================
-- 91 PACK VIDEO : GRILLE COMPLETE DANS LA REPONSE D'ELENA
-- Exécuté en production le 30 décembre 2026, contrôles 0, 0, 1
-- MAPA Property. Ecrit le 2026-12-30. Enregistre ici pour memoire : ne pas
-- l'executer de nouveau (rejouable, mais inutile).
-- MODIFIE uniquement answer_fr, answer_en, answer_de de public.faqs, pour
-- une question de la page elena.
-- Sauvegarde des anciens textes dans public.sauvegarde_textes_20261227.
-- Rejouable : la seconde execution ne sauvegarde rien et ne change rien.
-- Apres execution : bouton Rafraichir le site, dans l'admin.
-- =====================================================================

BEGIN;

DROP TABLE IF EXISTS pg_temp.textes_91;
CREATE TEMP TABLE textes_91 (page_key text NOT NULL, question_fr text NOT NULL, answer_fr text NOT NULL, answer_en text NOT NULL, answer_de text NOT NULL, PRIMARY KEY (page_key, question_fr));
INSERT INTO pg_temp.textes_91 (page_key, question_fr, answer_fr, answer_en, answer_de) VALUES
  ('elena', 'Qu''est-ce que le Pack Vidéo ?',
   'Une option : tournage professionnel, drone si pertinent, post-production et fichiers haute définition. Appartement jusqu''à 150 m² : 750 € HT + TVA 17 %. Appartement de plus de 150 m² : sur devis. Maison jusqu''à 350 m² : 1 250 € HT + TVA 17 %. Maison de plus de 350 m² : sur devis. Avec un mandat exclusif, semi-exclusif ou simple, le Pack Vidéo est payable à la signature du mandat, puis entièrement déduit de nos honoraires à l''acte si la vente se fait. Avec un mandat autonome : même tarif, sans publication sur les réseaux de MAPA Property et sans publicité payante, et le Pack Vidéo n''est pas déduit des honoraires.',
   'An option: professional filming, drone where relevant, post-production and high-definition files. Flat up to 150 m²: €750 excl. VAT + VAT 17%. Flat over 150 m²: by quotation. House up to 350 m²: €1,250 excl. VAT + VAT 17%. House over 350 m²: by quotation. With an exclusive, semi-exclusive or simple mandate, the Video Pack is payable when the mandate is signed, then fully deducted from our fees at the notarial deed if the sale goes through. With an autonomous mandate: same price, without publication on MAPA Property''s social media and without paid advertising, and the Video Pack is not deducted from the fees.',
   'Eine Option: professioneller Dreh, Drohne falls sinnvoll, Nachbearbeitung und hochauflösende Dateien. Wohnung bis 150 m²: 750 € netto + MwSt. 17 %. Wohnung über 150 m²: auf Angebot. Haus bis 350 m²: 1 250 € netto + MwSt. 17 %. Haus über 350 m²: auf Angebot. Bei einem exklusiven, halb-exklusiven oder einfachen Mandat ist das Videopaket bei Unterzeichnung des Mandats zahlbar und wird danach vollständig von unserem Honorar bei der notariellen Urkunde abgezogen, wenn der Verkauf zustande kommt. Bei einem autonomen Mandat: gleicher Preis, ohne Veröffentlichung in den sozialen Netzwerken von MAPA Property und ohne bezahlte Werbung, und das Videopaket wird nicht vom Honorar abgezogen.');

DROP TABLE IF EXISTS pg_temp.nouveaux_91;
CREATE TEMP TABLE nouveaux_91 AS
SELECT f.id, t.answer_fr, t.answer_en, t.answer_de
FROM public.faqs f
JOIN pg_temp.textes_91 t ON t.page_key = f.page_key AND t.question_fr = f.question_fr;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_fr', f.answer_fr, now()
FROM public.faqs f JOIN pg_temp.nouveaux_91 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_en', f.answer_en, now()
FROM public.faqs f JOIN pg_temp.nouveaux_91 n ON n.id = f.id
WHERE f.answer_en IS DISTINCT FROM n.answer_en;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_de', f.answer_de, now()
FROM public.faqs f JOIN pg_temp.nouveaux_91 n ON n.id = f.id
WHERE f.answer_de IS DISTINCT FROM n.answer_de;

UPDATE public.faqs f SET
  answer_fr = n.answer_fr,
  answer_en = n.answer_en,
  answer_de = n.answer_de,
  updated_at = now()
FROM pg_temp.nouveaux_91 n
WHERE n.id = f.id
  AND (f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de);

COMMIT;

SELECT '1. questions prevues introuvables' AS controle,
       count(*)::text AS resultat, '0' AS attendu
FROM pg_temp.textes_91 t
WHERE NOT EXISTS (SELECT 1 FROM public.faqs f WHERE f.question_fr = t.question_fr AND f.page_key = t.page_key)
UNION ALL
SELECT '2. lignes visees dont le texte n''est pas le nouveau', count(*)::text, '0'
FROM public.faqs f JOIN pg_temp.nouveaux_91 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de
UNION ALL
SELECT '3. nombre de lignes visees', count(*)::text, '1'
FROM pg_temp.nouveaux_91
ORDER BY 1;
