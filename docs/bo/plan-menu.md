# Plan du menu du back-office

28 décembre 2026. 117 pages, 10 rubriques (trois pages ajoutées en janvier 2027). Aucune adresse existante n'a changé.

Le contrôle `scripts/test-aide-bo.mts` vérifie que chaque page de `app/admin` est dans ce tableau, dans la même rubrique que dans le code (`lib/admin/aide/pages/`).

- « Fiche » : la page s'ouvre depuis une autre page, par une liste ou un bouton.
- « Redirection » : l'ancienne adresse marche toujours et mène à la bonne page.
- « Compte » : page de connexion, hors du menu.

## 1. Aujourd'hui

| Page | Adresse | Rubrique | Note |
|---|---|---|---|
| Ma journée (tableau de bord, tâches, alertes du jour) | `/admin` | Aujourd'hui | |
| Agenda | `/admin/agenda` | Aujourd'hui | Fiche, dans le menu du nouvel admin (janvier 2027) |
| Rapport du jour | `/admin/rapport-du-jour` | Aujourd'hui | |
| Aperçu du nouveau tableau de bord | `/admin/apercu-2027` | Aujourd'hui | Fiche, données inventées (janvier 2027) |
| Accueil d'une rubrique | `/admin/rubrique/[nom]` | Aujourd'hui | Nouvelle page |
| Premiers pas | `/admin/premiers-pas` | Aujourd'hui | Nouvelle page, lien fixe en bas du menu |
| Lexique | `/admin/lexique` | Aujourd'hui | Nouvelle page, lien fixe en bas du menu |

## 2. Biens

| Page | Adresse | Rubrique | Note |
|---|---|---|---|
| Biens | `/admin/properties` | Biens | |
| Nouveau bien | `/admin/properties/new` | Biens | Fiche |
| Fiche d'un bien | `/admin/properties/[id]` | Biens | Fiche |
| Suivi d'un bien | `/admin/properties/[id]/suivi` | Biens | Fiche (janvier 2027) |
| Espace vendeur | `/admin/properties/[id]/espace-vendeur` | Biens | Fiche |
| Ordre d'affichage | `/admin/properties/ordre` | Biens | |
| Biens confidentiels (off-market) | `/admin/offmarket` | Biens | |
| Nouveau bien off-market | `/admin/offmarket/new` | Biens | Fiche |
| Modifier un bien off-market | `/admin/offmarket/[id]/edit` | Biens | Fiche |
| Demandes sur un bien | `/admin/offmarket/[id]/requests` | Biens | Fiche |
| Demandes d'accès | `/admin/offmarket/requests` | Biens | |
| Une demande d'accès | `/admin/offmarket/requests/[id]` | Biens | Fiche |
| Ventes réalisées | `/admin/ventes-realisees` | Biens | |
| Modifier une vente | `/admin/ventes-realisees/[id]/edit` | Biens | Fiche |
| Documents | `/admin/documents` | Biens | Absente de la liste de départ, rangée au plus proche |

## 3. Clients

| Page | Adresse | Rubrique | Note |
|---|---|---|---|
| Contacts | `/admin/contacts` | Clients | |
| Fiche contact | `/admin/contacts/[ref]` | Clients | Fiche |
| Modifier le contact | `/admin/contacts/[ref]/modifier` | Clients | Fiche |
| Nouveau contact | `/admin/contacts/nouveau` | Clients | Fiche |
| Doublons possibles | `/admin/contacts/doublons` | Clients | Fiche |
| Importer des contacts | `/admin/contacts/importer` | Clients | Fiche |
| Reprendre les demandes dans les contacts | `/admin/contacts/reprise` | Clients | Fiche |
| Demandes (leads) | `/admin/leads` | Clients | |
| Une demande | `/admin/leads/[id]` | Clients | Fiche |
| Vendeurs | `/admin/vendeurs` | Clients | |
| Recherches | `/admin/recherches` | Clients | |
| Une recherche | `/admin/recherches/[id]` | Clients | Fiche |
| Nouvelle recherche | `/admin/recherches/new` | Clients | Fiche |
| Liste d'attente | `/admin/liste-attente` | Clients | |
| Une inscription à la liste d'attente | `/admin/liste-attente/[id]` | Clients | Fiche |
| Liste d'attente ARCOVA | `/admin/arcova` | Clients | |
| Une inscription ARCOVA | `/admin/arcova/[id]` | Clients | Fiche |

