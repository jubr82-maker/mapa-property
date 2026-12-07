# Registre des traitements, brouillon (07/12/2026)

Document demandé par l'article 30 du RGPD. **C'est un brouillon** : il décrit ce que le code fait. Ce qui est marqué « À VÉRIFIER PAR JULIEN » ne peut pas être prouvé dans le dépôt. À relire avec un juriste avant de le montrer à un contrôle.

## Responsable

- Société : MAPA Synergy Sàrl, nom commercial MAPA Property. Coordonnées et numéros : page Mentions légales du site.
- Référent données : Frédéric Mannis (politique de confidentialité, partie 1).
- Autorité de contrôle : CNPD, Luxembourg.

## Durées retenues

| Données | Durée |
|---|---|
| Prospects et clients | 3 ans après le dernier contact **venant de la personne** |
| Dossiers de lutte contre le blanchiment (identité, origine des fonds) | 5 ans après la fin de la relation |
| Pièces comptables | 10 ans |

Attention, deux écarts avec la situation d'aujourd'hui :

1. **Aucune suppression automatique n'existe pour les prospects et clients.** Le code ne purge que les journaux et les statistiques. Tant que le futur CRM ne le fait pas, une personne doit revoir les fiches une fois par an et supprimer celles de plus de 3 ans.
2. La politique de confidentialité en ligne annonce 7 ans pour les dossiers d'identité et la comptabilité. Texte corrigé proposé dans `docs/textes-a-valider-etape1.md`, partie B.

## Sous-traitants communs

| Nom | Rôle | Lieu connu | À VÉRIFIER PAR JULIEN |
|---|---|---|---|
| Supabase | base de données, connexion à l'admin, photos et documents | Stockholm | contrat de traitement, société signataire |
| Vercel | hébergement du site et de ses fonctions ; mesure d'audience après accord | fonctions à Stockholm ; société américaine | contrat, certification américaine |
| Cloudflare | anti-robots, vidéos, sauvegardes chiffrées | société américaine ; bucket des sauvegardes sans verrou européen à ce jour | contrat, base du transfert |
| IONOS | e-mails | non connu dans le dépôt | contrat, pays des boîtes |
| Anthropic | Eléna, recherche en texte libre, lecture et traduction d'annonces | société américaine | contrat, clauses contractuelles, durée de garde |
| Google | Analytics, après accord du visiteur ; Search Console (aucune donnée de visiteur identifié) | non connu dans le dépôt | contrat, base du transfert |

## 1. Leads et contacts

- **But** : répondre aux demandes, suivre les mandats.
- **Base légale** : mesures avant contrat à la demande de la personne, ou consentement.
- **Personnes** : visiteurs qui écrivent, prospects, clients.
- **Données** : nom, e-mail, téléphone, message, langue, bien ou page concernés, notes internes, statut, date de relance. Table `leads`, puis `mandats` si le contact devient client.
- **Durée** : 3 ans après le dernier contact venant de la personne. Pièces de mandat et comptables : 10 ans. Suppression à la main.
- **Destinataires** : équipe MAPA Property ; notaires et avocats si la transaction le demande.
- **Sous-traitants** : Supabase, Vercel, Cloudflare (anti-robots), IONOS (notification et accusé de réception).
- **Sécurité** : double authentification, journal des consultations et des exports. Téléphone et message peuvent être chiffrés dans la table `leads` (`FIELD_ENCRYPTION_KEY`, pas encore actif). Les copies dans `mandats` restent en clair.

## 2. Estimations

- **But** : donner une estimation, puis un avis de valeur si la personne le demande.
- **Base légale** : mesures avant contrat.
- **Données** : coordonnées, adresse et caractéristiques du bien, prix calculé, notes. Table `estimation_requests`.
- **Durée** : 3 ans après le dernier contact. Suppression à la main.
- **Destinataires** : équipe MAPA Property.
- **Sous-traitants** : Supabase, Vercel, Cloudflare, IONOS.

## 3. Off-market

- **But** : donner accès à des biens confidentiels après accord de confidentialité.
- **Base légale** : mesures avant contrat.
- **Données** : coordonnées, projet et budget déclarés, accord de confidentialité accepté et sa date. Tables `offmarket_requests`, `nda_requests`. Depuis l'étape 1, l'adresse IP n'est plus enregistrée avec l'accord ; les anciennes lignes la contiennent encore.
- **Durée** : 3 ans après le dernier contact. Si une vente suit avec vérification d'identité : 5 ans après la fin de la relation pour ce dossier.
- **Destinataires** : équipe MAPA Property ; propriétaire du bien si la personne est d'accord (À VÉRIFIER PAR JULIEN).
- **Sous-traitants** : Supabase, Vercel, Cloudflare, IONOS.

