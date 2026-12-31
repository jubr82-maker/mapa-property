# Textes en luxembourgeois à relire par Julien

Tous les textes en luxembourgeois modifiés le 30 et le 31 décembre 2026. Ils ont été traduits par une machine : aucun n'a été relu par une personne qui parle la langue.

Pour corriger un texte, notez la correction sous la ligne. Les mots entre accolades, comme {tarif}, et entre crochets ne se traduisent pas : le site les remplit.

## Modifiés le 31 décembre

### 1. Choix du formulaire, dans les documents d'estimation
- Fichier : messages/estimation/lb.json
- Clé : fiche.p_valeur_seule
- Français : « Évaluation à un motif précis (succession, séparation, dossier bancaire) »
- Luxembourgeois : « Wäertaschätzung fir e bestëmmten Zweck (Ierfschaft, Trennung, Bankdossier) »

### 2. E-mail pour un immeuble, si la personne envisage de vendre
- Fichier : messages/estimation/lb.json
- Clé : email_immeuble.vente
- Français : « Si vous envisagez de vendre, l'avis de valeur et la visite sont gratuits et sans engagement. »
- Luxembourgeois : « Wann Dir e Verkaf an Betruecht zitt, sinn d'Wäertaschätzung an de Besuch gratis an ouni Engagement. »

### 3. E-mail de l'avis de valeur, projet de vente
- Fichier : messages/estimation/lb.json
- Clé : avis_email.visite_vente
- Français : « Si vous le souhaitez, je viens voir votre bien. Si vous envisagez de vendre, la visite d'estimation est gratuite et sans engagement. »
- Luxembourgeois : « Wann Dir wëllt, kommen ech Är Immobilie kucken. Wann Dir e Verkaf an Betruecht zitt, ass de Besuch fir d'Estimatioun gratis an ouni Engagement. »

### 4. E-mail de l'avis de valeur, projet non connu (modifié aussi le 30 décembre)
- Fichier : messages/estimation/lb.json
- Clé : avis_email.visite_general
- Français : « Si vous envisagez de vendre, la visite d'estimation est gratuite et sans engagement. Pour une évaluation à un motif précis (succession, séparation, dossier bancaire), sans projet de vente, la visite et le rapport écrit détaillé sont payants, à partir de {tarif}, montant entièrement déduit de nos honoraires si vous vendez ensuite avec MAPA Property. »
- Luxembourgeois : « Wann Dir e Verkaf an Betruecht zitt, ass de Besuch fir d'Estimatioun gratis an ouni Engagement. Fir eng Wäertaschätzung fir e bestëmmten Zweck (Ierfschaft, Trennung, Bankdossier), ouni Verkafsprojet, kaschten de Besuch an den detailléierte schrëftleche Rapport eppes, ab {tarif}. Dëse Betrag gëtt komplett vun eisen Honorairen ofgezunn, wann Dir duerno mat MAPA Property verkaaft. »

### 5. E-mail modèle « avis de valeur », phrase ajoutée
- Fichier : lib/email/modeles-emails.json, ligne 253
- Clé : modèle avis-de-valeur, paragraphes, lb, deuxième paragraphe, dernière phrase
- Français : « Pour un refinancement ou une succession, sans projet de vente, il s'agit d'une évaluation à un motif précis : une mission spécifique avec un rapport écrit détaillé, au tarif affiché sur notre page Honoraires, entièrement déduite de nos honoraires si vous vendez ensuite avec MAPA Property. »
- Luxembourgeois : « Fir e Refinanzement oder eng Ierfschaft, ouni Verkafsprojet, ass et eng Wäertaschätzung fir e bestëmmten Zweck: eng spezifesch Missioun mat engem detailléierte schrëftleche Rapport, zum Präis, deen op eiser Säit Honorairë steet, komplett vun eisen Honorairen ofgezunn, wann Dir duerno mat MAPA Property verkaaft. »

## Modifiés le 30 décembre

