# Domaine H, seconde partie : preuves de l'agent 2 (section « Clients, admin, conformité »)

Un seul défaut à la fois, posé puis retiré avec Edit. « Annulé et relancé » : `git diff --stat` vide sur le fichier, puis même résultat qu'au départ.
scripts/test-backup.mts n'est pas lancé (interdit : il ouvre le fichier de clés par un import).

| Contrôle | Défaut introduit (fichier:ligne, avant, après) | Vérification qui a échoué | Verdict | Annulé et relancé |
|---|---|---|---|---|
| test-acquereurs.mts | lib/crm/avant-premiere.ts:12, `JOUR_MS = 86_400_000` devient `43_200_000` (12 h) | « 24 heures comptees depuis le DEPART de l'e-mail » | VU | oui, 10 / 0 |
| test-aide-bo.mts | app/admin/journal-securite/page.tsx:32, `<AidePage route="/admin/journal-securite" />` retiré | « 114 pages lues, chacune avec AidePage » et « chaque ecran d'une page porte AidePage », page nommée | VU | oui, 41 / 0 |
| test-alertes-telephone.mts | lib/security/alertes-suivi.ts:25, `RELAIS_MS = 60 * MIN` devient `50 * MIN` | « sans reponse au bout d'une heure : e-mail au relais » (« rien avant une heure ») | VU | oui, 19 / 0 |
| test-avis-actions.mts | app/admin/estimations/avis-actions.ts:43, garde `consent === false ? "sans_accord"` retirée | « sans adresse ou sans accord : aucun envoi » | VU | oui, 18 / 0 |
| test-avis-de-valeur.mts | lib/estimation/avis-calcul.ts:62, `base = prixAjuste * a.surface` devient `a.prix * a.surface` | « calcul de l'avis : prix x ajustement x surface » (500000 au lieu de 550000) | VU | oui, 25 / 0 |
| test-bandeaux.mts | lib/property-banner.ts:78, `[...open, ...closed]` devient `[...closed, ...open]` | arrêt sur « Vendu et Loue apres les disponibles » (:48) | VU | oui, 8 / 0 |
| test-biens-proximite.mts | lib/crm/biens-proximite.ts:137, condition `plusPres <= rayon` retirée | « bien a Dubai exclu », « bien a Mamer selon la distance », « case pays cochee » | VU | oui, 8 / 0 |
| test-chantier-admin.mts | lib/admin/property-photos-save.ts:43, `update({ sort: p.sort })` devient `sort: 0` | « la fiche suit exactement l'ordre de l'admin » et « photo principale = premiere de la liste » | VU | oui, 20 / 0 |
| test-barriere-ia.mts, 1er défaut | lib/security/formulaires-crypto.ts:40, `"company"` retiré des champs chiffrés de arcova_waitlist (la société serait écrite en clair) | aucune, 34 / 0 | NON VU | oui, 34 / 0 |
| test-barriere-ia.mts, 2e défaut | lib/security/formulaires-crypto.ts:30, `"phone"` retiré des champs chiffrés de leads | « chaque champ personnel des 5 tables chiffre », « contexte table.champ », « insertScelle ecrit chiffre », « reprise » | VU | oui, 34 / 0 |
| test-chantier2a-attaque.mts | lib/conformite/versia.ts:101, longueur minimale d'une valeur connue `>= 2` devient `>= 12` (« nom » en liste blanche écarté : CHAMP_INTERDIT le refuse déjà) | « IA : un texte libre qui contient les donnees d'un client connu ne garde que sa reference » | VU | oui, 11 / 0 |
| test-chantier2a-documents.mts | lib/conformite/documents/generer.ts:31, `langue === "fr"` devient `langue` (toute langue permise) | « anglais et allemand bloques tant que la traduction n'est pas validee » | VU | oui, 15 / 0 |
| test-chantier2a-export.mts | lib/conformite/acces.ts:40, délai du code `10` devient `60` minutes | « triple verification : session, code recent, Passkey » | VU | oui, 7 / 0 |
| test-chantier2a-logique.mts | lib/conformite/regles.ts:76, seuil `10_000` devient `12_000` | « seuil : vente toujours ; location des 10 000 euros par mois » | VU | oui, 21 / 0 |
| test-chantier2a-mail.mts | lib/conformite/mail.ts:19, comparaison avec l'adresse de Julien remplacée par `to.length > 0` | « seule l'adresse de Julien est acceptee » et « tout autre destinataire est refuse » | VU | oui, 7 / 0 |
| test-chantier2a-sanctions.mts | lib/conformite/sanctions/recherche.ts:69, seuil `0.85` devient `0.99` | « recherche : accents, majuscules... » et « seuil reglable » | VU | oui, 12 / 0 |
| test-chantier2a-sql.mts | lib/conformite/listes.ts, liste DECISIONS, code `reporter` ajouté (absent du SQL) | « listes fermees : chaque domaine SQL a exactement les valeurs de listes.ts » (kyc_decision) | VU | oui, 14 / 0 |
| test-chantier2a-versia.mts, 1er défaut | lib/conformite/versia.ts:150, masquage des numéros internationaux retiré de texteAnnonceVersIA (le téléphone d'une annonce partirait vers l'IA) | aucune, 15 / 0 | NON VU | oui, 15 / 0 |
| test-chantier2a-versia.mts, 2e défaut | lib/conformite/versia.ts:148, masquage des e-mails retiré de texteAnnonceVersIA | « import d'annonce : e-mail et telephone masques » | VU | oui, 15 / 0 |
| test-chantier2b-affaires.mts (déjà 2 échecs au départ) | app/admin/affaires/actions.ts:254, refus « interdit » retiré de enregistrerClotureAction | nouvel échec : « chaque action serveur commence par requireAdmin() », action nommée | VU | oui, 22 / 2 comme au départ |
| test-chantier2b-alertes.mts | app/admin/conformite/alertes/_components/serveur.ts:45, `estResponsableConformite(qui, reglages)` devient `... \|\| qui` (tout administrateur passe) | trois « non responsable : ... refuse » (registre, fiche, modification) | VU | oui, 21 / 0 |
| test-chantier2b-conformite.mts (déjà 1 échec au départ) | lib/conformite/ecrans/espace.ts:188, `&& r.suppleant_email` retiré du point goAML | nouvel échec : « 9 points : chaque manque est detecte separement » | VU | oui, 22 / 1 comme au départ |
| test-chantier2b-contacts.mts (déjà 1 échec au départ) | app/admin/contacts/actions.ts:175, refus « interdit » retiré de ecarterDoublonAction | nouvel échec : « visiteur, compte sans second facteur, inconnu : chaque action refusee » | VU | oui, 24 / 1 comme au départ |
| test-chantier2b-dossier.mts (déjà 1 échec au départ) | lib/conformite/ecrans/dossier.ts:931, `piece_numero` rendu en clair à côté de `sceller` | nouvel échec : « numero et expiration de la piece jamais ecrits en clair » | VU | oui, 24 / 1 comme au départ |
| test-confort-visuel.mts (déjà 6 échecs au départ) | app/admin/layout.tsx:199, classe `truncate` ajoutée au nom du menu | nouvel échec : « aucun truncate, text-ellipsis ni line-clamp sur du texte », fichier et ligne nommés | VU | oui, 45 / 6 comme au départ |
| test-connexion-sans-texte-interne.mts | app/admin/layout.tsx:46, `admin_menu` ajouté aux textes envoyés avant la connexion | 6 échecs, dont « textes de l'interface envoyes : seulement ceux des pages de connexion » | VU | oui, 18 / 0 |
| test-controle.mts | lib/pilotage/controle-core.ts:342, `stopAt - used` devient `stopAt - used + 1` (une demande de trop) | arrêt sur « compteur Google : arret net avant la limite du jour » (:236, 3 au lieu de 2) | VU | oui, 15 / 0 |
| test-cookie-suivi.mts | lib/tracking/track.ts:113, condition `!hasStatsConsent()` retirée | « sans decision : aucun cookie lu ni ecrit » et « refus : rien n'est lu ni ecrit » | VU | oui, 14 / 0 |
| test-contact-complet.mts | lib/crm/controles-regles.ts:281, `l.etat === "ok"` devient `l.etat !== "bloquant"` (une ligne orange ne bloque plus) | « validation : regle pure, une seule ligne orange ou rouge suffit a bloquer » et 3 autres | VU | oui, 25 / 0 |
| test-copie-hors-ligne-kyc.mts | lib/conformite/copie-hors-ligne.ts:70, table `registre_demandes_autorites` retirée de la copie | « la restauration de test remet les memes lignes » (0 au lieu de 1) | VU | oui, 18 / 0 |
| test-correctifs-f.mts | components/chatbot/ChatbotBubble.tsx:40, `useBubbleClearance(bubbleRef, !open)` devient `(bubbleRef, false)` | arrêt sur « F2 : bulle d'Elena masquee des qu'elle recouvrirait un bouton » (:30) | VU | oui, 4 / 0 |
| test-correctifs-nuit1.mts | app/admin/offmarket/actions.ts:671, statut absent du formulaire : la valeur en base n'est plus reprise | « a) onglet sans le statut : chaque statut est garde » et la garde de publication | VU | oui, 17 / 0 |
| test-corrections-2.mts | lib/estimation/envoi-unique.ts:135, condition `!r.incertain` retirée (un envoi sans réponse redevient « prêt ») | « cas rare 1 : e-mail accepte mais reponse perdue » (avis et rapport) | VU | oui, 27 / 0 |
| test-corrections-3.mts | lib/estimation/tarifs-visite.ts:42, condition `appartement > 0 &&` retirée de tarifsDepuis | « 3. plus aucun tarif de secours », « 3. aucun e-mail avec un prix de visite », « 3. Aujourd'hui : alerte Tarifs illisibles » | VU | oui, 23 / 0 |
| test-corrections-4.mts | lib/estimation/tarifs-visite.ts:218, `!actuel \|\| !memeTarif(...)` devient `actuel && !memeTarif(...)` (tarifs illisibles : plus de « tarif à confirmer ») | deux « 2. accord garde... » et « 2. une autre espace... » | VU | oui, 30 / 0 |
| test-corrections-5.mts | lib/estimation/tarifs-visite.ts:151, contrôle du chiffre placé avant le prix retiré | « 8b. accord : 1 350 € ne vaut jamais accord pour 350 € » | VU | oui, 23 / 0 |
| test-corrections-controle.mts | lib/vendeur/gestion.ts:131, `c.fusionne_dans \|\|` retiré de envoyerLien | « defaut 1 : a l'envoi, le destinataire est reverifie » (fiche fusionnée) | VU | oui, 11 / 0 |
| test-date-field.mts (déjà 1 échec au départ) | lib/forms/date-field.ts:19, comparaison du mois et du jour retirée (31/02 accepté) | nouvel échec : « date impossible (31/02, 29/02/2025, mois 13) » | VU | oui, 9 / 1 comme au départ |
| test-documents-exacts-kyc.mts (déjà 1 échec au départ) | lib/conformite/ecrans/dossier.ts:186, `ue === null \|\| onu === null` devient `&&` (une seule liste vérifiée donnerait « Couvert ») | nouvel échec : « ligne Luxembourg du dossier : « Couvert » si UE et ONU sans correspondance » | VU | oui, 17 / 1 comme au départ |
| test-documents-exacts.mts | lib/crm/affaire-details.ts, `JOURS_NOTAIRE = 60` devient `30` | « champs manquants : adresse, compromis, acte, prix ; notaire si l'acte est dans moins de 60 jours » | VU | oui, 18 / 0 |
| test-donnees-fictives.mts (déjà 40 cas au départ) | scripts/captures-nuit/feuille.ts:15, ligne ajoutée avec un nom inventé hors forme fictive | nouveau cas, fichier nommé : « feuille.ts : 1 nom hors forme fictive » (41 cas) | VU | oui, 40 cas comme au départ, même liste |
| test-elena.mts, 1er défaut | lib/elena/recognize.ts:22, `&& !e.isTemplate` retiré (un modèle de recherche accepté comme réponse) | aucune, 40 / 0 : lib/elena/respond.ts:179 refait le même filtre et cache le défaut | NON VU | oui, 40 / 0 |
| test-elena.mts, 2e défaut | lib/elena/respond.ts:207, `fallback.answer[l]` devient `fallback.answer.fr` (réponse par défaut toujours en français) | arrêt sur « [en] asdfgh » (:109) | VU | oui, 40 / 0 |
| test-emails-clients.mts | lib/email/layout.ts:142, `escapeHtml(s)` devient `s` dans lienAutoHtml | « valeurs inserees echappees dans le HTML » | VU | oui, 15 / 0 |
| test-emails-crm.mts | le même défaut, même lancement (layout.ts:142) | « valeurs inserees echappees dans le HTML (nom, commune, titre de bien) » | VU | oui, 7 / 0 |
| test-emails-crm-envois.mts | lib/email/regles-envoi.ts:72, refus « plus_de_3_ans » retiré de peutRecevoir | « B3 plus de 3 ans sans contact venant de lui (pas client) : ecarte et a anonymiser » | VU | oui, 27 / 0 |
| test-emails-envois-clients.mts | lib/email/regles-envoi.ts:71, `f.consentement === false` devient `... && !f.client` (un client qui a refusé recevrait) | « un refus reste toujours bloquant, meme client » et « le texte de regles-envoi.ts n'a pas change » | VU | oui, 28 / 0 |
| test-engine.mjs, 1er défaut | lib/estimation/engine.ts:229, coefficient énergie `G: 0.9` devient `0.7` | la ligne C7_A affiche « FAIL », mais le script sort en réussite (code 0) | NON VU | oui, 16 « PASS » |
| test-engine.mjs, 2e défaut | lib/estimation/engine.ts:260, coefficient d'état remplacé par `0.5` (prix divisés par deux) | 13 lignes « FAIL » sur 16, le script sort toujours en réussite (code 0) | NON VU | oui, 16 « PASS » |
| test-espace-conformite.mts | app/admin/conformite/listes-actions.ts:32, `supabaseService();` ajouté avant la garde requireAdmin (garde elle-même intacte, aucun réseau) | « refuse sans admin, ni base ni reseau » et « garde administrateur EN PREMIER » | VU | oui, 19 / 0 |
| test-espace-vendeur.mts | lib/vendeur/espace.ts:54, contrôle de `expire_le` retiré de accesDuJeton | « lien coupe, expire ou remplace : ferme tout de suite » | VU | oui, 14 / 0 |
| test-estimateur-2026-12.mts | lib/estimation/engine.ts:331, `OUTDOOR_WEIGHT_FIRST = 0.4` devient `0.5` | « Phase 4 : 0,4 jusqu'a 20 m2 » et « Phase 3 : parkings des maisons..., terrasses » | VU | oui, 36 / 0 |

