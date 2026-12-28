# Domaine H : les contrôles eux-mêmes (première partie, en cours)

État provisoire. Le compte exact sera mis en tête à la fin.

## Lancés

| Script | Lancé | Réussis / échoués | Cause de l'échec |
|---|---|---|---|
| scripts/admin/test-correction-claude.mts | oui | 19 / 0 | |
| scripts/admin/test-import-annonce.mts | oui | 24 / 0 | |
| scripts/geo/test-lu-localities.mts | oui | 11 / 0 | |
| scripts/geo/test-lu-locality-picker.mts | oui | 8 / 0 | |
| scripts/payroll/test-lu-salaire.mts | oui | 10 / 0 | |
| scripts/payroll/test-remuneration.mts | oui | 10 / 0 | |
| scripts/payroll/test-reserve-previsionnel.mts | oui | 9 / 0 | |
| scripts/seo/test-agency-data.mts | oui | 1 / 0 | |
| scripts/seo/test-alts.mts | oui | ÉCHEC, ligne 34 | Contrôle périmé : le code écrit maintenant `typographie(fillEmptyImageAlts(sanitizeArticleHtml(...)))` (app/[locale]/blog/[slug]/page.tsx:115-125) |
| scripts/seo/test-blog-seo.mts | oui | 6 / 0 | |
| scripts/seo/test-blog-slug.mts | oui | 7 / 0 | |
| scripts/seo/test-city-activation.mts | oui | 7 / 0 | |
| scripts/seo/test-city-attach.mts | oui | ÉCHEC, 5 réussis puis arrêt ligne 91, 3 essais non passés | Contrôle périmé : clé de cache `city-properties-v2` devenue v3 (lib/data.ts:503), étiquette présente (:504) |
| scripts/seo/test-city-indexing.mts | oui | 4 / 0 | |
| scripts/seo/test-city-steinfort.mts | oui | 6 / 0 | |
| scripts/seo/test-client-messages.mts | oui | 4 / 0 | |
| scripts/seo/test-correctifs-controle.mts | oui | 7 / 0 | |
| scripts/seo/test-description.mts | oui | 12 / 0 | |
| scripts/seo/test-ending.mts | oui | 1 / 0 | |
| scripts/seo/test-ga4.mts | oui | 1 / 0 | |
| scripts/seo/test-jsonld.mts | oui | 10 / 0 | |
| scripts/seo/test-liens-internes.mts | oui | 4 / 0 | |
| scripts/seo/test-listing-transactions.mts | oui | 5 / 0 | |
| scripts/seo/test-maillage-villes.mts | oui | 4 / 0 | |
| scripts/seo/test-person.mts | oui | 3 / 0 | |
| scripts/seo/test-property-lookup.mts | oui | 3 / 0 | |
| scripts/seo/test-psi-modeles.mts | oui | 1 / 0 | |
| scripts/seo/test-sale-commission.mts | oui | 7 / 0 | |
| scripts/seo/test-sales-summary.mts | oui | 7 / 0 | |
| scripts/seo/test-sales-types.mts | oui | 7 / 0 | |
| scripts/seo/test-sitemap-biens.mts | oui | 7 / 0 | |
| scripts/seo/test-sitemaps.mts | oui | 6 / 0 | |
| scripts/seo/test-social-meta.mts | oui | 1 / 0 | |
| scripts/seo/test-titles.mts | oui | 1 / 0 | |
| scripts/test-acquereurs.mts | oui | 10 / 0 | |
| scripts/test-aide-bo.mts | oui | 41 / 0 | |
| scripts/test-alertes-telephone.mts | oui | 19 / 0 | |
| scripts/test-avis-actions.mts | oui | 18 / 0 | |
| scripts/test-avis-de-valeur.mts | oui | 25 / 0 | |
| scripts/test-backup.mts | oui, À TORT (voir les écarts) | 13 / 0 | |
| scripts/test-bandeaux.mts | oui | 8 / 0 | |
| scripts/test-biens-proximite.mts | oui | 8 / 0 | |
| scripts/test-chantier-admin.mts | oui | 20 / 0 | |
| scripts/test-barriere-ia.mts | oui | 34 / 0 | |
| scripts/test-chantier2a-attaque.mts | oui | 11 / 0 | |
| scripts/test-chantier2a-documents.mts | oui | 15 / 0 | |
| scripts/test-chantier2a-export.mts | oui | 7 / 0 | |
| scripts/test-chantier2a-logique.mts | oui | 21 / 0 | |
| scripts/test-chantier2a-mail.mts | oui | 7 / 0 | |
| scripts/test-chantier2a-sanctions.mts | oui | 12 / 0 | |
| scripts/test-chantier2a-sql.mts | oui | 14 / 0 | |
| scripts/test-chantier2a-versia.mts | oui | 15 / 0 | |
| scripts/test-chantier2b-affaires.mts | oui | 22 / 2 | Contrôle périmé, deux fois : (1) ligne 186, cherche `estDans(LANGUES`, le code utilise la garde plus stricte `estLangueDoc(input.langue)` (app/admin/affaires/actions.ts:369) ; (2) ligne 351, cherche `langueAutorisee(l.code, reglages)`, la page écrit `langueAutorisee(l, reglages)` (app/admin/affaires/[ref]/envoi/page.tsx:44) |
| scripts/test-chantier2b-alertes.mts | oui | 21 / 0 | |
| scripts/test-chantier2b-conformite.mts | oui | 22 / 1 | Contrôle périmé probable, ligne 428 : le rendu affiche bien « Prêt pour un contrôle de l'AED : 1 point sur 9. », seuls des caractères invisibles (espaces insécables) peuvent différer |
| scripts/test-chantier2b-contacts.mts | oui | 24 / 1 | Contrôle périmé, lignes 500 à 502 : il suppose que tout `t("...")` vient de admin_contacts, alors que ListeContactsView.tsx:72-74 lit admin_liste et admin_listes, et MarquagesEmails.tsx:29 admin_emails |
| scripts/test-chantier2b-dossier.mts | oui | 24 / 1 | VRAI DÉFAUT : email_modele, accord_envois, refus_envois et anonymisation (lib/conformite/listes.ts:359, 378-380) n'ont aucune traduction dans admin_listes en fr, en, de ; le journal affiche le code brut (JournalView.tsx:20) |
| scripts/test-confort-visuel.mts | oui | 45 / 6 | VRAIS DÉFAUTS de mise en forme : 13 formats à la main, tableau et th hors AdminTable (ListeContactsView.tsx:265), 228 espaces insécables manquantes dans messages, 3 dans lib/legal/honoraires.ts, 60 mots composés hors TexteEntier |
| scripts/test-connexion-sans-texte-interne.mts | oui | 18 / 0 | |
| scripts/test-contact-complet.mts | oui | 25 / 0 | |
| scripts/test-controle.mts | oui | 15 / 0 | |
| scripts/test-cookie-suivi.mts | oui | 14 / 0 | |
| scripts/test-copie-hors-ligne-kyc.mts | oui | 18 / 0 | |
| scripts/test-correctifs-f.mts | oui | 4 / 0 | |
| scripts/test-correctifs-nuit1.mts | oui | 17 / 0 | |
| scripts/test-corrections-2.mts | oui | 27 / 0 | |
| scripts/test-corrections-3.mts | oui | 23 / 0 | |
| scripts/test-corrections-4.mts | oui | 30 / 0 | |
| scripts/test-corrections-5.mts | oui | 23 / 0 | |
| scripts/test-corrections-controle.mts | oui | 11 / 0 | |
| scripts/test-date-field.mts | oui | 9 / 1 | VRAI DÉFAUT : champs `type="date"` du navigateur hors du composant commun DateField (QuestionView.tsx, 1 ; ListeContactsView.tsx, 2) |
| scripts/test-documents-exacts-kyc.mts | oui | 17 / 1 | Contrôle périmé, ligne 273 : attend le lien `#controles`, DossierView.tsx écrit maintenant `/kyc/controles#section-filtrage` |
| scripts/test-documents-exacts.mts | oui | 18 / 0 | |
| scripts/test-donnees-fictives.mts | oui | ÉCHEC, 40 cas sur 788 fichiers | Surtout fausses alertes (clés techniques `nom:`, adresses `.invalid`, sorties d'essai de scripts/output et docs/*/captures) ; à trancher fichier par fichier |
| scripts/test-elena.mts | oui | 40 / 0 | |
| scripts/test-emails-clients.mts | oui | 15 / 0 | |
| scripts/test-emails-crm-envois.mts | oui | 27 / 0 | |
| scripts/test-emails-crm.mts | oui | 7 / 0 | |
| scripts/test-emails-envois-clients.mts | oui | 28 / 0 | |
| scripts/test-engine.mjs | oui | 16 / 0 | |
| scripts/test-espace-conformite.mts | oui | 19 / 0 | |
| scripts/test-espace-vendeur.mts | oui | 14 / 0 | |
| scripts/test-estimateur-2026-12.mts | oui | 36 / 0 | |
| scripts/test-etape0-compteur.mts | oui | 7 / 0 | |
| scripts/test-etape0-elena.mts | oui | 22 / 0 | |
| scripts/test-etape0-emails.mts | oui | 13 / 0 | |
| scripts/test-etape0-formulaire.mts | oui | 12 / 0 | |
| scripts/test-etape0-preferences.mts | oui | 6 / 0 | |
| scripts/test-etape0-sans-mistral.mts | oui | 7 / 0 | |
| scripts/test-etape0-seo.mts | oui | 6 / 0 | |
| scripts/test-etape0-sql.mts | oui | 6 / 0 | |
| scripts/test-etape1-cache.mts | oui | 10 / 0 | |
| scripts/test-etape1-connexions.mts | oui | 19 / 0 | |
| scripts/test-etape1-donnees.mts | oui | 15 / 0 | |
| scripts/test-etape1-entetes.mts | oui | 15 / 0 | |
| scripts/test-etape1-journal.mts | oui | 17 / 1 | VRAI DÉFAUT : `target_imports_contacts` et `target_crm_contacts` absents de admin_security_journal (fr, en, de) |
| scripts/test-etape1-portes.mts | oui | 27 / 0 | |
| scripts/test-etape1-sql.mts | oui | 10 / 0 | |

## Non lancés

| Script | Raison |
|---|---|
| scripts/seo/test-host-redirect.mts, scripts/seo/test-legacy.mts | ouvrent .env.local (lignes 11 et 12) |
| scripts/seo/test-rendu-build.mjs | demande un build, ouvre .env.local (ligne 147) |
| scripts/test-tout.mjs, test-fuites.mjs, test-etape1-documents.mts, security/test-security.ts, securite/test-attaque-exterieure.mjs | réservés à Julien (consigne 6) |
| scripts/test-etape1-sauvegarde.mts | importe restore-backup.mjs, qui tente d'ouvrir .env.local dès l'import (:30) |
| lib/acquisition/__tests__/country-rules.test.ts | jamais exécutable : ni jest ni vitest installés |

## Écarts à la consigne (faits par cet agent)

1. scripts/test-backup.mts a été lancé alors qu'il charge scripts/restore-backup.mjs, qui tente de lire .env.local. Ce fichier importé n'avait pas été lu avant le lancement : c'est une faute (consigne 6). La sortie dit « injected env (0) from .env.local » : aucune variable chargée, aucune valeur affichée, réseau coupé. Script non relancé depuis.
2. `printf` utilisé dans deux boucles de lancement pour afficher le nom du script et le code de sortie : hors de la liste des usages permis du terminal. Arrêté.
