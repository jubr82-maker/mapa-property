-- =====================================================================
-- 88 TEXTES DES QUESTIONS : ESTIMATION, RECHERCHE, GESTION LOCATIVE
-- MAPA Property, prepare le 2026-12-29. PAS ENCORE TESTE SUR LA BASE.
-- A executer APRES la mise en ligne du site : les reponses contiennent du
-- gras ecrit **ainsi**, que seul le nouveau site sait afficher.
--
-- MODIFIE uniquement les reponses (answer_fr, answer_en, answer_de) de
-- public.faqs, reperees par leur page et leur question_fr EXACTE :
--   1. « L'estimation est-elle payante ? » : sur TOUTES les pages qui la posent ;
--   2. « Peut-on faire estimer son bien ? » (agence) ;
--   3. duree d'un mandat (vendre, elena) : plus de preavis de 15 jours ;
--   4. gestion locative (louer, elena) : 5 % HT du loyer annuel + TVA 17 % ;
--   5. mandat de recherche : prix, avance, remboursement (mandat-recherche,
--      elena) ;
--   6. honoraires a l'international (broker-international, elena) ;
-- et, pour Elena, la formulation « 250 euros » devient « 1500 euros ».
-- Aucune question, aucune structure, aucun droit (RLS) n'est modifie.
--
-- Sauvegarde : l'ancien texte est copie AVANT la modification dans la table
-- existante public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le).
-- A VERIFIER AVANT (lecture seule) : cette table n'est definie dans aucun
-- fichier du depot. Si elle a une cle unique sur (tbl, id, col) et contient
-- deja une de ces reponses, tout s'arrete et rien n'est change :
--   SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--   WHERE conrelid = 'public.sauvegarde_textes_20261227'::regclass;
-- Rejouable : la seconde execution ne sauvegarde rien et ne change rien.
-- Mode d'emploi : coller le fichier ENTIER, Run. Un seul tableau (controles).
-- Apres execution : enregistrer une question frequente dans l'admin, sur
-- chaque page visee (meme sans modification), pour rafraichir le site.
-- =====================================================================

BEGIN;

