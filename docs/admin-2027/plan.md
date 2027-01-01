# Nouvel admin MAPA Property 2027 : état des lieux et plan

1er janvier 2027. Établi en lecture seule, sans ouvrir aucune donnée réelle. Tout ce qui est construit ensuite s'appuie sur ce document : rien n'est posé sur une table qui n'existe pas.

## 1. Les pages de l'admin

Le tableau complet, page par page, avec l'adresse et le rôle de chacune, est tenu dans `docs/bo/plan-menu.md`. Un contrôle (`scripts/test-aide-bo.mts`) échoue si une page de `app/admin` y manque. Il compte 114 pages avant ce chantier, 115 après (l'aperçu 2027).

Pages qui ont une entrée dans le menu actuel, et qui doivent donc toutes rester accessibles :

| Page | Adresse | Ce qu'elle fait |
|---|---|---|
| Ma journée | `/admin` | tâches du jour à cocher, chiffres, alertes, dépenses |
| Rapport du jour | `/admin/rapport-du-jour` | résumé envoyé chaque jour |
| Biens | `/admin/properties` | liste et fiches des biens du site |
| Biens confidentiels | `/admin/offmarket` | biens off-market et demandes d'accès |
| Mandats | `/admin/mandats` | demandes de mandat et mandats |
| Vendeurs | `/admin/vendeurs` | suivi des vendeurs après l'estimation |
| Ventes réalisées | `/admin/ventes-realisees` | registre des ventes et commissions |
| Documents | `/admin/documents` | documents de l'agence |
| Demandes | `/admin/leads` | toutes les demandes reçues par le site |
| Estimations | `/admin/estimations` | demandes d'estimation et avis de valeur |
| Affaires | `/admin/affaires` | ventes et locations en cours, parties, documents |
| Contacts | `/admin/contacts` | fiches clients |
| Recherches | `/admin/recherches` | recherches d'acquéreurs publiées |
| Liste d'attente | `/admin/liste-attente` | inscriptions ; l'ouverture marque les lignes comme vues |
| E-mails clients | `/admin/emails` | envois et modèles |
| Réseaux sociaux | `/admin/reseaux` | publications, semaine, quiz |
| Journal | `/admin/blog` | articles |
| Pages villes | `/admin/pages-villes` | pages des communes |
| Contenu du site | `/admin/contenu` | textes et visuels |
| Avis clients | `/admin/reviews` | avis à relire |
| Questions fréquentes | `/admin/faq` | réponses publiées |
| Questions d'Eléna | `/admin/elena-questions` | questions restées sans réponse |
| Espace conformité | `/admin/conformite` | vue d'ensemble, registres |
| Dossiers KYC | `/admin/conformite/dossiers` | dossiers des parties |
| Protection des noms | `/admin/conformite/protection-des-noms` | chiffrement des noms |
| Alertes internes | `/admin/conformite/alertes` | réservée au responsable et au suppléant |
| Activité commerciale | `/admin/activite` | demandes, estimations, mandats en chiffres |
| Trafic | `/admin/trafic` | visites et référencement |
| Contrôle Google | `/admin/controle-google` | points à corriger |
| Santé du site | `/admin/sante` | tâches automatiques, e-mails, sauvegardes |
| Rémunération | `/admin/remuneration` | calcul de la rémunération |
| ARCOVA | `/admin/arcova` | inscriptions ; l'ouverture marque les lignes comme vues |
| Réglages des prix | `/admin/reglages-prix` | tarifs et pourcentages du site |
| Réseaux et leads | `/admin/reseaux-leads` | résultats des publications |
| Sécurité | `/admin/journal` | 30 derniers jours |
| Alertes de sécurité | `/admin/alertes-securite` | alertes à traiter |
| Journal de sécurité | `/admin/journal-securite` | accès et consultations |
| Connexions | `/admin/connexions` | appareils et sessions |
| Mot de passe et appareils | `/admin/securite` | compte |
| Paramètres | `/admin/settings` | réglages généraux |
| Mes couleurs | `/admin/couleurs` | couleurs de l'ancien admin |
| Premiers pas, Lexique | `/admin/premiers-pas`, `/admin/lexique` | aide |

## 2. Le menu actuel et son rangement

- `components/admin/admin-menu.ts` : la liste des pages, avec un identifiant stable et une icône.
- `components/admin/admin-rubriques.ts` : les dix rubriques affichées.
- `components/admin/menu/MenuPersonnalisation.tsx` : rangement par glisser, déjà existant (`@dnd-kit`, souris, doigt et clavier). Le nouveau menu reprend les mêmes outils et les mêmes annonces vocales.
- Table `admin_menu_preferences` (SQL 69) : l'ordre choisi. Son format est fermé (seuls les identifiants de l'ancien menu y entrent). Le nouveau menu garde donc son ordre à part, sur l'appareil, sans toucher à l'ancien.
- `lib/admin/pending-counts.ts` : les nombres « en attente ». Attention : une lecture impossible rend zéro. Un zéro ne veut donc jamais dire « tout est réglé ».

