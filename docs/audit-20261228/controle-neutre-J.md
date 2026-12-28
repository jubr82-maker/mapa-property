# Contrôle neutre, domaine J (textes, pages publiques, promesses faites au client)

28 décembre 2026. Lecture seule. Aucun contrôle lancé : quand un contrôle est cité, il a été lu, pas exécuté.

## 1. Compte

85 défauts : 0 bloquant, 25 importants, 60 mineurs.

| Verdict | Importants | Mineurs | Total |
|---|---|---|---|
| CORRIGÉ ET PROUVÉ | 13 | 36 | 49 |
| CORRIGÉ, SANS CONTRÔLE | 0 | 5 | 5 |
| PRÉPARÉ POUR JULIEN | 5 | 6 | 11 |
| RESTANT | 6 | 11 | 17 |
| DOUBLON | 1 | 0 | 1 |
| NON CONFORME | 0 | 2 | 2 |

Défauts nouveaux : 2, mineurs.

Points demandés :

- Adresses de pages : aucune page supprimée ni renommée dans ce que j'ai lu. `next.config.ts:144-153`, `proxy.ts`, `lib/sitemaps.ts`.
- Textes juridiques : aucune phrase inventée. Dans `lib/legal`, seuls changent le type commun, le `www.` et des espaces insécables.
- Trois langues : mêmes informations dans les zones lues. `scripts/seo/test-client-messages.mts:48-177` compare les clés, les variables et les nombres.
- Bureau de Luxembourg-Ville : adresse trouvée nulle part. `lib/seo.ts:21-27` ne donne que Dudelange.
- Numéros légaux : seulement dans `lib/legal` (mentions.ts, cgv.ts:34, rgpd.ts:29), ce que la règle permet.
- Durée du mandat dite par Eléna : 2 mois dans les trois langues, comme sur les pages des mandats. Une nuance en anglais : voir N1.

## 2. Tableau

