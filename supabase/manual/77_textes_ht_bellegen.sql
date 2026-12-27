-- =====================================================================
-- 77 TEXTES DES QUESTIONS : HT ET TVA 17 %, RESERVE SUR LE BELLEGEN AKT
-- MAPA Property, prepare le 2026-12-27. MODIFIE uniquement les reponses
-- (answer_fr, answer_en, answer_de) de 20 lignes de public.faqs, reperees par
-- leur page et leur question_fr EXACTE (SQL 24 et 37) :
--   8 lignes des pages : agence 2, vendre 3, louer 1 et 2,
--     mandat-recherche 1 et 2, broker-international 4, acheter 2 ;
--   12 reponses d'Elena : E026 a E030, E032, E051, E062, E063, E069, E070,
--     E084.
-- Aucune autre ligne, aucune structure, aucun droit (RLS) n'est modifie.
--   1. « hors TVA » devient « HT » ; « HT (+ TVA 17 %) » pour les montants en
--      euros et la ou le taux etait deja donne. Meme chose en EN et en DE.
--   2. Bellegen Akt : « sous reserve de la publication de la loi ».
-- Textes d'Elena : identiques a lib/elena/elena-qa.json apres execution
-- (verifie par scripts/test-elena.mts).
--
-- Sauvegarde : l'ancien texte est copie AVANT chaque modification dans la
-- table existante public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le).
-- Rejouable : la seconde execution ne trouve plus les anciennes expressions,
-- ne sauvegarde rien et ne change rien.
-- Mode d'emploi : coller le fichier ENTIER, Run. Un seul tableau (controles).
-- Apres execution : enregistrer une question frequente dans l'admin (meme
-- sans modification) pour rafraichir les pages du site.
-- =====================================================================

BEGIN;

-- Lignes visees (table temporaire : disparait a la fin de la connexion).
DROP TABLE IF EXISTS cibles_77;
CREATE TEMP TABLE cibles_77 (page_key text NOT NULL, question_fr text NOT NULL);
INSERT INTO cibles_77 (page_key, question_fr) VALUES
  ('agence', 'Quels sont les honoraires de l''agence ?'),
  ('vendre', 'Quand les honoraires sont-ils dus ?'),
  ('louer', 'Quels sont les honoraires de mise en location ?'),
  ('louer', 'Combien coûte la gestion locative ?'),
  ('mandat-recherche', 'Combien coûte un mandat de recherche ?'),
  ('mandat-recherche', 'À quoi sert l''avance sur frais ?'),
  ('broker-international', 'Quels sont les honoraires à l''international ?'),
  ('acheter', 'Qu''est-ce que le Bëllegen Akt ?'),
  ('elena', 'Qu''est-ce que le mandat exclusif ?'),
  ('elena', 'Qu''est-ce que le mandat semi-exclusif ?'),
  ('elena', 'Qu''est-ce que le mandat simple ?'),
  ('elena', 'Qu''est-ce que le mandat autonome ?'),
  ('elena', 'Combien prenez-vous pour vendre ?'),
  ('elena', 'Quand les honoraires sont-ils dus ?'),
  ('elena', 'Qu''est-ce que le Bëllegen Akt ?'),
  ('elena', 'Combien coûte un mandat de recherche ?'),
  ('elena', 'À quoi sert l''avance sur frais ?'),
  ('elena', 'Quels sont les honoraires de mise en location ?'),
  ('elena', 'Proposez-vous la gestion locative ?'),
  ('elena', 'Quels sont les honoraires à l''international ?');

-- 1. HT, francais.
INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_fr', f.answer_fr, now()
FROM public.faqs f JOIN cibles_77 c ON c.page_key = f.page_key AND c.question_fr = f.question_fr
WHERE f.answer_fr LIKE '%hors TVA%';

UPDATE public.faqs f SET
  answer_fr = replace(replace(replace(replace(f.answer_fr,
    'hors TVA (17', 'HT (+ TVA 17'),
    '250 euros hors TVA', '250 euros HT (+ TVA 17 %)'),
    '500 euros hors TVA', '500 euros HT (+ TVA 17 %)'),
    'hors TVA', 'HT'),
  updated_at = now()