## 4. Liste d'attente

- **But** : prévenir les inscrits avant la publication d'un bien (liste générale et liste ARCOVA).
- **Base légale** : consentement.
- **Données** : coordonnées, critères de recherche, langue, préférences e-mail. Tables `leads` (liste d'attente), `arcova_waitlist`, `email_preferences`.
- **Durée** : jusqu'à la désinscription, et 3 ans au plus après le dernier contact. Le lien de préférences est en bas des accusés de réception.
- **Destinataires** : équipe MAPA Property.
- **Sous-traitants** : Supabase, Vercel, Cloudflare, IONOS.

## 5. Eléna, assistante du site

- **But** : répondre aux questions des visiteurs et transmettre leur demande.
- **Base légale** : intérêt légitime pour répondre ; mesures avant contrat si la personne laisse ses coordonnées.
- **Données** : question **masquée**, réponse d'Eléna, langue, page, empreinte du visiteur. Tables `chatbot_logs`, `elena_unanswered`. Coordonnées laissées volontairement : table `leads`, voir traitement 1.
- **Durée** : 90 jours pour `chatbot_logs`, dès que `45_securite.sql` est exécuté (6 mois avant). `elena_unanswered` : aucune suppression automatique, questions déjà masquées.
- **Destinataires** : équipe MAPA Property.
- **Sous-traitants** : Supabase, Vercel, Cloudflare (anti-robots), Anthropic (transfert aux États-Unis, texte masqué).
- **Limite** : le masquage reconnaît les formes courantes. Un nom donné sans formule de présentation peut passer.

## 6. Statistiques de visite

- **But** : savoir quelles pages et quels biens sont vus.
- **Base légale** : consentement (bannière).
- **Données** : page, bien, date, type d'appareil, empreinte avec sel secret. Aucune adresse IP en clair. Tables `tracking_events`, `property_views`. Google Analytics, Vercel Analytics et la mesure Cloudflare suivent la même bannière.
- **Durée** : 13 mois, suppression automatique chaque nuit. Durée chez Google : À VÉRIFIER PAR JULIEN.
- **Destinataires** : équipe MAPA Property.
- **Sous-traitants** : Supabase, Vercel, Google, Cloudflare.
- **À noter** : les cartes des fiches de biens viennent des serveurs d'OpenStreetMap, qui reçoivent l'adresse IP du visiteur. La politique ne le dit pas encore (texte proposé).

## 7. Sauvegardes

- **But** : retrouver les données après une panne ou un piratage.
- **Base légale** : obligation de sécurité (article 32 du RGPD), intérêt légitime.
- **Données** : copie de toutes les tables, donc de tous les traitements de ce registre.
- **Durée** : 30 sauvegardes, une par nuit. Une fiche supprimée disparaît donc des sauvegardes environ 30 jours plus tard. Les sauvegardes manuelles sont gardées 30 jours.
- **Destinataires** : personne en temps normal.
- **Sous-traitants** : Cloudflare R2, Vercel (exécution).
- **Sécurité** : chiffrement AES-256-GCM avant l'envoi. D'anciennes sauvegardes manuelles non chiffrées peuvent exister : à supprimer (`docs/sauvegarde.md`).

## 8. Journal de sécurité et connexions

- **But** : repérer un piratage ou un vol de données, prouver qui a consulté quoi.
- **Base légale** : intérêt légitime, obligation de sécurité.
- **Personnes** : membres de l'équipe qui utilisent l'admin.
- **Données** : compte, action, élément, date ; pour les connexions : navigateur, système, pays approximatif, empreintes avec sel. Jamais le contenu des fiches, jamais d'adresse IP en clair. Tables `security_journal`, `admin_connections`. Anciens journaux : `admin_auth_log` (12 mois) et `bo_audit_log`, dont les anciennes lignes peuvent contenir des adresses IP.
- **Durée** : connexions 12 mois, suppression automatique. Journal de sécurité : 3 ans au moins, aucune suppression possible depuis l'admin. `bo_audit_log` : aucune durée fixée (À VÉRIFIER PAR JULIEN).
- **Destinataires** : administrateurs ; autorités sur demande légale.
- **Sous-traitants** : Supabase, Vercel, IONOS (alerte par e-mail).
- **À faire** : informer l'équipe de l'existence de ce journal.

## Demandes des personnes (accès, rectification, effacement)

1. Vérifier l'identité de la personne.
2. Chercher son e-mail dans Leads, Liste d'attente, ARCOVA, Estimations, Off-market et Mandats.
3. Exporter la fiche (accès) ou la supprimer (effacement), sauf ce que la loi oblige à garder.
4. Répondre sous 30 jours et noter la date de la demande et de la réponse, sans recopier les données.
