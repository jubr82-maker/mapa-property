-- =====================================================================
-- 92 ESTIMATION ET VISITE : GRATUITE SI LE CLIENT ENVISAGE DE VENDRE
-- À exécuter par Julien après test local par Claude.
-- MAPA Property. Ecrit le 2026-12-31. Pas encore execute, pas encore teste
-- sur une vraie base.
-- A executer APRES la mise en ligne du 31 decembre et apres les SQL 88 a 91.
-- MODIFIE uniquement answer_fr, answer_en, answer_de de public.faqs, pour
-- les questions ci-dessous. Questions recopiees des SQL 88 et 90.
-- '*' : la question sur chaque page ou elle existe, sauf si la page a sa
-- propre ligne ici (meme regle que le SQL 88).
-- Sauvegarde des anciens textes dans public.sauvegarde_textes_20261227.
-- Rejouable : la seconde execution ne sauvegarde rien et ne change rien.
-- Apres execution : bouton Rafraichir le site, dans l'admin.
-- =====================================================================

BEGIN;

DROP TABLE IF EXISTS pg_temp.textes_92;
CREATE TEMP TABLE textes_92 (page_key text NOT NULL, question_fr text NOT NULL, answer_fr text NOT NULL, answer_en text NOT NULL, answer_de text NOT NULL, PRIMARY KEY (page_key, question_fr));
INSERT INTO pg_temp.textes_92 (page_key, question_fr, answer_fr, answer_en, answer_de) VALUES
  ('*', 'L''estimation est-elle payante ?',
   '**Non, elle est gratuite.** Dès votre demande en ligne, vous recevez par e-mail les prix de vente officiels de votre commune. Sous 24 heures (48 heures le week-end), Julien Brebion, directeur immobilier chez MAPA Property, vous envoie un avis de valeur personnalisé.

**La visite d''estimation est gratuite et sans engagement si vous envisagez de vendre.** Pour une évaluation à un motif précis (succession, séparation, dossier bancaire) sans projet de vente, nous proposons une mission spécifique à partir de {tarif}, **entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property.**',
   '**No, it is free.** As soon as you send your request online, you receive the official sale prices for your municipality by e-mail. Within 24 hours (48 hours at weekends), Julien Brebion, Real Estate Director at MAPA Property, sends you a personalised valuation.

**The valuation visit is free and without obligation if you are considering selling.** For a valuation for a specific purpose (inheritance, separation, bank file) with no plan to sell, we offer a specific assignment from {tarif}, **fully deducted from our fees if you then sell with MAPA Property.**',
   '**Nein, sie ist kostenlos.** Sobald Sie Ihre Anfrage online senden, erhalten Sie per E-Mail die amtlichen Verkaufspreise Ihrer Gemeinde. Innerhalb von 24 Stunden (48 Stunden am Wochenende) sendet Ihnen Julien Brebion, Immobiliendirektor bei MAPA Property, eine persönliche Werteinschätzung.

**Der Bewertungsbesuch ist kostenlos und unverbindlich, wenn Sie einen Verkauf in Betracht ziehen.** Für eine Bewertung zu einem bestimmten Zweck (Erbschaft, Trennung, Bankunterlagen) ohne Verkaufsabsicht bieten wir einen besonderen Auftrag ab {tarif} an, **vollständig von unserem Honorar abgezogen, wenn Sie danach mit MAPA Property verkaufen.**'),
  ('agence', 'Peut-on faire estimer son bien ?',
   '**Oui, et c''est gratuit.** Dès votre demande en ligne, vous recevez par e-mail les prix de vente officiels de votre commune. Sous 24 heures (48 heures le week-end), Julien Brebion, directeur immobilier chez MAPA Property, vous envoie un avis de valeur personnalisé.

**La visite d''estimation est gratuite et sans engagement si vous envisagez de vendre.** Pour une évaluation à un motif précis (succession, séparation, dossier bancaire) sans projet de vente, nous proposons une mission spécifique à partir de {tarif}, **entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property.**',
   '**Yes, and it is free.** As soon as you send your request online, you receive the official sale prices for your municipality by e-mail. Within 24 hours (48 hours at weekends), Julien Brebion, Real Estate Director at MAPA Property, sends you a personalised valuation.

**The valuation visit is free and without obligation if you are considering selling.** For a valuation for a specific purpose (inheritance, separation, bank file) with no plan to sell, we offer a specific assignment from {tarif}, **fully deducted from our fees if you then sell with MAPA Property.**',
   '**Ja, und es ist kostenlos.** Sobald Sie Ihre Anfrage online senden, erhalten Sie per E-Mail die amtlichen Verkaufspreise Ihrer Gemeinde. Innerhalb von 24 Stunden (48 Stunden am Wochenende) sendet Ihnen Julien Brebion, Immobiliendirektor bei MAPA Property, eine persönliche Werteinschätzung.

**Der Bewertungsbesuch ist kostenlos und unverbindlich, wenn Sie einen Verkauf in Betracht ziehen.** Für eine Bewertung zu einem bestimmten Zweck (Erbschaft, Trennung, Bankunterlagen) ohne Verkaufsabsicht bieten wir einen besonderen Auftrag ab {tarif} an, **vollständig von unserem Honorar abgezogen, wenn Sie danach mit MAPA Property verkaufen.**'),
  ('elena', 'Je veux vendre mon bien',
   'Avec plaisir. La première étape est l''estimation, et elle est gratuite. Tout de suite : les prix officiels de votre commune par e-mail. Sous 24 heures (48 heures le week-end) : l''avis de valeur personnalisé de Julien Brebion, directeur immobilier chez MAPA Property. La visite d''estimation est gratuite et sans engagement si vous envisagez de vendre. Pour une évaluation à un motif précis (succession, séparation, dossier bancaire) sans projet de vente, nous proposons une mission spécifique à partir de {tarif}, entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property. Vous pouvez aussi découvrir notre accompagnement à la vente.',
   'With pleasure. The first step is the valuation, and it is free. Straight away: the official prices for your municipality by e-mail. Within 24 hours (48 hours at weekends): the personalised valuation by Julien Brebion, Real Estate Director at MAPA Property. The valuation visit is free and without obligation if you are considering selling. For a valuation for a specific purpose (inheritance, separation, bank file) with no plan to sell, we offer a specific assignment from {tarif}, fully deducted from our fees if you then sell with MAPA Property. You can also discover how we support sellers.',
   'Sehr gerne. Der erste Schritt ist die Schätzung, und sie ist kostenlos. Sofort: die amtlichen Preise Ihrer Gemeinde per E-Mail. Innerhalb von 24 Stunden (48 Stunden am Wochenende): die persönliche Werteinschätzung von Julien Brebion, Immobiliendirektor bei MAPA Property. Der Bewertungsbesuch ist kostenlos und unverbindlich, wenn Sie einen Verkauf in Betracht ziehen. Für eine Bewertung zu einem bestimmten Zweck (Erbschaft, Trennung, Bankunterlagen) ohne Verkaufsabsicht bieten wir einen besonderen Auftrag ab {tarif} an, vollständig von unserem Honorar abgezogen, wenn Sie danach mit MAPA Property verkaufen. Sie können auch unsere Verkaufsbegleitung entdecken.'),
  ('elena', 'Combien vaut mon bien ?',
   'L''estimation est gratuite. Tout de suite : les prix officiels de votre commune par e-mail. Sous 24 heures (48 heures le week-end) : l''avis de valeur personnalisé de Julien Brebion, directeur immobilier chez MAPA Property. La visite d''estimation est gratuite et sans engagement si vous envisagez de vendre. Pour une évaluation à un motif précis (succession, séparation, dossier bancaire) sans projet de vente, nous proposons une mission spécifique à partir de {tarif}, entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property.',
   'The valuation is free. Straight away: the official prices for your municipality by e-mail. Within 24 hours (48 hours at weekends): the personalised valuation by Julien Brebion, Real Estate Director at MAPA Property. The valuation visit is free and without obligation if you are considering selling. For a valuation for a specific purpose (inheritance, separation, bank file) with no plan to sell, we offer a specific assignment from {tarif}, fully deducted from our fees if you then sell with MAPA Property.',
   'Die Schätzung ist kostenlos. Sofort: die amtlichen Preise Ihrer Gemeinde per E-Mail. Innerhalb von 24 Stunden (48 Stunden am Wochenende): die persönliche Werteinschätzung von Julien Brebion, Immobiliendirektor bei MAPA Property. Der Bewertungsbesuch ist kostenlos und unverbindlich, wenn Sie einen Verkauf in Betracht ziehen. Für eine Bewertung zu einem bestimmten Zweck (Erbschaft, Trennung, Bankunterlagen) ohne Verkaufsabsicht bieten wir einen besonderen Auftrag ab {tarif} an, vollständig von unserem Honorar abgezogen, wenn Sie danach mit MAPA Property verkaufen.'),
  ('elena', 'J''ai fait une demande d''estimation, et maintenant ?',
   'Vous avez reçu par e-mail les prix officiels de votre commune. L''avis de valeur personnalisé de Julien Brebion, directeur immobilier chez MAPA Property, suit sous 24 heures (48 heures le week-end). La visite d''estimation est gratuite et sans engagement si vous envisagez de vendre. Pour une évaluation à un motif précis (succession, séparation, dossier bancaire) sans projet de vente, nous proposons une mission spécifique à partir de {tarif}, entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property.',
   'You received by e-mail the official prices for your municipality. The personalised valuation by Julien Brebion, Real Estate Director at MAPA Property, follows within 24 hours (48 hours at weekends). The valuation visit is free and without obligation if you are considering selling. For a valuation for a specific purpose (inheritance, separation, bank file) with no plan to sell, we offer a specific assignment from {tarif}, fully deducted from our fees if you then sell with MAPA Property.',
   'Sie haben per E-Mail die amtlichen Preise Ihrer Gemeinde erhalten. Die persönliche Werteinschätzung von Julien Brebion, Immobiliendirektor bei MAPA Property, folgt innerhalb von 24 Stunden (48 Stunden am Wochenende). Der Bewertungsbesuch ist kostenlos und unverbindlich, wenn Sie einen Verkauf in Betracht ziehen. Für eine Bewertung zu einem bestimmten Zweck (Erbschaft, Trennung, Bankunterlagen) ohne Verkaufsabsicht bieten wir einen besonderen Auftrag ab {tarif} an, vollständig von unserem Honorar abgezogen, wenn Sie danach mit MAPA Property verkaufen.');

DROP TABLE IF EXISTS pg_temp.nouveaux_92;
CREATE TEMP TABLE nouveaux_92 AS
SELECT f.id,
       t.answer_fr,
       CASE WHEN f.question_en ILIKE '%free%' THEN replace(t.answer_en, '**No, it is free.**', '**Yes, it is free.**') ELSE t.answer_en END AS answer_en,
       CASE WHEN f.question_de ILIKE '%kostenlos%' THEN replace(t.answer_de, '**Nein, sie ist kostenlos.**', '**Ja, sie ist kostenlos.**') ELSE t.answer_de END AS answer_de
FROM public.faqs f
JOIN pg_temp.textes_92 t ON t.question_fr = f.question_fr
 AND (t.page_key = f.page_key
      OR (t.page_key = '*' AND NOT EXISTS (SELECT 1 FROM pg_temp.textes_92 p WHERE p.page_key = f.page_key AND p.question_fr = f.question_fr)));

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_fr', f.answer_fr, now()
FROM public.faqs f JOIN pg_temp.nouveaux_92 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_en', f.answer_en, now()
FROM public.faqs f JOIN pg_temp.nouveaux_92 n ON n.id = f.id
WHERE f.answer_en IS DISTINCT FROM n.answer_en;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_de', f.answer_de, now()
FROM public.faqs f JOIN pg_temp.nouveaux_92 n ON n.id = f.id
WHERE f.answer_de IS DISTINCT FROM n.answer_de;

UPDATE public.faqs f SET
  answer_fr = n.answer_fr,
  answer_en = n.answer_en,
  answer_de = n.answer_de,
  updated_at = now()
FROM pg_temp.nouveaux_92 n
WHERE n.id = f.id
  AND (f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de);

COMMIT;

SELECT '1. questions prevues introuvables' AS controle,
       count(*)::text AS resultat, '0' AS attendu
FROM pg_temp.textes_92 t
WHERE NOT EXISTS (SELECT 1 FROM public.faqs f WHERE f.question_fr = t.question_fr AND (t.page_key = '*' OR t.page_key = f.page_key))
UNION ALL
SELECT '2. lignes visees dont le texte n''est pas le nouveau', count(*)::text, '0'
FROM public.faqs f JOIN pg_temp.nouveaux_92 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de
UNION ALL
SELECT '3. nombre de lignes visees', count(*)::text, '5 ou plus'
FROM pg_temp.nouveaux_92
UNION ALL
SELECT '4. pages qui disent encore la visite gratuite sans la condition',
       coalesce(string_agg(DISTINCT f.page_key, ', '), '0'), '0'
FROM public.faqs f
CROSS JOIN LATERAL (SELECT translate(f.answer_fr, chr(160) || chr(8239), '  ') AS fr, translate(f.answer_en, chr(160) || chr(8239), '  ') AS en, translate(f.answer_de, chr(160) || chr(8239), '  ') AS de) x
WHERE (x.fr ~* '(visite[^.]{0,140}gratuit|gratuit[^.]{0,140}visite)'
       AND x.fr NOT ILIKE '%si vous envisagez de vendre%')
   OR (x.en ~* '(visit[^.]{0,140} is free|free[^.]{0,40} visit|no-obligation[^.]{0,40} visit)'
       AND x.en NOT ILIKE '%if you are considering selling%')
   OR (x.de ~* '((besuch|besichtigung|ortstermin)[^.]{0,140}kostenlos|kostenlos[^.]{0,140}(besuch|besichtigung|ortstermin))'
       AND x.de NOT ILIKE '%wenn Sie einen Verkauf in Betracht ziehen%')
ORDER BY 1;
