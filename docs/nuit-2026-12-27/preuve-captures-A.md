# Preuve de sécurité des captures, lot A (27 décembre 2026)

Méthode : lecture seule, fichier par fichier, sans commande de recherche et sans lancer les captures. État des fichiers au moment de la lecture (une autre session en modifiait certains).

Comment lire le tableau :

- « au chargement » : s'exécute dès que le fichier est importé. « au rendu » : s'exécute quand la capture dessine la page. « jamais appelé » : le code existe, mais il faut un clic, un envoi ou une route que les captures ne déclenchent pas.
- « fausse base » : `construire-1227.tsx` retire les variables Supabase (l.46), puis `fake-supabase.ts` met de fausses valeurs (l.73-75) et remplace `fetch` (l.77-194), avant le chargement de tout fichier du site (`@/...`).
- « adresse publique » : `NEXT_PUBLIC_SITE_URL`, l'adresse du site, qui n'est pas un secret et sert seulement à écrire du texte.
- Les `import type` ne chargent rien : ils ne sont pas suivis.

| chemin | fichier lu | variable d'environnement | réseau | remarque |
|---|---|---|---|---|
| scripts/captures-nuit/construire-1227.tsx | `app/globals.css` (l.115-116), 8 feuilles de style de l'admin (l.119-120), `messages/{fr,en,de}.json` (l.217) | retire 9 variables (l.46), écrit une clé `FIELD_ENCRYPTION_KEY` au hasard (l.47) ; n'en lit aucune | aucun ; connexions refusées (l.33-38), `fetch` remplacé (l.49) | écrit seulement dans `docs/nuit-2026-12-27/captures/html` (l.210, l.244) |
| scripts/captures-2b/capturer.mjs | liste des pages `html/*.html` du dossier de captures (l.25) | `CAPTURES_DOSSIER` (l.20), `CAPTURES_TELEPHONE` (l.22) : pas des clés | toute adresse qui n'est pas `file:` est coupée (l.30) | n'importe aucun fichier du dépôt ; écrit les images (l.35) |
| scripts/test-helpers/fake-next.ts | rien | rien | rien | installe les remplaçants (l.26-32) au chargement |
| scripts/test-helpers/fake-supabase.ts | rien | écrit 3 fausses valeurs Supabase (l.73-75), n'en lit aucune | remplace `fetch` (l.77-194) ; toute autre adresse est refusée (l.79-85) | rien au chargement |
| scripts/test-helpers/stubs/next-headers.cjs | rien | rien | rien | remplaçant |
| scripts/test-helpers/stubs/next-cache.cjs | rien | rien | rien | remplaçant |
| scripts/test-helpers/stubs/next-navigation.cjs | rien | rien | rien | remplaçant |
| scripts/test-helpers/stubs/next-intl-server.cjs | `messages/<langue>.json` (l.8) | rien | rien | au rendu, textes du site |
| scripts/test-helpers/stubs/empty.cjs | rien | rien | rien | remplaçant |
| scripts/test-helpers/stubs/next-root-params.cjs | rien | rien | rien | remplaçant |
| scripts/test-helpers/stubs/supabase-ssr-server.cjs | rien | `NEXT_PUBLIC_SUPABASE_URL` (l.7), fausse valeur | client Supabase (l.7), fausse base | dans une fonction |
| components/forms/EstimateQuestionnaire.tsx | rien | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (l.155), retirée | `fetch` vers `/api/estimate` (l.281), jamais appelé | envoi du formulaire seulement |
| components/forms/estimate-questionnaire-logic.ts | rien | rien | rien | |
| lib/estimation/coverage.ts | rien | rien | rien | |
| lib/estimation/avis.ts | rien | rien | rien | |
| lib/security/field-crypto.ts | rien | `FIELD_ENCRYPTION_KEY` (l.30), valeur au hasard | rien | dans une fonction, après la l.47 |
| lib/datetime.ts | rien | rien | rien | |
| app/admin/estimations/[id]/page.tsx | rien | rien directement (Outlook l.292 : voir lib/email/outlook.ts) | Supabase (l.119-125, 128, 142, 143, 148), fausse base | au rendu |
| app/admin/estimations/EstimationsTableau.tsx | rien | rien | rien | |
| lib/admin/datetime-labels.ts | rien directement | rien | rien | textes par le remplaçant next-intl |
| app/[locale]/legal/honoraires/page.tsx | rien | rien directement | rien directement ; `tarifsPublics()` (l.30) | voir tarifs-visite-publics.ts |
| app/[locale]/services/estimer/page.tsx | rien | rien directement | rien directement ; `tarifsPublics()` (l.31) | voir tarifs-visite-publics.ts |
| lib/pilotage/attribution-client.ts | rien | rien | rien | |
| lib/format/numbers.ts | rien | rien | rien | |
| lib/forms/step-scroll.ts | rien | rien | rien | |
| lib/tracking/estimation.ts | rien | rien | rien | |
| components/ui/DisclaimerLegal.tsx | rien | rien | rien | |
| components/forms/PlaceCombobox.tsx | rien | rien | rien | |
| components/ui/PhoneInput.tsx | rien | rien | rien | |
| i18n/navigation.ts | rien | rien | rien | |
| lib/countries.ts | rien | rien | rien | |
| lib/validators/contact.ts | rien | rien | rien | |
| components/ui/NomPropre.tsx | rien | rien | rien | |
| lib/estimation/tarifs-visite.ts | rien | rien | rien | |
| lib/estimation/avis-calcul.ts | rien | rien | rien | |
| lib/estimation/engine.ts | rien | rien | rien | |
| lib/estimation/prix-reference.ts | rien | rien | rien | |
| components/admin/AdminDateCell.tsx | rien | rien | rien | |
| lib/tracking/track.ts | rien | rien | `fetch` vers `/api/track` (l.156), jamais appelé | seulement dans un navigateur, après accord (l.135-136) |
| components/ui/Turnstile.tsx | rien | `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (l.126), retirée | script Cloudflare (l.86-92), jamais chargé | il faut un navigateur et une clé |
| lib/data/observatoire-appartements-affines.ts | 2 JSON de `lib/data` (l.17-18), données publiques | rien | rien | au chargement |
| lib/backup/crypto.ts | rien | rien | rien | |
| lib/security/formulaires-crypto.ts | rien | `FIELD_ENCRYPTION_KEY` par field-crypto (l.79), valeur au hasard | rien | |
| lib/supabase-service.ts | rien | `NEXT_PUBLIC_SUPABASE_URL` (l.16), `SUPABASE_SERVICE_ROLE_KEY` (l.17), fausses valeurs | client Supabase (l.14-21), fausse base | dans une fonction |
| lib/admin/require-admin.ts | rien | rien | connexion vérifiée sur le remplaçant | |
| lib/security/journal.ts | rien | rien | Supabase (l.87, l.142-157), fausse base | alerte par e-mail (l.158) seulement au-delà de 50 fiches, non atteinte |
| lib/consent/store.ts | rien | rien | rien | mémoire du navigateur seulement |
| lib/consent/pages-a-jeton.ts | rien | rien | rien | |
| lib/consent/decided-script.ts | rien | rien | rien | |
| lib/tracking/session-cookie.ts | rien | rien | rien | cookies du navigateur seulement |
| lib/tracking/types.ts | rien | rien | rien | |
| lib/tracking/estimation-nom.ts | rien | rien | rien | |
| i18n/routing.ts | rien | rien | rien | |
| lib/geo/indicatifs.ts | rien | rien | rien | |
| lib/geo/pays.ts | rien | rien | rien | |
| lib/format/insecables-regles.mjs | rien | rien | rien | |
| lib/data/indice-prix.ts | rien | rien | rien | |
| lib/estimation/display-price.ts | rien | rien | rien | |
| lib/data/luxembourg-prices.ts | rien | rien | rien | |
| lib/geo/luxembourg-localities-official.ts | rien | rien | rien | |
| lib/estimation/parking-coeff.ts | rien | rien | rien | |
| lib/data/announced-discount.ts | rien | rien | rien | |
| lib/estimation/land-zones.ts | rien | rien | rien | |
| lib/data/observatoire-appartements.ts | 1 JSON de `lib/data` (l.12), données publiques | rien | rien | au chargement |
| lib/conformite/chiffrement.ts | rien | `FIELD_ENCRYPTION_KEY` par field-crypto (l.66), valeur au hasard | rien directement ; alerte (l.121) non atteinte | |
| lib/admin/admin-emails.ts | rien | rien | rien | |
| lib/admin/admin-access.ts | rien | rien | rien | |
| lib/admin/security-config.ts | rien | rien | rien | |
| lib/admin/idle.ts | rien | rien | rien | |
| lib/pilotage/config.ts | rien | rien | rien | |
| lib/admin/activity.ts | rien | rien | connexion vérifiée sur le remplaçant (l.23, l.39) | |
| lib/pilotage/alerts.ts | rien | rien | e-mail (l.54) et Supabase (l.76-81), jamais appelés | |
| lib/security/alertes-securite.ts | rien | rien | Supabase (l.46, 71, 90), jamais appelé | |
| lib/security/piege.ts | rien | rien | rien | |
| lib/security/piege-lecture.ts | rien | rien | rien | import différé (l.29) non atteint |
| lib/security/alertes-suivi.ts | rien | `MAPA_ALERTE_RELAIS_EMAIL` (l.38), jamais lue | Supabase, notification et e-mail, jamais appelés | import différé, non chargé |
| lib/security/mask-pii.ts | rien | rien | rien | |
| lib/push/envoi.ts | rien | `VAPID_PUBLIC_KEY` (l.29), `VAPID_PRIVATE_KEY` (l.30), jamais lues | `fetch` vers les services de notification (l.61) et Supabase (l.39, 46, 54, 70, 88), jamais appelés | atteint seulement par alertes-suivi, non chargé ; variables NON retirées par la l.46 |
| lib/push/chiffrement.ts | rien | rien | rien | reçoit les clés en paramètre |
| lib/email/smtp.ts | rien | au chargement : `MAPA_NOTIFICATION_EMAILS` (l.60), adresses et non une clé, non retirée. Dans des fonctions jamais appelées : `SMTP_*` (l.77-87), `EMAIL_RATE_LIMIT_PER_HOUR` (l.108), `VERCEL_ENV` (l.296, 307) | SMTP (l.93, l.245) et Supabase (l.296-297), jamais appelés | sans réglage SMTP l'envoi s'arrête (l.328-333) |
| lib/email/preferences.ts | rien | adresse publique (l.17), au chargement | Supabase (l.41-49), jamais appelé | |
| lib/email/preference-topics.ts | rien | rien | rien | |
| lib/email/layout.ts | rien | adresse publique (l.18), au chargement | rien | |
| lib/legal/ligne-legale.ts | rien | rien | rien | |
| lib/email/modeles-clients.ts | `lib/email/modeles-emails.json` (l.6), textes validés | rien | rien | au chargement |
| lib/email/estimation-emails.ts | rien | rien | e-mail (l.125-128, l.211), jamais appelé | |
| lib/email/received-at.ts | rien | rien | rien | |
| lib/email/outlook.ts | rien | `OUTLOOK_BROUILLONS_ACTIF` (l.39), retirée donc inactif ; `IONOS_IMAP_HOST`, `IONOS_IMAP_USER`, `IONOS_IMAP_PASSWORD` (l.42-44), jamais lues | IMAP port 993 (l.48-60, l.110), jamais ouvert | les 3 variables IONOS ne sont PAS retirées par la l.46, mais leur lecture demande un clic et l'activation (l.101) |
| app/admin/estimations/actions.ts | rien | rien | Supabase (l.53, l.88) et e-mail (l.79), jamais appelés | clic seulement |
| app/admin/estimations/avis-actions.ts | rien | rien | Supabase (l.25, 47, 57-71), e-mail (l.64), brouillon Outlook (l.85), jamais appelés | clic seulement |
| app/admin/estimations/visite-actions.ts | rien | rien | Supabase (l.28-29, 39, 81), e-mail (l.68), jamais appelés | clic seulement |
| app/admin/estimations/[id]/EstimationDetailClient.tsx | rien | rien | `fetch` vers `/api/admin/estimations/<id>` (l.152, l.179), jamais appelé | clic seulement |
| app/admin/estimations/[id]/AvisDeValeur.tsx | rien | rien | rien au rendu | actions au clic |
| app/admin/estimations/[id]/VisiteEtRapport.tsx | rien | rien | rien au rendu | actions au clic |
| components/admin/PdfExportButton.tsx | rien | rien | rien | |
| components/admin/ValueOpinionGenerator.tsx | rien | rien | `fetch` vers `/api/admin/exports/...` (l.141), jamais appelé | clic seulement |
| components/admin/AdminTable.tsx | rien | rien | rien | |
| components/admin/MethodDetails.tsx | rien | rien | rien | |
| components/admin/BrouillonOutlook.tsx | rien | rien | rien | |
| components/admin/CompteARebours.tsx | rien | rien | rien | |
| lib/estimation/display.ts | rien | rien | rien | |
| lib/estimation/avis-textes.ts | `messages/estimation/{fr,en,de,lb}.json` (l.5-8) | rien | rien | au chargement, textes |
| lib/estimation/avis-donnees.ts | rien | rien | Supabase (l.30, 53, 61, 63, 77, 86, 103, 116, 122, 128), fausse base | l.30, 77, 86, 116 au rendu |
| lib/estimation/avis-serveur.ts | rien | rien | Supabase (l.58, 86, 89, 96), fausse base | écritures au clic seulement |
| lib/estimation/visite-suivi.ts | rien | rien | Supabase (l.40 au rendu, l.46 au clic), fausse base | |
| lib/estimation/tarifs-visite-publics.ts | rien | `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (l.14), présence seulement, fausses valeurs | Supabase (l.15), fausse base | au rendu |
| lib/estimation/value-opinion-annex-layout.ts | rien | rien | rien | |
| lib/estimation/value-opinion-assemble.ts | rien | rien | rien | |
| lib/estimation/value-opinion-generate.ts | `messages/<langue>.json` (l.14), non lu dans les captures | rien | rien | création d'un PDF seulement |
| lib/estimation/value-opinion-pdf.ts | logo `public/logos/mapa-logo-fond-clair-1600.png` (l.169, 177, 487), non lu dans les captures | rien | rien | création d'un PDF seulement |
| lib/admin/exports/pdf.ts | polices de `public/fonts` (l.80-83) et logo `public/logos/mapa-logo-gold-h96.png` (l.114), non lus dans les captures | rien | rien | création d'un PDF seulement |
| lib/admin/exports/theme.ts | rien | rien | rien | |
| lib/contact/reveal-lines.ts | rien | rien | rien | coordonnées publiques de l'agence |
| lib/crm/contacts-outils.ts | rien | rien | rien | |
| lib/conformite/noms.ts | rien | rien | rien | |
| lib/reseaux/liens.ts | rien | rien | Supabase (l.34-48), fausse base | client reçu en paramètre |
| lib/reseaux/catalogue.ts | `messages/reseaux/{fr,en,lb}.json` (l.5-7) | rien | rien | au chargement, textes |
| lib/reseaux/semaine.ts | rien | rien | Supabase (l.56-108), fausse base | client reçu en paramètre |
| lib/quiz/donnees.ts | rien | rien | Supabase (l.19, 25, 37-38, 51, 59), fausse base | |
| lib/quiz/quiz.ts | `messages/quiz/{de,en,fr}.json` (l.5-7) | rien | rien | au chargement, textes |
| components/ui/Valeur.tsx | rien | rien | rien | |
| app/admin/_k/Retour.tsx | rien | rien | rien | |
| app/admin/_k/SuiviPages.tsx | rien | rien | rien | mémoire du navigateur seulement |
| lib/admin/retour.ts | rien | rien | rien | |
| lib/seo-page-meta.ts | `messages/{fr,en,de}.json` (l.11-13) | rien | rien | au chargement, textes |
| lib/seo.ts | rien | adresse publique (l.6), au chargement | rien | |
| lib/og.ts | rien | adresse publique (l.6), au chargement | rien | |
| components/legal/LegalLayout.tsx | rien | rien directement | rien | un lien vers un PDF (l.47), non ouvert |
| lib/supabase-url.ts | rien | `NEXT_PUBLIC_SUPABASE_URL` (l.2), fausse valeur | rien | écrit un lien, sans requête |
| lib/legal/honoraires.ts | rien | rien | rien | |
| components/seo/PageBreadcrumb.tsx | rien | adresse publique (l.9), au chargement | rien | |
| components/seo/JsonLd.tsx | rien | rien | rien | |
| lib/security/sanitize.ts | rien | rien | rien | |
| lib/breadcrumbs.ts | rien | rien | rien | |
| components/i18n/withPageMessages.tsx | rien directement | rien | rien | textes par le remplaçant next-intl |
| lib/i18n-client-messages.ts | rien | rien | rien | |
| components/faq/FaqSection.tsx | rien | rien | rien directement | voir lib/faq/data.ts |
| lib/faq/data.ts | rien | rien | Supabase (l.44 au rendu, l.96), fausse base | |
| components/searches/OpenSearches.tsx | rien | rien | rien directement | voir lib/searches/data.ts |
| lib/searches/data.ts | rien | rien | Supabase (l.19 au rendu ; l.82, l.109 jamais appelés), fausse base | |
| lib/searches/display.ts | rien | adresse publique (l.9), au chargement | rien | |
| lib/searches/search.ts | rien | rien | rien | |
| lib/supabase-server.ts | rien | `NEXT_PUBLIC_SUPABASE_URL` (l.5), `NEXT_PUBLIC_SUPABASE_ANON_KEY` (l.6), fausses valeurs | client Supabase (l.4), fausse base | dans une fonction |
| lib/admin/action-result.ts | rien | rien | rien | |
| lib/admin/db-error.ts | rien | rien | rien | |
| lib/security/safe-log.ts | rien | rien | rien | |
| lib/validators/input.ts | rien | rien | rien | |
| lib/taxonomy/property-types.ts | rien | rien | rien | |
| lib/taxonomy/property-type-labels.ts | `messages/{fr,en,de}.json` (l.6-8) | rien | rien | au chargement, textes |
| lib/listing/families.ts | rien | rien | rien | |
| lib/listing/language.ts | rien | rien | rien | |
| lib/listing/template-engine.ts | rien | rien | rien | |
| lib/internal-links.ts | rien | rien | rien | |
| lib/city-match.ts | rien | rien | rien | |
| lib/cities.ts | rien dans les lignes lues | rien dans les lignes lues | rien dans les lignes lues | LECTURE PARTIELLE : l.1 à 189 seulement (voir en bas) |
| lib/geo/luxembourg-communes.ts | `lib/geo/luxembourg-localities.json` (l.17), données publiques | rien | rien | au chargement |
| lib/geo/lu-localities.ts | `lib/geo/lu-localities.json` (l.5), registre public | rien | rien | au chargement |
| lib/geo/lu-place-match.ts | rien | rien | rien | |
| app/globals.css | importe `app/tailwind-theme.css` ; Tailwind parcourt `app`, `components`, `lib`, `messages`, `i18n` | rien | rien | jamais la racine du dépôt, où se trouvent les fichiers `.env` |
| app/tailwind-theme.css | rien | rien | rien | |

