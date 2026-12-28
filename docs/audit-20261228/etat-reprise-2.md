# État de la reprise 2 (IA, après le contrôle neutre)

Fichiers : `lib/ia/*` et leurs contrôles `scripts/test-audit-3-*.mts`.

| Défaut | État | Preuve |
|---|---|---|
| B1 (numéros de six chiffres) | CORRIGÉ | `lib/ia/telephones.ts`. Nouveau contrôle `scripts/test-audit-3-telephones-appel.mts` : 2 600 écritures de numéros inventés (6 à 9 chiffres) dans 26 phrases (fr, en, de, lb), en annonce et en message de visiteur, soit 135 200 essais. Avant : 46 588 fuites. Après : 0. Autres tournures : 47 fuites avant, 0 après. Textes permis (prix, surfaces, références, années, dates, codes postaux, charges) : 41 en annonce et 33 chez le visiteur, à 6 places chacun, tous intacts. |

## Règle retenue pour B1

- Après un mot d'appel dans la même phrase, toute suite de six chiffres ou plus est un numéro, même si elle finit par 00.
- Restent permis : un nombre suivi d'une unité, ou placé juste après un mot de prix, de référence ou de liste (« lots 621, 622 »).
- Conséquence voulue : « Contactez-nous : 512 000 », sans euro ni mot de prix, est arrêté. Avec « € », il passe.
- Sans mot d'appel, « 512 345 », « 512-345 », « 2 6 1 2 3 4 » et « 512345-1 » sont masqués, sans bloquer le texte.
