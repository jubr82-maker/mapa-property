# Preuve par lecture, lot B : pages de l'admin

Méthode : lecture seule, fichier par fichier, sans commande de recherche. 243 fichiers ouverts. Aucune lecture refusée.

## Conclusion

- Fichier de clés : aucun fichier du dépôt ouvert ici ne lit un fichier de clés.
- Vraie variable Supabase : aucune. `construire-1227.tsx` ligne 46 les efface, puis `fake-supabase.ts` lignes 73 à 75 met de fausses valeurs, avant de charger la moindre page.
- Réseau hors de la machine : aucune requête ne peut partir par les chemins lus. Une seule est tentée à chaque fois (taux du dollar, Banque centrale européenne) : elle est refusée dans le programme lui-même.
- Point à corriger, sans fuite constatée : d'autres clés ne sont pas effacées à la ligne 46 (liste plus bas). Elles ne seraient visibles que si elles étaient déjà dans le terminal. Aucun des deux scripts ne charge un fichier `.env`.

## Les trois protections

1. `construire-1227.tsx` lignes 33 à 38 : toute connexion vers une adresse est refusée. Seul un tuyau local de la machine passe.
2. `fake-supabase.ts` ligne 77 : `fetch` est remplacé. La fausse base répond en mémoire, toute autre adresse est refusée (lignes 79 à 85).
3. `construire-1227.tsx` lignes 46 et 47 : neuf variables effacées, clé de chiffrement remplacée par une valeur tirée au hasard.

Mots du tableau :

- « effacée » : effacée ligne 46 ; « fausse » : remplacée par `fake-supabase.ts` ; « hasard » : remplacée ligne 47 ; « non effacée » : lue telle quelle si elle existe dans le terminal.
- « base en mémoire » : la fausse base, jamais la vraie. « pas appelé » : code chargé, mais jamais exécuté par les captures (clic, route ou tâche de nuit).
- « partiel » : seul le début du fichier a été ouvert. « Rien » vaut alors pour la partie lue, imports compris.

## Tableau

