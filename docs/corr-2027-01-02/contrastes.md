# Couples de contraste corrigés, avant et après

Deux séries : 954 couples trouvés d'abord sur les nouveaux écrans, puis 254 de plus quand le test a été étendu à tous les écrans sans numéro du menu de l'admin.

## Deuxième série : 254 couples (104 en Sapin, 75 en Chaux, 75 en Gris clair)

Ici les couples sont réunis par défaut, pas un par un. « Après » : le rapport exact est donné quand il a été relevé ; sinon, c'est le test, qui échoue sous 4,5, qui fait preuve.

| Écrans | Élément | Avant | Correction | Après |
|---|---|---|---|---|
| Blog, Off-market, Avis | bouton cuivre à texte blanc | 1,99 (4,42 souris posée) | texte sapin, fond crème souris posée | 8,09 (4,5 au moins souris posée) |
| Protection des noms (Sapin) | textes du menu, pris dans le fond clair de la page | 4,32 et 4,46 | le menu garde son propre fond | 4,5 au moins |
| Conformité | pastille orange désactivée | 1,91 et 1,89 | fond neutre, texte du thème | 4,5 au moins |
| Protection des noms | bouton désactivé, souris posée | 1,11, 1,04 et 1,05 | un bouton désactivé ne change plus de couleur sous la souris | 4,5 au moins |
| Estimations | lien bronze, souris posée | 3,56 et 3,95 | texte à l'encre, souligné | 4,5 au moins |

## Troisième série, après la relecture neutre

Quand le test a été étendu aux pages à numéro (fiches, dossiers, questions du parcours) :

| Écrans | Élément | Avant | Correction | Après |
|---|---|---|---|---|
| Récapitulatif du parcours KYC | puces, 24 couples par thème | 1,09 au calcul. À l'écran la puce était lisible : son fond était dessiné par un décor que le calcul ne voit pas | un vrai fond, même aspect | 4,5 au moins |
| Ancien admin | bouton cuivre, souris posée | texte blanc sur cuivre, trouvé par lecture, hors du champ du test | fond cuivre et texte sapin posés ensemble | vérifié dans la feuille de style, pas à l'écran |

## Première série : 954 couples

Une ligne réunit le même élément dans plusieurs états et sur plusieurs écrans.

