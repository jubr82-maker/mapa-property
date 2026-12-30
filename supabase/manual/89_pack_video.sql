-- =====================================================================
-- 89 PACK VIDEO : TARIFS DANS LES REPONSES D'ELENA
-- MAPA Property. Ecrit le 2026-12-30, NON EXECUTE, a tester d'abord sur
-- une base locale avec des donnees fictives.
-- A executer APRES la mise en ligne des corrections du 30 decembre.
-- MODIFIE uniquement answer_fr, answer_en, answer_de de public.faqs, pour
-- deux questions de la page elena.
-- Sauvegarde des anciens textes dans public.sauvegarde_textes_20261227.
-- Rejouable : la seconde execution ne sauvegarde rien et ne change rien.
-- Apres execution : bouton Rafraichir le site, dans l'admin.
-- =====================================================================

BEGIN;

DROP TABLE IF EXISTS pg_temp.textes_89;
CREATE TEMP TABLE textes_89 (page_key text NOT NULL, question_fr text NOT NULL, answer_fr text NOT NULL, answer_en text NOT NULL, answer_de text NOT NULL, PRIMARY KEY (page_key, question_fr));
INSERT INTO pg_temp.textes_89 (page_key, question_fr, answer_fr, answer_en, answer_de) VALUES
  ('elena', 'Dois-je payer quelque chose avant la vente ?',
   'Pour une vente, nos honoraires sont dus à la signature de l''acte authentique, sauf disposition contraire écrite. Seul le Pack Vidéo, si vous le choisissez, est payable à la signature du mandat.',
   'For a sale, our fees are due on signature of the notarial deed, unless otherwise agreed in writing. Only the Video Pack, if you choose it, is payable when the mandate is signed.',
   'Bei einem Verkauf sind unsere Honorare bei Unterzeichnung der notariellen Urkunde fällig, sofern nicht schriftlich anders vereinbart. Nur das Videopaket, falls Sie es wählen, ist bei Unterzeichnung des Mandats zahlbar.'),
  ('elena', 'Qu''est-ce que le Pack Vidéo ?',
   'Une option : tournage professionnel, drone si pertinent, post-production et fichiers haute définition. Appartement jusqu''à 150 m² : 750 € HT + TVA 17 %. Maison jusqu''à 350 m² : 1 250 € HT + TVA 17 %. Maison de plus de 350 m² : sur devis. Avec un mandat exclusif, semi-exclusif ou simple, le Pack Vidéo est payable à la signature du mandat, puis entièrement déduit de nos honoraires à l''acte si la vente se fait. Avec un mandat autonome : même tarif, sans publication sur les réseaux de MAPA Property et sans publicité payante.',
   'An option: professional filming, drone where relevant, post-production and high-definition files. Flat up to 150 m²: €750 excl. VAT + VAT 17%. House up to 350 m²: €1,250 excl. VAT + VAT 17%. House over 350 m²: by quotation. With an exclusive, semi-exclusive or simple mandate, the Video Pack is payable when the mandate is signed, then fully deducted from our fees at the notarial deed if the sale goes through. With an autonomous mandate: same price, without publication on MAPA Property''s social media and without paid advertising.',
   'Eine Option: professioneller Dreh, Drohne falls sinnvoll, Nachbearbeitung und hochauflösende Dateien. Wohnung bis 150 m²: 750 € netto + MwSt. 17 %. Haus bis 350 m²: 1 250 € netto + MwSt. 17 %. Haus über 350 m²: auf Angebot. Bei einem exklusiven, halb-exklusiven oder einfachen Mandat ist das Videopaket bei Unterzeichnung des Mandats zahlbar und wird danach vollständig von unserem Honorar bei der notariellen Urkunde abgezogen, wenn der Verkauf zustande kommt. Bei einem autonomen Mandat: gleicher Preis, ohne Veröffentlichung in den sozialen Netzwerken von MAPA Property und ohne bezahlte Werbung.');

DROP TABLE IF EXISTS pg_temp.nouveaux_89;
CREATE TEMP TABLE nouveaux_89 AS
SELECT f.id, t.answer_fr, t.answer_en, t.answer_de
FROM public.faqs f
JOIN pg_temp.textes_89 t ON t.page_key = f.page_key AND t.question_fr = f.question_fr;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_fr', f.answer_fr, now()
FROM public.faqs f JOIN pg_temp.nouveaux_89 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_en', f.answer_en, now()
FROM public.faqs f JOIN pg_temp.nouveaux_89 n ON n.id = f.id
WHERE f.answer_en IS DISTINCT FROM n.answer_en;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_de', f.answer_de, now()
FROM public.faqs f JOIN pg_temp.nouveaux_89 n ON n.id = f.id
WHERE f.answer_de IS DISTINCT FROM n.answer_de;

UPDATE public.faqs f SET
  answer_fr = n.answer_fr,
  answer_en = n.answer_en,
  answer_de = n.answer_de,
  updated_at = now()
FROM pg_temp.nouveaux_89 n
WHERE n.id = f.id
  AND (f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de);

COMMIT;

SELECT '1. questions prevues introuvables' AS controle,
       count(*)::text AS resultat, '0' AS attendu
FROM pg_temp.textes_89 t
WHERE NOT EXISTS (SELECT 1 FROM public.faqs f WHERE f.question_fr = t.question_fr AND f.page_key = t.page_key)
UNION ALL
SELECT '2. lignes visees dont le texte n''est pas le nouveau', count(*)::text, '0'
FROM public.faqs f JOIN pg_temp.nouveaux_89 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de
UNION ALL
SELECT '3. nombre de lignes visees', count(*)::text, '2'
FROM pg_temp.nouveaux_89
UNION ALL
SELECT '4. questions du site qui annoncent encore le Pack Video sur devis pour tous',
       coalesce(string_agg(DISTINCT f.page_key, ', '), '0'), '0'
FROM public.faqs f
WHERE f.answer_fr ILIKE '%option sur devis%' OR f.answer_fr ILIKE '%Pack Vidéo%fait l''objet d''un devis%'
ORDER BY 1;
