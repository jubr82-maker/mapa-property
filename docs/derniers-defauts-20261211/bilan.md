# Bilan « Derniers défauts visuels » (11 décembre 2026)

**Fait** (4 enregistrements sur `chantier2b-20261210`, rien d'envoyé ; sauvegarde : étiquette `avant-derniers-defauts-20261211` et `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-avant-derniers-defauts-20261211.bundle`, vérifié)
- Test de sécurité : filtre de la feuille admin enregistré (3 lignes vérifiées).
- Contact : vraie cause trouvée. La grille sans colonne prenait la largeur minimale de son contenu : la place de 300 px réservée à Turnstile (son « 100 % au plus » est ignoré dans ce calcul) + 66 px de cadre = 366 px. Colonne bornée, place de Turnstile corrigée (le format compact se déclenche enfin). À 320 px : formulaire 230 px, choix du sujet 172 px dans 184, e-mail révélé 223 dans 230.
- Capacité d'emprunt, estimation, financement, NDA, liste d'attente, et toutes les grilles publiques à colonnes fixes : même correction. Bannière cookies en mots entiers. Logo centré sous le burger (36 px sous 360 px).
- Admin : la page de 1354 px venait d'un texte pour lecteur d'écran placé en absolu dans le tableau, hors du cadre qui défile : cadre corrigé pour tous les tableaux. Boutons et interrupteurs des cartes passent à la ligne. Mot composé : plus jamais plus étroit que son contenu (titre masqué de 1 px sur téléphone) ; les titres qui en contiennent ne sont plus « équilibrés » (l'équilibrage coupait « 2-Zimmer-Duplex-Wohnung »), environ 40 titres concernés. Noms de contacts en mots entiers. Messages, notes et veille : espaces insécables posées à l'affichage, base intacte.
- Outil de contrôle : ignore le contenu masqué pour lecteurs d'écran, mesure le nom de fichier entier (avec « .pdf »).
- tsc sans erreur, 99 fichiers de tests au vert, règle admin 118/118, contrôle statique 51/0, 36 écrans fictifs régénérés. Relecture neutre faite, ses remarques corrigées une fois.

**Pas fait** : `pnpm build` et le contrôle dans le navigateur (la commande ci-dessous). `test-luxembourg-communes.mjs` et `test-property-types.mjs` ne tournent pas dans le bac à sable (ajoutés à la commande).

**À vérifier à l'œil** : Contact à 320 px (Turnstile compact) ; carte allemande à 1024 px ; titres contenant un mot composé (retour à la ligne un peu différent) ; logo à 320 px en mode jour.

**À supprimer par Julien** : `_tw.tmp.mjs`, `scripts/_explore.tmp.mts`, `scripts/_explore2.tmp.mts` ; déplacer les deux `.bundle` hors de `Projects-Claude`.

```
cd ~/Projects-Claude/mapa-property-nextjs && rm -f "$TMPDIR/mapa-controle-visuel-session.json" "$TMPDIR/mapa-captures-2b-session.json"; lsof -ti tcp:3100 | xargs kill 2>/dev/null; sleep 2; pnpm build > /tmp/mapa-build.log 2>&1; B=$?; node --import tsx scripts/security/test-security.ts > /tmp/mapa-secu.log 2>&1; S=$?; node scripts/test-luxembourg-communes.mjs > /tmp/mapa-communes.log 2>&1; G=$?; node scripts/test-property-types.mjs > /tmp/mapa-types.log 2>&1; T=$?; (nohup pnpm dev -p 3100 > /tmp/mapa-dev.log 2>&1 &); sleep 25; A=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3100/fr); node --import tsx scripts/captures-2b/construire.tsx > /tmp/mapa-ecrans.log 2>&1; E=$?; node scripts/controle-visuel/controler.mjs tout > /tmp/mapa-controle.log 2>&1; C=$?; { echo "build=$B securite=$S communes=$G types=$T accueil=$A ecrans=$E controle=$C"; echo "--- fin du build"; tail -40 /tmp/mapa-build.log; echo "--- fin de la securite"; tail -20 /tmp/mapa-secu.log; echo "--- communes"; tail -5 /tmp/mapa-communes.log; echo "--- types"; tail -5 /tmp/mapa-types.log; echo "--- rapport"; head -c 50000 docs/confort-visuel/rapport.md; } | pbcopy; echo "TOUT COPIE"
```
