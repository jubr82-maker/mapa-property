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

Colonne « État » : état après l'unique série de corrections. Elle est remplie
à la fin de cette série, avec la preuve.

| N° | Gravité | Fichier et ligne | Défaut et conséquence concrète (texte du contrôleur) | État |
|---|---|---|---|---|
| 1 | Sérieux | lib/vendeur/gestion.ts:55-66 ; app/admin/properties/[id]/espace-vendeur/Formulaires.tsx:33-40 | Le lien d'un vendeur peut partir à une autre personne. La référence du contact est tapée à la main. Aucun contrôle ne la relie au bien et le nom n'est pas montré avant création ou envoi. Scénario : C-2026-0012 tapé au lieu de C-2026-0021 ; un tiers reçoit l'accès au suivi du bien (visites, demandes, avis). | À corriger |
| 2 | Sérieux | lib/crm/vendeurs.ts:136 ; messages/fr.json vendeur_relances.projet_corps et parti_corps ; lib/email/layout.ts:216-259 | Relances vendeurs mal formées. Le corps contient « Bonjour, » et « Bien cordialement, MAPA Property », et emailClient ajoute les siens. Scénario : Julien valide une relance ; le vendeur reçoit deux « Bonjour » et deux formules de fin. À corriger dans les trois langues. | À corriger |
| 3 | Sérieux | lib/ia/nettoyage.ts:129-134,160-161,185-204 | Des noms de personnes peuvent partir vers l'IA. Un nom hors de la liste des noms fréquents et sans civilité n'est ni masqué ni bloqué. Scénario : une annonce contenant « Appelez Tanguy Kohnen » ou « propriétaire Krecke » est traduite et le nom part. C'est reconnu dans donnees-envoyees-aux-ia.md:50, mais contraire à « dans le doute, on bloque ». | À corriger |
| 4 | Important | proxy.ts, bloc « logout » | La notification de sécurité n'ouvre pas la bonne page après inactivité : redirection vers /admin/login avec seulement reason=idle, sans from ; safeAdminRedirect renvoie alors à /admin. Scénario courant : l'alerte arrive des heures après la dernière visite ; Julien appuie, se connecte et tombe sur l'accueil. | À corriger |
| 5 | Important | lib/security/alertes-suivi.ts:61-63,136 ; Notifications.tsx:97 | L'alerte d'essai annonce une réussite sans rien envoyer. Scénario : essai avant d'activer le téléphone, activation, second essai ; l'ancienne alerte est encore ouverte, donc rien ne sonne, et l'écran dit « Elle se répète ». Même message sans clés VAPID ou sans appareil. Même cause pour une vraie anomalie : si le même type est déjà ouvert, pas d'envoi immédiat, et aucun rappel tant que le SQL 64 n'est pas exécuté. | À corriger |
| 6 | Important | messages/*.json waitlist_page.intro et success_text ; lib/crm/avant-premiere.ts:23 ; app/admin/liste-attente/[id]/VersContact.tsx | Promesse « 24 h avant » non garantie. L'inscrit doit être converti en contact à la main, et sans avant-première lancée la publication est libre, sans avertissement. Scénario : Julien publie directement un bien qui correspond à cinq inscrits ; personne n'est prévenu avant. | À corriger |
| 7 | Important | app/admin/properties/actions.ts, restoreProperty (environ 790-805) | Les 24 h sont contournables par la restauration : is_published remis à vrai sans appeler refusAvantPremiere. Scénario : bien en avant-première archivé puis restauré ; en ligne tout de suite. | À corriger |
| 8 | Important | lib/crm/avant-premiere.ts:29-32 | Les 24 h partent du lancement, pas du dernier e-mail. Scénario : la page est fermée au milieu des envois et reprise 20 h après ; les derniers destinataires n'ont que 4 h d'avance. | À corriger |
| 9 | Important | lib/vendeur/espace.ts:62,70-73 | Faux zéro dans l'espace vendeur. Les erreurs de lecture des visites, d'Immotop et de l'étape sont ignorées, contrairement au commentaire ligne 48. Scénario : panne passagère ; le vendeur lit « Aucune visite faite » alors qu'il y en a eu six. | À corriger |
| 10 | Moyen | estimate-questionnaire-logic.ts, adresseValide ; lib/crm/vendeurs-projet.ts:17 | L'adresse exacte n'est pas vraiment obligatoire. « Centre » passe alors que le message demande numéro et rue (« Belair » cité dans son tableau). Une adresse invalide est effacée côté serveur sans refus. | À corriger |
| 11 | Moyen | app/admin/offmarket/actions.ts:181-187 | Traduction off-market bloquée sans message. Julien modifie le texte français, le nettoyage bloque, les anciennes versions EN et DE restent en ligne et rien ne le dit. | À corriger |
| 12 | Moyen | lib/crm/avant-premiere.ts:56-60 ; recherche-acquereur.ts:49-51 | Fiche acquéreur incomplète. Le délai n'est pas repris et le village est élargi à sa commune, alors que l'aide dit « Crée la fiche avec sa recherche ». | À corriger |
| 13 | Moyen | Atelier.tsx:57,107 | Texte réseau modifié après validation. Un texte changé mais non enregistré peut être partagé ou copié sans nouvelle validation, contrairement à texte_aide. | À corriger |
| 14 | Moyen | lib/reseaux/publications.ts:101-107 | Notification de publication manquée. La tâche passe à 6 h UTC : une publication validée à 10 h pour le jour même n'est pas notifiée. notifiee_le est posé même si aucun appareil n'est atteint. | À corriger |
| 15 | Moyen | lib/ia/nettoyage.ts:34-45 ; vocabulaire.ts:22 | Nettoyage trop large en allemand. « Zimmer » et « klein » sont traités comme des noms. Scénario : « 3 Zimmer » devient « 3 [mot] » pour Eléna et la recherche de secours ; la réponse perd le critère. | À corriger |
| 16 | Faible | lib/crm/vendeurs.ts:70 | « Parti ailleurs » impossible pour une partie des vendeurs. Anciennes estimations et vendeurs créés dans le CRM n'apparaissent pas. | À corriger |
| 17 | Faible | lib/ia/passerelle.ts:101-103 | Garde de la passerelle partielle. Un texte brut glissé dans la consigne, ou un texte de visiteur, n'est pas détecté ; seules les annonces et les messages le sont. Aucun appel actuel fautif trouvé. | À corriger |
| 18 | Mineur | lib/vendeur/espace.ts:70-71 ; supabase/manual/66_publications_reseaux.sql:38-39 ; lib/reseaux/catalogue.ts:65 | Mineurs : une visite prévue dont la date est passée disparaît sans être comptée ; retour arrière du SQL 66 hors transaction ; noms luxembourgeois des communes en dur. | À corriger |

NON VÉRIFIÉ signalé par le contrôleur, à contrôler après mise en ligne :
lib/reseaux/image.tsx:10-16 lit polices et logos dans public/ au chargement.
Si Vercel n'embarque pas ces fichiers, les images de publication échoueront.
Le même procédé existe déjà dans lib/conformite/documents/pdf.ts:32.

Points du tableau du contrôleur classés « Partiel » : R8, 1.4, 1.5, 2.3, 2.8,
3.2, 3.4, 3.8, 4.6, 4.10, 5.2, 5.3, 6.1, 6.2. Aucun « Pas fait ».
