# Textes publics à valider par Julien (lot 7, 28 décembre 2026)

Rien de ce qui suit n'est en ligne. Aucun texte juridique n'a été changé dans le code. Chaque proposition est à accepter, corriger ou refuser. Les points marqués « avocat » demandent un avis juridique avant toute mise en ligne.

## 1. Mesure d'audience : une seule règle partout (J2, J4, I116, B15 en partie)

Ce que fait le site : aucune mesure sans accord du visiteur. Trois textes disent autre chose.

**Politique RGPD, partie 3**, `lib/legal/rgpd.ts` lignes 56, 165 et 257. Remplacer la phrase sur la mesure d'audience :

- FR : « Mesure d'audience et amélioration du site (base légale : consentement, donné par la bannière cookies). »
- EN : « audience measurement and improvement of the site (consent, given through the cookie banner) »
- DE : « Reichweitenmessung und Verbesserung der Website (Einwilligung über das Cookie-Banner) »

**Conditions d'utilisation, partie 5**, `lib/legal/cgu.ts` lignes 63, 155 et 248 :

- FR : « Pour la sécurité du site, notre hébergeur et nos outils de protection enregistrent des données techniques de connexion. La mesure des pages consultées n'a lieu qu'avec votre accord ; ces données sont conservées 13 mois au maximum. »
- EN : « For the security of the site, our host and our protection tools record technical connection data. Page visits are measured only with your consent; this data is kept for 13 months at most. »
- DE : « Zur Sicherheit der Website erfassen unser Hosting-Anbieter und unsere Schutzwerkzeuge technische Verbindungsdaten. Seitenaufrufe werden nur mit Ihrer Einwilligung gemessen; diese Daten werden höchstens 13 Monate aufbewahrt. »

**Conditions d'utilisation, partie 8**, `lib/legal/cgu.ts` lignes 83, 173 et 268. Le « panier off-market » n'existe pas :

- FR : « Le site utilise un nombre minimal de cookies et d'informations gardées dans votre navigateur, nécessaires à son fonctionnement (langue, mode jour/nuit, favoris, choix des cookies). La mesure d'audience n'est activée qu'avec votre accord. »
- EN : « The site uses a minimal number of cookies and items stored in your browser that are necessary for it to work (language, light/dark mode, favourites, cookie choice). Audience measurement is enabled only with your consent. »
- DE : « Die Website verwendet eine minimale Anzahl von Cookies und im Browser gespeicherten Angaben, die für ihren Betrieb erforderlich sind (Sprache, Hell/Dunkel-Modus, Favoriten, Cookie-Auswahl). Die Reichweitenmessung wird nur mit Ihrer Einwilligung aktiviert. »

## 2. Cookies : description complète (J3, J14, J71)

**Politique RGPD, partie 10**, `lib/legal/rgpd.ts` lignes 122, 214 et 306 :

- FR : « Le site utilise des cookies et le stockage local de votre navigateur. Sont toujours actifs les éléments nécessaires au fonctionnement : langue, mode jour/nuit, favoris, choix des cookies. Avec votre accord seulement, le site mesure sa fréquentation : statistiques internes (un identifiant de visite, gardé 90 jours), Vercel Analytics et Speed Insights, Cloudflare Web Analytics et Google Analytics. Vous pouvez modifier votre choix à tout moment par le lien « Gérer les cookies » en pied de page. »
- EN : « The site uses cookies and your browser's local storage. Items needed for the site to work are always active: language, light/dark mode, favourites, cookie choice. Only with your consent does the site measure its traffic: internal statistics (a visit identifier kept for 90 days), Vercel Analytics and Speed Insights, Cloudflare Web Analytics and Google Analytics. You can change your choice at any time through the "Manage cookies" link in the footer. »
- DE : « Die Website verwendet Cookies und den lokalen Speicher Ihres Browsers. Für den Betrieb erforderliche Angaben sind immer aktiv: Sprache, Hell/Dunkel-Modus, Favoriten, Cookie-Auswahl. Nur mit Ihrer Einwilligung misst die Website ihre Nutzung: interne Statistik (eine Besuchskennung, 90 Tage gespeichert), Vercel Analytics und Speed Insights, Cloudflare Web Analytics und Google Analytics. Sie können Ihre Wahl jederzeit über den Link „Cookies verwalten“ im Footer ändern. »

