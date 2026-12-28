# Reprise 6 : cache du site public, formulaires, textes (28 décembre 2026)

Suite du contrôle neutre (`controle-neutre-I1.md`, `controle-neutre-F.md`, `controle-neutre-J.md`).

| Défaut | État | Preuve |
|---|---|---|
| I1, N1 : page vide gardée jusqu'à 30 jours après une panne de la base | CORRIGÉ | `lib/lecture-publique.ts` : une panne lève une erreur, Next.js garde la page précédente (guide ISR, « Handling uncaught exceptions »). Liste vide seulement si la base répond, si la table n'existe pas encore, ou si le site est construit sans clé. `test-reprise6-cache-panne` : 20 échecs avant, 36 réussites après, sur les vraies pages |

## Décisions de Julien

- **Mise en ligne pendant une panne de la base** : la construction du site s'arrête maintenant avec une erreur, et l'ancien site reste en ligne. Avant, un site avec un accueil vide pouvait partir en ligne. Rien à faire, à savoir seulement.

## Refus et écarts