## Conclusion pour ce lot

- Aucun fichier de clés n'est ouvert : aucun fichier lu ici n'ouvre un `.env` ni un fichier de secrets.
- Aucune vraie variable Supabase n'est lue : elles sont retirées (l.46), puis remplacées par des fausses, avant le chargement de tout fichier du site.
- Aucune requête hors de la machine n'a été trouvée : `fetch` est remplacé, les connexions par adresse et port sont refusées, et le navigateur coupe tout ce qui n'est pas un fichier local.

## Points à savoir (pas de fuite trouvée)

1. La ligne 46 de `construire-1227.tsx` ne retire pas toutes les variables. Si elles existaient dans la fenêtre de terminal qui lance les captures, resteraient présentes : `IONOS_IMAP_HOST`, `IONOS_IMAP_USER`, `IONOS_IMAP_PASSWORD`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (dont deux vrais secrets : le mot de passe IONOS et la clé privée VAPID), et `MAPA_ALERTE_RELAIS_EMAIL`, `MAPA_NOTIFICATION_EMAILS`, `SMTP_PORT`, `EMAIL_RATE_LIMIT_PER_HOUR`, `VERCEL_ENV`, `NEXT_PUBLIC_SITE_URL`. Les secrets ne sont lus que dans des fonctions que les captures n'appellent jamais. Les ajouter à la ligne 46 serait une ceinture de plus.
2. Seules deux variables non retirées sont lues au chargement : `MAPA_NOTIFICATION_EMAILS` (smtp.ts l.60) et `NEXT_PUBLIC_SITE_URL`. Ce ne sont pas des clés.
3. Le refus des connexions commence après les imports du haut du fichier (outils de `node_modules` et les deux aides de test). Les deux aides du dépôt n'ouvrent aucune connexion.
4. Le navigateur accepte toute adresse `file:`. Les pages produites ne citent que des polices et images de `public`.