## 4. Estimations et mandats

| Page | Adresse | Rubrique | Note |
|---|---|---|---|
| Demandes d'estimation | `/admin/estimations` | Estimations et mandats | |
| Une demande d'estimation | `/admin/estimations/[id]` | Estimations et mandats | Fiche |
| Nouvelle estimation manuelle | `/admin/estimations/new` | Estimations et mandats | Fiche |
| Parcours de l'estimateur | `/admin/estimations/parcours` | Estimations et mandats | |
| Prix annoncés de l'Observatoire | `/admin/estimations/prix-annonces` | Estimations et mandats | |
| Mandats | `/admin/mandats` | Estimations et mandats | |
| Fiche d'un mandat | `/admin/mandats/[id]` | Estimations et mandats | Fiche |
| Rendez-vous vendeur | `/admin/rendez-vous-vendeur` | Estimations et mandats | |

## 5. Affaires

| Page | Adresse | Rubrique | Note |
|---|---|---|---|
| Affaires | `/admin/affaires` | Affaires | |
| Fiche d'une affaire | `/admin/affaires/[ref]` | Affaires | Fiche |
| Envoi des documents | `/admin/affaires/[ref]/envoi` | Affaires | Fiche |
| Ajouter une partie ou un mandataire | `/admin/affaires/[ref]/partie` | Affaires | Fiche |
| Nouvelle affaire | `/admin/affaires/nouvelle` | Affaires | Fiche |
| Rémunération | `/admin/remuneration` | Affaires | |
| Réglages de la rémunération | `/admin/remuneration/reglages` | Affaires | Fiche |

## 6. Réseaux sociaux

| Page | Adresse | Rubrique | Note |
|---|---|---|---|
| Réseaux sociaux | `/admin/reseaux` | Réseaux sociaux | |
| Une publication | `/admin/reseaux/[cle]` | Réseaux sociaux | Fiche |
| Calendrier de la semaine | `/admin/reseaux/semaine` | Réseaux sociaux | |
| Quiz | `/admin/reseaux/quiz` | Réseaux sociaux | |
| Un quiz | `/admin/reseaux/quiz/[id]` | Réseaux sociaux | Fiche |
| Réseaux et leads (résultats) | `/admin/reseaux-leads` | Réseaux sociaux | |

## 7. Site web

| Page | Adresse | Rubrique | Note |
|---|---|---|---|
| Contenu du site | `/admin/contenu` | Site web | |
| Articles du Journal | `/admin/blog` | Site web | |
| Nouvel article | `/admin/blog/new` | Site web | Fiche |
| Modifier un article | `/admin/blog/[id]/edit` | Site web | Fiche |
| Fin d'article standard | `/admin/blog/fin-standard` | Site web | Fiche |
| Pages villes | `/admin/pages-villes` | Site web | |
| Page d'une ville | `/admin/pages-villes/[slug]` | Site web | Fiche |
| Questions fréquentes | `/admin/faq` | Site web | |
| Nouvelle question | `/admin/faq/new` | Site web | Fiche |
| Modifier la question | `/admin/faq/[id]` | Site web | Fiche |
| Avis clients | `/admin/reviews` | Site web | |
| Nouvel avis | `/admin/reviews/new` | Site web | Fiche |
| Modifier un avis | `/admin/reviews/[id]/edit` | Site web | Fiche |
| Questions d'Eléna | `/admin/elena-questions` | Site web | |

## 8. E-mails