## 3. Les tables et colonnes utiles

Établi d'après `supabase/migrations` et `supabase/manual`.

| Sujet | Table et colonnes | Utilisable |
|---|---|---|
| Demandes | `leads` : type, source, property_ref, workflow_status, workflow_history, created_at ; nom, e-mail et téléphone chiffrés | oui |
| Estimations | `estimation_requests` : status, inputs (commune), contact chiffré, created_at | oui |
| Avis de valeur | `estimation_avis` : statut, recu_le, echeance, avis ; `estimation_envois` : genre, etat, le | oui : la date promise est `echeance` |
| Visites payantes | `estimation_visite_journal` : evenement | oui, pour savoir si le vendeur a répondu |
| Suivi des vendeurs | `vendeurs_suivi` : statut, statut_le | oui |
| Agenda | aucune table de rendez-vous | non : voir ci-dessous |
| Mandats | `mandats` : commission en texte libre | pas pour un calcul |
| Ventes en cours | `crm_affaires` : statut, date_compromis_prevue ; `crm_parties` ; actes datés lus par `lib/conformite/actes.ts` | oui, sans montant |
| Commissions | `mapa_historical_sales` : date_acte, commission_mode, commission_taux, commission_ht, tva_taux | oui, actes datés à venir seulement |
| Off-market | `offmarket_requests` : status, workflow_status, budget_max_eur, contact chiffré | oui |
| KYC et pièces | `kyc_dossiers` : decision, piece_expiration (chiffrée) ; `kyc_pieces` : type_piece, statut, bloquante | oui |
| E-mails préparés | brouillon de l'avis de valeur : `brouillonAvis` (`lib/estimation/avis-serveur.ts`) | oui, pour l'avis seulement |
| Tâches du jour | `admin_taches_cochees` : cle, jour (SQL 71) | oui, sert aussi au bouton « Plus tard » |
| Publications | catalogue de la semaine, avec une heure | oui |
| Prochaine action d'un contact | `crm_contacts.prochaine_action`, `prochaine_action_le` | oui |
| Tâches automatiques | journal des tâches (`loadCronRuns`) | oui |
| Réglages | `reglages_prix` : genre « divers », cle, valeur | oui, pour le délai de relance |

Ce qui n'existe pas et que le nouvel admin n'invente donc pas :

- **un agenda de rendez-vous** : « Ta journée » montre les échéances datées réelles, avec l'heure seulement si elle existe ;
- **un montant ou une commission sur une affaire en cours** : seules les ventes au registre, avec un acte à venir, ont une commission ;
- **une fourchette de prévision** : aucun historique ne permet de la calculer sérieusement, elle n'est pas affichée ;
- **un modèle d'e-mail** pour la relance d'un vendeur, la demande off-market, la pièce KYC ou la demande en attente : la carte le dit et propose l'appel.

## 4. Les gardes d'accès et l'aide

- `proxy.ts` couvre tout `/admin`.
- Mise en page `app/admin/layout.tsx` : compte de la liste, double authentification (aal2), sinon rien de la coque n'est envoyé.
- `lib/admin/require-admin.ts` : `requireAdminPage()` pour une page, `requireAdmin()` pour une action. Chaque page et chaque action la rappelle elle-même.
- `lib/conformite/acces.ts` : les alertes internes ne sont montrées qu'au responsable et au suppléant.
- `lib/security/journal.ts` : chaque lecture de liste est notée, sans nom.
- Aide : `lib/admin/aide/` (une fiche par page, lexique, statuts, raisons des boutons fermés), affichée par `components/admin/aide/AidePage.tsx`.

## 5. Ce qui est construit

1. **Thèmes** : `lib/admin2027/themes.ts` et `app/admin/admin-2027.css`, seul endroit où les couleurs sont écrites.
2. **Coque** : barre latérale, barre du téléphone, recherche. Montée à la place de l'ancienne seulement si le cookie de l'appareil le demande. Sans cookie, l'ancien admin s'affiche comme avant.
3. **Briefing** : `/admin` quand le nouvel admin est actif. L'ancien tableau de bord reste entier à l'adresse `/admin?vue=journee`.
4. **Activation** : bandeau sur l'ancien tableau de bord, retour dans Réglages.
5. **Aperçu** : `/admin/apercu-2027`, données inventées seulement.

Anciennes pages dans la nouvelle coque : elles gardent leur contenu et leur fonctionnement, posées sur une grande feuille claire. Leurs couleurs d'origine sont faites pour un fond clair : la feuille garantit qu'aucun texte clair ne tombe sur un fond clair, ni sombre sur sombre.