| N° | Gravité | Verdict | Preuve |
|---|---|---|---|
| J1 | IMPORTANT | CORRIGÉ ET PROUVÉ | ConsentGatedAnalytics.tsx:67-70, 91-92 ; test-audit-7-consentement |
| J2 | IMPORTANT | PRÉPARÉ POUR JULIEN | rgpd.ts:46 inchangé ; textes-a-valider, partie 1 |
| J3 | IMPORTANT | PRÉPARÉ POUR JULIEN | rgpd.ts:64-73 ; parties 2 et 3. La phrase sur les transferts reste à écrire par l'avocat |
| J4 | IMPORTANT | PRÉPARÉ POUR JULIEN | cgu.ts:53, 73 ; partie 1 |
| J5 | IMPORTANT | RESTANT | cgv.ts:13-18 toujours affiché ; Julien et l'avocat décident |
| J6 | IMPORTANT | PRÉPARÉ POUR JULIEN | intelligence-artificielle.ts inchangé ; partie 6 |
| J7 | IMPORTANT | CORRIGÉ ET PROUVÉ | Header.tsx:208-254 ; test-audit-7-clavier:47-64 |
| J8 | IMPORTANT | CORRIGÉ ET PROUVÉ | HeaderBurger.tsx:104, 132 ; même contrôle |
| J9 | IMPORTANT | CORRIGÉ ET PROUVÉ | CookieConsentBanner.tsx:226-229 ; même contrôle |
| J10, J11, J60 | MINEUR | CORRIGÉ ET PROUVÉ | CookieConsentBanner.tsx:163-168, 63, 142-158 ; même contrôle |
| J12 | MINEUR | RESTANT | Julien fixe la durée du choix des cookies |
| J13 | MINEUR | PRÉPARÉ POUR JULIEN | rgpd.ts:20 ; partie 4 |
| J14 | MINEUR | PRÉPARÉ POUR JULIEN | rgpd.ts:112 ; partie 2 |
| J15 | MINEUR | CORRIGÉ ET PROUVÉ | mentions.ts:4-8 ; test-audit-7-textes |
| J16, J72, J76, J78, J79 | MINEUR | CORRIGÉ ET PROUVÉ | messages des trois langues ; test-audit-7-textes |
| J17 | MINEUR | RESTANT | chiffres-simulateurs.ts:8-20 : 7 % et 8 % ; Julien choisit |
| J18 | MINEUR | NON CONFORME | CookieConsentBanner.tsx:232-234 ; ContactForm.tsx:368, 378 |
| J19 | MINEUR | CORRIGÉ ET PROUVÉ | globals.css:255-260 ; test-audit-7-pages |
| J20 | MINEUR | CORRIGÉ ET PROUVÉ | test-audit-7-acces:53-58 |
| J21 | MINEUR | CORRIGÉ ET PROUVÉ | seo/test-alts.mts:34-51, contrôle non affaibli |
| J22 | IMPORTANT | CORRIGÉ ET PROUVÉ | en.json:1557-1559 ; test-audit-7-simulateurs |
| J23 | IMPORTANT | CORRIGÉ ET PROUVÉ | en.json:1626-1658 ; même contrôle |
| J24 | IMPORTANT | CORRIGÉ ET PROUVÉ | AcquisitionSimulator.tsx ; même contrôle |
| J25 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/ui/opacite-section.ts:8-12 ; FadeInOutSection.tsx:44 |
| J26 | IMPORTANT | DOUBLON DE F8 | jeton renouvelé : NDAForm.tsx:100-104, WaitlistForm.tsx:68-72 |
| J27 | IMPORTANT | PRÉPARÉ POUR JULIEN | rgpd.ts:64-73 ; partie 3. Décision à poser, voir N2 |
| J28 | IMPORTANT | CORRIGÉ ET PROUVÉ | FicheLocationMapLoader.tsx:35-50 ; test-audit-7-pages |
| J29 | IMPORTANT | RESTANT | pilotage/config.ts:73-92 : aucune règle pour `leads` ; Julien décide, puis les correcteurs |
| J30 | IMPORTANT | CORRIGÉ ET PROUVÉ | BorrowingCapacitySimulator.tsx ; api/track/route.ts:97. Anciennes lignes : Julien |
| J31, J38 | MINEUR | CORRIGÉ ET PROUVÉ | test-audit-7-villes, test-audit-7-fiches |
| J32 | MINEUR | CORRIGÉ ET PROUVÉ | LanguageSwitcher.tsx:98 ; test-audit-7-fiches |
| J33 | MINEUR | CORRIGÉ ET PROUVÉ | mentions-acquisition/page.tsx:106-118 |
| J34 | IMPORTANT | CORRIGÉ ET PROUVÉ | globals.css:142, 208 ; test-audit-7-pages |
| J35, J41 | MINEUR | CORRIGÉ ET PROUVÉ | test-audit-7-acces:59-70 |
| J36 | MINEUR | RESTANT | icônes faites ; drapeaux emoji dans PhoneInput.tsx : Julien décide |
| J37, J54 | MINEUR | CORRIGÉ ET PROUVÉ | test-audit-7-carrousels |
| J39 | MINEUR | CORRIGÉ ET PROUVÉ | LanguageSwitcher.tsx:57, 120 |
| J40 | MINEUR | CORRIGÉ, SANS CONTRÔLE | ContactForm.tsx:195-199, 255, 280 ; WaitlistForm.tsx:93, 192, 217 |
| J42 | MINEUR | CORRIGÉ, SANS CONTRÔLE | ChatbotPanel.tsx:209-214, 247, 400, 422 |
| J43 | MINEUR | CORRIGÉ, SANS CONTRÔLE | ContactForm.tsx:313-318 |
| J44 | MINEUR | CORRIGÉ, SANS CONTRÔLE | api/lead/route.ts:116-118, 140-141 |
| J45 | MINEUR | CORRIGÉ ET PROUVÉ | rendement-locatif/page.tsx:52-60 ; test-audit-7-pages |
| J46 | MINEUR | RESTANT | chiffres-simulateurs.ts:8-20 : 35 % et 40 % ; Julien choisit |
| J47 | MINEUR | CORRIGÉ ET PROUVÉ | preferences-email/[token]/page.tsx:23-34, 52 |
| J48, J49, J53, J61, J63, J82, J83, J84 | MINEUR | CORRIGÉ ET PROUVÉ | test-audit-7-acces ; site.webmanifest:7-8 |
| J50 | MINEUR | PRÉPARÉ POUR JULIEN | rgpd.ts:99 ; partie 5 |
| J51 | MINEUR | CORRIGÉ ET PROUVÉ | trois liens ; test-audit-7-pages |
| J52 | IMPORTANT | RESTANT | mentions.ts:31-33, 105-106, 175-176 ; Julien donne l'e-mail et l'autorité, l'avocat valide |
| J55 | MINEUR | RESTANT | Julien choisit l'action principale |
| J56 | MINEUR | RESTANT | calcul au défilement réparé ; hauteurs : Julien |
| J57 | MINEUR | RESTANT | AnimatedStat.tsx:36-88 réparé ; « 100s » reste, en.json:436 : Julien |
| J58 | MINEUR | CORRIGÉ ET PROUVÉ | test-audit-7-lisibilite:23-27 |
| J59 | MINEUR | CORRIGÉ, SANS CONTRÔLE | lu dans les différences seulement |
| J62 | MINEUR | RESTANT | portrait réparé, ChatbotBubble.tsx:165-175 ; GIF et doublons : Julien |
| J64 | MINEUR | NON CONFORME | mentions.ts:4, 6, 8 ; honoraires.ts:4, 6, 8 |
| J65 | MINEUR | CORRIGÉ ET PROUVÉ | test-host-redirect.mts:1-16 ; test-legacy.mts:1-25 : fausse base, aucune clé |
| J66 | MINEUR | PRÉPARÉ POUR JULIEN | honoraires.ts ; partie 10 |
| J67, J68 | IMPORTANT | RESTANT | en.json:583, 1236, 1268, 1425, 1452 ; Julien choisit les deux chiffres |
| J69 | MINEUR | CORRIGÉ ET PROUVÉ | test-client-messages.mts:48-177 |
| J70 | IMPORTANT | CORRIGÉ ET PROUVÉ | en.json:313, 958 ; test-audit-7-pages |
| J71 | IMPORTANT | CORRIGÉ ET PROUVÉ | en.json:1678, « à venir » retiré. « Anonymisée » : partie 2 |
| J73 | MINEUR | CORRIGÉ ET PROUVÉ | lib/markets.ts:123-171 ; test-audit-7-fiches |
| J74, J75 | MINEUR | PRÉPARÉ POUR JULIEN | en.json:839, 1331, 1454 ; partie 11 |
| J77 | IMPORTANT | RESTANT | en.json:1353, 1376-1391 ; seul s7 a un texte prêt, le reste revient à l'avocat |
| J80 | MINEUR | RESTANT | en.json:301, 308, 442 ; Julien dit s'il faut aligner sur le français |
| J81 | MINEUR | RESTANT | Julien choisit les mots |
| J85 | MINEUR | RESTANT | en.json:352-407 et 1236, jamais affichés ; correcteurs |

