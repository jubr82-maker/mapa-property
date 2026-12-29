# Le filtre d'Eléna

Nuit du 29 au 30 décembre 2026.

## Le problème

La question « quel est le prix du pack video? » recevait la réponse « il semble contenir des coordonnées ».

## Ce qui a été trouvé

Aucune règle ne prend cette question pour des coordonnées. Le message venait d'un autre endroit : le site l'affichait pour **tous** les refus de la porte de sécurité, même quand la question n'y était pour rien. Deux cas possibles :

1. **La liste des contacts est illisible** (base en panne ou lente). Par prudence, rien ne part vers l'IA.
2. **Un texte déjà publié contient une adresse ou un numéro** (une annonce, une question fréquente). Ce texte part avec chaque question. Il suffisait donc d'un seul texte pour bloquer Eléna pour tout le monde.

**Lequel des deux s'est produit en ligne n'est pas prouvé** : la base et les journaux n'ont pas été consultés, comme demandé. Pour le savoir, regarder les événements `ia_bloquee` dans le rapport de sécurité :

- `contacts_illisibles` : premier cas ;
- `publie_barriere_donnee` : second cas.

## Ce qui a été corrigé

- Le message sur les coordonnées ne s'affiche plus que si le visiteur en a vraiment écrit (`app/api/chatbot/route.ts`, `lib/ia/passerelle.ts`, champ `technique`).
- Un texte publié qui contient une adresse ou un numéro est mis de côté, seul. Les autres partent, et Eléna répond (`lib/elena/claude-answer.ts`, `sourcesEnvoyables`).
- Les vraies coordonnées restent bloquées. Les numéros de passeport, de carte d'identité et les matricules le sont aussi maintenant.
- « Combien coûte le pack vidéo ? » recevait la réponse sur les honoraires des mandats. Ce n'est plus le cas (`lib/chatbot/locked-topics.ts`).

## Le prix du pack vidéo

La réponse existe (E034). Elle dit « sur devis ». **Aucun prix chiffré n'a été trouvé dans les textes du site**, donc aucun n'a été inventé. Six façons de poser la question ont été ajoutées en français, anglais et allemand.

Pour afficher un prix, Julien doit donner le montant hors taxes.

## Le test

`pnpm test:elena-filtre` : **78 OK, 0 FAIL**.

- 50 questions normales sur 50 passent.
- 20 messages avec de fausses coordonnées sur 20 sont bloqués, sans aucun appel.
- 8 autres contrôles.

Le test a été écrit après la correction. Il prouve le comportement actuel, pas celui d'avant.
