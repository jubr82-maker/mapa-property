# Ce qui part vers une intelligence artificielle

Nuit du 29 au 30 décembre 2026. Inventaire fait en lisant le code. Aucune base, aucun journal en ligne n'a été consulté.

## En bref

- Un seul fournisseur est appelé : Anthropic (Claude). Aucun appel à Mistral, Groq ou OpenAI n'est actif.
- Tous les appels passent par une seule porte : `lib/ia/passerelle.ts`, puis `lib/claude/client.ts`.
- Aucune tâche automatique de nuit n'appelle l'IA.
- Aucun fichier, aucune image et aucun document de vérification (KYC) n'est envoyé.
- Deux usages partent tout seuls, sans clic de Julien : Eléna et la recherche en texte libre.

## Les cinq endroits du code

### 1. Eléna (automatique, déclenchée par un visiteur)

- Chemin : `components/chatbot/ChatbotPanel.tsx:119`, `app/api/chatbot/route.ts`, `lib/elena/respond.ts:185`, `lib/elena/claude-answer.ts`.
- Modèle : `claude-haiku-5-5`. Seulement si les réponses déjà écrites ne suffisent pas.
- Champs envoyés :
  - `langue` ;
  - `contenu_publie` : réponses validées d'Eléna, questions fréquentes publiées, textes des pages de service, biens publiés (numéro, titre, type, vente ou location, ville et pays, prix, surface, chambres) ;
  - `historique_visiteur` et `historique_elena` : six messages précédents au plus, nettoyés ;
  - `question` : la question, nettoyée.
- Un nom, téléphone, e-mail, adresse, date de naissance ou document KYC peut-il partir ? **Non, dans les cas prévus par les filtres.** Un message avec des coordonnées est bloqué en entier (`lib/ia/barrieres.ts`), puis les mots inconnus du site sont remplacés (`lib/ia/nettoyage.ts`), puis un dernier contrôle relit tout l'envoi (`controleFinal`). Preuve : `pnpm test:elena-filtre`, 20 messages sur 20 bloqués, zéro appel.

### 2. Recherche en texte libre (automatique, déclenchée par un visiteur)

- Chemin : `components/home/SearchBar.tsx:70`, `app/api/search-ia/route.ts:35`, `lib/search/claude-fallback.ts:55`.
- Modèle : `claude-haiku-5-5`. Seulement si l'analyse du site n'a rien compris à la phrase.
- Champ envoyé : `phrase`, nettoyée.
- Donnée personnelle possible ? **Non, dans les cas prévus par les filtres** : mêmes barrières qu'Eléna (famille « visiteur »).

### 3. Traduction d'une annonce (manuelle, bouton de l'admin)

- Chemin : `components/admin/ClaudeTranslateButton.tsx:76`, `app/admin/properties/claude-actions.ts:56`, `lib/claude/translate-listing.ts`.
- Modèle : `claude-sonnet-5-5`. Deux appels : anglais et allemand. Pas de luxembourgeois.
- Champs envoyés : `title`, `description`, `short`.
- Donnée personnelle possible ? **Non, dans les cas prévus par les filtres.** Une adresse, un numéro ou un contact connu bloque l'envoi. Julien voit ensuite le texte exact et donne son accord pour ce texte (valable 15 minutes).

### 4. Import d'une annonce collée (manuel, bouton de l'admin)

- Chemin : `components/admin/ListingImporter.tsx:249`, `app/admin/properties/import-actions.ts:121`.
- Modèle : `claude-haiku-5-5`.
- Champ envoyé : `texte_annonce`, le texte de la page collée, nettoyé.
- Donnée personnelle possible ? **Non, dans les cas prévus par les filtres** : mêmes barrières et même accord que la traduction.

### 5. Enregistrement d'un bien off-market (n'envoie rien aujourd'hui)

- Chemin : `app/admin/offmarket/actions.ts:643` et `:757`, `lib/claude/translate-fields.ts:37`.
- Le code existe, mais il ne transmet pas l'accord obligatoire. La porte unique refuse donc toujours l'envoi. Rien ne part.
- Proposition : retirer ce code, ou lui ajouter l'écran d'aperçu. Rien n'a été changé cette nuit.

## Ce que les filtres ne peuvent pas garantir

Un filtre automatique n'est jamais parfait. Il reste des cas rares :

- un nom de famille qui est aussi un mot courant ou une localité (Klein, Pierre, Mersch), écrit seul, sans formule comme « je m'appelle » ;
- un mot de deux lettres ;
- un mot que Julien a lui-même marqué comme « normal » sur l'écran d'aperçu ;
- un nom de personne déjà écrit dans une page publiée du site (il est public, donc il peut partir avec la page).

C'est pour cela que la clause publiée ne dit pas « il est impossible que ». Elle décrit les protections et leurs limites.

## Correction faite : numéros de pièces d'identité

Un numéro de passeport, de carte d'identité ou un matricule écrit après son nom (« passeport X0000001 ») bloque maintenant l'envoi (`lib/ia/barrieres.ts`, règle `PIECE_IDENTITE`). Vérifié par le test du filtre.

## Mistral

Aucun appel restant à corriger. Il ne reste que des mentions dans des commentaires et d'anciens scripts marqués « retirés ».

## Le compteur de consommation

Chaque appel qui revient avec un nombre de jetons est enregistré dans `claude_usage` :

| Usage | Enregistrement |
|---|---|
| Eléna | `app/api/chatbot/route.ts:389` |
| Recherche | `app/api/search-ia/route.ts:36` |
| Import | `app/admin/properties/import-actions.ts:137` |
| Traduction | `app/admin/properties/claude-actions.ts:108` |

### Pourquoi il pouvait sembler ne jamais bouger

1. **L'arrondi, défaut certain, corrigé.** Une question à Eléna coûte environ 0,0007 $. L'écran arrondissait à deux décimales et affichait « 0 $ ». Il affiche maintenant « 0,0007 $ » (`lib/claude/budget.ts`, `formatUsd`).
2. **Les appels trop longs, corrigé.** Un appel arrêté par le délai n'était pas compté, alors qu'il peut être facturé. Il est maintenant compté par estimation, à partir du texte envoyé (`lib/claude/client.ts`).
3. **Peu d'appels réels.** Beaucoup de réponses d'Eléna viennent de textes déjà écrits et ne coûtent rien. Un message bloqué ne coûte rien non plus.
4. **Seul ce site est compté.** Claude Code et la console Anthropic ont leur propre consommation.
5. **La page ne se met pas à jour seule.** Il faut la recharger.

La version de l'API utilisée (`2026-10-21`) a été vérifiée dans la documentation : elle est valable et n'explique pas le problème.

### Non vérifié

- Les droits d'écriture du serveur sur la table `claude_usage` : la recherche dans les fichiers SQL a été refusée par la garde de sécurité, elle n'a pas été retentée.
- Le contenu réel de la table : interdit cette nuit. Si le compteur reste à zéro après la mise en ligne, regarder dans les journaux Vercel le message `[claude/usage] enregistrement`.

Test : `pnpm test:compteur-ia`, 6 OK, 0 FAIL.
