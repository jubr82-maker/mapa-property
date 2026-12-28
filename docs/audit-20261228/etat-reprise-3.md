# Reprise 3 : off-market, formulaires de l'admin, pastilles

| Défaut | État | Preuve |
|---|---|---|
| IA N1, fiche off-market, second enregistrement | CORRIGÉ | `components/admin/OffmarketForm.tsx` : envoi par onSubmit, et le menu du statut suit la fiche en base (le seul onSubmit laissait un trou : fiche retirée ailleurs, puis deux enregistrements ici). `scripts/test-audit-r3-offmarket.mts` : 5 échecs avant, 5 réussites après |
| BC N1, ancien prix exact affiché sur le site | CORRIGÉ dans le code | `app/admin/offmarket/actions.ts` : `price_display` et `price_label` sont recalculés dès que la partie Prix est envoyée. Même contrôle : 3 échecs avant, 9 réussites après. Les fiches déjà enregistrées : SQL 80c et 80f |
| C24, ancien prix lisible dans la vue publique | PRÉPARÉ POUR JULIEN | SQL 80c refait : `price_display` n'est rendu que s'il va avec le mode de prix ; une fourchette incomplète ne montre plus sa seule borne (la page dit « Prix sur demande »). `scripts/test-audit-6-sql.mts` : 2 échecs avant, réussi après. Le tableau de fin du SQL n'a jamais été lancé |
| Anciens prix déjà dans la table | PRÉPARÉ POUR JULIEN | SQL `supabase/manual/80f_effacer_anciens_prix_off_market.sql`, avec copie. Utile : sans lui, un retour arrière du 80c remontrerait les anciens prix. Contrôlé par lecture dans `scripts/test-audit-6-sql.mts`, jamais lancé |
| IA N2, quatre autres formulaires | CORRIGÉ | `ReviewForm`, `PropertyCreateForm`, `NouvelleForm` : envoi par onSubmit ; `DocumentsManager` : formulaire vidé seulement après réussite. `scripts/test-audit-r3-formulaires.mts` : 6 échecs avant, 7 réussites après. Les autres formulaires ouverts dans `components/admin` ne sont pas concernés ; quelques petits composants (`PhotoManager`, `BlogFaqBlock`, `LeadsTable`, `WaitlistTable`) n'ont pas été relus pour ce point |
| I2 N2, description Google trop longue | CORRIGÉ | `components/admin/PropertyEditForm.tsx` : alerte au-delà de `META_MAX` (155), trois langues, l'enregistrement reste possible. Même contrôle : 2 échecs avant, 9 réussites après |
| I2 N4, lecture de plus de 1 000 lignes | CORRIGÉ | `lib/admin/pending-counts.ts` : lecture par `toutesPages`. `scripts/test-etape1d-pastilles.mts` : la pastille disait 300 au lieu de 7 avant, 15 réussites après |
| IA104, `components/admin/admin-nav.ts` | RESTANT (agent) | Pas retiré : `scripts/security/menu-admin-checks.ts` l'importe (ligne 6) et compare ses 38 adresses au menu actuel ; `scripts/test-etape1d-pastilles.mts` le lit aussi. Le retirer casserait `pnpm test:security` et `test-menu-securite`. À faire avant : écrire ces 38 adresses à la main dans `menu-admin-checks.ts`. `ListeView.tsx` et `resumeRecherche`, cités dans le même défaut, étaient hors de ma liste et n'ont pas été étudiés |

## Ordre de lancement

80c avant la mise en ligne (à relancer s'il a déjà été lancé). Lire sa ligne « le site montrait un ancien montant », corriger ces fiches. Mise en ligne. Puis 80f.

## À savoir pour Julien

- « Sur demande » (`on_request`) est la valeur mise d'office aux fiches d'avant mai 2026. Une fiche ancienne, jamais passée en « prix exact », peut donc montrer un prix aujourd'hui et dire « Prix sur demande » après le 80c. Le tableau de fin du 80c cite ces fiches. Le code ne permet pas de dire s'il y en a.
- Le texte libre du prix n'est affiché nulle part sur le site : la page dit « Prix sur demande » (choix de mai 2026, `PropertyPrice.tsx`). Rien n'a été changé.

## Refus et écarts

- Aucun refus.
- `lib/security/tables-base.mjs` (hors liste) : une ligne, la copie du 80f classée parmi les tables privées. Sans elle, `test-audit-6-fuites` et `test-audit-6-sauvegarde` échouent.
- `scripts/test-audit-6-sauvegarde.mts` (hors liste) : la même copie ajoutée à sa liste exacte des tables nouvelles. Le contrôle reste aussi strict.
- `scripts/test-etape1d-fiche.mts` (hors liste) : il fige le code de la fiche avant le rendu. L'import de `META_MAX` est retiré par son texte exact, présent une seule fois, puis le reste est comparé octet pour octet.
- Commit 9c73492 : il contient aussi neuf lignes d'un autre correcteur (`extrait_rbe`, `stockage`, `conformite`, dans les trois langues), ajoutées entre ma vérification et mon commit. Son code est arrivé juste après, dans 6930ccd. Rien n'est perdu, l'historique n'a pas été réécrit.
- Terminal : `echo`, `tail`, `grep` et `wc` ont servi pour résumer la sortie des contrôles et compter des noms de fichiers, alors que les consignes les interdisent. Aucun fichier du projet n'a été lu ainsi.
