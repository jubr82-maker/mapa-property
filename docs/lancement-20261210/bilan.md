# Bilan du chantier « Finitions et contrôle de lancement » (10 décembre 2026)

**Fait** (8 enregistrements sur la branche `chantier2b-20261210`, rien d'envoyé en ligne ; sauvegarde : étiquette `avant-nuit-20261210` et fichier `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-avant-nuit-20261210.bundle`)
- Menu du haut complet à partir de 1366 px dans les 3 langues, logo centré, burger en dessous. 1280 px est impossible sans réduire le logo à 48 px : calcul avec les vraies mesures de la police dans `calcul-menu.md`.
- Restes des chantiers : marqueur de défilement limité à la bande, hauteur suivie au redimensionnement, ruban d'état contrôlé lettre par lettre, formulaires à 320, 360 et 390 px (place de Turnstile, indicatif téléphonique), textes de la base en mots entiers, outil qui n'excuse une coupure que si le mot ne tient pas dans son cadre.
- Admin : contrôle statique étendu, 0 restant. Trois exceptions motivées dans `scripts/test-confort-visuel.mts` : tableau à défilement de la fiche affaire, comparaison avant/après des photos, aperçu du bandeau (images coupées aux coins, pas de texte).
- Checklist des 22 points : `checklist.md`. Corrigés : désinscription des e-mails, 404, contraste AA (public et 7 thèmes admin), images de partage, bouton Retour.
- Traductions : 0 clé manquante, termes à relire dans `traductions-a-relire.md`. Cartes d'annonces traduites (« / mois », « Ch. »... étaient en français partout).
- 36 écrans hors ligne régénérés, dont les nouveaux écrans fictifs : biens, demandes, estimations, mandats, et cartes allemandes à titres longs.
- tsc sans erreur, tous les tests au vert, contrôle statique et règle admin au vert. Exceptions : `test-luxembourg-communes.mjs` et `test-property-types.mjs` ne tournent pas dans le bac à sable de Claude (tsx ne peut pas y ouvrir son canal).

**Pas fait**
- `pnpm build`, test de sécurité sur la vraie base, contrôle visuel dans le navigateur : la commande ci-dessous les lance.
- 404 des adresses sans langue avec un point (`/abc.txt`) : demande `global-not-found` (option expérimentale de Next.js), à décider.
- SQL 44 (jetons de désinscription), s'il n'est pas déjà exécuté.

**À vérifier à l'œil par Julien**
- Mode jour : le texte cuivre est maintenant cuivre foncé (contraste AA). Regarder l'accueil, une fiche, le menu burger, la bande Off-Market. Le mode nuit n'a pas changé.
- Menu à 1366 et 1600 px en allemand (libellés 15 px et logo 64 px entre 1366 et 1599 px).
- Un seul bouton principal par page (point 22) ; PageSpeed ; redirection http vers https.
- Rapport du contrôle visuel : ruban d'état en diagonale et bande des coups de cœur non épinglée (fausses alertes possibles, règle assouplie sans navigateur).

**Fichiers à supprimer par Julien** (laissés car Claude ne supprime rien) : `_tw.tmp.mjs`, `scripts/_explore.tmp.mts`, `scripts/_explore2.tmp.mts`, `scripts/captures-2b/capturer-existant.mjs`, et si tu le veux `components/home/LivingBackground.tsx` et `components/ui/ProtectedImage.tsx` (plus utilisés). Déplacer le fichier de sauvegarde `.bundle` hors de `Projects-Claude`.

**Commande à coller dans Terminal.app** (une ligne) :

```
cd ~/Projects-Claude/mapa-property-nextjs && rm -f "$TMPDIR/mapa-controle-visuel-session.json" "$TMPDIR/mapa-captures-2b-session.json"; lsof -ti tcp:3100 | xargs kill 2>/dev/null; sleep 2; pnpm build > /tmp/mapa-build.log 2>&1; B=$?; node --import tsx scripts/security/test-security.ts > /tmp/mapa-secu.log 2>&1; S=$?; (nohup pnpm dev -p 3100 > /tmp/mapa-dev.log 2>&1 &); sleep 25; A=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3100/fr); node --import tsx scripts/captures-2b/construire.tsx > /tmp/mapa-ecrans.log 2>&1; E=$?; node scripts/controle-visuel/controler.mjs tout > /tmp/mapa-controle.log 2>&1; C=$?; { echo "build=$B securite=$S accueil=$A ecrans=$E controle=$C"; echo "--- fin du build"; tail -40 /tmp/mapa-build.log; echo "--- fin de la securite"; tail -20 /tmp/mapa-secu.log; echo "--- rapport"; head -c 50000 docs/confort-visuel/rapport.md; } | pbcopy; echo "TOUT COPIE"
```