Aucun outil publicitaire n'est branché : la phrase « à terme, les cookies marketing (Meta Pixel, Google Ads) » peut être retirée ou gardée, au choix de Julien.

**Bannière**, `cookies.stats_description` dans les trois fichiers de messages. Le mot « anonymisée » est inexact :

- FR : « Mesure de la fréquentation (statistiques internes, Vercel, Cloudflare, Google Analytics) pour comprendre l'usage du site. »
- EN : « Traffic measurement (internal statistics, Vercel, Cloudflare, Google Analytics) to understand how the site is used. »
- DE : « Messung der Nutzung (interne Statistik, Vercel, Cloudflare, Google Analytics), um die Verwendung der Website zu verstehen. »

## 3. Destinataires à ajouter à la politique RGPD (J3, J27, B16, J28)

**Partie 5**, trois lignes nouvelles. À vérifier avant : le contrat avec chaque prestataire et la garantie de transfert (avocat).

Google :

- FR : « Sous-traitant, Google (Google Analytics) : mesure de la fréquentation du site, uniquement avec votre accord. »
- EN : « Google (Google Analytics): measurement of site traffic, only with your consent. »
- DE : « Google (Google Analytics): Messung der Nutzung der Website, nur mit Ihrer Einwilligung. »

Apimo. **Question à Julien : garder ou arrêter l'envoi des demandes à Apimo ?** L'envoi a lieu aujourd'hui, pour les demandes portant sur un bien venu d'Apimo, et la politique ne le dit pas. S'il est gardé, ajouter ces phrases ; s'il est arrêté, elles sont inutiles :

- FR : « Sous-traitant, Apimo : logiciel de gestion immobilière. Il reçoit le nom, l'e-mail, le téléphone et le message des demandes portant sur un bien géré dans ce logiciel. »
- EN : « Apimo: property management software. It receives the name, e-mail address, phone number and message of enquiries about a property managed in this software. »
- DE : « Apimo: Immobilienverwaltungssoftware. Sie erhält Name, E-Mail-Adresse, Telefonnummer und Nachricht von Anfragen zu einer in dieser Software verwalteten Immobilie. »

OpenStreetMap :

- FR : « OpenStreetMap : cartes des annonces. Votre adresse IP lui est transmise seulement si vous choisissez d'afficher la carte. »
- EN : « OpenStreetMap: maps on listings. Your IP address is sent to it only if you choose to display the map. »
- DE : « OpenStreetMap: Karten in den Anzeigen. Ihre IP-Adresse wird nur übermittelt, wenn Sie die Karte anzeigen lassen. »

**Partie 5, ligne Cloudflare** : ajouter « mesure de la fréquentation avec votre accord », « traffic measurement with your consent », « Messung der Nutzung mit Ihrer Einwilligung ».

**Partie 6, transferts hors UE** : ajouter Google. La garantie exacte (certification ou clauses types) n'est pas vérifiable dans le projet : phrase à écrire par l'avocat.

## 4. Durées de conservation (J13, J29, B15 en partie)

La politique promet 3 ans pour les demandes, mais aucune tâche ne les efface. Il faut soit une règle d'effacement (voir A9, autre lot), soit un autre texte. Aucune durée n'a été changée.

Durée manquante, `lib/legal/rgpd.ts` partie 4. Le code garde les questions posées à Eléna 90 jours :

- FR : « Questions posées à l'assistante Eléna : 90 jours, puis suppression automatique. »
- EN : « Questions asked to the assistant Eléna: 90 days, then automatic deletion. »
- DE : « Fragen an die Assistentin Eléna: 90 Tage, danach automatische Löschung. »

La date « Mise à jour » (lignes 30, 143 et 235) est à changer le jour où le texte change.

## 5. Copie de pièce d'identité (J50)

`lib/legal/rgpd.ts` lignes 109, 202 et 294.

- FR : « Toute demande s'exerce par email via le bouton « Nous contacter » en bas de page (référent RGPD : Frédéric Mannis) ou par courrier à l'adresse du siège. En cas de doute raisonnable sur votre identité, nous pouvons vous demander un justificatif. »
- EN : « Email via the "Contact us" button at the bottom of the page (GDPR contact: Frédéric Mannis) or by post to the registered office. If there is reasonable doubt about your identity, we may ask for proof. »
- DE : « E-Mail über die Schaltfläche „Kontakt“ am Seitenende (DSGVO-Referent: Frédéric Mannis) oder per Post an den Sitz. Bei begründeten Zweifeln an Ihrer Identität können wir einen Nachweis verlangen. »

