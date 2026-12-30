-- =====================================================================
-- 90 DELAIS DE REPONSE ET ESTIMATION DANS LES REPONSES D'ELENA
-- MAPA Property. Version corrigee par Claude le 2026-12-30, testee sur une
-- base locale avec des donnees fictives.
-- A executer APRES la mise en ligne des corrections du 30 decembre et
-- apres le SQL 89.
-- MODIFIE uniquement answer_fr, answer_en, answer_de de public.faqs, pour
-- cinq questions de la page elena. La question sur le prix du mandat de
-- recherche n'est plus touchee : le SQL 88 l'a deja corrigee.
-- Sauvegarde des anciens textes dans public.sauvegarde_textes_20261227.
-- Rejouable : la seconde execution ne sauvegarde rien et ne change rien.
-- Apres execution : bouton Rafraichir le site, dans l'admin.
-- =====================================================================

BEGIN;

DROP TABLE IF EXISTS pg_temp.textes_90;
CREATE TEMP TABLE textes_90 (page_key text NOT NULL, question_fr text NOT NULL, answer_fr text NOT NULL, answer_en text NOT NULL, answer_de text NOT NULL, PRIMARY KEY (page_key, question_fr));
INSERT INTO pg_temp.textes_90 (page_key, question_fr, answer_fr, answer_en, answer_de) VALUES
  ('elena', 'Je veux vendre mon bien',
   'Avec plaisir. La première étape est l''estimation, et elle est gratuite. Tout de suite : les prix officiels de votre commune par e-mail. Sous 24 heures (48 heures le week-end) : l''avis de valeur personnalisé de Julien Brebion, directeur immobilier chez MAPA Property. Ensuite : une visite d''estimation gratuite et sans engagement. Vous pouvez aussi découvrir notre accompagnement à la vente.',
   'With pleasure. The first step is the valuation, and it is free. Straight away: the official prices for your municipality by e-mail. Within 24 hours (48 hours at weekends): the personalised valuation by Julien Brebion, Real Estate Director at MAPA Property. Then: a valuation visit, free and without obligation. You can also discover how we support sellers.',
   'Sehr gerne. Der erste Schritt ist die Schätzung, und sie ist kostenlos. Sofort: die amtlichen Preise Ihrer Gemeinde per E-Mail. Innerhalb von 24 Stunden (48 Stunden am Wochenende): die persönliche Werteinschätzung von Julien Brebion, Immobiliendirektor bei MAPA Property. Danach: eine kostenlose und unverbindliche Besichtigung für die Schätzung. Sie können auch unsere Verkaufsbegleitung entdecken.'),
  ('elena', 'Combien vaut mon bien ?',
   'L''estimation est gratuite. Tout de suite : les prix officiels de votre commune par e-mail. Sous 24 heures (48 heures le week-end) : l''avis de valeur personnalisé de Julien Brebion, directeur immobilier chez MAPA Property. La visite d''estimation chez vous est elle aussi gratuite et sans engagement. Un cas particulier : pour une évaluation à un motif précis, sans projet de vente (succession, séparation, dossier bancaire…), il s''agit d''une mission spécifique avec un rapport écrit détaillé, facturée à partir de {tarif}, et entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property.',
   'The valuation is free. Straight away: the official prices for your municipality by e-mail. Within 24 hours (48 hours at weekends): the personalised valuation by Julien Brebion, Real Estate Director at MAPA Property. The valuation visit to your home is also free and without obligation. One special case: for a valuation with a specific purpose and no plan to sell (inheritance, separation, bank file…), this is a specific assignment with a detailed written report, charged from {tarif}, and fully deducted from our fees if you then sell with MAPA Property.',
   'Die Schätzung ist kostenlos. Sofort: die amtlichen Preise Ihrer Gemeinde per E-Mail. Innerhalb von 24 Stunden (48 Stunden am Wochenende): die persönliche Werteinschätzung von Julien Brebion, Immobiliendirektor bei MAPA Property. Auch die Besichtigung bei Ihnen für die Schätzung ist kostenlos und unverbindlich. Ein Sonderfall: Für eine Bewertung aus einem bestimmten Grund, ohne Verkaufsabsicht (Erbschaft, Trennung, Bankunterlagen…), handelt es sich um einen besonderen Auftrag mit einem ausführlichen schriftlichen Bericht, kostenpflichtig ab {tarif} und vollständig von unserem Honorar abgezogen, wenn Sie danach mit MAPA Property verkaufen.'),
  ('elena', 'Comment fonctionne votre simulateur ?',
   'Le site ne calcule pas de prix à l''écran. Vous répondez à quelques questions et vous recevez tout de suite par e-mail les prix officiels de votre commune (source : Observatoire de l''Habitat). Julien Brebion, directeur immobilier chez MAPA Property, étudie ensuite votre bien et vous envoie son avis de valeur personnalisé sous 24 heures (48 heures le week-end). C''est gratuit.',
   'The website does not calculate a price on screen. You answer a few questions and straight away you receive by e-mail the official prices for your municipality (source: Observatoire de l''Habitat). Julien Brebion, Real Estate Director at MAPA Property, then reviews your property and sends you a personalised valuation within 24 hours (48 hours at weekends). It is free.',
   'Die Website berechnet keinen Preis auf dem Bildschirm. Sie beantworten einige Fragen und erhalten sofort per E-Mail die amtlichen Preise Ihrer Gemeinde (Quelle: Observatoire de l''Habitat). Julien Brebion, Immobiliendirektor bei MAPA Property, prüft dann Ihre Immobilie und sendet Ihnen seine persönliche Werteinschätzung innerhalb von 24 Stunden (48 Stunden am Wochenende). Das ist kostenlos.'),
  ('elena', 'Quel est le prix au m² dans ma commune ?',
   'Les prix varient fortement d''une rue et d''un bien à l''autre, je ne donne donc pas de chiffre général. Faites une demande d''estimation gratuite : vous recevez tout de suite par e-mail les prix officiels de votre commune, puis l''avis de valeur personnalisé de Julien Brebion, directeur immobilier chez MAPA Property, sous 24 heures (48 heures le week-end).',
   'Prices vary greatly from one street and one property to another, so I do not give a general figure. Request a free valuation: straight away you receive by e-mail the official prices for your municipality, then the personalised valuation by Julien Brebion, Real Estate Director at MAPA Property, within 24 hours (48 hours at weekends).',
   'Die Preise schwanken stark je nach Straße und Objekt, daher nenne ich keine allgemeine Zahl. Stellen Sie eine kostenlose Schätzungsanfrage: Sie erhalten sofort per E-Mail die amtlichen Preise Ihrer Gemeinde, dann die persönliche Werteinschätzung von Julien Brebion, Immobiliendirektor bei MAPA Property, innerhalb von 24 Stunden (48 Stunden am Wochenende).'),
  ('elena', 'J''ai fait une demande d''estimation, et maintenant ?',
   'Vous avez reçu par e-mail les prix officiels de votre commune. L''avis de valeur personnalisé de Julien Brebion, directeur immobilier chez MAPA Property, suit sous 24 heures (48 heures le week-end). La visite d''estimation chez vous est gratuite et sans engagement. Pour une évaluation à un motif précis, sans projet de vente (succession, séparation, dossier bancaire…) : mission spécifique avec rapport écrit détaillé, à partir de {tarif}, entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property.',
   'You received by e-mail the official prices for your municipality. The personalised valuation by Julien Brebion, Real Estate Director at MAPA Property, follows within 24 hours (48 hours at weekends). The valuation visit to your home is free and without obligation. For a valuation with a specific purpose and no plan to sell (inheritance, separation, bank file…): a specific assignment with a detailed written report, from {tarif}, fully deducted from our fees if you then sell with MAPA Property.',
   'Sie haben per E-Mail die amtlichen Preise Ihrer Gemeinde erhalten. Die persönliche Werteinschätzung von Julien Brebion, Immobiliendirektor bei MAPA Property, folgt innerhalb von 24 Stunden (48 Stunden am Wochenende). Die Besichtigung bei Ihnen für die Schätzung ist kostenlos und unverbindlich. Für eine Bewertung aus einem bestimmten Grund, ohne Verkaufsabsicht (Erbschaft, Trennung, Bankunterlagen…): besonderer Auftrag mit ausführlichem schriftlichem Bericht, ab {tarif}, vollständig von unserem Honorar abgezogen, wenn Sie danach mit MAPA Property verkaufen.');

