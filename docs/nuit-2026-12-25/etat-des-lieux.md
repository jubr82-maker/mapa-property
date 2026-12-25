# État des lieux ciblé, nuit du 25/12/2026

Départ : commit `8d34d3a` (dernière production). Sauvegarde : tag `avant-nuit-20261225` et `~/Projects-Claude/sauvegardes/avant-nuit-20261225.bundle`. Branche : `nuit-2026-12-25-vendeurs`.
183 fichiers non suivis, restes d'anciens chantiers, laissés en place et hors des commits (accord de Julien le 25/12).

Tout ce qui suit est VÉRIFIÉ par lecture du code, sauf mention contraire. Aucune base, aucun admin réel n'a été ouvert.

| Élément | État | Preuve |
|---|---|---|
| Contrôle de fuite quotidien | Existe | `lib/security/controle-fuite.ts:33` (6 contrôles), lancé par `lib/pilotage/daily-task.ts` |
| Rapport du jour par e-mail | Existe | `lib/security/rapport-quotidien.ts:428` |
| Alertes immédiates par e-mail | Existe (export, fiche piège, IA bloquée, fuite, nouvel appareil, rafale d'échecs) | `lib/security/alertes-securite.ts`, `lib/pilotage/alerts.ts` |
| Alerte « Vu », « Résolu », répétition, relais vers Frédéric | Absent | aucune table ni page |
| Alerte si la sauvegarde échoue ou si le contrôle quotidien n'a pas tourné | Partiel : visible dans l'e-mail du matin seulement. Si la tâche du matin ne tourne pas, rien ne part | `lib/pilotage/daily-task.ts` |
| Manifeste « standalone » de l'admin | Existe | `app/admin/manifest.webmanifest/route.ts` |
| Service worker et notifications | Absent | aucun `serviceWorker`, `vapid` ni `push` dans le code |
| Appels à une IA | 4 fonctions du site, une seule sortie réseau | `lib/claude/client.ts:74` ; détail dans `donnees-envoyees-aux-ia.md` |
| Anciens scripts Mistral lancés à la main | Existent, contournent la sortie unique | `scripts/regen-apimo-descriptions.mjs`, `scripts/translate-existing-offmarket.mjs` |
| Parcours d'estimation | Existe (une question par écran) | `components/forms/EstimateQuestionnaire.tsx` |
| Mesure des étapes de l'estimation | Partiel : seul le calcul final est mesuré, pas les abandons | `components/forms/EstimateQuestionnaire.tsx:376` |
| Adresse exacte dans l'estimateur | Absent : seule la localité est demandée, alors que la mission la dit « obligatoire » | `components/forms/estimate-questionnaire-logic.ts` (étape `lieu`) |
| Question « quand vendre », prix d'achat, relances vendeur, « Parti ailleurs » | Absent | |
| Données officielles de prix | Existe (Observatoire, actes et annonces, licence CC0) | `lib/data/luxembourg-prices.ts`, `lib/data/observatoire-appartements-2026t2.json` |
| Import manuel de l'Observatoire dans l'admin | Absent | |
| Formulaire acquéreur (avant-première) | Partiel : budget et recherche en texte libre, donc impossibles à croiser | `components/forms/WaitlistForm.tsx`, `app/api/liste-attente/route.ts` |
| Croisement biens et contacts | Existe (8 km, score de 50 %) | `lib/crm/croisements.ts:58` |
| Avant-première de 24 h, e-mail préparé à valider | Existe | `app/admin/emails/actions.ts:179`, table `bien_avant_premiere` (SQL 60) |
| Blocage réel de la publication pendant 24 h | Partiel : la date est notée, la publication reste possible | `app/admin/properties/actions.ts:132` |
| Désinscription en un geste | Existe | `app/api/garder-contact/un-clic/[jeton]/route.ts` |
| Fiche « Rendez-vous vendeur » anonyme | Absent | |
| Module de publications réseaux sociaux | Absent | |
| Vues par bien sur le site | Existe | table `property_views`, `app/api/track/route.ts:80` |
| Suivi des visites et avis des visiteurs | Absent | |
| Vues Immotop | Absent | |
| Espace vendeur | Absent | |

Numérotation SQL : le dernier est le SQL 61 (`docs/emails-clients/sql-propose.sql`). Les nouveaux commencent à 62, dans `supabase/manual`.

Frédéric n'a pas de compte administrateur : `lib/admin/admin-emails.ts` ne contient que les deux adresses de Julien. Il ne pourra recevoir de notification que lorsqu'il en aura un ; d'ici là, le relais se fait par e-mail.