### 6. E-mail pour un immeuble, évaluation à un motif précis
- Fichier : messages/estimation/lb.json
- Clé : email_immeuble.convenance
- Français : « Pour une évaluation à un motif précis, la visite et le rapport écrit détaillé sont sur devis. Ce montant est entièrement déduit de nos honoraires si vous vendez ensuite avec MAPA Property. »
- Luxembourgeois : « Fir eng Wäertaschätzung fir e bestëmmten Zweck ginn de Besuch an den detailléierte schrëftleche Rapport op Devis gemaach. Dëse Betrag gëtt komplett vun eisen Honorairen ofgezunn, wann Dir duerno mat MAPA Property verkaaft. »

### 7. E-mail de l'avis de valeur, évaluation payante avec un tarif
- Fichier : messages/estimation/lb.json
- Clé : avis_email.visite_convenance
- Français : « Si vous le souhaitez, je viens voir votre bien et je vous remets un rapport écrit détaillé. Cette évaluation à un motif précis est payante : {tarif} pour votre bien. Ce montant est entièrement déduit de nos honoraires si vous vendez ensuite avec MAPA Property. »
- Luxembourgeois : « Wann Dir wëllt, kommen ech Är Immobilie kucken a ginn Iech en detailléierte schrëftleche Rapport. Dës Wäertaschätzung fir e bestëmmten Zweck kascht eppes: {tarif} fir Är Immobilie. Dëse Betrag gëtt komplett vun eisen Honorairen ofgezunn, wann Dir duerno mat MAPA Property verkaaft. »

### 8. E-mail de l'avis de valeur, évaluation sur devis
- Fichier : messages/estimation/lb.json
- Clé : avis_email.visite_devis
- Français : « Si vous le souhaitez, je viens voir votre bien et je vous remets un rapport écrit détaillé. Cette évaluation à un motif précis est payante : je vous envoie d'abord un devis. Ce montant est entièrement déduit de nos honoraires si vous vendez ensuite avec MAPA Property. »
- Luxembourgeois : « Wann Dir wëllt, kommen ech Är Immobilie kucken a ginn Iech en detailléierte schrëftleche Rapport. Dës Wäertaschätzung fir e bestëmmten Zweck kascht eppes: ech schécken Iech als éischt en Devis. Dëse Betrag gëtt komplett vun eisen Honorairen ofgezunn, wann Dir duerno mat MAPA Property verkaaft. »

### 9. Tableau des tarifs, titre
- Fichier : messages/estimation/lb.json
- Clé : tarifs_visite.titre
- Français : « Évaluation à un motif précis »
- Luxembourgeois : « Wäertaschätzung fir e bestëmmten Zweck »

### 10. Tableau des tarifs, introduction
- Fichier : messages/estimation/lb.json
- Clé : tarifs_visite.intro
- Français : « L'estimation en ligne est gratuite pour tous. Pour une succession, une séparation ou un dossier bancaire, sans projet de vente, la visite de votre bien avec un rapport écrit détaillé est payante. Ce montant est entièrement déduit de nos honoraires si vous vendez ensuite avec MAPA Property. »
- Luxembourgeois : « D'Wäertaschätzung online ass gratis fir jiddereen. Fir eng Ierfschaft, eng Trennung oder e Bankdossier, ouni Verkafsprojet, kascht de Besuch vun Ärer Immobilie mat engem detailléierte schrëftleche Rapport eppes. Dëse Betrag gëtt komplett vun eisen Honorairen ofgezunn, wann Dir duerno mat MAPA Property verkaaft. »

## Points de langue à regarder en premier
- « refinancement » est écrit « Refinanzement » dans l'e-mail modèle (mot déjà présent avant), et « Refinanzéierung » dans le formulaire. Un seul mot serait mieux.
- « Wäertastufung » dans l'e-mail modèle (mot déjà présent avant) et « Wäertaschätzung » partout ailleurs.
- « kascht eppes » (« coûte quelque chose ») est simple mais un peu familier.
