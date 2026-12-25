# Projet de complément au registre des traitements (article 30 du RGPD)

**PROJET, non publié, à valider par un avocat.** Un registre en brouillon existe déjà : `docs/securite/registre-traitements.md` (07/12/2026). Il reste la base, avec ses durées. Ce complément liste seulement ce que la branche de nuit ajoute ou change, et ce qui manque au brouillon. Rien n'est actif tant que la branche n'est pas en ligne.

**Responsable du traitement :** MAPA Synergy Sàrl (marque MAPA Property), représentée par son gérant.

## Traitements modifiés

| Partie du registre | Changement | Base légale proposée | Conservation proposée |
|---|---|---|---|
| 2. Estimations | S'ajoutent l'adresse exacte du bien, le délai de vente, le prix et l'année d'achat (facultatifs) | Mesures avant contrat | Inchangée : 3 ans après le dernier contact |
| 4. Liste d'attente | S'ajoutent des critères précis (type, communes, budget, chambres, délai) et la date de l'accord | Consentement | Inchangée : jusqu'à la désinscription, 3 ans au plus |
| 5. Eléna | Seuls les mots connus du site partent vers Anthropic ; dans le doute, rien ne part | À trancher (voir les points pour l'avocat) | Inchangée : 90 jours chez nous |
| 6. Statistiques | S'ajoutent les étapes de l'estimation, sans réponse ni coordonnée | Consentement | Inchangée : 13 mois |
| 8. Sécurité | S'ajoutent les alertes (type, qui a vu, note) et les appareils inscrits aux notifications | Intérêt légitime, obligation de sécurité | Alertes : 12 mois. Appareil : jusqu'à son retrait |

## Traitements nouveaux

| Traitement | Personnes | Données | Base légale proposée | Conservation proposée | Destinataires |
|---|---|---|---|---|---|
| Relance des vendeurs | Propriétaires ayant donné leur accord | Coordonnées, délai de vente, statut « Parti ailleurs » | Consentement | Jusqu'au retrait, 3 ans au plus | Supabase, IONOS |
| Espace vendeur | Vendeurs sous mandat | Lien personnel (empreinte seulement), date de dernière ouverture, demandes d'action, prochaine étape | Exécution du mandat | Lien : 6 mois. Lignes gardées ensuite : durée à fixer | Supabase, Vercel, IONOS (e-mails) |
| Visites et avis | Personnes ayant visité un bien | Date, statut, avis relu ; aucune colonne ne reçoit l'identité du visiteur | Intérêt légitime | À confirmer | Supabase |
| Notifications du téléphone | Équipe | Adresse technique de l'appareil ; texte fixe, sans donnée de client | Intérêt légitime | Jusqu'au retrait de l'appareil | Apple, Google, Mozilla ou Microsoft selon l'appareil |

## Absents du brouillon, à ajouter

- **Contacts et affaires du CRM** et **dossiers KYC** : le brouillon ne leur consacre pas de partie. Durée retenue pour le KYC : 5 ans après la fin de la relation, alors que la page en ligne annonce 7 ans.
- **Traduction et lecture d'annonces par IA** : aucune personne visée, présence fortuite possible, texte envoyé avec repères.
