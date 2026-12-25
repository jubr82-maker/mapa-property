# Projet de registre des traitements (article 30 du RGPD)

**PROJET, non publié, à valider par un avocat.** Rédigé à partir du code du site au 25/12/2026. Les bases légales et les durées sont des propositions.

**Responsable du traitement :** MAPA Synergy Sàrl (marque MAPA Property), représentée par son gérant.
**Adresse :** 26, rue du Commerce, L-3450 Dudelange.
**Référent données indiqué sur le site :** Frédéric Mannis.

« Prévu » : n'existera qu'une fois la branche de nuit mise en ligne.

| # | Traitement | Personnes | Données | Base légale proposée | Conservation proposée | Destinataires |
|---|---|---|---|---|---|---|
| 1 | Demandes de contact et de visite | Visiteurs | Identité, coordonnées, message | Mesures précontractuelles, consentement | 3 ans après le dernier contact | Supabase, Vercel, IONOS |
| 2 | Estimation en ligne | Propriétaires | Coordonnées, caractéristiques du bien ; adresse exacte, délai de vente, prix d'achat (prévu) | Mesures précontractuelles | 3 ans après le dernier contact | Supabase, Vercel, IONOS |
| 3 | Relance des vendeurs (prévu) | Propriétaires ayant donné leur accord | Coordonnées, délai de vente, statut | Consentement | Jusqu'au retrait, 3 ans au plus | Supabase, IONOS |
| 4 | Recherche d'acquéreurs et avant-première | Acquéreurs, locataires | Coordonnées, critères, budget, date d'accord | Consentement | Jusqu'au retrait, 3 ans au plus | Supabase, IONOS |
| 5 | Gestion des contacts et des affaires | Clients | Identité, coordonnées, historique | Exécution du contrat | 7 ans après la relation (durée affichée sur le site) | Supabase, notaires |
| 6 | Lutte contre le blanchiment (KYC) | Clients, bénéficiaires effectifs | Identité, pièces, origine des fonds | Obligation légale (loi du 12/11/2004) | À confirmer | Supabase, autorités |
| 7 | Espace vendeur (prévu) | Vendeurs sous mandat | Lien personnel haché, consultations | Exécution du mandat | Durée du lien, suite à confirmer | Supabase, Vercel |
| 8 | Avis de visite (prévu) | Personnes ayant visité un bien | Avis, sans identité côté vendeur | Intérêt légitime | À confirmer | Supabase |
| 9 | Assistante Eléna et recherche libre | Visiteurs | Texte nettoyé | Intérêt légitime ou consentement, à trancher | 90 jours chez nous | Anthropic (États-Unis) |
| 10 | Traduction et lecture d'annonces | Aucune visée, présence fortuite possible | Texte d'annonce avec repères | Intérêt légitime | Aucun contenu au journal | Anthropic (États-Unis) |
| 11 | Mesure d'audience | Visiteurs ayant accepté les statistiques | Empreinte, pages, étapes de l'estimation (prévu) | Consentement | 13 mois | Supabase, Google Analytics |
| 12 | Sécurité de l'admin | Équipe | Connexions, appareils, alertes ; abonnement aux notifications (prévu) | Intérêt légitime | 12 mois | Supabase, service de notification d'Apple ou de Google |
| 13 | Sauvegardes | Toutes | Copie chiffrée de la base | Obligation de sécurité (article 32) | 30 dernières sauvegardes | Cloudflare |

**Mesures de sécurité constatées dans le code (VÉRIFIÉ) :** double authentification obligatoire (`lib/admin/require-admin.ts`), chiffrement des champs personnels des formulaires (`lib/security/formulaires-crypto.ts`), sauvegardes chiffrées et limitées à 30 (`lib/backup/crypto.ts`, `lib/backup/rotation.ts:6`), contrôle de fuite quotidien (`lib/security/controle-fuite.ts`), point de passage unique vers les IA (`lib/ia/passerelle.ts`).