DROP TABLE IF EXISTS pg_temp.nouveaux_90;
CREATE TEMP TABLE nouveaux_90 AS
SELECT f.id, t.answer_fr, t.answer_en, t.answer_de
FROM public.faqs f
JOIN pg_temp.textes_90 t ON t.page_key = f.page_key AND t.question_fr = f.question_fr;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_fr', f.answer_fr, now()
FROM public.faqs f JOIN pg_temp.nouveaux_90 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_en', f.answer_en, now()
FROM public.faqs f JOIN pg_temp.nouveaux_90 n ON n.id = f.id
WHERE f.answer_en IS DISTINCT FROM n.answer_en;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_de', f.answer_de, now()
FROM public.faqs f JOIN pg_temp.nouveaux_90 n ON n.id = f.id
WHERE f.answer_de IS DISTINCT FROM n.answer_de;

UPDATE public.faqs f SET
  answer_fr = n.answer_fr,
  answer_en = n.answer_en,
  answer_de = n.answer_de,
  updated_at = now()
FROM pg_temp.nouveaux_90 n
WHERE n.id = f.id
  AND (f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de);

COMMIT;

SELECT '1. questions prevues introuvables' AS controle,
       count(*)::text AS resultat, '0' AS attendu
FROM pg_temp.textes_90 t
WHERE NOT EXISTS (SELECT 1 FROM public.faqs f WHERE f.question_fr = t.question_fr AND f.page_key = t.page_key)
UNION ALL
SELECT '2. lignes visees dont le texte n''est pas le nouveau', count(*)::text, '0'
FROM public.faqs f JOIN pg_temp.nouveaux_90 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de
UNION ALL
SELECT '3. nombre de lignes visees', count(*)::text, '5'
FROM pg_temp.nouveaux_90
UNION ALL
SELECT '4. pages qui ecrivent encore 24 h ou 48 h en abrege',
       coalesce(string_agg(DISTINCT f.page_key, ', '), '0'), '0'
FROM public.faqs f
WHERE translate(f.answer_fr, chr(160) || chr(8239), '  ') ~ '(24|48) ?h([^a-z]|$)'
UNION ALL
SELECT '5. pages qui parlent encore de simple curiosite',
       coalesce(string_agg(DISTINCT f.page_key, ', '), '0'), '0'
FROM public.faqs f
WHERE f.answer_fr ILIKE '%simple curiosité%'
ORDER BY 1;