## 3. Non conformes

### J18, bordures et interrupteurs peu visibles (mineur)

- Dit corrigé dans `etat-lot-7.md`, ligne 48. La couleur `--line-strong` a été renforcée (`app/globals.css:134, 206`), mais les éléments visés ne l'utilisent pas.
- Interrupteurs des cookies, `components/consent/CookieConsentBanner.tsx:232-234` : `bg-line` éteint (environ 1,3:1) et `bg-gold` allumé (1,6:1 sur crème). Rien n'a changé.
- Champs : toujours `border-line` dans `components/forms/ContactForm.tsx:221, 232, 330, 368, 378`, `NDAForm.tsx:288, 299`, `WaitlistForm.tsx:169, 238` et `components/chatbot/ChatbotPanel.tsx:404`.
- Aucune règle de `globals.css` ne remplace ces classes.
- Le contrôle `scripts/test-audit-7-acces.mts:45-52` mesure seulement la couleur. Il réussit même si aucun champ ne l'utilise.
- Correction : `border-line-strong` sur ces champs. Interrupteur : `bg-line-strong` éteint, `bg-gold` avec `border border-ink` allumé. Le contrôle doit lire ces composants et refuser `border-line` sur un champ et `bg-line` sur l'interrupteur.

### J64, année 2026 écrite en dur (mineur)

