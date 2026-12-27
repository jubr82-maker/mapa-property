# Bilan des corrections avant mise en ligne, 27 décembre 2026

Branche `nuit-2026-12-27-admin`. Rien n'est poussé, rien n'est en ligne, aucun SQL n'a été lancé.

## En bref

- Les points 1, 2 et 3 sont faits et validés par l'agent de contrôle.
- **À trancher avant la mise en ligne** : la page Honoraires dit maintenant que le Bëllegen Akt à 45 000 € attend la publication de la loi. D'autres pages et Elena donnent encore ce montant comme acquis (liste plus bas).
- **Le PDF officiel n'a pas été lu ni changé.** Il est hébergé en ligne : vérifiez qu'il ne dit plus qu'il prime.

## 1. Page Honoraires, avant et après

Fichier : `lib/legal/honoraires.ts`.

Les deux lignes d'estimation citées dans votre demande (« simulateur du site », « dans le cadre d'un mandat de vente potentiel ») n'étaient déjà plus dans cette branche. J'ai remplacé celles qui avaient pris leur place.

« Règle PDF » désigne ci-dessous les deux phrases qui remplacent « le PDF prime » :

- fr : « En cas de différence entre cette page et le PDF, les honoraires indiqués dans le mandat ou le devis signé s'appliquent. Pour l'avis de valeur sans projet de vente, les tarifs de cette page s'appliquent. »
- en : « If this page and the PDF differ, the fees stated in the signed mandate or quotation apply. For a valuation with no plan to sell, the prices on this page apply. »
- de : « Bei Abweichungen zwischen dieser Seite und dem PDF gelten die Honorare, die im unterzeichneten Mandat oder Angebot stehen. Für die Werteinschätzung ohne Verkaufsabsicht gelten die Preise dieser Seite. »

### Français

| Endroit | Avant | Après |
|---|---|---|
| Date (l. 24) | Mise à jour : 2026-05-08 | Mise à jour : 2026-12-27 |
| Intro (l. 27) | Le PDF officiel ci-dessus prime en cas de différence avec la version web. | Règle PDF |
| Estimation (l. 74 et 75) | Pour tous : les prix officiels de la commune et l'avis de valeur en ligne sont gratuits. | Prix officiels de votre commune : envoyés gratuitement par e-mail, tout de suite. / Avis de valeur personnalisé : gratuit, sous 24 h (48 h le week-end). |
| Estimation (l. 76) | Avec un projet de vente : la visite d'estimation est gratuite et sans engagement. | Si vous vendez : visite d'estimation gratuite et sans engagement. |
| Estimation (l. 77) | (rien) | Sans projet de vente (succession, séparation, banque, simple curiosité) : visite et rapport écrit payants, selon les tarifs ci-dessous, sur facture. |
| Titre des frais | Frais annexes (à la charge du Mandant) | Frais à la charge de l'acquéreur (l. 90) / Frais à la charge du Mandant (l. 97) |
| Bëllegen Akt (l. 93) | Le Bëllegen Akt est un crédit d'impôt jusqu'à 45 000 € par acquéreur depuis le 16 juillet 2026, sans condition d'âge ni de primo-accession, pour toute résidence principale. | Le Bëllegen Akt est un crédit d'impôt sur les droits d'enregistrement, porté à 45 000 € par acquéreur pour les actes signés depuis le 16 juillet 2026, sous réserve de la publication de la loi votée le 17 décembre 2026, pour la résidence principale. |
| Disclaimer | En cas de divergence entre la version web et le PDF officiel, le PDF prime. | Règle PDF |

### Anglais