## Lectures impossibles

- Aucune lecture refusée.
- `lib/legal/legal.ts` : ce fichier n'existe pas (nom essayé par erreur ; aucun fichier lu ne l'importe).

## Non suivi ou non lu en entier

- `lib/cities.ts` : lu de la ligne 1 à 189 seulement, car c'est un très long fichier de textes sur les villes. Son seul import vu est `lib/geo/luxembourg-communes`. La suite n'est pas vérifiée.
- Fichiers de données JSON ouverts sur leurs premières lignes seulement : les 2 JSON de l'observatoire, `lib/geo/lu-localities.json`, `lib/email/modeles-emails.json`, `messages/estimation/fr.json`.
- Fichiers de données JSON importés mais non ouverts : `messages/{fr,en,de}.json`, `messages/estimation/{en,de,lb}.json`, `messages/reseaux/{fr,en,lb}.json`, `messages/quiz/{fr,en,de}.json`, `lib/geo/luxembourg-localities.json`. Un JSON ne peut rien exécuter.
- Les 8 feuilles de style de l'admin lues par `construire-1227.tsx` (l.119-120) : non ouvertes dans ce lot.
- `node_modules` (React, Next, Tailwind, postcss, tsx, Playwright, pdfkit, nodemailer) : non suivi, comme demandé.
- Les autres pages chargées par `construire-1227.tsx` (accueil de l'admin, e-mails, réseaux, réglages des prix, menu, quiz et son image) appartiennent aux autres lots.
- Les captures n'ont pas été lancées : cette preuve repose sur la lecture seule.
