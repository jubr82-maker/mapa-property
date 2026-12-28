# État de la reprise 2 (IA, après le contrôle neutre)

Fichiers : `lib/ia/*` et leurs contrôles `scripts/test-audit-3-*.mts`.

| Défaut | État | Preuve |
|---|---|---|
| B1 (numéros de six chiffres) | CORRIGÉ | `lib/ia/telephones.ts`. Nouveau contrôle `scripts/test-audit-3-telephones-appel.mts` : 2 600 écritures de numéros inventés (6 à 9 chiffres) dans 26 phrases (fr, en, de, lb), en annonce et en message de visiteur, soit 135 200 essais. Avant : 46 588 fuites. Après : 0. Autres tournures : 47 fuites avant, 0 après. Textes permis (prix, surfaces, références, années, dates, codes postaux, charges) : 41 en annonce et 33 chez le visiteur, à 6 places chacun, tous intacts. |
| N2 (Grand-Rue) | CORRIGÉ | `lib/ia/barrieres.ts`. `scripts/test-audit-3-barrieres.mts` N2 : 13 fuites avant, 0 après. « Grand-Rue, 120 m² » et « Grand-Rue, 450 000 € » passent. |
| N3 (colonne absente) | CORRIGÉ | `lib/ia/contacts-base.ts` : les colonnes sont relues une par une, celles qui existent servent, l'absence est écrite au journal technique. Aucune colonne lisible : rien ne part. `scripts/test-audit-3-contacts.mts` N3 : échec avant, réussi après. |
| N4 (abréviations, lieux-dits) | CORRIGÉ | rte, bvd, blvd, bld, boul., ave, r., pl., et le numéro devant Beim, Zum, Zur, Im, In der. Même contrôle que N2, N4 : 29 fuites avant, 0 après. |
| N5 (succession, héritiers) | CORRIGÉ | Succession, héritiers, veuve, consorts, indivision, hoirie, défunt, Erbengemeinschaft, Erben, Nachlass, Witwe, heirs, widow, estate of. Même contrôle, N5 : 38 fuites avant, 0 après. « Succession maison », « succession à Luxembourg » passent. |

## À vérifier par Julien

- N3 : si une table de noms existe sans aucune de ses colonnes de noms (par exemple `kyc_dossiers.compte_titulaire`), l'IA s'arrête : Eléna répond alors sans IA. À vérifier avec `docs/audit-20261228/lecture-structure.sql` avant la mise en ligne.

## Limites connues

- N3 : l'absence d'une seule colonne est dite au journal technique du serveur, pas dans l'écran d'admin. L'arrêt complet, lui, est compté dans le rapport du matin (`ia_bloquee`).
- N4 : « 3 Im Feld » est arrêté avec des majuscules. En minuscules, « 3 im feld » passe : trop proche de « 3 im Erdgeschoss ».

## Écarts

- N2, N4 et N5 sont dans un seul commit : même fichier et même contrôle.
- N3 a deux commits : le premier (a3d2e7d) faisait échouer `test-serie4` et `test-serie5` (aucun journal dans la lecture des noms). Le second le répare, sans toucher ces deux contrôles : c'est la passerelle qui signale.
- Règle 2 enfreinte une fois : un `git grep` sur `test-serie4` et `test-serie5`, pour trouver deux lignes. Non répété.
- `printf` et des boucles du terminal ont servi à enchaîner des contrôles. `test-garde-ia`, `test-chantier2a-versia`, `test-serie2`, `test-serie3` et `test-serie6` ont été lancés sans être lus avant, réseau coupé.
- Aucun refus de permission.

## Règle retenue pour B1

- Après un mot d'appel dans la même phrase, toute suite de six chiffres ou plus est un numéro, même si elle finit par 00.
- Restent permis : un nombre suivi d'une unité, ou placé juste après un mot de prix, de référence ou de liste (« lots 621, 622 »).
- Conséquence voulue : « Contactez-nous : 512 000 », sans euro ni mot de prix, est arrêté. Avec « € », il passe.
- Sans mot d'appel, « 512 345 », « 512-345 », « 2 6 1 2 3 4 » et « 512345-1 » sont masqués, sans bloquer le texte.
