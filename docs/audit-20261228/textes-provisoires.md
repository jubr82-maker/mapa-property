# Textes provisoires encore dans le projet (A44, 28 décembre 2026)

Aucun texte n'a été retiré et aucune phrase finale n'a été inventée. Pour chaque ligne, Julien donne la phrase définitive.

## 1. Dans un document remis au client : bloqué

La notice « Vos données personnelles » contient une phrase à valider. Tant qu'elle est là, la notice ne se crée plus : ni PDF, ni Word, ni envoi, ni pack, ni téléchargement.

| Fichier et ligne | Document | Texte exact |
|---|---|---|
| `lib/conformite/documents/textes-fr.ts:312` | Notice, français | [PHRASE SUR L'HÉBERGEMENT À VALIDER APRÈS LE CHOIX DE L'HÉBERGEUR] |
| `lib/conformite/documents/textes-en.ts:306` | Notice, anglais | [PHRASE SUR L'HÉBERGEMENT À VALIDER APRÈS LE CHOIX DE L'HÉBERGEUR] (en français dans la version anglaise) |
| `lib/conformite/documents/textes-de.ts:306` | Notice, allemand | [PHRASE SUR L'HÉBERGEMENT À VALIDER APRÈS LE CHOIX DE L'HÉBERGEUR] (en français dans la version allemande) |

Ce qui est attendu : une phrase en français, une en anglais, une en allemand, à mettre à la place des crochets. Le blocage se lève tout seul.

Le modèle Word d'origine, `docs/conformite/modeles/03-notice-donnees-personnelles.txt` (lignes 65 à 72), contient une phrase sur l'Espace économique européen. Elle a été remplacée par les crochets sur le site. À relire avant de choisir.

En attendant : le questionnaire et la liste des pièces partent toujours depuis une affaire, en décochant la notice. Le pack d'un contact contient toujours la notice : il est donc entièrement bloqué.

## 2. Sur une page publique du site : signalé, non bloqué

Conditions générales de vente, `/legal/cgv`, encadré affiché aux visiteurs.

| Fichier et ligne | Langue | Texte exact |
|---|---|---|
| `lib/legal/cgv.ts:15` | Français | Ces CGV constituent une base de travail rédigée à titre indicatif. Elles doivent impérativement être validées et amendées par un avocat luxembourgeois inscrit au Barreau avant toute utilisation contractuelle effective. MAPA Synergy Sàrl recommande une revue juridique annuelle. |
| `lib/legal/cgv.ts:17` | Anglais | These Terms are a working draft prepared for information purposes. They must be reviewed and amended by a Luxembourg-admitted lawyer before any effective contractual use. MAPA Synergy Sàrl recommends an annual legal review. |
| `lib/legal/cgv.ts:19` | Allemand | Diese AGB sind eine zu informativen Zwecken erstellte Arbeitsvorlage. Sie müssen vor jeder tatsächlichen vertraglichen Verwendung von einem in Luxemburg zugelassenen Rechtsanwalt geprüft und ergänzt werden. MAPA Synergy Sàrl empfiehlt eine jährliche Rechtsprüfung. |

## 3. Notes internes : jamais visibles par un client

| Fichier et ligne | Note |
|---|---|
| `lib/conformite/documents/textes-fr.ts:4` et `:213` | textes à relire par Julien |
| `lib/conformite/documents/textes-en.ts:2`, `textes-de.ts:2` | « TRADUCTION A VALIDER ». L'envoi en anglais ou en allemand est déjà bloqué par le réglage de conformité |
| `lib/conformite/documents/notice.ts:2` | rappel de la phrase d'hébergement |
| `lib/legal/rgpd.ts:12` | « A VERIFIER PAR JULIEN » : contrats avec les prestataires, non vérifiables dans le dépôt |
| `docs/textes-a-valider-etape0.md`, `docs/textes-a-valider-etape1.md` | textes de travail, dont des points sur la page de protection des données déjà en ligne |

Fichiers d'exemple à ne pas envoyer, ils contiennent la phrase entre crochets : `docs/chantier2a/exemples/fr-MAPA-Notice-donnees-personnelles.pdf` et `docs/chantier2a/exemples/de-MAPA-Notice-donnees-personnelles.pdf`.

## 4. Lu, rien trouvé

- Les neuf fichiers de `docs/conformite/modeles` : seulement des cases vides à remplir par le client.
- Questionnaires, liste des pièces, dossier interne, nomination, politique et évaluation des risques, avis de valeur (deux formes, français, anglais, allemand, luxembourgeois), repère de la commune.
- E-mails clients (`lib/email/modeles-emails.json`) : les crochets sont des champs remplis par le site. Un champ non rempli bloque déjà l'envoi.
- Autres textes juridiques de `lib/legal` : mentions légales, conditions d'utilisation, honoraires, intelligence artificielle, position du courtier.

## 5. Limites

- Les fichiers que Julien dépose lui-même (documents, annexes, rapport écrit) sont envoyés tels quels : leur contenu n'est pas lu.
- `messages/fr.json`, `en.json` et `de.json` n'ont pas été relus en entier. Lus : la partie des avis de valeur et une grande partie des écrans de l'admin en français. Les autres pages publiques n'ont pas été vérifiées ici.
- Un texte saisi à la main qui contient une vraie phrase entre crochets ou « à valider » bloque aussi le document. Le message cite ce texte, il suffit de le corriger.