## Bilan de l'agent 2

48 contrôles éprouvés (toute la section, sauf test-backup.mts) : 47 VU, 1 NON VU, 0 IMPOSSIBLE. Parmi les 47, trois n'ont vu que le second défaut.

Réparations à faire dans les contrôles :

1. test-engine.mjs (NON VU deux fois) : compter les « FAIL » et sortir en erreur (code 1) dès le premier ; dans les cas 12 à 14, exiger exactement `COUNTRY_NOT_COVERED` ; remplacer le chemin absolu par un chemin relatif.
2. test-barriere-ia.mts : il parcourt la liste même qu'il vérifie (CHAMPS_FORMULAIRES). Écrire dans le contrôle la liste attendue des champs personnels par table et exiger que chacun soit chiffré.
3. test-chantier2a-versia.mts : chercher le téléphone fictif réel du texte, « 621 000 011 », au lieu de « 621 000 013 » (:51, :170, :210).
4. test-elena.mts : ajouter les vérifications directes `validRecognizedId({ id: "E098" }, FILE_ENTRIES) === null` et la même pour « E999 ».

Autres faiblesses vues en passant :

- test-chantier2b-contacts.mts : la vérification « garde en tete » cherche seulement l'appel requireAdmin(), pas le refus qui doit suivre ; sept actions ne sont pas couvertes par les appels réels (saluerPrenomAction, clientMapaAction, connuPersoAction, anonymiserAction, apercuContactAction, enregistrerVueAction, supprimerVueAction).
- test-corrections-controle.mts, « defaut 3 » : l'appel est bloqué avant l'envoi, donc le retour du nom n'est jamais vérifié (bloc `if (envoyes.length)` jamais exécuté).

Écart à la consigne : les 17 derniers contrôles ont été écrits et commités en une fois, au lieu de cinq au plus.
