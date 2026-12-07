# Journal du projet

## 07/12/2026 : étape 1B, indexation, liens, pages villes, corrections de l'admin (branche etape1b-20261207)

Décisions de ce chantier :
- Demandes d'indexation : le clic sur « Demander à Google » enregistre la demande. Le contrôle de la nuit dit si Google est repassé et si la page est indexée. Retour dans la liste après 14 jours sans passage. 10 demandes par jour au plus.
- Liste filtrée dont Google garde la liste principale : normal, rien à faire.
- Au moins 3 liens internes vers chaque page que Google peut indexer, dans sa langue.
- Pages villes : unicité mesurée par groupes de 5 mots. Aucun texte généré. Seul Julien écrit « Notre expérience ici » et ajoute des photos, dans l'admin « Pages villes ». Les ventes historiques (actes confidentiels) ne sont jamais publiées : seulement les biens publics vendus ou loués.
- Connexions : une session n'est notée qu'une fois. Panne des e-mails : un succès isolé n'éteint plus le bandeau, et chaque envoi dit d'où il part.
- Textes de l'agence et de « Qui sommes-nous » : faits vérifiés seulement, rien sur le parcours d'une autre personne.
- Test d'attaque de l'extérieur prêt, lancé par Julien seulement. Il est exclu de la série de tests automatiques.
- Contrôle de la nuit : résultats gardés 90 jours, dernier contrôle complet toujours gardé.
- Fichier SQL unique 46_etape1b.sql, à exécuter par Julien avant la mise en ligne.
- Rien de déployé, rien de poussé, aucun SQL exécuté. Bilan complet : docs/bilan-etape1b.md.

## 07/12/2026 : étape 1, sécurité (branche etape1-securite-20261207)

Décisions de ce chantier :
- Chaque page, route et action de l'admin vérifie elle-même le compte et le deuxième facteur, sur le serveur. Un test échoue si une nouvelle porte l'oublie. Inventaire complet dans docs/securite/inventaire-2026-12.md.
- Connexions : page Connexions, alerte « nouvel appareil », blocage de 30 minutes après 5 échecs. Inactivité ramenée de 4 heures à 30 minutes. Session en cookies que le code de la page ne peut pas lire.
- Journal de sécurité : qui, quoi, quand, sur quel élément, jamais le contenu. Ni modifiable ni effaçable depuis l'admin ou par la clé du serveur. Alerte au-delà de 50 fiches en une heure. Fondation du futur CRM.
- Visiteurs : empreintes avec sel secret seulement. Sans TRACKING_IP_SALT, le suivi s'arrête et l'admin le signale. Changement d'empreinte le jour de la mise en ligne : un visiteur peut être compté deux fois ce jour-là.
- Questions d'Eléna gardées 90 jours au lieu de 6 mois.
- Limites de débit communes dans Supabase. Contact révélé seulement après Turnstile.
- Leads : chiffrement du téléphone et du message prêt, inactif sans FIELD_ENCRYPTION_KEY. Ordre de mise en route dans le bilan.
- Politique de contenu stricte en observation une semaine, puis CSP_STRICT=1.
- La sauvegarde manuelle partait en clair sur R2 : elle est maintenant chiffrée, les anciens fichiers .sql.gz sont à supprimer par Julien.
- Sentry retiré du code ; le paquet reste à retirer.
- Politique de confidentialité : sous-traitants réécrits en trois langues, textes à valider. Registre des traitements en brouillon.
- Vercel : 2 tâches de nuit au lieu de 4, contrôle du site une fois par semaine, articles en cache, proxy sur moins d'adresses, compression au niveau 6.
- Fichier SQL unique 45_securite.sql, à exécuter par Julien avant la mise en ligne, puis une ligne après.
- Rien de déployé, rien de poussé, aucun SQL exécuté. Bilan complet : docs/bilan-etape1.md.

## 06/12/2026 : étape 0 (branche etape0-20261206)

Décisions de ce chantier :
- E-mails : une panne se lit dans l'admin (bandeau rouge, compteur des demandes reçues pendant la panne), plus jamais seulement par e-mail. Bouton manuel « Envoyer un e-mail de test ». Cause de la panne du 25/11 : mot de passe de la boîte d'envoi refusé par IONOS (EAUTH), à mettre à jour dans IONOS puis dans Vercel.
- Claude remplace Mistral partout : Eléna, import et recherche sur claude-haiku-5-5, traduction sur claude-sonnet-5-5. Eléna ne répond qu'à partir du contenu validé ; le code refuse tout nombre absent des sources. Données personnelles masquées avant l'envoi. Limites : 500 caractères, 20 messages, 40 par jour et par visiteur, 3 dollars par jour.
- Compteur Claude par usage sur l'accueil de l'admin ; alerte (bandeau et e-mail) si le jour dépasse 3 fois la moyenne des 7 jours, avec un seuil minimal de 0,50 dollar à valider.
- Vercel : simulateur de capacité d'emprunt en cache 30 jours ; une fonction de moins par fiche vue. Les autres réductions attendent un déploiement de test.
- Sécurité : sauvegardes prêtes pour un bucket R2 en juridiction européenne (R2_BACKUP_JURISDICTION) ; module de chiffrement AES-256-GCM prêt, appliqué à rien ; console du serveur sans donnée client.
- Formulaire d'annonce trié en six parties. Statut Brouillon ou Publié, « Vendu » devient un bandeau ; classe d'isolation affichée ; une seule surface principale ; Exclusivité retirée de la liste ; anciennes colonnes gardées en base.
- SEO : métadonnées toujours dans <head> (une seule canonique). H1 de Qui sommes-nous. Textes longs sourcés pour l'agence et Luxembourg-Ville, à relire. Page auteur de Julien Brebion, avec LinkedIn et Instagram (l'interdiction d'Instagram d'octobre est levée). 12 titres corrigés.
- E-mails externes : lien personnel de préférences et de désinscription. Tous les e-mails sur fond crème.
- Fichier SQL unique 44_etape0.sql, à exécuter par Julien.
- Rien de déployé, rien de poussé, aucun SQL exécuté. Bilan complet : docs/bilan-etape0.md.