| chemin | fichier lu | variable d'environnement | réseau | remarque |
|---|---|---|---|---|
| scripts/captures-nuit/construire-1227.tsx | app/globals.css l.116 ; 8 feuilles CSS de l'admin l.119-120 ; messages/fr, en, de.json l.217 | n'en lit pas ; efface l.46, remplace l.47 | rien ; connexions bloquées l.33-38 | écrit les pages HTML l.210, 244 |
| scripts/captures-2b/capturer.mjs | pages HTML du dossier de sortie l.25, 32 | CAPTURES_DOSSIER l.20, CAPTURES_TELEPHONE l.22 (pas des clés) | tout ce qui n'est pas un fichier local est refusé l.30 | lance Chromium l.26, écrit les images l.35 |
| scripts/test-helpers/fake-supabase.ts | rien | écrit trois fausses valeurs l.73-75 | remplace `fetch` l.77, refuse le reste l.79-85 | base en mémoire |
| scripts/test-helpers/fake-next.ts | rien | rien | rien | remplace les modules serveur l.16-32 ; fausse session admin |
| app/admin/page.tsx | rien | rien | base en mémoire l.42 ; taux du dollar l.53, refusé | rendu |
| app/admin/reglages-prix/page.tsx | rien | rien | base en mémoire l.29 | rendu |
| components/admin/AdminNavProvider.tsx | rien | rien | rien | actions seulement dans le navigateur l.92, 99 |
| components/admin/AdminSidebar.tsx | rien | rien | rien | |
| app/admin/emails/signature/page.tsx | rien | par lib/email/outlook.ts l.50 | rien | rendu |
| app/admin/emails/modeles/[id]/[langue]/page.tsx | rien | par lib/email/outlook.ts l.98 | base en mémoire l.23, 33-38 | rendu |
| app/admin/reseaux-leads/page.tsx | rien | rien | base en mémoire l.18, 23-24 | rendu |
| lib/supabase-service.ts | rien | NEXT_PUBLIC_SUPABASE_URL l.16, SUPABASE_SERVICE_ROLE_KEY l.17 : effacées puis fausses | client Supabase l.15, base en mémoire | lues à l'appel |
| lib/claude/usd-rate.ts | rien | rien | `fetch` Banque centrale européenne l.7, 26 | tenté au rendu, refusé, rend « absent » |
| lib/claude/deadlines-store.ts | rien | SUPABASE_SERVICE_ROLE_KEY l.113 : fausse, pas appelé | base en mémoire l.24, 38 | import() l.114-115 pas exécutés |
| lib/claude/usage.ts | rien | rien | base en mémoire l.100-131 ; écriture l.161 pas appelée | rendu |
| lib/email/smtp.ts | rien | au chargement : MAPA_NOTIFICATION_EMAILS l.60, non effacée (adresses). Dans des fonctions : SMTP_HOST, SMTP_USER, SMTP_PASSWORD l.77-87, effacées ; SMTP_PORT l.77-87, EMAIL_RATE_LIMIT_PER_HOUR l.108, VERCEL_ENV l.296, 307, non effacées | SMTP l.93, 245, pas appelé | sans SMTP_HOST aucun envoi l.88 |
| lib/security/fingerprint.ts | rien | TRACKING_IP_SALT l.10, non effacée ; SUPABASE_SERVICE_ROLE_KEY l.47, fausse | rien | pas appelé |
| lib/rate-limit.ts | rien | présence des deux variables Supabase l.44, fausses | base l.46, pas appelé | minuterie au chargement l.85-90 |
| lib/security/field-crypto.ts | rien | FIELD_ENCRYPTION_KEY l.30 : hasard | rien | rendu |
| lib/pilotage/site-facts.ts | rien | VERCEL_GIT_COMMIT_SHA l.73, VERCEL_GIT_COMMIT_MESSAGE l.74, BUILD_TIMESTAMP l.75, VERCEL_ENV l.76 : non effacées, pas appelé | état des sauvegardes l.20-25, voir lib/r2.ts | appelé au rendu ; erreur attrapée l.36 |
| app/admin/properties/claude-actions.ts | rien | ANTHROPIC_API_KEY l.71 : non effacée, pas appelé | Claude l.98, pas appelé | clic seulement |
| app/admin/email-actions.ts | rien | rien | SMTP l.25, base l.40, pas appelé | clic seulement |
| lib/r2.ts | rien | au chargement, non effacées : R2_ACCOUNT_ID l.21, R2_ACCESS_KEY_ID l.22, R2_SECRET_ACCESS_KEY l.23, R2_PUBLIC_URL l.24, R2_BUCKET_NAME l.25, R2_BACKUP_ACCESS_KEY_ID l.139, R2_BACKUP_SECRET_ACCESS_KEY l.140-141, R2_BACKUP_BUCKET l.142, R2_BACKUP_JURISDICTION l.165 | clients l.46, 167 ; liste des sauvegardes l.211-240 (envoi l.222) | requête tentée au rendu seulement si toutes les variables de sauvegarde sont dans le terminal ; la connexion serait refusée |
| lib/push/envoi.ts | rien | VAPID_PUBLIC_KEY l.29, VAPID_PRIVATE_KEY l.30 : non effacées, pas appelé | `fetch` l.61 ; base l.39, 46, 54, 70, 88 ; pas appelé | |
| lib/email/layout.ts | rien | au chargement : NEXT_PUBLIC_SITE_URL l.18, non effacée (adresse publique) | rien | adresses d'images écrites en texte l.89-92 ; remplacées par des fichiers locaux |
| lib/email/preferences.ts | rien | au chargement : NEXT_PUBLIC_SITE_URL l.17, non effacée (adresse publique) | base l.41, 46, 49, pas appelé | |
| lib/security/alertes-suivi.ts | rien | MAPA_ALERTE_RELAIS_EMAIL l.38 : non effacée (adresse), pas appelé | base l.55-198, SMTP l.135, notifications l.63, 132, 172, pas appelé | |
| lib/security/alertes-securite.ts | rien | rien | base l.46, 71, 90, pas appelé | |
| lib/claude/overuse-alert.ts | rien | rien | base l.36-44, SMTP l.47, pas appelé | |
| lib/claude/translate-listing.ts | rien | rien | Claude l.33, pas appelé | clic seulement |
| lib/claude/client.ts | rien | rien | `fetch` api.anthropic.com l.19, 91, 95, pas appelé | clé donnée par l'appelant |
| lib/ia/passerelle.ts | rien | rien | Claude l.267, pas appelé | |
| lib/ia/accord.ts | rien | SUPABASE_SERVICE_ROLE_KEY fausse, sinon CRON_SECRET, REVALIDATE_SECRET l.21 | rien | pas appelé ; les deux dernières, non effacées, ne sont pas atteintes |
| lib/ia/contacts-base.ts | rien | les deux variables Supabase l.69, fausses | base l.52-55, pas appelé | |
| lib/email/outlook.ts | rien | OUTLOOK_BROUILLONS_ACTIF l.39, effacée ; IONOS_IMAP_HOST l.42, IONOS_IMAP_USER l.43, IONOS_IMAP_PASSWORD l.44, non effacées, pas atteintes | IMAP l.49-59, 110, pas appelé | dépôt refusé l.101 quand l'interrupteur est éteint |
| lib/email/jetons.ts | rien | NEXT_PUBLIC_SITE_URL l.41, non effacée (adresse publique) | rien | dans une fonction |
| lib/email/campagnes.ts | rien | rien | base en mémoire l.68, 79, 90 ; SMTP l.449, 616, pas appelé | |
| lib/estimation/tarifs-visite-publics.ts | rien | les deux variables Supabase l.14, fausses | base l.15, pas appelé | seule l'étiquette de cache est utilisée |
| lib/seo.ts | rien | au chargement : NEXT_PUBLIC_SITE_URL l.6, non effacée (adresse publique) | rien | adresses écrites en texte |
| lib/og.ts | rien | au chargement : NEXT_PUBLIC_SITE_URL l.6, non effacée (adresse publique) | rien | |
| lib/conformite/chiffrement.ts | rien | FIELD_ENCRYPTION_KEY par field-crypto l.66 : hasard | rien | |
| lib/security/formulaires-crypto.ts | rien | FIELD_ENCRYPTION_KEY par field-crypto l.79 : hasard | rien | |
| lib/security/lead-crypto.ts | rien | FIELD_ENCRYPTION_KEY par formulaires-crypto : hasard | rien | |
| lib/security/piege-lecture.ts | rien | rien | rien en direct | import() des alertes l.29, seulement si la fiche piège est lue |
| lib/backup/crypto.ts | rien | rien | rien | BACKUP_ENCRYPTION_KEY seulement citée ; valeur donnée par l'appelant |
| lib/pilotage/dashboard.ts | rien | rien | base en mémoire, par ses modules | rendu |
| lib/pilotage/leads-control.ts | rien | rien | base en mémoire l.85 | rendu |
| lib/pilotage/health.ts | rien | rien | base en mémoire l.22, 55, 73 | rendu |
| lib/pilotage/journal.ts | rien | rien | base en mémoire l.22 | rendu |
| lib/pilotage/listing-quality.ts | rien | rien | base en mémoire l.44 | rendu |
| lib/pilotage/journee.ts | rien | rien | base en mémoire l.83-124 | rendu ; modifié par une autre session |
| lib/pilotage/alerts.ts | rien | rien | SMTP l.54, base l.76, pas appelé | |
| lib/pilotage/audit.ts | rien | rien | base l.114, pas appelé | |
| lib/admin/menu-securite.ts | rien | rien | base en mémoire l.67, 78 | rendu |
| lib/admin/connections.ts | rien | rien | base en mémoire l.317 ; l.133, 186, 203, 274 et SMTP l.225 pas appelés | rendu |
| lib/admin/require-admin.ts | rien | rien | fausse session l.33-46 | client remplacé |
| lib/admin/activity.ts | rien | rien | client de session, remplacé | |
| lib/admin/pending-counts.ts | rien | rien | base l.151, pas appelé | |
| lib/admin/seen-marks.ts | rien | rien | base l.41, 71, 90, pas appelé | |
| lib/admin/nav-prefs.ts | rien | rien | base l.30, 44, client de session, pas appelé | |
| lib/admin/menu-prefs.ts | rien | rien | base l.22, 46-48, client de session, pas appelé | |
| lib/admin/action-rate-limit.ts | rien | rien | base par lib/rate-limit.ts, pas appelé | |
| lib/email/outage-store.ts | rien | rien | base en mémoire l.71 | rendu |
| lib/email/marquages.ts | rien | rien | base l.22-25, 33, 40, pas appelé | |
| lib/security/journal.ts | rien | rien | base en mémoire l.166 ; l.87, 141, 201 pas appelés | rendu |
| app/admin/conformite/_components/lecture.ts | rien | rien | base en mémoire l.42 | rendu |
| lib/conformite/actes.ts | rien | rien | base en mémoire l.57 | rendu |
| lib/conformite/acces.ts | rien | rien | base l.31, session l.76, client reçu | |
| lib/conformite/journal.ts | rien | rien | base l.38, client reçu | |
| lib/conformite/donnees.ts | rien | rien | base l.61, 104, 124, 131, 141-179, 220-233, 274, client reçu | pas appelé |
| lib/reseaux/publications.ts | rien | rien | base en mémoire l.22 | |
| lib/reseaux/semaine.ts | rien | rien | base en mémoire l.56 | |
| lib/reseaux/leads.ts | rien | rien | base en mémoire l.73-79 | rendu |
| lib/reseaux/liens.ts | rien | rien | base l.38, 46, client reçu | |
| lib/quiz/donnees.ts | rien | rien | base l.19, 25, 59 ; écritures l.37-51 pas appelées | |
| lib/crm/liste-enrichie.ts | rien | rien | base l.76, 113-198, client reçu | |
| lib/crm/avant-premiere.ts | rien | rien | base l.21-105, client reçu, pas appelé | |
| lib/crm/croisements.ts | rien | rien | base l.32-96, client reçu, pas appelé | |
| lib/crm/demandes.ts | rien | rien | base l.53-61, client reçu, pas appelé | |
| lib/crm/contacts.ts | rien | rien | base, client reçu selon son en-tête l.1-6 | partiel : lignes 1 à 70 |
| lib/estimation/avis-donnees.ts | rien | rien | base en mémoire l.30, 53, 77, 86, 116, 122, 128 ; écritures l.61, 63, 103 pas appelées | rendu ; modifié par une autre session |
| app/admin/reseaux/semaine/actions.ts | rien | rien | base l.26-35, pas appelé | clic seulement |
| app/admin/journee-actions.ts | rien | rien | base l.18, 34, 42, pas appelé | clic seulement |
| app/admin/connexions/actions.ts | rien | rien | base l.14, pas appelé | clic seulement |
| app/admin/journal-securite/actions.ts | rien | rien | base l.13, pas appelé | clic seulement |
| app/admin/nav-actions.ts | rien | rien | session et base l.17-28, pas appelé | navigateur seulement |
| app/admin/menu-actions.ts | rien | rien | session l.12-13, pas appelé | clic seulement |
| app/admin/reglages-prix/actions.ts | fichier choisi par Julien, reçu du navigateur l.91-101 | rien | base l.50, 72, 111-122, pas appelé | clic seulement ; exceljs chargé au clic l.101 |
| app/admin/emails/actions.ts | rien | rien | base l.31-208, SMTP par campagnes.ts, pas appelé | clic seulement |
| app/admin/emails/outlook-actions.ts | rien | rien | base l.24, IMAP par outlook.ts l.42, pas appelé | clic seulement |
| app/admin/_journee/Journee.tsx | rien | rien | rien | |
| app/admin/_journee/Taches.tsx | rien | rien | rien | |
| components/admin/pilotage/ui.tsx | rien | rien | rien | |
| components/admin/ClaudeUsage.tsx | rien | rien | rien | un lien écrit l.20 |
| components/admin/ClaudeAlerts.tsx | rien | rien | rien | |
| components/admin/ClaudeSpend.tsx | rien | rien | rien | |
| components/admin/email/EmailOutagePanel.tsx | rien | rien | rien | |
| components/admin/email/TestEmailButton.tsx | rien | rien | rien | action au clic |
| components/admin/email/AckOutageButton.tsx | rien | rien | rien | action au clic |
| components/admin/security/ConnectionAlerts.tsx | rien | rien | rien | |
| components/admin/security/MassAccessBanner.tsx | rien | rien | rien | |
| components/admin/security/AckConnectionButton.tsx | rien | rien | rien | action au clic |
| components/admin/security/AckMassAccessButton.tsx | rien | rien | rien | action au clic |
| app/admin/conformite/_components/AlerteListesTableau.tsx | rien | rien | rien | |
| app/admin/conformite/_components/AlerteActesTableau.tsx | rien | rien | rien | |
| components/admin/CompteARebours.tsx | rien | rien | rien | |
| components/admin/EtapesPublication.tsx | rien | rien | rien | |
| components/admin/AdminTable.tsx | rien | rien | rien | |
| components/admin/BrouillonOutlook.tsx | rien | rien | rien | actions au clic l.30-59 |
| components/admin/NavBadge.tsx | rien | rien | rien | |
| components/admin/admin-menu.ts | rien | rien | rien | |
| components/admin/menu/noms.ts | rien | rien | rien | |
| components/admin/menu/AdminMenu.tsx | rien | rien | rien | |
| components/admin/menu/MenuPersonnalisation.tsx | rien | rien | rien | action au clic l.382 |
| components/ui/NomPropre.tsx | rien | rien | rien | |
| components/ui/DateField.tsx | rien | rien | rien | |
| components/ui/Valeur.tsx | rien | rien | rien | |
| app/admin/emails/_components/EditeurModele.tsx | rien | rien | rien | actions au clic ; aperçu isolé l.115 |
| app/admin/emails/_components/ModeleOutlook.tsx | rien | rien | rien | actions au clic l.56 |
| app/admin/reglages-prix/_components/ImportOfficiel.tsx | rien | rien | rien | action au clic l.24 |
| app/admin/reglages-prix/_components/Reglages.tsx | rien | rien | rien | actions au clic l.56, 99, 135 |
| components/forms/estimate-questionnaire-logic.ts | rien | rien | rien | |
| lib/datetime.ts | rien | rien | rien | |
| lib/claude/deadlines.ts | rien | rien | rien | |
| lib/claude/pricing.ts | rien | rien | rien | |
| lib/claude/budget.ts | rien | rien | rien | |
| lib/claude/spend.ts | rien | rien | rien | |
| lib/conformite/ecrans/espace.ts | rien | rien | rien | liens écrits l.387-401 |
| lib/conformite/ecrans/signatures.ts | rien | rien | rien | |
| lib/conformite/listes.ts | rien | rien | rien | |
| lib/conformite/noms.ts | rien | rien | rien | |
| lib/conformite/versia.ts | rien | rien | rien | |
| lib/conformite/doublons.ts | rien | rien | rien | partiel : lignes 1 à 30 |
| lib/conformite/regles.ts | rien | rien | rien | partiel : lignes 1 à 30 |
| lib/admin/admin-emails.ts | rien | rien | rien | |
| lib/admin/admin-access.ts | rien | rien | rien | |
| lib/admin/security-config.ts | rien | rien | rien | |
| lib/admin/device.ts | rien | rien | rien | |
| lib/admin/idle.ts | rien | rien | rien | |
| lib/admin/property-gaps.ts | rien | rien | rien | |
| lib/admin/action-result.ts | rien | rien | rien | |
| lib/admin/menu-disposition.ts | rien | rien | rien | |
| lib/admin/pending-format.ts | rien | rien | rien | |
| lib/admin/db-error.ts | rien | rien | rien | |
| lib/admin/fonds.ts | rien | rien | rien | |
| lib/admin/property-location.ts | rien | rien | rien | |
| lib/pilotage/config.ts | rien | rien | rien | |
| lib/pilotage/attribution.ts | rien | rien | rien | |
| lib/pilotage/controle-core.ts | rien | rien | rien | |
| lib/pilotage/prix-annonces.ts | rien | rien | rien | |
| lib/crm/contacts-outils.ts | rien | rien | rien | |
| lib/crm/import-apimo.ts | rien | rien | rien | lit des octets déjà en mémoire l.165, 215 |
| lib/crm/liste-filtres.ts | rien | rien | rien | |
| lib/crm/biens-proximite.ts | rien | rien | rien | |
| lib/crm/recherche-acquereur.ts | rien | rien | rien | |
| lib/crm/recherche-choix.ts | rien | rien | rien | |
| lib/crm/fiche.ts | rien | rien | rien | partiel : lignes 1 à 60 |
| lib/crm/fiche-adresse.ts | rien | rien | rien | partiel : lignes 1 à 40 |
| lib/crm/affaire-details.ts | rien | rien | rien | partiel : lignes 1 à 30 |
| lib/estimation/tarifs-visite.ts | rien | rien | rien | |
| lib/estimation/coverage.ts | rien | rien | rien | |
| lib/estimation/avis.ts | rien | rien | rien | |
| lib/estimation/avis-calcul.ts | rien | rien | rien | |
| lib/estimation/avis-textes.ts | messages/estimation, 4 langues, importés l.5-8 | rien | rien | |
| lib/estimation/avis-import.ts | rien | rien | rien | |
| lib/estimation/prix-reference.ts | rien | rien | rien | |
| lib/estimation/display-price.ts | rien | rien | rien | |
| lib/estimation/engine.ts | rien | rien | rien | partiel : lignes 1 à 60 |
| lib/estimation/land-zones.ts | rien | rien | rien | partiel : lignes 1 à 60 |
| lib/estimation/parking-coeff.ts | rien | rien | rien | partiel : lignes 1 à 30 |
| lib/reseaux/catalogue.ts | messages/reseaux, 3 langues, importés l.5-7 | rien | rien | |
| lib/reseaux/meta.ts | rien | rien | rien | |
| lib/validators/input.ts | rien | rien | rien | |
| lib/format/numbers.ts | rien | rien | rien | |
| lib/format/insecables-regles.mjs | rien | rien | rien | |
| lib/forms/date-field.ts | rien | rien | rien | |
| lib/email/outage.ts | rien | rien | rien | |
| lib/email/modeles-clients.ts | lib/email/modeles-emails.json importé l.6 | rien | rien | |
| lib/email/apercu-fictif.ts | rien | rien | rien | |
| lib/email/publipostage.ts | rien | rien | rien | |
| lib/email/preference-topics.ts | rien | rien | rien | |
| lib/email/fetes.ts | rien | rien | rien | |
| lib/email/regles-envoi.ts | rien | rien | rien | |
| lib/email/modele-outlook.ts | rien | rien | rien | |
| lib/security/piege.ts | rien | rien | rien | |
| lib/security/safe-log.ts | rien | rien | rien | |
| lib/security/mask-pii.ts | rien | rien | rien | |
| lib/ia/apercu.ts | rien | rien | rien | |
| lib/ia/refus.ts | rien | rien | rien | |
| lib/ia/nettoyage.ts | rien | rien | rien | |
| lib/ia/barrieres.ts | rien | rien | rien | |
| lib/ia/vocabulaire.ts | lib/elena/elena-qa.json l.8 ; messages/fr, en, de.json l.37 | rien | rien | l.37 dans une fonction, pas appelé |
| lib/ia/mots-courants.ts | rien | rien | rien | partiel : lignes 1 à 15 |
| lib/push/chiffrement.ts | rien | rien | rien | |
| lib/quiz/quiz.ts | messages/quiz, 3 langues, importés l.5-7 | rien | rien | |
| lib/property-images.ts | rien | rien | rien | |
| lib/taxonomy/property-types.ts | rien | rien | rien | |
| lib/taxonomy/property-type-labels.ts | messages/fr, en, de.json importés l.6-8 | rien | rien | partiel : lignes 1 à 30 |
| lib/listing/families.ts | rien | rien | rien | |
| lib/listing/writing-rules.ts | rien | rien | rien | |
| lib/listing/writing-autofix.ts | rien | rien | rien | |
| lib/listing/listing-seo.ts | rien | rien | rien | |
| lib/listing/property-paths-core.ts | messages/fr, en, de.json importés l.6-8 | rien | rien | |
| lib/listing/language.ts | rien | rien | rien | partiel : lignes 1 à 25 |
| lib/listing/template-engine.ts | rien | rien | rien | partiel : lignes 1 à 25 |
| lib/listing/description-text.ts | rien | rien | rien | partiel : lignes 1 à 25 |
| lib/listing/generate.ts | rien | rien | rien | partiel : lignes 1 à 30 |
| lib/listing/common-mentions.ts | rien | rien | rien | partiel : lignes 1 à 25 |
| lib/data/luxembourg-prices.ts | rien | rien | rien | |
| lib/data/observatoire-appartements.ts | observatoire-appartements-2026t2.json importé l.12 | rien | rien | |
| lib/data/indice-prix.ts | rien | rien | rien | |
| lib/data/announced-discount.ts | rien | rien | rien | |
| lib/data/observatoire-appartements-affines.ts | deux fichiers JSON de prix importés l.17-18 | rien | rien | partiel : lignes 1 à 40 |
| lib/geo/luxembourg-localities-official.ts | rien | rien | rien | partiel : lignes 1 à 25 |
| lib/geo/lu-localities.ts | lib/geo/lu-localities.json importé l.5 | rien | rien | |
| lib/geo/lu-place-match.ts | rien | rien | rien | partiel : lignes 1 à 25 |
| lib/geo/luxembourg-communes.ts | lib/geo/luxembourg-localities.json importé l.17 | rien | rien | partiel : lignes 1 à 25 |
| lib/geo/pays.ts | rien | rien | rien | partiel : lignes 1 à 25 |
| lib/cities.ts | rien | rien | rien | partiel : lignes 1 à 15 |
| lib/countries.ts | rien | rien | rien | partiel : lignes 1 à 15 |
| lib/communes-lu-centroids.ts | rien | rien | rien | partiel : lignes 1 à 15 |
| lib/city-match.ts | rien | rien | rien | partiel : lignes 1 à 30 |
| lib/meta-text.ts | rien | rien | rien | partiel : lignes 1 à 30 |
| lib/legal/ligne-legale.ts | rien | rien | rien | |
| messages/reseaux/fr.json | rien | rien | rien | données ; partiel : lignes 1 à 15 |
| messages/reseaux/en.json | rien | rien | rien | données ; partiel : lignes 1 à 15 |
| messages/reseaux/lb.json | rien | rien | rien | données ; partiel : lignes 1 à 15 |
| messages/quiz/fr.json | rien | rien | rien | données |
| messages/quiz/en.json | rien | rien | rien | données |
| messages/quiz/de.json | rien | rien | rien | données |
| messages/estimation/fr.json | rien | rien | rien | données ; partiel : lignes 1 à 4 |
| messages/estimation/en.json | rien | rien | rien | données ; partiel : lignes 1 à 4 |
| messages/estimation/de.json | rien | rien | rien | données ; partiel : lignes 1 à 4 |
| messages/estimation/lb.json | rien | rien | rien | données ; partiel : lignes 1 à 4 |
| messages/fr.json | rien | rien | rien | données ; partiel : lignes 1 à 4 |
| messages/en.json | rien | rien | rien | données ; partiel : lignes 1 à 4 |
| messages/de.json | rien | rien | rien | données ; partiel : lignes 1 à 4 |
| lib/email/modeles-emails.json | rien | rien | rien | données ; partiel : lignes 1 à 6 |
| lib/elena/elena-qa.json | rien | rien | rien | données ; partiel : lignes 1 à 6 |
| lib/data/observatoire-appartements-2026t2.json | rien | rien | rien | données ; partiel : lignes 1 à 20 |
| lib/data/observatoire-appartements-affines-2026t2.json | rien | rien | rien | données ; partiel : lignes 1 à 6 |
| lib/geo/lu-localities.json | rien | rien | rien | données ; partiel : lignes 1 à 4 |
| lib/geo/luxembourg-localities.json | rien | rien | rien | données ; partiel : lignes 1 à 4 |