Version allemande, partie 1 (I120) : il manque la phrase sur le délégué. Proposition : « MAPA Property ist nicht verpflichtet, einen Datenschutzbeauftragten nach Artikel 37 DSGVO zu benennen; Frédéric Mannis übernimmt jedoch diese Referenzfunktion. »

## 6. Page « Intelligence artificielle » (J6, I121)

`lib/legal/intelligence-artificielle.ts`, une partie nouvelle après « Assistante virtuelle » :

- FR : « Recherche et annonces. La recherche en texte libre est interprétée par une intelligence artificielle, qui la traduit en critères. Des outils internes nous aident à lire et à traduire les annonces. Ces usages et l'assistante Eléna reposent sur le modèle Claude, de la société Anthropic. Le détail des données transmises figure dans notre politique de protection des données. »
- EN : « Search and listings. Free text searches are interpreted by artificial intelligence, which turns them into criteria. Internal tools help us read and translate listings. These uses and the assistant Eléna rely on the Claude model by Anthropic. Details of the data sent are given in our privacy policy. »
- DE : « Suche und Anzeigen. Freitextsuchen werden von einer künstlichen Intelligenz ausgewertet, die sie in Kriterien umwandelt. Interne Werkzeuge helfen uns, Anzeigen zu lesen und zu übersetzen. Diese Anwendungen und die Assistentin Eléna beruhen auf dem Modell Claude von Anthropic. Einzelheiten zu den übermittelten Daten stehen in unserer Datenschutzerklärung. »

## 7. Conditions générales de vente (J5, I117), avocat

`lib/legal/cgv.ts` lignes 21 à 26. L'encadré dit que ces conditions sont « une base de travail » à faire valider avant tout usage, alors que la même page dit que la signature du mandat vaut acceptation. Deux choix, sans texte à inventer :

1. faire valider les conditions par un avocat, puis retirer l'encadré dans les trois langues ;
2. retirer la page du site en attendant.

Les conditions générales sont aussi datées du 8 mai 2026 (I120).

## 8. Mentions légales (J52), avocat

`lib/legal/mentions.ts` lignes 42-43, 116 et 186 : ni e-mail ni téléphone en clair, et aucune autorité de surveillance citée. À fournir par Julien : l'adresse e-mail à publier et le nom exact de l'autorité. Forme proposée :

- FR : « Email : [adresse à fournir]. Autorité compétente pour l'autorisation d'établissement : [nom à fournir]. »
- EN : « Email: [address to be supplied]. Authority responsible for the establishment authorisation: [name to be supplied]. »
- DE : « E-Mail: [Adresse nachzureichen]. Für die Niederlassungsgenehmigung zuständige Behörde: [Name nachzureichen]. »

L'adresse e-mail est aujourd'hui protégée contre les robots par le bouton « Nous contacter ». L'écrire en clair est donc un choix.

## 9. Mentions du simulateur d'acquisition (J77), avocat

`mentions_acquisition` dans les trois fichiers de messages : `s4_body` (« Aucun recours indemnitaire »), `s7_body` (tribunal unique) et `updated_at` / `s1_body` (« 12 mai 2026 »). Texte neutre proposé pour `s7_body`, sur le modèle des conditions d'utilisation déjà en ligne :

- FR : « Les présentes mentions sont régies par le droit luxembourgeois. Tout litige relève des tribunaux de Luxembourg-Ville, sauf disposition impérative contraire en faveur du consommateur. »
- EN : « These notices are governed by Luxembourg law. Any dispute falls under the courts of Luxembourg-City, subject to mandatory consumer-protection rules. »
- DE : « Diese Hinweise unterliegen luxemburgischem Recht. Für Streitigkeiten sind die Gerichte der Stadt Luxemburg zuständig, vorbehaltlich zwingender Bestimmungen zugunsten des Verbrauchers. »

Autre point : la page parle de neuf pays. Le simulateur des fiches les couvre, celui de la page Financement ne couvre que le Luxembourg.

