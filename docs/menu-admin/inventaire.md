# Inventaire du menu de l'admin (27 décembre 2026)

Source lue : `components/admin/admin-nav.ts` (liste des entrées, commit 340d5a7),
`components/admin/AdminSidebar.tsx` (menu ordinateur, « Ranger le menu »),
`components/admin/AdminMobileNav.tsx` (menu téléphone),
`components/admin/AdminNavProvider.tsx` (ordre et pastilles),
`lib/admin/pending-counts.ts` (calcul des pastilles « points en attente »),
`lib/admin/nav-order.ts` et `lib/admin/nav-prefs.ts` (ordre enregistré, table `admin_nav_prefs`).

## Écart avec le nombre annoncé

Le code compte **38 entrées**, pas 37. La 38e est « Alertes internes »
(`/admin/conformite/alertes`) : elle n'est montrée qu'au responsable du
contrôle et à son suppléant (`ADMIN_NAV_RESPONSABLES`, réglages de
conformité). Un administrateur qui n'a pas ce rôle voit donc 37 entrées.

Cette page ne figure pas dans le tableau du nouveau menu. Pour qu'aucune
page ne disparaisse, elle est placée dans l'espace Conformité
(`conf.alertes`), toujours réservée au responsable et au suppléant, comme
avant. Elle est en dernière position de l'espace, après « Protection des
noms » : l'ordre demandé (espace, dossiers KYC, protection des noms) reste
le même pour tout le monde.

Toutes les autres adresses du tableau existent dans le code
(`app/admin/.../page.tsx`). La seule adresse nouvelle est
`/admin/conformite/protection-des-noms` (étape 5).

## Origine des pastilles

Calcul côté serveur dans `lib/admin/pending-counts.ts` (comptes seulement),
relu à chaque changement de page par `refreshPendingCountsAction`
(`app/admin/nav-actions.ts`).

| Clé | Ce qui est compté |
|---|---|
| properties | biens publiés à compléter (photo, prix ou type manquant) |
| leads | `leads` au statut nouveau ou vide |
| estimations | `estimation_requests` au statut `new` |
| offmarket | `offmarket_requests` au statut `pending` |
| mandats | `mandats` au statut nouveau ou vide |
| waitlist | `leads` de type liste d'attente jamais vus |
| arcova | `arcova_waitlist` jamais vus |
| reviews | `reviews` jamais relus |
| elena_questions | `elena_unanswered` non traitées |
| google_control | points « À corriger » du dernier contrôle |
| connections | connexions à confirmer (appareil inconnu ou bloqué, 30 jours) |
| security_journal | `admin_alerts` de consultation non confirmées |
| contacts | `crm_contacts` dont la prochaine action est dépassée |
| kyc_files | `kyc_dossiers` sans décision |
| internal_alerts | `kyc_alertes` ouvertes (responsable et suppléant seulement) |
| affaires | `crm_affaires` en cours, compromis prévu dépassé ou dans 7 jours |

Sans pastille : Tableau de bord, Santé, Espace conformité et les autres.

## Les 38 entrées et leur place dans le nouveau menu