## Clés non effacées avant le chargement des pages

Aucune n'est utilisée pour sortir de la machine. Pour une double sécurité, les ajouter à la liste de la ligne 46 de `construire-1227.tsx` :

- lues dès le chargement si elles sont dans le terminal : R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BACKUP_ACCESS_KEY_ID, R2_BACKUP_SECRET_ACCESS_KEY, avec les autres variables R2 ;
- lues seulement dans du code que les captures n'appellent pas : ANTHROPIC_API_KEY, VAPID_PRIVATE_KEY, IONOS_IMAP_PASSWORD, CRON_SECRET, REVALIDATE_SECRET, TRACKING_IP_SALT.

## Fichiers que je n'ai pas pu lire

Aucun. Aucune lecture n'a été refusée.

## Ce que je n'ai pas suivi

- Les fichiers marqués « partiel » : la suite n'a pas été ouverte. Le plus important est `lib/crm/contacts.ts` (lignes 71 et suivantes). Un import() placé plus bas dans un de ces fichiers m'aurait échappé.
- Les modules remplacés par `scripts/test-helpers/stubs/` : lus par un autre agent.
- Les imports de types seuls, qui ne chargent rien : `lib/listing/listing-data`, `lib/listing/writing-check`, `lib/pilotage/form-events`.
- `node_modules` : non ouvert. Je n'ai donc pas prouvé par lecture que `tsx` ne charge pas de fichier `.env`, ni quels fichiers du dépôt Tailwind parcourt pour trouver ses classes (`construire-1227.tsx` ligne 116).
- Chromium : `capturer.mjs` refuse les requêtes des pages. Les connexions propres au navigateur, hors des pages, ne se prouvent pas par lecture.
- Les autres pages chargées par `construire-1227.tsx` : hors de ce lot.
- Une autre session modifiait plusieurs fichiers pendant ma lecture (`lib/estimation`, `app/admin/_journee`, `lib/pilotage/journee.ts`, `lib/email/smtp.ts`). Les numéros de ligne valent pour l'état lu.