-- Nouveaux textes. page_key '*' : toutes les pages qui posent cette question
-- et qui n'ont pas leur propre ligne ci-dessous.
DROP TABLE IF EXISTS textes_88;
CREATE TEMP TABLE textes_88 (page_key text NOT NULL, question_fr text NOT NULL, answer_fr text NOT NULL, answer_en text NOT NULL, answer_de text NOT NULL, PRIMARY KEY (page_key, question_fr));
INSERT INTO textes_88 (page_key, question_fr, answer_fr, answer_en, answer_de) VALUES
  ('*', 'L''estimation est-elle payante ?',
   '**Non, elle est gratuite.** Dès votre demande en ligne, vous recevez par e-mail les prix de vente officiels de votre commune. Sous 24 heures (48 heures le week-end), Julien Brebion, directeur immobilier chez MAPA Property, vous envoie un avis de valeur personnalisé. La visite d''estimation chez vous est elle aussi gratuite et sans engagement.

**Un cas particulier :** si vous avez besoin d''une évaluation pour un motif précis, sans projet de vente (succession, séparation, dossier bancaire…), il s''agit d''une mission spécifique avec un rapport écrit détaillé. Ce travail est facturé à partir de {tarif}.

**Et si vous vendez ensuite avec MAPA Property, ce montant est entièrement déduit de nos honoraires de vente.**',
   '**No, it is free.** As soon as you send your request online, you receive the official sale prices for your municipality by e-mail. Within 24 hours (48 hours at weekends), Julien Brebion, Real Estate Director at MAPA Property, sends you a personalised valuation. The valuation visit to your home is also free and without obligation.

**One special case:** if you need a valuation for a specific reason, with no plan to sell (inheritance, separation, bank file…), this is a specific assignment with a detailed written report. This work is charged from {tarif}.

**And if you then sell with MAPA Property, this amount is fully deducted from our sale fees.**',
   '**Nein, sie ist kostenlos.** Sobald Sie Ihre Anfrage online senden, erhalten Sie per E-Mail die amtlichen Verkaufspreise Ihrer Gemeinde. Innerhalb von 24 Stunden (48 Stunden am Wochenende) sendet Ihnen Julien Brebion, Immobiliendirektor bei MAPA Property, eine persönliche Werteinschätzung. Auch die Besichtigung bei Ihnen für die Schätzung ist kostenlos und unverbindlich.

**Ein Sonderfall:** Wenn Sie eine Bewertung aus einem bestimmten Grund benötigen, ohne Verkaufsabsicht (Erbschaft, Trennung, Bankunterlagen…), handelt es sich um einen besonderen Auftrag mit einem ausführlichen schriftlichen Bericht. Diese Arbeit ist kostenpflichtig, ab {tarif}.

**Und wenn Sie danach mit MAPA Property verkaufen, wird dieser Betrag vollständig von unserem Verkaufshonorar abgezogen.**'),
  ('agence', 'Peut-on faire estimer son bien ?',
   '**Oui, et c''est gratuit.** Dès votre demande en ligne, vous recevez par e-mail les prix de vente officiels de votre commune. Sous 24 heures (48 heures le week-end), Julien Brebion, directeur immobilier chez MAPA Property, vous envoie un avis de valeur personnalisé. La visite d''estimation chez vous est elle aussi gratuite et sans engagement.

**Un cas particulier :** si vous avez besoin d''une évaluation pour un motif précis, sans projet de vente (succession, séparation, dossier bancaire…), il s''agit d''une mission spécifique avec un rapport écrit détaillé. Ce travail est facturé à partir de {tarif}.

**Et si vous vendez ensuite avec MAPA Property, ce montant est entièrement déduit de nos honoraires de vente.**',
   '**Yes, and it is free.** As soon as you send your request online, you receive the official sale prices for your municipality by e-mail. Within 24 hours (48 hours at weekends), Julien Brebion, Real Estate Director at MAPA Property, sends you a personalised valuation. The valuation visit to your home is also free and without obligation.

**One special case:** if you need a valuation for a specific reason, with no plan to sell (inheritance, separation, bank file…), this is a specific assignment with a detailed written report. This work is charged from {tarif}.

**And if you then sell with MAPA Property, this amount is fully deducted from our sale fees.**',
   '**Ja, und es ist kostenlos.** Sobald Sie Ihre Anfrage online senden, erhalten Sie per E-Mail die amtlichen Verkaufspreise Ihrer Gemeinde. Innerhalb von 24 Stunden (48 Stunden am Wochenende) sendet Ihnen Julien Brebion, Immobiliendirektor bei MAPA Property, eine persönliche Werteinschätzung. Auch die Besichtigung bei Ihnen für die Schätzung ist kostenlos und unverbindlich.

**Ein Sonderfall:** Wenn Sie eine Bewertung aus einem bestimmten Grund benötigen, ohne Verkaufsabsicht (Erbschaft, Trennung, Bankunterlagen…), handelt es sich um einen besonderen Auftrag mit einem ausführlichen schriftlichen Bericht. Diese Arbeit ist kostenpflichtig, ab {tarif}.

**Und wenn Sie danach mit MAPA Property verkaufen, wird dieser Betrag vollständig von unserem Verkaufshonorar abgezogen.**'),
  ('vendre', 'Combien de temps dure un mandat ?',
   'À partir de deux mois, durée recommandée par MAPA Property. Il est reconductible tacitement. Les conditions de fin sont écrites dans le mandat signé.',
   'From two months, the duration recommended by MAPA Property. It renews tacitly. The conditions for ending it are written in the signed mandate.',
   'Ab zwei Monaten, der von MAPA Property empfohlenen Dauer. Es verlängert sich stillschweigend. Die Bedingungen für das Ende stehen im unterzeichneten Mandat.'),
  ('elena', 'Combien de temps dure un mandat ?',
   'À partir de deux mois, durée recommandée par MAPA Property. Il est reconductible tacitement. Les conditions de fin sont écrites dans le mandat signé.',
   'From two months, the duration recommended by MAPA Property. It renews tacitly. The conditions for ending it are written in the signed mandate.',
   'Ab zwei Monaten, die von MAPA Property empfohlene Dauer. Er verlängert sich stillschweigend. Die Bedingungen für das Ende stehen im unterzeichneten Auftrag.'),
  ('louer', 'Combien coûte la gestion locative ?',
   '5 % HT du loyer annuel + TVA 17 %, sans gestion des loyers : entrées et sorties des locataires avec tous les états des lieux, et mise en relation avec des entreprises si des travaux sont nécessaires. MAPA Property n''encaisse pas les loyers.',
   '5% excl. VAT of the annual rent + VAT 17%, without rent collection: tenant move-ins and move-outs with all inventories of fixtures, and referral to contractors if works are needed. MAPA Property does not collect rents.',
   '5 % netto der Jahresmiete + MwSt. 17 %, ohne Mietinkasso: Ein- und Auszüge der Mieter mit allen Übergabeprotokollen sowie Vermittlung von Handwerksbetrieben, falls Arbeiten nötig sind. MAPA Property zieht keine Mieten ein.'),
  ('elena', 'Proposez-vous la gestion locative ?',
   'MAPA Property n''encaisse pas les loyers. Nous prenons en charge les entrées et les sorties de vos locataires, avec tous les états des lieux, et nous pouvons vous mettre en relation avec des entreprises si des travaux sont nécessaires. Cette gestion coûte 5 % HT du loyer annuel + TVA 17 %.',
   'MAPA Property does not collect rents. We handle your tenants'' move-ins and move-outs, with all inventories, and can put you in touch with contractors if work is needed. This service costs 5% excl. VAT of the annual rent + VAT 17%.',
   'MAPA Property zieht keine Mieten ein. Wir übernehmen Ein- und Auszüge Ihrer Mieter mit allen Übergabeprotokollen und vermitteln Ihnen bei Bedarf Handwerksbetriebe. Dieser Service kostet 5 % netto der Jahresmiete + MwSt. 17 %.'),
  ('mandat-recherche', 'Combien coûte un mandat de recherche ?',
   'Au Luxembourg, la recherche est gratuite, uniquement avec un mandat de recherche exclusif. Si vous achetez, notre commission est de 3 % à 5 % HT du prix d''acquisition. En Europe, France comprise, 3 % à 8 % HT selon la complexité et le pays, avec une avance déduite de la commission. En France, les honoraires sont calculés sur le prix total, normalement à la charge du vendeur, et négociables. Hors d''Europe, sur devis.',
   'In Luxembourg, the search is free, only with an exclusive search mandate. If you buy, our commission is 3% to 5% excl. VAT of the purchase price. In Europe, including France, 3% to 8% excl. VAT depending on complexity and country, with an advance deducted from the commission. In France, the fees are calculated on the total price, normally payable by the seller, and negotiable. Outside Europe, by quotation.',
   'In Luxemburg ist die Suche kostenlos, nur mit einem exklusiven Suchmandat. Wenn Sie kaufen, beträgt unsere Provision 3 % bis 5 % zzgl. MwSt. des Kaufpreises. In Europa, einschließlich Frankreich, 3 % bis 8 % zzgl. MwSt. je nach Komplexität und Land, mit einem Vorschuss, der von der Provision abgezogen wird. In Frankreich werden die Honorare auf den Gesamtpreis berechnet, gehen normalerweise zu Lasten des Verkäufers und sind verhandelbar. Außerhalb Europas auf Angebot.'),
  ('elena', 'Combien coûte un mandat de recherche ?',
   'Au Luxembourg, la recherche est gratuite, uniquement avec un mandat de recherche exclusif. Si vous achetez, notre commission est de 3 % à 5 % HT du prix d''acquisition. En Europe, France comprise, 3 % à 8 % HT selon la complexité et le pays, avec une avance déduite de la commission. En France, les honoraires sont calculés sur le prix total, normalement à la charge du vendeur, et négociables. Hors d''Europe, sur devis.',
   'In Luxembourg, the search is free, only with an exclusive search mandate. If you buy, our commission is 3% to 5% excl. VAT of the purchase price. In Europe, including France, 3% to 8% excl. VAT depending on complexity and country, with an advance deducted from the commission. In France, the fees are calculated on the total price, normally payable by the seller, and negotiable. Outside Europe, by quotation.',
   'In Luxemburg ist die Suche kostenlos, nur mit einem exklusiven Suchmandat. Wenn Sie kaufen, beträgt unsere Provision 3 % bis 5 % zzgl. MwSt. des Kaufpreises. In Europa, einschließlich Frankreich, 3 % bis 8 % zzgl. MwSt. je nach Komplexität und Land, mit einem Vorschuss, der von der Provision abgezogen wird. In Frankreich werden die Honorare auf den Gesamtpreis berechnet, gehen normalerweise zu Lasten des Verkäufers und sind verhandelbar. Außerhalb Europas auf Angebot.'),
  ('mandat-recherche', 'À quoi sert l''avance sur frais ?',
   'Au Luxembourg, aucune avance n''est demandée : la recherche est gratuite avec un mandat de recherche exclusif. En Europe, l''avance permet de commencer la mission. Elle est toujours déduite de la commission, payée à l''acte. Hors d''Europe, elle est fixée sur devis. Les montants figurent sur la page Honoraires et dans les conditions générales de vente.',
   'In Luxembourg, no advance is requested: the search is free with an exclusive search mandate. In Europe, the advance lets us start the assignment. It is always deducted from the commission, paid at the notarial deed. Outside Europe, it is set by quotation. The amounts are on the Fees page and in the terms and conditions of sale.',
   'In Luxemburg wird kein Vorschuss verlangt: Die Suche ist mit einem exklusiven Suchmandat kostenlos. In Europa ermöglicht der Vorschuss den Beginn des Auftrags. Er wird immer von der Provision abgezogen, die bei der notariellen Urkunde bezahlt wird. Außerhalb Europas wird er auf Angebot festgelegt. Die Beträge stehen auf der Seite Honorare und in den Allgemeinen Verkaufsbedingungen.'),
  ('elena', 'À quoi sert l''avance sur frais ?',
   'Au Luxembourg, aucune avance n''est demandée : la recherche est gratuite avec un mandat de recherche exclusif. En Europe, l''avance permet de commencer la mission : 1 500 € HT + TVA 17 % à moins de 250 km de Luxembourg-Ville par la route, 5 000 € HT + TVA 17 % au-delà. Hors d''Europe, elle est fixée sur devis. L''avance est toujours déduite de la commission, payée à l''acte.',
   'In Luxembourg, no advance is requested: the search is free with an exclusive search mandate. In Europe, the advance lets us start the assignment: €1,500 excl. VAT + VAT 17% less than 250 km from Luxembourg City by road, €5,000 excl. VAT + VAT 17% beyond that. Outside Europe, it is set by quotation. The advance is always deducted from the commission, paid at the notarial deed.',
   'In Luxemburg wird kein Vorschuss verlangt: Die Suche ist mit einem exklusiven Suchmandat kostenlos. In Europa ermöglicht der Vorschuss den Beginn des Auftrags: 1 500 € netto + MwSt. 17 % bei weniger als 250 km Straßenentfernung von Luxemburg-Stadt, darüber hinaus 5 000 € netto + MwSt. 17 %. Außerhalb Europas wird er auf Angebot festgelegt. Der Vorschuss wird immer von der Provision abgezogen, die bei der notariellen Urkunde bezahlt wird.'),
  ('elena', 'L''avance est-elle remboursée si j''abandonne ?',
   'Au Luxembourg, il n''y a pas d''avance. Si vous mettez fin au mandat sans raison valable, une pénalité de 1 500 € HT + TVA 17 % est due. Elle ne s''applique pas pendant les 14 jours de rétractation d''un mandat signé à distance ou hors établissement. En Europe, l''avance est remboursée dans deux cas seulement : une faute de MAPA Property non corrigée 15 jours après une mise en demeure, ou aucun bien conforme proposé pendant la première moitié du mandat. Les raisons valables et les preuves demandées sont dans les conditions générales.',
   'In Luxembourg, there is no advance. If you end the mandate without a valid reason, a penalty of €1,500 excl. VAT + VAT 17% is due. It does not apply during the 14-day withdrawal period of a mandate signed at a distance or off business premises. In Europe, the advance is refunded in two cases only: a fault by MAPA Property not corrected 15 days after formal notice, or no matching property offered during the first half of the mandate. The valid reasons and the proof required are in the terms and conditions.',
   'In Luxemburg gibt es keinen Vorschuss. Wenn Sie das Mandat ohne triftigen Grund beenden, wird eine Vertragsstrafe von 1 500 € netto + MwSt. 17 % fällig. Sie gilt nicht während der 14 Tage Widerrufsfrist eines Mandats, das im Fernabsatz oder außerhalb von Geschäftsräumen unterzeichnet wurde. In Europa wird der Vorschuss nur in zwei Fällen zurückgezahlt: bei einem Fehler von MAPA Property, der 15 Tage nach einer Mahnung nicht behoben ist, oder wenn in der ersten Hälfte des Mandats kein passendes Objekt vorgeschlagen wurde. Die triftigen Gründe und die verlangten Nachweise stehen in den AGB.'),
  ('broker-international', 'Quels sont les honoraires à l''international ?',
   'Pour une recherche en Europe, France comprise, 3 % à 8 % HT du prix d''acquisition selon la complexité et le pays, avec une avance déduite de la commission. En France, les honoraires sont calculés sur le prix total, normalement à la charge du vendeur, et négociables. Hors d''Europe, sur devis défini au mandat.',
   'For a search in Europe, including France, 3% to 8% excl. VAT of the purchase price depending on complexity and country, with an advance deducted from the commission. In France, the fees are calculated on the total price, normally payable by the seller, and negotiable. Outside Europe, quoted in the mandate.',
   'Für eine Suche in Europa, einschließlich Frankreich, 3 % bis 8 % zzgl. MwSt. des Kaufpreises je nach Komplexität und Land, mit einem Vorschuss, der von der Provision abgezogen wird. In Frankreich werden die Honorare auf den Gesamtpreis berechnet, gehen normalerweise zu Lasten des Verkäufers und sind verhandelbar. Außerhalb Europas nach Angebot im Mandat.'),
  ('elena', 'Quels sont les honoraires à l''international ?',
   'Pour une recherche en Europe, France comprise, 3 % à 8 % HT du prix d''acquisition selon la complexité et le pays, avec une avance déduite de la commission. En France, les honoraires sont calculés sur le prix total, normalement à la charge du vendeur, et négociables. Hors d''Europe, sur devis défini au mandat.',
   'For a search in Europe, including France, 3% to 8% excl. VAT of the purchase price depending on complexity and country, with an advance deducted from the commission. In France, the fees are calculated on the total price, normally payable by the seller, and negotiable. Outside Europe, quoted in the mandate.',
   'Für eine Suche in Europa, einschließlich Frankreich, 3 % bis 8 % zzgl. MwSt. des Kaufpreises je nach Komplexität und Land, mit einem Vorschuss, der von der Provision abgezogen wird. In Frankreich werden die Honorare auf den Gesamtpreis berechnet, gehen normalerweise zu Lasten des Verkäufers und sind verhandelbar. Außerhalb Europas nach Angebot im Mandat.');

-- Texte final de chaque ligne visee. « Is the valuation free? » attend « Yes »
-- la ou « Is the valuation charged? » attend « No » (meme chose en allemand).
DROP TABLE IF EXISTS nouveaux_88;
CREATE TEMP TABLE nouveaux_88 AS
SELECT f.id,
       t.answer_fr,
       CASE WHEN f.question_en ILIKE '%free%' THEN replace(t.answer_en, '**No, it is free.**', '**Yes, it is free.**') ELSE t.answer_en END AS answer_en,
       CASE WHEN f.question_de ILIKE '%kostenlos%' THEN replace(t.answer_de, '**Nein, sie ist kostenlos.**', '**Ja, sie ist kostenlos.**') ELSE t.answer_de END AS answer_de
FROM public.faqs f
JOIN textes_88 t ON t.question_fr = f.question_fr
 AND (t.page_key = f.page_key
      OR (t.page_key = '*' AND NOT EXISTS (SELECT 1 FROM textes_88 p WHERE p.page_key = f.page_key AND p.question_fr = f.question_fr)));

-- Sauvegarde des anciens textes, seulement ceux qui vont changer.
INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_fr', f.answer_fr, now()
FROM public.faqs f JOIN nouveaux_88 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_en', f.answer_en, now()
FROM public.faqs f JOIN nouveaux_88 n ON n.id = f.id
WHERE f.answer_en IS DISTINCT FROM n.answer_en;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'answer_de', f.answer_de, now()
FROM public.faqs f JOIN nouveaux_88 n ON n.id = f.id
WHERE f.answer_de IS DISTINCT FROM n.answer_de;

INSERT INTO public.sauvegarde_textes_20261227 (tbl, id, col, ancien, le)
SELECT 'faqs', f.id, 'variants_fr', array_to_string(f.variants_fr, ' | '), now()
FROM public.faqs f
WHERE f.page_key = 'elena' AND f.question_fr = 'À quoi sert l''avance sur frais ?' AND '250 euros' = ANY (f.variants_fr);

-- Modification.
UPDATE public.faqs f SET
  answer_fr = n.answer_fr,
  answer_en = n.answer_en,
  answer_de = n.answer_de,
  updated_at = now()
FROM nouveaux_88 n
WHERE n.id = f.id
  AND (f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de);

UPDATE public.faqs f SET
  variants_fr = array_replace(f.variants_fr, '250 euros', '1500 euros'),
  updated_at = now()
WHERE f.page_key = 'elena' AND f.question_fr = 'À quoi sert l''avance sur frais ?' AND '250 euros' = ANY (f.variants_fr);

COMMIT;

-- Controles, un seul tableau. Le controle 4 cherche les anciennes regles dans
-- TOUTES les questions, meme celles des villes et des articles : s'il n'est
-- pas a 0, ouvrir ces questions dans l'admin (le nom des pages est donne).
SELECT '1. questions prevues introuvables (renommees ou supprimees dans l''admin)' AS controle,
       count(*)::text AS resultat, '0' AS attendu
FROM textes_88 t
WHERE NOT EXISTS (SELECT 1 FROM public.faqs f WHERE f.question_fr = t.question_fr AND (t.page_key = '*' OR t.page_key = f.page_key))
UNION ALL
SELECT '2. lignes visees dont le texte n''est pas le nouveau',
       count(*)::text, '0'
FROM public.faqs f JOIN nouveaux_88 n ON n.id = f.id
WHERE f.answer_fr IS DISTINCT FROM n.answer_fr OR f.answer_en IS DISTINCT FROM n.answer_en OR f.answer_de IS DISTINCT FROM n.answer_de
UNION ALL
SELECT '3. nombre de lignes visees', count(*)::text, '14 ou plus (12 lignes nommees et 2 pages au moins pour l''estimation)'
FROM nouveaux_88
UNION ALL
SELECT '4. pages ou il reste une ancienne regle (250 ou 500 euros, preavis de 15 jours, 6 % a 8 %, TTC)',
       coalesce(string_agg(DISTINCT f.page_key, ', '), '0'), '0'
FROM public.faqs f
-- Espaces insecables remplaces d'abord : \s ne les voit pas toujours.
CROSS JOIN LATERAL (SELECT translate(f.answer_fr, chr(160) || chr(8239), '  ') AS texte) x
WHERE x.texte ~ '(250|500)\s*(euros|€)\s*HT' AND x.texte !~ '1\s*500\s*€'
   OR x.texte ILIKE '%préavis de 15 jours%'
   OR x.texte ~ '6\s*%\s*à\s*8\s*%'
   OR x.texte LIKE '%TTC%'
ORDER BY 1;