| Page | Adresse | Rubrique | Note |
|---|---|---|---|
| E-mails clients (envois et modèles) | `/admin/emails` | E-mails | |
| Nouvel envoi | `/admin/emails/envoi/nouveau` | E-mails | Fiche |
| Un envoi | `/admin/emails/envoi/[id]` | E-mails | Fiche |
| Un modèle d'e-mail | `/admin/emails/modeles/[id]/[langue]` | E-mails | Fiche |
| Signature des e-mails | `/admin/emails/signature` | E-mails | |

## 9. Conformité

| Page | Adresse | Rubrique | Note |
|---|---|---|---|
| Espace conformité | `/admin/conformite` | Conformité | |
| Dossiers KYC | `/admin/conformite/dossiers` | Conformité | |
| Dossier de conformité | `/admin/conformite/dossiers/[ref]` | Conformité | Fiche |
| Parcours en questions | `/admin/conformite/dossiers/[ref]/parcours` | Conformité | Fiche |
| Une question du parcours | `/admin/conformite/dossiers/[ref]/parcours/[question]` | Conformité | Fiche |
| Récapitulatif | `/admin/conformite/dossiers/[ref]/parcours/recap` | Conformité | Fiche |
| Ancienne adresse de la fiche KYC | `/admin/conformite/dossiers/[ref]/kyc` | Conformité | Redirection |
| Fiche KYC en 4 étapes | `/admin/contacts/[ref]/kyc` | Conformité | Fiche |
| Une étape de la fiche KYC | `/admin/contacts/[ref]/kyc/[etape]` | Conformité | Fiche |
| Un registre à tenir | `/admin/conformite/registres/[registre]` | Conformité | Fiche |
| Journal des accès | `/admin/conformite/journal` | Conformité | |
| Protection des noms | `/admin/conformite/protection-des-noms` | Conformité | |
| Réglages de la conformité | `/admin/conformite/reglages` | Conformité | |
| Registre des alertes internes | `/admin/conformite/alertes` | Conformité | Réservée au responsable, cachée aux autres |
| Nouvelle alerte interne | `/admin/conformite/alertes/nouvelle` | Conformité | Fiche |
| Alerte interne | `/admin/conformite/alertes/[ref]` | Conformité | Réservée au responsable, cachée aux autres |

## 10. Statistiques et réglages

| Page | Adresse | Rubrique | Note |
|---|---|---|---|
| Trafic et référencement | `/admin/trafic` | Statistiques et réglages | |
| Analytics | `/admin/analytics` | Statistiques et réglages | Redirection |
| Visiteurs | `/admin/visiteurs` | Statistiques et réglages | Redirection |
| Performance | `/admin/performance` | Statistiques et réglages | Redirection |
| Contrôle Google | `/admin/controle-google` | Statistiques et réglages | |
| Santé du site | `/admin/sante` | Statistiques et réglages | |
| Activité commerciale | `/admin/activite` | Statistiques et réglages | |
| Mot de passe et appareils | `/admin/securite` | Statistiques et réglages | |
| Connexions | `/admin/connexions` | Statistiques et réglages | |
| Sécurité (30 derniers jours) | `/admin/journal` | Statistiques et réglages | |
| Journal de sécurité | `/admin/journal-securite` | Statistiques et réglages | |
| Alertes sécurité | `/admin/alertes-securite` | Statistiques et réglages | |
| Une alerte de sécurité | `/admin/alertes-securite/[id]` | Statistiques et réglages | Fiche |
| Que faire en cas de fuite | `/admin/alertes-securite/fuite` | Statistiques et réglages | Fiche |
| Réglages des prix | `/admin/reglages-prix` | Statistiques et réglages | |
| Mes couleurs | `/admin/couleurs` | Statistiques et réglages | |
| Paramètres | `/admin/settings` | Statistiques et réglages | |
| Modèles d'annonces | `/admin/settings/modeles` | Statistiques et réglages | Fiche |
| Connexion | `/admin/login` | Statistiques et réglages | Compte, sans aide : la page est ouverte à tous |
| Mot de passe oublié | `/admin/forgot-password` | Statistiques et réglages | Compte |
| Nouveau mot de passe | `/admin/reset-password` | Statistiques et réglages | Compte |
| Code de connexion | `/admin/mfa` | Statistiques et réglages | Compte |
