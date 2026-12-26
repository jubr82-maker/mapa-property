# Contrôle neutre de la nuit du 25 décembre 2026

Rapport d'un agent qui n'a pas écrit le code, un seul passage, sur la branche
`nuit-2026-12-25-vendeurs` (HEAD 4fecbc1 comparé à 8d34d3a). Le texte des
défauts est repris tel quel, sans adoucir. La gravité suit l'ordre du
contrôleur, qui les a classés du plus grave au moins grave.

Limites qu'il a déclarées : lecture du code et six tests isolés (tous
réussis). Rien n'a été vu en ligne, en base ni sur un vrai téléphone. Un essai
isolé du nettoyage IA avec des noms fictifs a été refusé par la barrière du
projet ; il ne l'a pas contourné. Les défauts 3 et 15 reposent donc sur la
lecture du code.

Colonne « État » : verdict de la vérification ciblée du 26 décembre (agent
neutre, un seul passage, commit b00c36d), preuves dans le bilan.

| N° | Gravité | Fichier et ligne | Défaut et conséquence concrète (texte du contrôleur) | État |
|---|---|---|---|---|
| 1 | Sérieux | lib/vendeur/gestion.ts:55-66 ; app/admin/properties/[id]/espace-vendeur/Formulaires.tsx:33-40 | Le lien d'un vendeur peut partir à une autre personne. La référence du contact est tapée à la main. Aucun contrôle ne la relie au bien et le nom n'est pas montré avant création ou envoi. Scénario : C-2026-0012 tapé au lieu de C-2026-0021 ; un tiers reçoit l'accès au suivi du bien (visites, demandes, avis). | Partiel (sérieux) : nom montré, confirmation, rôle Vendeur ou Bailleur, revérification à l'envoi ; mais aucun lien contact-bien, et le lien suit le TYPE de mandat, pas un mandat précis |
| 2 | Sérieux | lib/crm/vendeurs.ts:136 ; messages/fr.json vendeur_relances.projet_corps et parti_corps ; lib/email/layout.ts:216-259 | Relances vendeurs mal formées. Le corps contient « Bonjour, » et « Bien cordialement, MAPA Property », et emailClient ajoute les siens. Scénario : Julien valide une relance ; le vendeur reçoit deux « Bonjour » et deux formules de fin. À corriger dans les trois langues. | Corrigé |
| 3 | Sérieux | lib/ia/nettoyage.ts:129-134,160-161,185-204 | Des noms de personnes peuvent partir vers l'IA. Un nom hors de la liste des noms fréquents et sans civilité n'est ni masqué ni bloqué. Scénario : une annonce contenant « Appelez Tanguy Kohnen » ou « propriétaire Krecke » est traduite et le nom part. C'est reconnu dans donnees-envoyees-aux-ia.md:50, mais contraire à « dans le doute, on bloque ». | Partiel (sérieux) : un nom en minuscules (« appelez zorbax quintillon ») ou un nom qui est aussi une localité (« appelez Mersch ») part encore |
| 4 | Important | proxy.ts, bloc « logout » | La notification de sécurité n'ouvre pas la bonne page après inactivité : redirection vers /admin/login avec seulement reason=idle, sans from ; safeAdminRedirect renvoie alors à /admin. Scénario courant : l'alerte arrive des heures après la dernière visite ; Julien appuie, se connecte et tombe sur l'accueil. | Corrigé |
| 5 | Important | lib/security/alertes-suivi.ts:61-63,136 ; Notifications.tsx:97 | L'alerte d'essai annonce une réussite sans rien envoyer. Scénario : essai avant d'activer le téléphone, activation, second essai ; l'ancienne alerte est encore ouverte, donc rien ne sonne, et l'écran dit « Elle se répète ». Même message sans clés VAPID ou sans appareil. Même cause pour une vraie anomalie : si le même type est déjà ouvert, pas d'envoi immédiat, et aucun rappel tant que le SQL 64 n'est pas exécuté. | Corrigé |
| 6 | Important | messages/*.json waitlist_page.intro et success_text ; lib/crm/avant-premiere.ts:23 ; app/admin/liste-attente/[id]/VersContact.tsx | Promesse « 24 h avant » non garantie. L'inscrit doit être converti en contact à la main, et sans avant-première lancée la publication est libre, sans avertissement. Scénario : Julien publie directement un bien qui correspond à cinq inscrits ; personne n'est prévenu avant. | Partiel : bandeau sur la fiche du bien seulement ; publication depuis la liste sans avertissement ; inscrits non convertis jamais prévenus |
| 7 | Important | app/admin/properties/actions.ts, restoreProperty (environ 790-805) | Les 24 h sont contournables par la restauration : is_published remis à vrai sans appeler refusAvantPremiere. Scénario : bien en avant-première archivé puis restauré ; en ligne tout de suite. | Corrigé |
| 8 | Important | lib/crm/avant-premiere.ts:29-32 | Les 24 h partent du lancement, pas du dernier e-mail. Scénario : la page est fermée au milieu des envois et reprise 20 h après ; les derniers destinataires n'ont que 4 h d'avance. | Corrigé |
| 9 | Important | lib/vendeur/espace.ts:62,70-73 | Faux zéro dans l'espace vendeur. Les erreurs de lecture des visites, d'Immotop et de l'étape sont ignorées, contrairement au commentaire ligne 48. Scénario : panne passagère ; le vendeur lit « Aucune visite faite » alors qu'il y en a eu six. | Corrigé |
| 10 | Moyen | estimate-questionnaire-logic.ts, adresseValide ; lib/crm/vendeurs-projet.ts:17 | L'adresse exacte n'est pas vraiment obligatoire. « Centre » passe alors que le message demande numéro et rue (« Belair » cité dans son tableau). Une adresse invalide est effacée côté serveur sans refus. | Partiel : règle « 3 lettres et un chiffre » ; « L-1234 Centre », « Belair 2 », « Terrain an Mamer » passent |
| 11 | Moyen | app/admin/offmarket/actions.ts:181-187 | Traduction off-market bloquée sans message. Julien modifie le texte français, le nettoyage bloque, les anciennes versions EN et DE restent en ligne et rien ne le dit. | Pas corrigé : dossier off-market réservé, décision de Julien |
| 12 | Moyen | lib/crm/avant-premiere.ts:56-60 ; recherche-acquereur.ts:49-51 | Fiche acquéreur incomplète. Le délai n'est pas repris et le village est élargi à sa commune, alors que l'aide dit « Crée la fiche avec sa recherche ». | Partiel : aide corrigée, fiche toujours sans délai ni village |
| 13 | Moyen | Atelier.tsx:57,107 | Texte réseau modifié après validation. Un texte changé mais non enregistré peut être partagé ou copié sans nouvelle validation, contrairement à texte_aide. | Corrigé |
| 14 | Moyen | lib/reseaux/publications.ts:101-107 | Notification de publication manquée. La tâche passe à 6 h UTC : une publication validée à 10 h pour le jour même n'est pas notifiée. notifiee_le est posé même si aucun appareil n'est atteint. | Corrigé |
| 15 | Moyen | lib/ia/nettoyage.ts:34-45 ; vocabulaire.ts:22 | Nettoyage trop large en allemand. « Zimmer » et « klein » sont traités comme des noms. Scénario : « 3 Zimmer » devient « 3 [mot] » pour Eléna et la recherche de secours ; la réponse perd le critère. | Partiel : « drei Zimmer », « großem Zimmer », « 4-Zimmer-Wohnung », « Klein aber hell » encore masqués |
| 16 | Faible | lib/crm/vendeurs.ts:70 | « Parti ailleurs » impossible pour une partie des vendeurs. Anciennes estimations et vendeurs créés dans le CRM n'apparaissent pas. | Pas corrigé : décision de Julien (statut sur la fiche contact, SQL) |
| 17 | Faible | lib/ia/passerelle.ts:101-103 | Garde de la passerelle partielle. Un texte brut glissé dans la consigne, ou un texte de visiteur, n'est pas détecté ; seules les annonces et les messages le sont. Aucun appel actuel fautif trouvé. | Partiel (sérieux) : texte de visiteur glissé avec téléphone ou e-mail, ou glissé dans la consigne, non détecté ; aucun appel actuel ne le fait |
| 18 | Mineur | lib/vendeur/espace.ts:70-71 ; supabase/manual/66_publications_reseaux.sql:38-39 ; lib/reseaux/catalogue.ts:65 | Mineurs : une visite prévue dont la date est passée disparaît sans être comptée ; retour arrière du SQL 66 hors transaction ; noms luxembourgeois des communes en dur. | Corrigé |

NON VÉRIFIÉ signalé par le contrôleur, à contrôler après mise en ligne :
lib/reseaux/image.tsx:10-16 lit polices et logos dans public/ au chargement.
Si Vercel n'embarque pas ces fichiers, les images de publication échoueront.
Le même procédé existe déjà dans lib/conformite/documents/pdf.ts:32.

Points du tableau du contrôleur classés « Partiel » : R8, 1.4, 1.5, 2.3, 2.8,
3.2, 3.4, 3.8, 4.6, 4.10, 5.2, 5.3, 6.1, 6.2. Aucun « Pas fait ».

## Vérification ciblée du 26 décembre (commit b00c36d)

Agent neutre, un seul passage, aucune commande refusée par la barrière.
Corrigés : 2, 4, 5, 7, 8, 9, 13, 14, 18. Partiels : 1, 3, 6, 10, 12, 15, 17.
Pas corrigés : 11, 16.

Nouveaux points relevés :
- Synchronisation Apimo (app/api/cron/apimo-sync/route.ts:165-175) : elle
  remet `is_published` sans passer par l'attente d'avant-première. NON
  VÉRIFIÉ en ligne (tâche active ou non).
- Changer le type de mandat (simple vers exclusif) coupe le lien du vendeur,
  qui lit « lien non valable » sans explication.
- Liens créés avant la colonne `mandat` : sans valeur (seulement si le SQL 67
  avait déjà été exécuté, ce qui n'est pas le cas).
- /api/estimate répond 400 sans adresse valable : un navigateur resté sur
  l'ancien formulaire voit une erreur générique.
- Tests faibles : défauts 4 et 6 vérifiés par lecture du code source ;
  défaut 1 sans essai avec deux vendeurs.

---

## Contrôle neutre de la série 2 (26 décembre)

Une seule relecture, limitée aux points A à D. L'agent a reçu les exigences et les fichiers, pas mes conclusions. Il devait chercher activement à faire sortir un nom vers l'IA et à envoyer un lien au mauvais vendeur. Il n'a modifié aucun fichier du projet. Ses 7 essais ont été déplacés vers le dossier temporaire de la session.

Prouvé par un essai, puis corrigé en une seule passe (un test « neutre » par point dans `scripts/test-serie2.mts`) :

- A-1 (sérieux) : paire de noms sans formule (« Claire Lang », « Pierre Weiss ») envoyée en clair. Cette fuite venait de la série 2 elle-même : la règle A4 ne masque plus les mots courants qui sont aussi des noms.
- A-2 (important) : formules non reconnues (abréviations en minuscules, en/de/lb, « je m appelle », particules, faute de frappe corrigée après le repérage).
- A-3 (important) : adresses de visiteur avec côte, route, Grand-Rue ou « Strasse » en deux mots ; arobase « chez ... point lu ».
- A-4 (moyen) : texte brut tronqué recollé par un futur appel.
- A-5 (moyen) : formules d'annonce en/de/fr manquantes.
- A-6 (faible) : « Keller » et « olivier » masqués ; masquage d'office non signalé.
- A-7 (faible) : un nom masqué changé gardait le même accord.
- B-1 (moyen) : l'e-mail montré n'était pas revérifié à l'envoi.
- B-2 (faible) : une demande pouvait être confirmée après la fin du mandat.
- B-4 (faible) : une demande exigeait encore le rôle « Vendeur » sur la fiche.
- D-1 (moyen) : adresses non exactes acceptées (« 12 an Mamer », « rue 12 Luxembourg », « Wee 1 Mersch »...).
- D-4 (faible) : un texte douteux affichait « traduction échouée » au lieu de « bloquée ».

Non corrigé :
- B-3 : suppression en cascade sans alerte (aucune suppression d'affaire dans le code).
- Couleurs `amber` du bandeau off-market, alignées sur le bandeau voisin.
- Point C supposé sur `lib/email/campagnes.ts:271`, non vérifié.

Jugé correct par l'agent :
- accord vérifié côté serveur ;
- aucun appel qui contourne la passerelle ;
- lien rattaché à l'affaire, sans choix par défaut, coupé au changement ou à la fin du mandat ;
- publication bloquée par toutes les voies, Apimo comprise ;
- délai et villages sur la fiche ;
- relances « Parti ailleurs » seulement avec accord et validation.

## Série 3 (26 décembre) : relecture des 28 contrôles en échec

Agent neutre, sans écriture dans le projet, sans serveur ni compilation. Verdicts :
- 1 à 11 : Corrigé (garde `requireAdmin()` en première instruction ; refus sans lecture, écriture ni envoi, test-serie3 1b).
- 12 : Test dépassé, au moins aussi strict. 13 : Corrigé, conséquence du 12.
- 14 : Test dépassé, avec réserve (12 mois choisis la nuit).
- 15, 16, 18 : Corrigé. 17 : Corrigé, avec réserve de sens (défaut A).
- 19 : Partiel, non mesuré (JavaScript traité, CSS non traité).
- 20 à 23, 28 : Test dépassé, aussi strict. 24, 25 : Test dépassé, plus strict.
- 26 : Non vérifié (build nécessaire). 27 : Corrigé statiquement, build non vérifié.

Défauts nouveaux :
- A. Moyen : la fiche incident disait « Le relais est le référent données ». CORRIGÉ dans la passe unique.
- B. Moyen : le CSS du n° 19 n'est pas traité. NOTÉ (question à Julien).
- C. Faible : la liste des noms masqués dépend de `PERSONNES_MAPA`. L'ensemble est identique (375 noms). NOTÉ.
- D. Faible : « Rien n'a été enregistré » peut être faux. CORRIGÉ dans la passe unique.
- E. Faible : 12 mois pour `securite_alertes`, durée choisie la nuit. NOTÉ (question).
- F. Faible : le bloc de l'établissement est aussi recopié dans les données de la page (1 867 octets). NOTÉ.
- G. Faible, ancien : test-correctifs-controle s'arrête avant sa partie modifiée. NOTÉ.
- H. Info : en mode beta, la vérification des sitemaps est sautée avec « NON VERIFIE ». NOTÉ.
- I. Ancien : TVA et RCS hors des mentions légales (`messages/*.json` s4_body, `app/[locale]/mentions-acquisition/page.tsx:102`). NOTÉ.