| Thème | Élément | États | Écrans | Avant | Après |
|---|---|---|---|---|---|
| sapin | `.a27-compte button.inline-flex.items-center.gap-2` | désactivé, désactivé, souris posée | ordinateur | #8F8C80 sur #32332B = 3.80 | #F6EFDD sur #3D3F35 = 9.36 |
| sapin | `input.a27-saisie[text]` | normal, souris posée, touche enfoncée, curseur, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #111111 sur #34362C = 1.53 | #F6EFDD sur #49493E = 7.92 |
| sapin | `input.a27-saisie[text]` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #111111 sur #34362C = 1.53 | #F6EFDD sur #3D3F35 = 9.36 |
| sapin | `input.a27-saisie[search]` | normal, souris posée, touche enfoncée, curseur, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #111111 sur #34362C = 1.53 | #F6EFDD sur #3E3F35 = 9.27 |
| sapin | `input.a27-saisie[search]` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #111111 sur #34362C = 1.53 | #F6EFDD sur #3D3F35 = 9.36 |
| sapin | `select.a27-saisie` | normal, souris posée, touche enfoncée, curseur, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #111111 sur #34362C = 1.53 | #F6EFDD sur #49493E = 7.92 |
| sapin | `select.a27-saisie` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #111111 sur #34362C = 1.53 | #F6EFDD sur #3D3F35 = 9.36 |
| sapin | `.a27-saisie option` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | liste de choix sans fond à elle | #1F221A sur #FAF5E9 = 14.83 |
| sapin | `.a27-scene a.k-btn` | aria-disabled=true, aria-disabled=true, souris posée | ordinateur, petit ordinateur, téléphone | #FCFAF3 sur #918E88 = 3.11 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene a.k-btn.k-btn-ghost` | aria-disabled=true, aria-disabled=true, souris posée | ordinateur, petit ordinateur, téléphone | #918E88 sur #FAF5E9 = 2.99 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene select.block.w-full.rounded-md` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #FAFAFA = 3.63 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene option` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | liste de choix sans fond à elle | #1F221A sur #FAF5E9 = 14.83 |
| sapin | `.a27-scene optgroup` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | liste de choix sans fond à elle | #1F221A sur #FAF5E9 = 14.83 |
| sapin | `.a27-scene button.rounded-full.border.px-4` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #F5F5F5 = 3.48 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene select.mt-1.block.w-full` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #FAFAFA = 3.63 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene input.block.w-full.rounded-md[number]` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #FAFAFA = 3.63 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene span.font-display.font-bold` | normal, curseur, désactivé, data-a27-repliee, aria-pressed=true, souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur, téléphone | #A0A0A0 sur #FFFFFF = 2.62 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene span.font-display.font-bold` | souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur | #A0A0A0 sur #F7F8F9 = 2.47 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene span.font-display.italic` | normal, curseur, désactivé, data-a27-repliee, aria-pressed=true, souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur, téléphone | #A0A0A0 sur #FFFFFF = 2.62 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene span.font-display.italic` | souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur | #A0A0A0 sur #F7F8F9 = 2.47 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene button.rounded-full.bg-ink.px-4` | souris posée, touche enfoncée, data-a27-repliee, souris posée | ordinateur, petit ordinateur | #FAF5E9 sur #E0AF6E = 1.83 | #1F221A sur #E0AF6E = 8.09 |
| sapin | `.a27-scene button.rounded-full.bg-ink.px-4` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #F8F5EF sur #838383 = 3.48 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene button.rounded-full.bg-ink.px-4` | désactivé, souris posée | ordinateur, petit ordinateur | #F8F5EF sur #EBD2B2 = 1.34 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene button.rounded-full.border.border-[#3D4F63]/30` | normal, souris posée, touche enfoncée, curseur, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #F5F5F5 = 3.48 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene button.rounded-full.border.border-[#3D4F63]/30` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #817E79 sur #F1ECE0 = 3.41 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene span` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #FDFAF4 sur #86837D = 3.63 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene button.rounded-full.bg-[#3D4F63].px-5` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #FFFFFF sur #888888 = 3.54 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `.a27-scene a.mt-4.inline-flex.min-h-11` | souris posée, touche enfoncée, data-a27-repliee, souris posée | ordinateur, petit ordinateur | #E0AF6E sur #FFFFFF = 1.99 | #111111 sur #FFFFFF = 18.88 |
| sapin | `textarea.a27-saisie` | normal, souris posée, touche enfoncée, curseur, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #111111 sur #3F4035 = 1.80 | #F6EFDD sur #49493E = 7.92 |
| sapin | `textarea.a27-saisie` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #111111 sur #3F4035 = 1.80 | #F6EFDD sur #3D3F35 = 9.36 |
| sapin | `.a27-scene a.k-btn.mt-4` | aria-disabled=true, aria-disabled=true, souris posée | ordinateur, petit ordinateur, téléphone | #FFFFFF sur #949494 = 3.04 | #1F221A sur #E0DCD0 = 11.73 |
| sapin | `input.a27-saisie[time]` | normal, souris posée, touche enfoncée, curseur, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #111111 sur #3F4035 = 1.80 | #F6EFDD sur #49493E = 7.92 |
| sapin | `input.a27-saisie[time]` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #111111 sur #3F4035 = 1.80 | #F6EFDD sur #3D3F35 = 9.36 |
| sapin | `.a27-compte button.inline-flex.items-center.gap-2` | désactivé, désactivé, souris posée | petit ordinateur, téléphone | #8B897C sur #292C23 = 4.01 | #F6EFDD sur #3D3F35 = 9.36 |
| chaux | `.a27-compte button.inline-flex.items-center.gap-2` | désactivé, désactivé, souris posée | ordinateur | #918E81 sur #35372D = 3.70 | #F6EFDD sur #3D3F35 = 9.36 |
| chaux | `.a27-saisie option` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | liste de choix sans fond à elle | #1F221A sur #FFFDF8 = 15.87 |
| chaux | `.a27-scene a.k-btn` | aria-disabled=true, aria-disabled=true, souris posée | ordinateur, petit ordinateur, téléphone | #FFFEFB sur #949390 = 3.05 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene a.k-btn.k-btn-ghost` | aria-disabled=true, aria-disabled=true, souris posée | ordinateur, petit ordinateur, téléphone | #949390 sur #FFFDF8 = 3.03 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene select.block.w-full.rounded-md` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #FAFAFA = 3.63 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene option` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | liste de choix sans fond à elle | #1F221A sur #FFFDF8 = 15.87 |
| chaux | `.a27-scene optgroup` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | liste de choix sans fond à elle | #1F221A sur #FFFDF8 = 15.87 |
| chaux | `.a27-scene button.rounded-full.border.px-4` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #F5F5F5 = 3.48 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene select.mt-1.block.w-full` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #FAFAFA = 3.63 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene input.block.w-full.rounded-md[number]` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #FAFAFA = 3.63 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene span.font-display.font-bold` | normal, curseur, désactivé, data-a27-repliee, aria-pressed=true, souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur, téléphone | #A0A0A0 sur #FFFFFF = 2.62 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene span.font-display.font-bold` | souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur | #A0A0A0 sur #F7F8F9 = 2.47 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene span.font-display.italic` | normal, curseur, désactivé, data-a27-repliee, aria-pressed=true, souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur, téléphone | #A0A0A0 sur #FFFFFF = 2.62 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene span.font-display.italic` | souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur | #A0A0A0 sur #F7F8F9 = 2.47 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene button.rounded-full.bg-ink.px-4` | souris posée, touche enfoncée, data-a27-repliee, souris posée | ordinateur, petit ordinateur | #FFFDF8 sur #E0AF6E = 1.96 | #1F221A sur #E0AF6E = 8.09 |
| chaux | `.a27-scene button.rounded-full.bg-ink.px-4` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #FAF9F7 sur #838383 = 3.60 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene button.rounded-full.bg-ink.px-4` | désactivé, souris posée | ordinateur, petit ordinateur | #FAF9F7 sur #EBD2B2 = 1.39 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene button.rounded-full.border.border-[#3D4F63]/30` | normal, souris posée, touche enfoncée, curseur, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #F5F5F5 = 3.48 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene button.rounded-full.border.border-[#3D4F63]/30` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #838280 sur #F5F4EF = 3.47 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene span` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #FFFEFC sur #888785 = 3.56 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene button.rounded-full.bg-[#3D4F63].px-5` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #FFFFFF sur #888888 = 3.54 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-scene a.mt-4.inline-flex.min-h-11` | souris posée, touche enfoncée, data-a27-repliee, souris posée | ordinateur, petit ordinateur | #E0AF6E sur #FFFFFF = 1.99 | #111111 sur #FFFFFF = 18.88 |
| chaux | `.a27-scene a.k-btn.mt-4` | aria-disabled=true, aria-disabled=true, souris posée | ordinateur, petit ordinateur, téléphone | #FFFFFF sur #949494 = 3.04 | #1F221A sur #E4E3DD = 12.53 |
| chaux | `.a27-bloc span.k-note` | normal, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #E0AF6E sur #F6F2E9 = 1.79 | #1F221A sur #F6F2E9 = 14.48 |
| chaux | `.a27-compte button.inline-flex.items-center.gap-2` | désactivé, désactivé, souris posée | petit ordinateur, téléphone | #8B897C sur #292C23 = 4.01 | #F6EFDD sur #3D3F35 = 9.36 |
| gris | `.a27-compte button.inline-flex.items-center.gap-2` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #8B897C sur #292C23 = 4.01 | #F6EFDD sur #3D3F35 = 9.36 |
| gris | `.a27-saisie option` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | liste de choix sans fond à elle | #111111 sur #FFFDF8 = 18.58 |
| gris | `.a27-scene a.k-btn` | aria-disabled=true, aria-disabled=true, souris posée | ordinateur, petit ordinateur, téléphone | #FFFEFB sur #949390 = 3.05 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene a.k-btn.k-btn-ghost` | aria-disabled=true, aria-disabled=true, souris posée | ordinateur, petit ordinateur, téléphone | #949390 sur #FFFDF8 = 3.03 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene select.block.w-full.rounded-md` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #FAFAFA = 3.63 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene option` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | liste de choix sans fond à elle | #111111 sur #FFFDF8 = 18.58 |
| gris | `.a27-scene optgroup` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | liste de choix sans fond à elle | #111111 sur #FFFDF8 = 18.58 |
| gris | `.a27-scene button.rounded-full.border.px-4` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #F5F5F5 = 3.48 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene select.mt-1.block.w-full` | normal, souris posée, touche enfoncée, curseur, désactivé, désactivé, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #FAFAFA = 3.63 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene input.block.w-full.rounded-md[number]` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #FAFAFA = 3.63 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene span.font-display.font-bold` | normal, curseur, désactivé, data-a27-repliee, aria-pressed=true, souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur, téléphone | #A0A0A0 sur #FFFFFF = 2.62 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene span.font-display.font-bold` | souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur | #A0A0A0 sur #F7F8F9 = 2.47 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene span.font-display.italic` | normal, curseur, désactivé, data-a27-repliee, aria-pressed=true, souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur, téléphone | #A0A0A0 sur #FFFFFF = 2.62 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene span.font-display.italic` | souris posée, touche enfoncée, désactivé, souris posée, data-a27-repliee, souris posée, aria-pressed=true, souris posée | ordinateur, petit ordinateur | #A0A0A0 sur #F7F8F9 = 2.47 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene button.rounded-full.bg-ink.px-4` | souris posée, touche enfoncée, data-a27-repliee, souris posée | ordinateur, petit ordinateur | #FFFDF8 sur #E0AF6E = 1.96 | #1F221A sur #E0AF6E = 8.09 |
| gris | `.a27-scene button.rounded-full.bg-ink.px-4` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #FAF9F7 sur #838383 = 3.60 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene button.rounded-full.bg-ink.px-4` | désactivé, souris posée | ordinateur, petit ordinateur | #FAF9F7 sur #EBD2B2 = 1.39 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene button.rounded-full.border.border-[#3D4F63]/30` | normal, souris posée, touche enfoncée, curseur, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #838383 sur #F5F5F5 = 3.48 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene button.rounded-full.border.border-[#3D4F63]/30` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #838280 sur #F5F4EF = 3.47 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene span` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #FFFEFC sur #888785 = 3.56 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene button.rounded-full.bg-[#3D4F63].px-5` | désactivé, désactivé, souris posée | ordinateur, petit ordinateur, téléphone | #FFFFFF sur #888888 = 3.54 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-scene a.mt-4.inline-flex.min-h-11` | souris posée, touche enfoncée, data-a27-repliee, souris posée | ordinateur, petit ordinateur | #E0AF6E sur #FFFFFF = 1.99 | #111111 sur #FFFFFF = 18.88 |
| gris | `.a27-scene a.k-btn.mt-4` | aria-disabled=true, aria-disabled=true, souris posée | ordinateur, petit ordinateur, téléphone | #FFFFFF sur #949494 = 3.04 | #111111 sur #E2E1DC = 14.41 |
| gris | `.a27-bloc span.k-note` | normal, souris posée, data-a27-repliee, data-a27-repliee, souris posée | ordinateur, petit ordinateur, téléphone | #E0AF6E sur #FAF8F3 = 1.88 | #111111 sur #FAF8F3 = 17.79 |