- Dit corrigé dans `etat-lot-7.md`, ligne 48, sans réserve. Seule la balise de `app/[locale]/layout.tsx:125` est calculée.
- L'inventaire citait aussi `lib/legal/mentions.ts` : « © 2026 » y reste (lignes 4, 6, 8). Même chose dans `honoraires.ts:4, 6, 8`, `cgu.ts`, `cgv.ts`, `rgpd.ts`, et dans les messages `about_page.copyright`, `markets_page.found_source`, `simulators_page.source`, `mentions_acquisition.copyright`.
- `components/legal/LegalLayout.tsx:129` affiche ce texte tel quel. Le pied de page, lui, calcule l'année (`Footer.tsx:65`). Dès le 1er janvier 2027, les pages légales montreront deux années.
- Aucun contrôle ne porte sur J64.
- Correction : année calculée dans les textes de copyright, avec un contrôle. Ou bien Julien décide de garder la date du texte, et l'état le dit.

## 4. Défauts nouveaux

### N1, Eléna parle en anglais d'une durée « minimum » (mineur)

- `lib/chatbot/locked-topics.ts:183` : « Our sale mandates run for a minimum term of 2 months, renewable. »
- Page des mandats, `messages/en.json:752` : à partir de 2 mois, renouvelé automatiquement, fin possible avec 15 jours de préavis.
- Le chiffre est le même. Mais « minimum term » peut faire croire au client qu'il est engagé 2 mois sans pouvoir partir. Le français (« à partir de », ligne 185) et l'allemand (« ab », ligne 184) ne le disent pas.
- Je n'ai pas vérifié si cette phrase date d'avant les corrections.
- Correction : « Our sale mandates run from 2 months, renewable. » Le préavis de 15 jours peut être ajouté dans les trois langues, avec l'accord de Julien.

### N2, la question sur Apimo n'est posée nulle part à Julien (mineur)

- `docs/audit-20261228/textes-a-valider.md:53` : « seulement si cet envoi est gardé, voir la question plus bas ». Cette question n'existe pas dans le fichier. Elle manque aussi dans « Décisions de Julien » de `etat-lot-7.md` (lignes 92 à 141).
- Pendant ce temps, l'envoi continue (`app/api/lead/route.ts:48-70, 177`) et la politique RGPD ne cite pas Apimo (`lib/legal/rgpd.ts:64-73`).
- Correction : ajouter la question « garder ou arrêter l'envoi des demandes à Apimo ? » dans la liste des décisions de Julien.

## 5. Ce que je n'ai pas pu vérifier

- Aucun contrôle lancé, aucun écran ouvert, aucune base lue.
- `diff-site.txt` : lignes 1100 à 1740 non lues, ni la fin des différences des messages (surtout l'admin). `diff-lib.txt` : lu en partie seulement. Le constat « aucune adresse changée, aucune phrase inventée » vaut pour ce qui a été lu.
- Aucun mineur n'est pris seulement dans l'état des correcteurs. Mais J31, J37, J38, J53, J54, J59 et J61 ont été lus dans les différences et les contrôles, pas dans le fichier actuel entier.
- J40, J42, J43, J44, J59 : un contrôle existe peut-être dans les lots 3 et 4. Je ne l'ai pas lu.
- Les contrastes de J18 viennent de l'inventaire. Je ne les ai pas mesurés de nouveau.
- Les numéros de ligne de `textes-a-valider.md` pour `lib/legal` ne correspondent plus au code (exemple : ligne 56 citée, ligne 46 aujourd'hui). Se repérer au texte.
- Points de droit (J5, J52, J77) : avis d'un avocat nécessaire.
- Aucun refus d'outil.
