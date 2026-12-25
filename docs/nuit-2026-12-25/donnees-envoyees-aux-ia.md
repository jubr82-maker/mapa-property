# Ce que le site envoie aux intelligences artificielles

État au 25/12/2026, branche `nuit-2026-12-25-vendeurs`, **pas encore en ligne**. Document lisible sans connaissance technique, pour un avocat ou la CNPD.

Une seule société d'IA reçoit des textes du site : **Anthropic** (modèle Claude, États-Unis). VÉRIFIÉ : `lib/claude/client.ts` est le seul fichier du site qui contient une adresse d'IA, et le test `scripts/test-passerelle-ia.mts` le recontrôle.

## À retenir

- Remplacer un nom par une référence ou un repère **ne rend pas la donnée anonyme pour nous**. Nous savons à qui correspond la référence : au sens du RGPD, elle reste une donnée personnelle (pseudonymisée) et garde toutes ses protections.
- Aucune fiche client, pièce d'identité ou donnée KYC ne fait partie de ce que le site peut envoyer. VÉRIFIÉ : `lib/ia/passerelle.ts`, liste fermée `FONCTIONS_IA`.

## Les quatre fonctions qui appellent une IA

| Fonction | Déclencheur | Ce qui part | Ce qui reste chez nous |
|---|---|---|---|
| **Eléna** (assistante du site), `lib/elena/claude-answer.ts` | Un visiteur pose une question que les règles du site ne reconnaissent pas | La question nettoyée, au plus 6 messages précédents nettoyés, la langue, et des textes déjà publiés sur le site | La question masquée et la réponse, 90 jours (6 mois si le SQL 45 n'est pas passé), `lib/pilotage/config.ts:73`. Une question sans réponse est aussi gardée, masquée, pour l'admin |
| **Recherche en texte libre**, `lib/search/claude-fallback.ts` | Une recherche que l'analyseur du site ne comprend pas | La phrase nettoyée | Rien du contenu envoyé |
| **Traduction d'une annonce**, `lib/claude/translate-listing.ts` et `lib/claude/translate-fields.ts` | Un clic dans l'admin, l'enregistrement d'un bien off-market, ou la fin d'un import | Titre, description, accroche, points forts, avec repères | L'annonce elle-même |
| **Import d'une annonce collée**, `app/admin/properties/import-actions.ts` | Un clic dans l'admin | Le texte collé, avec repères | Le bien enregistré en brouillon |

Le journal des appels garde la date, la fonction, le nom des champs, le modèle, le nombre de jetons et le coût. **Jamais le contenu** (`lib/claude/usage.ts`, SQL 62).

## Champ par champ

| Champ | Avant cette nuit | Maintenant |
|---|---|---|
| Question et historique d'Eléna | **À risque** : un nom tapé sans formule (« Dupont, je veux vendre ») partait | Autorisé après nettoyage |
| Phrase de recherche | **À risque** : même défaut | Autorisé après nettoyage |
| Texte d'annonce importé | **Interdit et envoyé** : l'adresse exacte partait volontairement ; un nom ou un numéro cadastral présent dans le texte partait aussi | Autorisé après mise en repères |
| Titre, description, accroche, points forts à traduire | **À risque** : aucun nettoyage du contenu | Autorisé après mise en repères |
| Contenu publié du site (réponses validées, FAQ, biens publiés) | Autorisé | Autorisé ; une adresse dans le titre d'un bien est retirée |
| Langue | Autorisé | Autorisé |
| Nom, prénom, e-mail, téléphone, adresse exacte, cadastre, date de naissance, pièces, KYC | Interdit | Interdit : un champ non déclaré fait refuser tout l'appel |

Le message brut d'un visiteur ne part jamais. Eléna et la recherche ne transmettent que sa version nettoyée. Si tu veux qu'aucun message ne parte, même nettoyé, il faut couper ces deux fonctions : c'est ta décision.

Deux anciens scripts lancés à la main envoyaient des descriptions de biens à une autre IA (Mistral) sans nettoyage : `scripts/regen-apimo-descriptions.mjs` et `scripts/translate-existing-offmarket.mjs`. Ils sont neutralisés.

## Comment le nettoyage fonctionne

**Texte d'un visiteur.** Les e-mails, téléphones, IBAN, adresses, numéros cadastraux et dates de naissance sont masqués. Ensuite, seuls les mots **connus du site** passent (textes du site, réponses validées, lieux du Luxembourg). Tout autre mot devient `[mot]` : un nom de famille est donc retiré, même écrit sans majuscule.

**Texte d'une annonce.** Chaque donnée personnelle reconnue devient un repère, par exemple `[[R1]]`. Depuis le contrôle du 26 décembre, **tout mot à majuscule que le site ne connaît pas devient aussi un repère** : un nom écrit sans civilité (« Appelez Prénom Nom », « propriétaire Nom ») ne sort plus. Si un texte contient trop de mots inconnus (plus de 4 et plus de 35 % des mots), le nettoyage n'est pas sûr : **l'appel est bloqué**. La table de correspondance reste sur notre serveur, le temps de l'appel. Au retour, le texte d'origine reprend sa place. VÉRIFIÉ : `lib/ia/nettoyage.ts` (mettreReperes), `lib/ia/passerelle.ts` (texte_non_reconnu), test `scripts/test-corrections-controle.mts`.

**Doute.** Un dernier contrôle cherche ce qui aurait échappé (arobase déguisée, long numéro, numéro écrit en lettres), et vérifie qu'aucun texte brut n'a été glissé à côté du texte nettoyé, ni dans la consigne ni dans les messages. S'il trouve quelque chose, **rien ne part**. Un message clair s'affiche dans Eléna, à l'import et à la traduction par le bouton. À l'enregistrement d'un bien off-market, les anciennes traductions restent en place sans message à l'écran.

## Limites connues

- Un nom qui est aussi un mot courant ou un village (Marnach, par exemple) ne se distingue pas dans un message de visiteur. Une liste de noms fréquents réduit ce cas sans le supprimer.
- Dans une annonce, un nom écrit tout en minuscules (« appelez kohnen ») n'est pas reconnu comme nom : le contrôle repose sur la majuscule. Cas rare dans une annonce rédigée, mais possible.
- Dans une annonce, un mot rare à majuscule (marque, début de phrase peu courant) reste dans la langue d'origine dans la traduction, puisqu'il ne part pas.
- Un numéro donné par morceaux dans plusieurs messages peut ne pas être reconnu.
- Conséquence visible : Eléna comprend moins bien un mot rare, remplacé par `[mot]`.
- NON VÉRIFIÉ : la durée de conservation chez Anthropic, la région de traitement et l'existence d'un contrat de sous-traitance signé. Je n'ai pas trouvé ces documents dans le projet.

## Outil de développement

Claude Code (Anthropic) aide à écrire le site. Un garde-fou local bloque ses commandes qui touchent aux clés ou aux données réelles. Pendant cette mission, il a bloqué neuf commandes par précaution (sept de ma part la nuit, une de l'agent de contrôle, une le 26 décembre pendant les corrections) ; aucune n'a été exécutée telle quelle et aucun blocage n'a servi à lire une clé ou une donnée.
