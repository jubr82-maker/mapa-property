# Journal du projet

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
