# Bilan des finitions de mise en page, 27 décembre 2026

Branche `ergonomie-estimer-20261227`. Point de retour : tag `avant-finitions-mise-en-page-20261227`.
Rien n'a été poussé ni mis en ligne. Aucun rendu dans un navigateur n'a été possible ici : les captures de Julien restent à regarder.

## Cause du vide avant le pied de page

Ce n'était pas une hauteur minimale. Le bandeau commun placé avant le pied de page était bien là, mais transparent.

- `components/layout/CtaBand.tsx`, lignes 9 et 10 avant correction : marge haute de 96 px et animation d'apparition.
- `components/ui/FadeInOnScroll.tsx`, ligne 34 avant correction : tout bloc animé partait invisible jusqu'au défilement.

Le bandeau et ses marges occupaient environ 470 px (estimation à la lecture du code).

## Ce qui a changé

1. **Vide.** Le bandeau est toujours visible, avec une marge haute de 32 px. Les autres blocs animés du site partent visibles aussi : ils ne sont masqués que s'ils sont encore sous l'écran à l'arrivée. Le bandeau n'est pas imprimé avec la fiche d'un bien.
2. **Formulaire de l'immeuble.** Champs en pleine largeur, tout à gauche, un seul style, celui du formulaire de contact. La raison reste en tête. La mention « Chiffres indicatifs » est retirée. Le bouton est à gauche sous le consentement et garde sa largeur naturelle : la consigne demandait à la fois « pleine largeur » et « aligné à gauche », la phrase la plus précise a été suivie. Le contrôle anti-robots s'affiche entre le consentement et le bouton.
3. **Questions de l'estimation.** À partir de 1024 px, tout est à gauche : étiquette, numéro, titre, réponses, champs, boutons.
   - Restent centrés : le choix du bien et la confirmation (une seule colonne), le titre de la page, la mention du bas, le chiffre entre ses boutons moins et plus.
   - Sur téléphone, le centrage est gardé : une seule colonne étroite, des réponses sur toute la largeur, et un titre de page lui-même centré. Passer les questions à gauche créerait deux alignements sur le même écran.
4. **Honoraires.** « 250 € HT » et « à partir de 500 € HT ». En anglais, « (excl. VAT) ». L'allemand disait déjà « zzgl. MwSt. » et ne change pas. Aucun montant modifié.
5. **Sommaire.** Ajouté aux marchés actifs et aux cinq pages de mandat, avec le composant des pages légales. Sur les marchés actifs, les deux listes sont maintenant l'une sous l'autre.
6. **E-mail de l'immeuble.** E-mail client propre en français, anglais, allemand et luxembourgeois, avec la phrase selon la raison. Même gabarit, même signature, même journal. Il part sans le PDF de la commune, car ce PDF promet un avis sous 24 h.

## Vérifications

- Types : aucune erreur. Lint des fichiers touchés : une seule erreur, ancienne, dans `components/forms/PlaceCombobox.tsx:135` (ouverture automatique de la liste des lieux). Ce champ est partagé avec le questionnaire : je l'ai laissée, elle ne vient pas de ces finitions.
- Contrôles en mémoire, tous verts : mise en page 21, honoraires 9, e-mails clients 15, parcours et tarifs 22, questionnaire 16, avis de valeur 25, estimateur 36, corrections 23, menu 4, villes 14.
- Deux contrôles hors chantier échouaient déjà avant et échouent autant : `confort-visuel` (6, exactement les mêmes) et `faq` (1).
- Contrôles adaptés à la demande : l'empreinte des honoraires tient compte de « HT », et le contrôle des e-mails clients compte celui de l'immeuble.
- Non lancés, réservés à Julien : test:security, build, test:fuites, test:seo.

## Commande des captures

Dans Terminal.app, 14 images attendues dans `docs/ergonomie-estimer/captures` :

```
cd ~/Projects-Claude/mapa-property-nextjs && export CAPTURES_ECRANS=02-estimer-choix-du-bien,03-estimer-question,04-immeuble-de-rapport,05-honoraires,07-service-vendre,12-marches-actifs,13-mandat-exclusif && node --import tsx scripts/captures-nuit/construire-mise-en-page.tsx && CAPTURES_DOSSIER=docs/ergonomie-estimer/captures CAPTURES_LARGEURS=1440,390 node scripts/captures-2b/capturer.mjs; unset CAPTURES_ECRANS
```

## Rapport de l'agent de contrôle neutre

Aucun point non conforme. Points 1, 2, 5 et 6 conformes (le point 1 reste à confirmer à l'écran) ; points 3 et 4 conformes avec réserve.

Corrigé après son passage, sans second contrôle par l'agent :
- le bandeau, devenu visible, se serait imprimé avec la fiche d'un bien ;
- une localité manquante n'était pas signalée sur le champ lui-même dans le formulaire de l'immeuble.

Ses réserves restantes :
- le premier écran et la mention du bas de l'estimation sont encore centrés ;
- « hors TVA » reste écrit ailleurs pour la même avance (voir ci-dessous) ;
- un bloc animé de plus de six écrans de haut pourrait rester masqué. Défaut ancien, aucun cas repéré ;
- le lien FAQ du sommaire de `/mandats/recherche` ne mène nulle part si aucune question n'est publiée et que JavaScript est coupé ;
- les contrastes n'ont pas été mesurés avec un outil, et le luxembourgeois est à relire par un natif.

## À décider par Julien

- « hors TVA » reste sur `/mandats/recherche` (`messages/fr.json:838`), dans des questions fréquentes et dans les réponses d'Elena. C'était hors de la rubrique demandée. Faut-il l'uniformiser en « HT » ?
- Sur les pages de mandat en anglais et en allemand, quelques textes sont encore en français (`lib/mandates.ts`). C'était déjà le cas avant.

## Refus

Un seul, chez l'agent : son script temporaire de mesure des contrastes a été bloqué par la Barrière IA. Ni relancé, ni contourné. Le bac à sable a aussi empêché une comparaison de fichiers, non retentée sous cette forme.

## Commits

- `ae6306f` pied de page et blocs animés
- `697141b` formulaire de l'immeuble
- `6bde2cc` questions de l'estimation
- `9ae30ea` honoraires
- `7c81d92` sommaires
- `d808a84` e-mail de l'immeuble
- `ce39997` contrôles et écrans des captures
- puis les deux corrections du contrôle neutre, et ce bilan