| # | Groupe actuel | Clé | Nom actuel | Adresse | Pastille | Nouvelle place (id) | Nouveau nom |
|---|---|---|---|---|---|---|---|
| 1 | Gestion | properties | Biens | /admin/properties | oui | Biens (biens.liste) | Biens en vente |
| 2 | Gestion | contacts | Contacts | /admin/contacts | oui | Clients (clients.contacts) | Contacts |
| 3 | Gestion | emails_clients | E-mails clients | /admin/emails | non | Clients (clients.emails) | E-mails clients |
| 4 | Gestion | affaires | Affaires | /admin/affaires | oui | Clients (clients.affaires) | Affaires |
| 5 | Gestion | offmarket | Off-Market | /admin/offmarket | oui | Biens (biens.offmarket) | Off-market |
| 6 | Gestion | estimations | Estimations | /admin/estimations | oui | Clients (clients.estimations) | Estimations |
| 7 | Gestion | vendeurs | Vendeurs | /admin/vendeurs | non | Biens (biens.vendeurs) | Vendeurs |
| 8 | Gestion | leads | Leads | /admin/leads | oui | Clients (clients.leads) | Leads |
| 9 | Gestion | mandats | Mandats | /admin/mandats | oui | Biens (biens.mandats) | Mandats |
| 10 | Gestion | searches | Recherches | /admin/recherches | non | Clients (clients.recherches) | Recherches acquéreurs |
| 11 | Gestion | sales | Ventes réalisées | /admin/ventes-realisees | non | Biens (biens.ventes) | Ventes réalisées |
| 12 | Gestion | remuneration | Rémunération | /admin/remuneration | non | Pilotage (pilot.remuneration) | Rémunération |
| 13 | Gestion | waitlist | Liste d'attente | /admin/liste-attente | oui | Clients (clients.attente) | Liste d'attente |
| 14 | Gestion | arcova | ARCOVA | /admin/arcova | oui | Pilotage (pilot.arcova) | ARCOVA |
| 15 | Gestion | reviews | Avis | /admin/reviews | oui | Communication (comm.avis) | Avis clients |
| 16 | Gestion | blog | Articles du Journal | /admin/blog | non | Communication (comm.journal) | Journal (articles) |
| 17 | Gestion | city_pages | Pages villes | /admin/pages-villes | non | Communication (comm.villes) | Pages villes |
| 18 | Gestion | faq | Questions fréquentes | /admin/faq | non | Communication (comm.faq) | Questions fréquentes |
| 19 | Gestion | elena_questions | Questions sans bonne réponse | /admin/elena-questions | oui | Communication (comm.elena) | Questions d'Eléna sans réponse |
| 20 | Gestion | documents | Documents | /admin/documents | non | Biens (biens.documents) | Documents |
| 21 | Gestion | reseaux | Réseaux sociaux | /admin/reseaux | non | Communication (comm.reseaux) | Réseaux sociaux |
| 22 | Gestion | content | Contenu | /admin/contenu | non | Communication (comm.contenu) | Contenu du site |
| 23 | Conformité | kyc_files | Dossiers KYC | /admin/conformite/dossiers | oui | Conformité (conf.kyc) | Dossiers KYC |
| 24 | Conformité | compliance_space | Espace conformité | /admin/conformite | non | Conformité (conf.espace) | Espace conformité |
| 25 | Conformité | internal_alerts | Alertes internes | /admin/conformite/alertes | oui | Conformité (conf.alertes), réservée au responsable | Alertes internes |
| 26 | Pilotage | dashboard | Tableau de bord | /admin | non | Aujourd'hui (auj.journee) | Ma journée |
| 27 | Pilotage | activity | Activité commerciale | /admin/activite | non | Pilotage (pilot.activite) | Activité commerciale |
| 28 | Pilotage | traffic | Trafic et référencement | /admin/trafic | non | Pilotage (pilot.trafic) | Trafic et référencement |
| 29 | Pilotage | google_control | Contrôle Google | /admin/controle-google | oui | Pilotage (pilot.google) | Contrôle Google |
| 30 | Pilotage | health | Santé du site | /admin/sante | non | Pilotage (pilot.sante) | Santé du site |
| 31 | Pilotage | journal | Sécurité | /admin/journal | non | Compte et sécurité (compte.journal) | Sécurité |
| 32 | Pilotage | daily_report | Rapport du jour | /admin/rapport-du-jour | non | Aujourd'hui (auj.rapport) | Rapport du jour |
| 33 | Pilotage | alertes_securite | Alertes sécurité | /admin/alertes-securite | non | Compte et sécurité (compte.alertes) | Alertes sécurité |
| 34 | Compte | settings | Paramètres | /admin/settings | non | Compte et sécurité (compte.parametres) | Paramètres |
| 35 | Compte | connections | Connexions | /admin/connexions | oui | Compte et sécurité (compte.connexions) | Connexions |
| 36 | Compte | security_journal | Journal de sécurité | /admin/journal-securite | oui | Compte et sécurité (compte.journal_securite) | Journal de sécurité |
| 37 | Compte | account_security | Mot de passe et appareils | /admin/securite | non | Compte et sécurité (compte.securite) | Mot de passe et appareils |
| 38 | Compte | colors | Mes couleurs | /admin/couleurs | non | Compte et sécurité (compte.couleurs) | Mes couleurs |

Nouvelle page : `/admin/conformite/protection-des-noms`, Conformité
(conf.noms), « Protection des noms ».

## Ce qui change dans le code

- Nouvelle source unique du menu : `components/admin/admin-menu.ts`
  (espaces, pages, bloc Compte et sécurité). L'ancien `admin-nav.ts` reste
  pour les fonctions encore utilisées ailleurs.
- « Ranger le menu » (flèches, ordre dans `admin_nav_prefs.nav_order`) est
  remplacé par « Personnaliser le menu » (table `admin_menu_preferences`,
  SQL 69). La colonne `fond` de `admin_nav_prefs` (Mes couleurs) n'est pas
  touchée.