FROM cibles_77 c
WHERE c.page_key = f.page_key AND c.question_fr = f.question_fr
  AND f.answer_fr LIKE '%hors TVA%';

-- 2. HT, anglais.
INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_en', f.answer_en, now()
FROM public.faqs f JOIN cibles_77 c ON c.page_key = f.page_key AND c.question_fr = f.question_fr
WHERE f.answer_en LIKE '%excluding VAT%';

UPDATE public.faqs f SET
  answer_en = replace(replace(replace(replace(f.answer_en,
    'excluding VAT (17%)', 'excl. VAT (+ 17% VAT)'),
    '250 euros excluding VAT', '250 euros excl. VAT (+ 17% VAT)'),
    '500 euros excluding VAT', '500 euros excl. VAT (+ 17% VAT)'),
    'excluding VAT', 'excl. VAT'),
  updated_at = now()
FROM cibles_77 c
WHERE c.page_key = f.page_key AND c.question_fr = f.question_fr
  AND f.answer_en LIKE '%excluding VAT%';

-- 3. HT, allemand (« zzgl. MwSt. » est deja la bonne formule : seuls changent
--    « zuzüglich MwSt. » et les montants en euros).
INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_de', f.answer_de, now()
FROM public.faqs f JOIN cibles_77 c ON c.page_key = f.page_key AND c.question_fr = f.question_fr
WHERE (f.answer_de LIKE '%zuzüglich MwSt.%' OR f.answer_de LIKE '%0 Euro zzgl. MwSt.%');

UPDATE public.faqs f SET
  answer_de = replace(replace(replace(f.answer_de,
    'zuzüglich MwSt.', 'zzgl. MwSt.'),
    '250 Euro zzgl. MwSt.', '250 Euro zzgl. 17 % MwSt.'),
    '500 Euro zzgl. MwSt.', '500 Euro zzgl. 17 % MwSt.'),
  updated_at = now()
FROM cibles_77 c
WHERE c.page_key = f.page_key AND c.question_fr = f.question_fr
  AND (f.answer_de LIKE '%zuzüglich MwSt.%' OR f.answer_de LIKE '%0 Euro zzgl. MwSt.%');

-- 4. Bellegen Akt, francais.
INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_fr', f.answer_fr, now()
FROM public.faqs f JOIN cibles_77 c ON c.page_key = f.page_key AND c.question_fr = f.question_fr
WHERE f.question_fr = 'Qu''est-ce que le Bëllegen Akt ?'
  AND (f.answer_fr LIKE '%première acquisition.%' OR f.answer_fr LIKE '%euros par acquéreur.%')
  AND f.answer_fr NOT LIKE '%sous réserve de la publication de la loi%';

UPDATE public.faqs f SET
  answer_fr = replace(replace(f.answer_fr,
    'première acquisition.', 'première acquisition, sous réserve de la publication de la loi.'),
    'euros par acquéreur.', 'euros par acquéreur, sous réserve de la publication de la loi.'),
  updated_at = now()
FROM cibles_77 c
WHERE c.page_key = f.page_key AND c.question_fr = f.question_fr
  AND f.question_fr = 'Qu''est-ce que le Bëllegen Akt ?'
  AND (f.answer_fr LIKE '%première acquisition.%' OR f.answer_fr LIKE '%euros par acquéreur.%')
  AND f.answer_fr NOT LIKE '%sous réserve de la publication de la loi%';

-- 5. Bellegen Akt, anglais.
INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_en', f.answer_en, now()
FROM public.faqs f JOIN cibles_77 c ON c.page_key = f.page_key AND c.question_fr = f.question_fr
WHERE f.question_fr = 'Qu''est-ce que le Bëllegen Akt ?'
  AND (f.answer_en LIKE '%first-time buyer condition.%' OR f.answer_en LIKE '%euros per buyer.%')
  AND f.answer_en NOT LIKE '%subject to the law being published%';

UPDATE public.faqs f SET
  answer_en = replace(replace(f.answer_en,
    'first-time buyer condition.', 'first-time buyer condition, subject to the law being published.'),
    'euros per buyer.', 'euros per buyer, subject to the law being published.'),
  updated_at = now()
