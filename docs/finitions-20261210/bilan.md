# Finitions visuelles avant mise en ligne : bilan (10 décembre 2026)

Branche `chantier2b-20261210`. Sauvegarde : tag `avant-finitions-20261210`, bundle `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-avant-finitions-20261210.bundle` (vérifié). Rien poussé, rien mis en ligne, aucun SQL, aucune variable Vercel, aucun navigateur ouvert.

**Fait**
- Outil de contrôle : plus aucun accès à l'admin réel. Modes « connexion » et « admin », session et liste des pages admin retirés ; « tout » = site public + écrans fictifs ; toute requête vers /admin est bloquée. `capturer-existant.mjs` (captures de l'admin réel) est vidé : sa suppression m'a été refusée, tu peux le supprimer. Garde-fou : `scripts/test-regle-admin.mts`.
- Fausses alertes : éléments cachés (sous-menus) ignorés ; `data-defilement="voulu"` à 4 endroits du code seulement (carrousels des avis et des biens, bande des coups de cœur, ruban d'état des photos), chacun expliqué dans le code. Le ruban d'état pouvait couper son texte sur les cartes basses du téléphone (470 à 640 px) : corrigé. Coups de cœur : sur un écran bas (1366 x 768), plus d'épinglage, pour ne pas couper le bas des cartes. Liste des pages corrigée.
- Menu du haut : complet à partir de 1680 px, burger en dessous. Calcul en allemand (police Archivo mesurée) : gauche 386 px, droite 480 + 8 + 113 = 601 px, logo 362 + 96 px, espaces 64 px, marges 80 px : 1 589 px. Seuil 1680 px, soit 91 px de marge. À 1440 px, le menu passe donc en burger dans les 3 langues.
- Filtres de Biens et recherche de l'accueil à la ligne, titres des tuiles à taille adaptée, Contact sans débordement à 390 px.
- Mots composés entiers (`TexteEntier`) sur 30 fichiers publics ; un mot trop long se coupe à un trait d'union. Espaces insécables : 529 textes de traduction et 195 lignes de textes de pages (mentions, honoraires, aides, frais par pays, villes) ; contrôle statique étendu, 0 restant.
- Admin : grille KYC, formats « PDF à remplir », dates des listes de sanctions, noms et montants entiers. Journal des e-mails : colonne Origine (la colonne `source` existe, SQL 46), types et motifs en clair, échecs en rouge. Écran fictif `sante-emails` ajouté ; 30 écrans régénérés.
- Vérifications : tsc 0 erreur ; tous les tests verts (2 lanceurs bloqués par le bac à sable passent en direct, 54/54 et 25/25) ; sécurité 856/856 ; aucun slug ni adresse publique changé.

**Pas fait**
- `pnpm build` : compile et TypeScript OK, puis arrêt à la génération des pages. Elle lit les biens publiés dans la vraie base (données publiques, pas l'admin), et le bac à sable a bloqué cette requête. Lance `pnpm build` toi-même.
- Restent sans espaces insécables, volontairement : FAQ des pages (recopiée en base, SQL 24 et 36), modèle d'annonce, réponses d'Elena (SQL 37). Il faudrait un SQL.

**À vérifier à l'œil** : le menu en burger à 1440 px (si tu préfères le menu complet, il faut réduire l'espace autour du logo) ; l'accueil à 1024 et 390 px ; un bien « Sous compromis » sur téléphone ; la page Santé > E-mails.

Dans un premier onglet : `cd ~/Projects-Claude/mapa-property-nextjs && pnpm dev -p 3100`. Puis, dans un second onglet :

`cd ~/Projects-Claude/mapa-property-nextjs && node --import tsx scripts/captures-2b/construire.tsx && node scripts/controle-visuel/controler.mjs tout; pbcopy < docs/confort-visuel/rapport.md`
