# Domaine H, seconde partie : preuve par défaut temporaire

S'ajoute à consignes-agents.md, qui s'applique en entier. Quatre agents travaillent en même temps, chacun sur sa liste de contrôles de controles.md.

Pour chaque contrôle LANCÉ de ta liste (réussi ou en échec) :
1. Lis le contrôle et le code visé. Relis la ligne exacte : les numéros proposés peuvent avoir bougé. Si le défaut proposé ne vise pas ce que le NOM du contrôle annonce, choisis-en un meilleur.
2. Introduis UN SEUL défaut, petit, avec Edit, dans le code visé (jamais dans le contrôle, jamais dans scripts/securite-ia/garde.mjs ni .claude/).
3. Lance le contrôle seul.
4. Annule tout de suite avec l'Edit inverse, puis `git diff --stat -- <fichier>` : la sortie doit être vide. Ne passe jamais au suivant avant. Jamais de git checkout, restore, stash ou reset.
5. Relance le contrôle : même résultat qu'au départ.
6. Verdict : VU (l'échec nomme bien ce que tu as cassé), NON VU (le contrôle reste au vert), ou IMPOSSIBLE (avec la raison). Un échec qui parle d'autre chose vient sans doute du défaut d'un autre agent : attends un peu et recommence une fois.
7. NON VU : essaie un second défaut, plus direct. S'il n'est pas vu non plus, c'est un défaut du contrôle : dis ce qu'il faut changer pour qu'il voie.

Un contrôle déjà en échec : regarde si une NOUVELLE vérification échoue, en plus des anciennes.
Avant chaque Edit, si `git diff --stat -- <fichier>` montre qu'un autre agent modifie ce fichier, passe au contrôle suivant et reviens plus tard.
Un défaut temporaire n'est jamais commité et ne contient jamais de vraie donnée. N'affaiblis pas une protection d'une façon qui ferait partir une requête réseau.
Tu ne corriges rien.

Écris tes résultats au fur et à mesure (tous les cinq contrôles au plus) dans docs/audit-20261228/preuves-<ton numéro>.md : `| Contrôle | Défaut introduit (fichier:ligne, avant, après) | Vérification qui a échoué | Verdict | Annulé et relancé |`. Commite CE SEUL fichier (`git add` puis `git commit -m "..." -- <fichier>`). L'index est partagé : les fichiers preuves-* des autres agents peuvent y figurer, ce n'est pas un blocage, car `git commit -- <ton fichier>` ne prend que le tien. En revanche, si un fichier de CODE figure dans l'index, arrête et préviens l'agent principal. Après le commit, `git show --stat HEAD` ne doit montrer que ton fichier.
À la fin : `git diff --stat` ne montre aucun fichier de code modifié par toi.
Réponse finale, 15 lignes au plus : nombre de VU, NON VU et IMPOSSIBLE, chaque NON VU en une ligne avec la réparation, les refus et les écarts.