FROM cibles_77 c
WHERE c.page_key = f.page_key AND c.question_fr = f.question_fr
  AND f.question_fr = 'Qu''est-ce que le Bëllegen Akt ?'
  AND (f.answer_en LIKE '%first-time buyer condition.%' OR f.answer_en LIKE '%euros per buyer.%')
  AND f.answer_en NOT LIKE '%subject to the law being published%';

-- 6. Bellegen Akt, allemand.
INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_de', f.answer_de, now()
FROM public.faqs f JOIN cibles_77 c ON c.page_key = f.page_key AND c.question_fr = f.question_fr
WHERE f.question_fr = 'Qu''est-ce que le Bëllegen Akt ?'
  AND (f.answer_de LIKE '%Ersterwerbsbedingung.%' OR f.answer_de LIKE '%Euro pro Käufer.%')
  AND f.answer_de NOT LIKE '%vorbehaltlich der Veröffentlichung des Gesetzes%';

UPDATE public.faqs f SET
  answer_de = replace(replace(f.answer_de,
    'Ersterwerbsbedingung.', 'Ersterwerbsbedingung, vorbehaltlich der Veröffentlichung des Gesetzes.'),
    'Euro pro Käufer.', 'Euro pro Käufer, vorbehaltlich der Veröffentlichung des Gesetzes.'),
  updated_at = now()
FROM cibles_77 c
WHERE c.page_key = f.page_key AND c.question_fr = f.question_fr
  AND f.question_fr = 'Qu''est-ce que le Bëllegen Akt ?'
  AND (f.answer_de LIKE '%Ersterwerbsbedingung.%' OR f.answer_de LIKE '%Euro pro Käufer.%')
  AND f.answer_de NOT LIKE '%vorbehaltlich der Veröffentlichung des Gesetzes%';

COMMIT;

-- Controles : trois SELECT reunis en un seul tableau (l'editeur n'affiche que
-- le dernier resultat). Le premier compte tout ce qui a ete sauvegarde pour ces
-- lignes : il ne bouge plus a la seconde execution. « lignes trouvees » doit
-- etre 20 : sinon une question a ete renommee ou supprimee dans l'admin.
SELECT '1. textes sauvegardes (lignes trouvees : '
         || (SELECT count(*) FROM public.faqs f JOIN cibles_77 c ON c.page_key = f.page_key AND c.question_fr = f.question_fr)
         || ' sur 20)' AS controle,
       count(*) AS nombre,
       'le meme nombre a la seconde execution' AS attendu
FROM public.sauvegarde_textes_20261227 s
WHERE s.tbl = 'faqs'
  AND s.col IN ('answer_fr', 'answer_en', 'answer_de')
  AND s.id::text IN (SELECT f.id::text FROM public.faqs f JOIN cibles_77 c ON c.page_key = f.page_key AND c.question_fr = f.question_fr)
UNION ALL
SELECT '2. lignes contenant encore « hors TVA » ou son equivalent en anglais ou en allemand',
       count(*),
       '0'
FROM public.faqs f JOIN cibles_77 c ON c.page_key = f.page_key AND c.question_fr = f.question_fr
WHERE f.answer_fr ILIKE '%hors TVA%'
   OR f.answer_en ILIKE '%excluding VAT%'
   OR f.answer_de ILIKE '%zuzüglich MwSt%'
   OR f.answer_de ILIKE '%ohne MwSt%'
   OR f.answer_de LIKE '%0 Euro zzgl. MwSt.%'
UNION ALL
SELECT '3. lignes sur le Bellegen Akt sans la reserve, dans au moins une langue',
       count(*),
       '0'
FROM public.faqs f JOIN cibles_77 c ON c.page_key = f.page_key AND c.question_fr = f.question_fr
WHERE (f.question_fr LIKE '%Bëllegen Akt%' OR f.answer_fr LIKE '%Bëllegen Akt%')
  AND (f.answer_fr NOT LIKE '%sous réserve de la publication de la loi%'
    OR f.answer_en NOT LIKE '%subject to the law being published%'
    OR f.answer_de NOT LIKE '%vorbehaltlich der Veröffentlichung des Gesetzes%')
ORDER BY 1;
