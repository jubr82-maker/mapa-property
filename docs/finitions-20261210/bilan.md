# Finitions visuelles avant mise en ligne : bilan (10 décembre 2026)

Branche `chantier2b-20261210`. Sauvegarde : tag `avant-finitions-20261210`, bundle `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-avant-finitions-20261210.bundle` (vérifié). Rien poussé, rien mis en ligne, aucun SQL, aucune variable Vercel, aucun navigateur ouvert.

**Fait**
- Outil de contrôle : plus aucun accès à l'admin réel. Modes « connexion » et « admin », session et liste des pages admin retirés ; « tout » = site public + écrans fictifs ; requêtes vers /admin bloquées. Garde-fou : `scripts/test-regle-admin.mts`. `capturer-existant.mjs` est vidé (suppression refusée) : tu peux le supprimer.
- Fausses alertes : éléments cachés (sous-menus) ignorés ; `data-defilement="voulu"` à 4 endroits seulement (avis, carrousel des biens, bande des coups de cœur, ruban d'état), chacun expliqué dans le code. Le ruban pouvait couper son texte sur les cartes basses du téléphone : corrigé. Coups de cœur : plus d'épinglage sur un écran bas.
- Menu du haut complet à partir de 1680 px, burger en dessous. Calcul en allemand (police mesurée) : gauche 386 px, droite 480 + 8 + 113 = 601 px, logo 362 + 96, espaces 64, marges 80 : 1 589 px, donc 91 px de marge.
- Filtres de Biens et recherche de l'accueil à la ligne, titres des tuiles à taille adaptée, Contact sans débordement à 390 px.
- Mots composés entiers (`TexteEntier`) sur une quarantaine de fichiers publics. Espaces insécables : 529 textes de traduction, 195 lignes de textes de pages, FAQ lues en base corrigées à l'affichage. Contrôle statique étendu : 0 restant.
- Admin : grille KYC, « PDF à remplir », dates des sanctions, noms et montants entiers. Journal des e-mails : colonne Origine (colonne `source` présente, SQL 46), types et motifs en clair, échecs en rouge. Écran fictif `sante-emails` ajouté, écrans régénérés.
- tsc 0 erreur ; tous les tests verts (2 lanceurs bloqués par le bac à sable passent en direct, 54/54 et 25/25) ; sécurité 856/856 avant mon essai de build ; aucun slug ni adresse publique changé. Relecture neutre faite, ses points corrigés.

**Pas fait**
- `pnpm build` : compilation et TypeScript OK, mais la génération des pages lit les biens publiés dans la vraie base, requête bloquée par le bac à sable. Ce build incomplet fait échouer `test-person` et le contrôle de sécurité « requêtes en mémoire », qui lisent le site compilé. Lance `pnpm build`, puis `node --import tsx scripts/security/test-security.ts`.
- Textes laissés tels quels dans leur source : FAQ des messages, modèle d'annonce, réponses d'Elena (SQL 37).

**À vérifier à l'œil** : le burger à 1440 px ; le logo, décalé d'environ 62 px en allemand à partir de 1680 px ; l'accueil à 1024 et 390 px ; un bien « Sous compromis » sur téléphone ; Santé > E-mails.

Dans un premier onglet : `cd ~/Projects-Claude/mapa-property-nextjs && pnpm dev -p 3100`. Puis, dans un second onglet :

`cd ~/Projects-Claude/mapa-property-nextjs && node --import tsx scripts/captures-2b/construire.tsx && node scripts/controle-visuel/controler.mjs tout; pbcopy < docs/confort-visuel/rapport.md`