« Audit log activé » (`arcova.legal`) décrit une plateforme qui n'est pas encore ouverte : à retirer ou à confirmer.

## 10. Honoraires (I118, J66)

`lib/legal/honoraires.ts`. La version française dit déjà « HT du prix net vendeur ».

| Ligne | Aujourd'hui | Proposition |
|---|---|---|
| 125 | Semi-Exclusive: 4%. Video Pack optional. | Semi-Exclusive: 4% (excl. VAT) of net seller price. Video Pack optional. |
| 126 | Simple: 5%. | Simple: 5% (excl. VAT) of net seller price. |
| 188 | Costs payable by the Mandant | Costs payable by the client |
| 216 | Halb-Exklusiv: 4 %. Videopaket optional. | Halb-Exklusiv: 4 % zzgl. MwSt. des Nettoverkäuferpreises. Videopaket optional. |
| 217 | Einfach: 5 %. | Einfach: 5 % zzgl. MwSt. des Nettoverkäuferpreises. |

Français, ligne 104 : le titre « Disclaimer » peut devenir « Avertissement ».

## 11. Textes commerciaux (J74, J75, J80)

| Clé, trois langues | Problème | Proposition FR | EN | DE |
|---|---|---|---|---|
| `mandate_autonome.highlight_3_title` | « Honoraires fixes » alors qu'ils sont de 1 % du prix | Honoraires réduits | Reduced fees | Reduziertes Honorar |
| `mandate_exclusif.when_text` | « le plus performant statistiquement », sans source | C'est le mandat que nous recommandons, et le plus avantageux financièrement. | This is the mandate we recommend, and the most advantageous financially. | Dies ist das Mandat, das wir empfehlen, und das finanziell günstigste. |
| `mandate_simple.when_text` | « Statistiquement le moins performant », sans source | Ce n'est pas la formule que nous recommandons en premier, mais elle est parfois pertinente. | It is not the option we recommend first, but it is sometimes relevant. | Es ist nicht die Variante, die wir zuerst empfehlen, aber manchmal passend. |
| `arcova.problem_text` | « près des deux tiers », sans source | une part importante | a significant share | ein bedeutender Teil |
| `estimate_form.result_view.footer_combined.p1` | « conforme aux standards » d'un organisme public | Méthodologie fondée sur les données publiques de l'Observatoire de l'Habitat | Methodology based on public data from the Observatoire de l'Habitat | Methodik auf Grundlage öffentlicher Daten des Observatoire de l'Habitat |
| `borrowing_capacity.disclaimer_text` | « L'ABBL recommande systématiquement », sans source | Consultez un courtier agréé ou un conseiller bancaire avant tout engagement. | Consult a licensed broker or a bank adviser before any commitment. | Wenden Sie sich vor jeder Verpflichtung an einen zugelassenen Kreditvermittler oder einen Bankberater. |
| `page_rent.legal_notice` | « garantit le respect strict » est un engagement | MAPA Property applique cette règle, qui protège locataire et bailleur. | MAPA Property applies this rule, which protects both tenant and landlord. | MAPA Property wendet diese Regel an, die Mieter und Vermieter schützt. |

J80, promesses un peu différentes selon la langue : l'anglais dit « The European answer to the buyer's agent », « vetted » et « total control » là où le français dit « Le buyer's agent », « habilités » et rien. Faut-il aligner l'anglais et l'allemand sur le français ? Aucun changement fait.

## 12. Fichiers de règles du projet (F43, I37, I38)

Phrases fausses dans `AGENTS.md`, `CLAUDE.md` et `README.md`, à remplacer après accord :

| Aujourd'hui | Réalité dans le code |
|---|---|
| Next.js 16.2.6 et React 19.2.4 | versions de `package.json` |
| « Écriture autorisée uniquement sur `leads` » | l'admin, le CRM, la conformité et le journal d'Eléna écrivent dans leurs propres tables |
| Chatbot « Mistral → fallback heuristique » | Claude (Anthropic), puis réponse de secours |
| Turnstile « sinon skip » | refus en production si la clé manque |
| `sitemap.ts` | `app/sitemap.xml/route.ts` et les plans qu'il cite |
| README : installation avec npm, `/services/acheter` renvoie vers `/biens`, 280 clés par langue | pnpm, page existante, environ 11 000 lignes par langue |