| Endroit | Avant | Après |
|---|---|---|
| Date | Updated: 2026-05-08 | Updated: 2026-12-27 |
| Intro | The official PDF prevails over the web version in case of discrepancy. | Règle PDF |
| Estimation | For everyone: the official prices for the municipality and the online valuation are free. | Official prices for your municipality: sent free of charge by email, straight away. / Personal valuation: free, within 24 hours (48 hours at weekends). |
| Estimation | With a plan to sell: the valuation visit is free and without obligation. | If you are selling: valuation visit free and without obligation. |
| Estimation | (rien) | With no plan to sell (inheritance, separation, bank, simple curiosity): visit and written report charged at the prices below, on invoice. |
| Titre des frais | Ancillary fees (Mandant's expense) | Costs payable by the buyer / Costs payable by the Mandant |
| Bëllegen Akt | The Bëllegen Akt is a tax credit of up to €45,000 per buyer on registration duty since 16 July 2026, for any primary residence, no age or first-time buyer condition. | The Bëllegen Akt is a tax credit on registration duty, raised to €45,000 per buyer for deeds signed since 16 July 2026, subject to publication of the law passed on 17 December 2026, for the primary residence. |
| Disclaimer | PDF prevails over web version. | Règle PDF |

### Allemand

| Endroit | Avant | Après |
|---|---|---|
| Date | Aktualisiert: 2026-05-08 | Aktualisiert: 2026-12-27 |
| Intro | Das offizielle PDF ist maßgeblich. | Règle PDF |
| Estimation | Für alle: Die amtlichen Preise der Gemeinde und die Online-Werteinschätzung sind kostenlos. | Amtliche Preise Ihrer Gemeinde: kostenlos und sofort per E-Mail. / Persönliche Werteinschätzung: kostenlos, innerhalb von 24 Stunden (48 Stunden am Wochenende). |
| Estimation | Mit Verkaufsabsicht: Die Besichtigung für die Schätzung ist kostenlos und unverbindlich. | Wenn Sie verkaufen: Besichtigung für die Schätzung kostenlos und unverbindlich. |
| Estimation | (rien) | Ohne Verkaufsabsicht (Erbschaft, Trennung, Bank, einfache Neugier): Besichtigung und schriftlicher Bericht kostenpflichtig, zu den unten stehenden Preisen, auf Rechnung. |
| Titre des frais | Nebenkosten (zu Lasten des Mandanten) | Kosten zu Lasten des Käufers / Kosten zu Lasten des Mandanten |
| Bëllegen Akt | Der Bëllegen Akt ist eine Steuergutschrift von bis zu 45 000 € pro Käufer seit dem 16. Juli 2026 auf die Eintragungsgebühr für jeden Hauptwohnsitz, ohne Alters- oder Erstkäufer-Bedingung. | Der Bëllegen Akt ist eine Steuergutschrift auf die Eintragungsgebühr, angehoben auf 45 000 € pro Käufer für Urkunden, die seit dem 16. Juli 2026 unterzeichnet wurden, vorbehaltlich der Veröffentlichung des am 17. Dezember 2026 verabschiedeten Gesetzes, für den Hauptwohnsitz. |
| Disclaimer | PDF hat Vorrang vor Web-Version. | Règle PDF |

Les phrases sur l'enregistrement et le notaire, l'huissier et les déplacements gardent leurs mots : seule leur rubrique change. Le bloc des tarifs suit directement la rubrique Estimation. Elena lit cette page : j'ai mis à jour les titres qu'elle ignore (`chatbot-knowledge.ts:84`).

## 2. Fichier 74a

`supabase/manual/74a_lecture_textes_fourchette.sql` : la partie `property_searches` lit seulement `x.status = 'published'`. L'en-tête le dit aussi (l. 19 et 20).

## 3. Numéro de facture collé

Le numéro est nettoyé avant l'envoi (`VisiteEtRapport.tsx:66`), puis une seconde fois par le serveur (`visite-actions.ts:77`). La règle est dans `facturation.ts:21`.

Un ajout de ma part : votre exemple « 2026‑0002 » contient un trait d'union insécable, que la base aurait refusé. Il devient un trait d'union simple.

## 4. Contrôles

- Types et lint des fichiers touchés : aucune erreur.
- `test-honoraires` (nouveau) : 9 sur 9. Il compare aussi les commissions, avances, gestion locative, Pack Vidéo, couverture et facturation avec le texte d'avant : identiques au caractère près.
- Corrections 2 (27), 3 (23), 4 (30) et 5 (23), parcours et tarifs (22), questionnaire (16), textes (8), Elena (38 et 22) : aucun échec. Il n'existe pas de fichier de contrôle « corrections 1 ».
- `test-faq` : 1 échec sur la lecture des biens, dans un fichier non touché. Ce contrôle échouait déjà au bilan du matin.

## Commandes pour Julien (Terminal.app)

Dans une première fenêtre, une commande après l'autre :

```
cd ~/Projects-Claude/mapa-property-nextjs
pnpm build
pnpm test:security
pnpm test:seo
```

`test:fuites` a besoin du site lancé. Dans une deuxième fenêtre, à laisser ouverte :

```
cd ~/Projects-Claude/mapa-property-nextjs
pnpm start -p 3100
```

Puis, dans la première fenêtre. La deuxième ligne remplace `pnpm test:fuites` : elle lance le même contrôle en lui donnant vos variables, et il n'en affiche jamais les valeurs.

```
cd ~/Projects-Claude/mapa-property-nextjs
node --env-file=.env.local scripts/test-fuites.mjs
```

Quand c'est fini, Ctrl + C dans la deuxième fenêtre. Ensuite, la capture en 1440 et 390 :

```
cd ~/Projects-Claude/mapa-property-nextjs
export CAPTURES_ECRANS=public-honoraires-fr
node --import tsx scripts/captures-nuit/construire-1227.tsx && CAPTURES_DOSSIER=docs/nuit-2026-12-27/captures node scripts/captures-2b/capturer.mjs
unset CAPTURES_ECRANS
```

## 5. Rapport de l'agent de contrôle

Points 1, 2 et 3 validés, aucun défaut créé par ces corrections. Restent, tous d'avant et hors de la demande, du plus grave au moins grave :

1. **Bëllegen Akt contradictoire ailleurs.** Le montant de 45 000 € y est donné sans la réserve de publication, souvent avec « sans condition d'âge ni de primo-accession » :
   - Elena, par `lib/legal-fees.ts:62` et `elena-qa.json:1362` ;
   - le simulateur de financement, qui lit le même fichier, et les mentions de la page des simulateurs ;
   - dans `messages/` (fr, en, de) : la FAQ de la page Acheter, la page Agence et la page Luxembourg-Ville ;
   - `public/llms.txt:92` ;
   - `lib/estimate.ts:181`, `lib/state-aids.ts:51` et `luxembourg.ts:91`, dont l'affichage public n'est pas vérifié.
2. **Elena et le mot « tarif ».** Une question sur le tarif de la visite peut recevoir la réponse sur les commissions (`locked-topics.ts:227`).
3. **Frais d'achat.** Le simulateur dit environ 7 %, la page Honoraires environ 8 % au total.
4. **Champ du numéro de facture.** Un collage de plus de 40 caractères, espaces comprises, est coupé avant le nettoyage. Vérifiez le numéro affiché avant de valider.

Non vérifié : le PDF officiel, le rendu dans un navigateur, la vraie base.

## Refus

- Pour moi : aucun.
- Pour l'agent : une commande de lecture groupée refusée par le garde (« motif glob vers un fichier de clés »), non relancée. Il n'a donc pas relu la ligne changée dans `test-corrections-2.mts` (la date attendue), et n'a pas exécuté les réponses fixes d'Elena : il les a vérifiées dans le code.

## Commits et tag

Tag de départ : `avant-corrections-honoraires-20261227` sur `e036f93` (rien n'était à commiter).

- `4b547d5` Page Honoraires et Elena
- `fb42c27` SQL 74a
- `1a09a7c` Numéro de facture
- `3dbde7b` Contrôles
- puis le commit de ce bilan
