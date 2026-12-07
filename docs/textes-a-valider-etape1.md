# Textes à valider, étape 1 (07/12/2026)

Page concernée : politique de protection des données, `/fr/legal/rgpd`, `/en/legal/rgpd`, `/de/legal/rgpd`. Fichier : `lib/legal/rgpd.ts`. Les textes de la partie A sont déjà dans le code de la branche : ils passent en ligne avec elle. Relisez-les avant la mise en ligne.

## Points à vérifier avant la mise en ligne

Le dépôt ne permet pas de prouver ces points.

| Sous-traitant | À VÉRIFIER PAR JULIEN |
|---|---|
| Supabase | contrat de traitement des données (DPA) accepté ou signé ; pays de la société qui signe le contrat et base légale si elle est hors Union européenne |
| Vercel | contrat de traitement signé ; certification au cadre de protection des données entre l'Union européenne et les États-Unis (phrase déjà en ligne avant ce chantier, reprise sans changement) |
| Cloudflare | contrat de traitement signé ; base légale du transfert ; lieu du stockage des sauvegardes (le bucket actuel n'est pas verrouillé en Europe, voir `docs/sauvegarde.md`) |
| IONOS | contrat de traitement signé ; pays où se trouvent les boîtes e-mail |
| Anthropic | contrat de traitement signé ; présence des clauses contractuelles types dans ce contrat (le texte dit « encadré par ses clauses contractuelles », comme demandé) ; durée pendant laquelle Anthropic garde les messages |

Si un contrat n'est pas signé, il se trouve en général dans le compte du fournisseur, rubrique « Legal » ou « Privacy », sous le nom « DPA ».

La mention « sous accords de sous-traitance conformes RGPD » a été **retirée** des trois langues : rien dans le dépôt ne prouve que ces accords sont signés. Une fois la vérification faite, la phrase peut revenir.

**Précision importante sur Anthropic.** Le masquage automatique s'applique aux messages des visiteurs (Eléna et recherche en texte libre). Les outils internes (import et traduction d'annonces) envoient le texte de l'annonce tel quel, car l'adresse et les chiffres sont nécessaires. Le texte public le dit. Conséquence pratique : ne collez jamais dans l'import une annonce qui contient le nom ou le téléphone d'un propriétaire. Le masquage repère des formes courantes : un nom écrit sans « je m'appelle » peut passer.

## A. Textes remplacés (déjà dans le code)

### Français, partie 5, Destinataires

- Sous-traitant, Supabase : base de données du site (demandes reçues, comptes de l'équipe, statistiques de visite) et stockage de photos et de documents, dans la région de Stockholm.
- Sous-traitant, Vercel Inc. : hébergement du site. Ses fonctions, qui traitent les formulaires, sont exécutées dans la région de Stockholm.
- Sous-traitant, Cloudflare, Inc. : protection anti-robots des formulaires, stockage des vidéos du site et des sauvegardes de la base. Les sauvegardes de la nuit sont chiffrées avant leur envoi, avec une clé que Cloudflare ne possède pas.
- Sous-traitant, IONOS : envoi des e-mails du site (accusés de réception et notifications à l'équipe).
- Sous-traitant, Anthropic (modèle Claude) : réponses de l'assistante Eléna, recherche en texte libre et outils internes de lecture et de traduction d'annonces immobilières. Dans les messages des visiteurs, l'e-mail, le téléphone, l'adresse, les coordonnées bancaires et le nom donné en se présentant sont repérés et masqués automatiquement avant l'envoi. Les outils internes envoient le texte des annonces, jamais les fiches des clients.

### Français, partie 6, Transferts hors UE (phrases nouvelles)

La protection anti-robots des formulaires, le stockage des vidéos et celui des sauvegardes chiffrées sont assurés par Cloudflare, Inc. (101 Townsend Street, San Francisco, CA 94107, États-Unis). Anthropic, qui traite les messages adressés à l'assistante Eléna et la recherche en texte libre, est une société américaine : ce transfert hors de l'Union européenne est encadré par ses clauses contractuelles et porte sur un texte dont les données personnelles repérées ont été masquées.

### Anglais, partie 5, Recipients

- Supabase: the site's database (incoming requests, team accounts, visit statistics) and storage of photos and documents, in the Stockholm region.
- Vercel Inc.: hosting of the site. Its functions, which process the forms, run in the Stockholm region.
- Cloudflare, Inc.: anti-bot protection of the forms, storage of the site's videos and of database backups. Nightly backups are encrypted before they are sent, with a key that Cloudflare does not hold.
- IONOS: sending of the site's e-mails (acknowledgements and notifications to the team).
- Anthropic (Claude model): answers of the assistant Eléna, free text search and internal tools that read and translate property listings. In visitors' messages, the e-mail address, phone number, address, bank details and the name given when introducing oneself are detected and masked automatically before sending. The internal tools send the text of listings, never client records.

### Anglais, partie 6, Transfers outside the EU (phrases nouvelles)

Form anti-bot protection and the storage of videos and encrypted backups are provided by Cloudflare, Inc. (101 Townsend Street, San Francisco, CA 94107, USA). Anthropic, which processes the messages sent to the assistant Eléna and free text searches, is an American company: this transfer outside the European Union is governed by its contractual clauses and covers text in which the personal data detected has been masked.

### Allemand, partie 5, Empfänger

- Supabase: Datenbank der Website (eingegangene Anfragen, Konten des Teams, Besuchsstatistik) und Speicherung von Fotos und Dokumenten, in der Region Stockholm.
- Vercel Inc.: Hosting der Website. Die Funktionen, die die Formulare verarbeiten, laufen in der Region Stockholm.
- Cloudflare, Inc.: Anti-Bot-Schutz der Formulare, Speicherung der Videos der Website und der Datenbanksicherungen. Die nächtlichen Sicherungen werden vor der Übertragung mit einem Schlüssel verschlüsselt, den Cloudflare nicht besitzt.
- IONOS: Versand der E-Mails der Website (Eingangsbestätigungen und Benachrichtigungen an das Team).
- Anthropic (Modell Claude): Antworten der Assistentin Eléna, Freitextsuche und interne Werkzeuge zum Lesen und Übersetzen von Immobilienanzeigen. In den Nachrichten der Besucher werden E-Mail-Adresse, Telefonnummer, Anschrift, Bankdaten und der bei der Vorstellung genannte Name automatisch erkannt und vor der Übertragung maskiert. Die internen Werkzeuge übertragen den Text der Anzeigen, niemals Kundendatensätze.

### Allemand, partie 6, Übermittlungen außerhalb der EU (phrases nouvelles)

Der Anti-Bot-Schutz der Formulare sowie die Speicherung der Videos und der verschlüsselten Sicherungen werden von Cloudflare, Inc. (101 Townsend Street, San Francisco, CA 94107, USA) bereitgestellt. Anthropic, das die Nachrichten an die Assistentin Eléna und die Freitextsuche verarbeitet, ist ein amerikanisches Unternehmen: Diese Übermittlung außerhalb der Europäischen Union unterliegt den Vertragsklauseln von Anthropic und betrifft einen Text, in dem die erkannten personenbezogenen Daten maskiert wurden.

## B. Propositions, PAS dans le code

Le chantier demandait seulement les sous-traitants. Ces deux points de la page ne correspondent pas au reste. Dites oui et ils seront écrits dans les trois langues.

**1. Durées de conservation (partie 4).** La page annonce 7 ans pour les mandats, les dossiers d'identité et la comptabilité. Le registre des traitements retient 5 ans (anti-blanchiment) et 10 ans (comptabilité). Texte proposé :

- FR : « Prospects et clients : 3 ans après le dernier contact venant de la personne. Dossiers de lutte contre le blanchiment : 5 ans après la fin de la relation. Pièces comptables : 10 ans. Questions posées à l'assistante Eléna : 90 jours. Statistiques de visite : 13 mois au plus. »
- EN : "Prospects and clients: 3 years after the last contact initiated by the person. Anti-money laundering files: 5 years after the end of the relationship. Accounting documents: 10 years. Questions put to the assistant Eléna: 90 days. Visit statistics: 13 months at most."
- DE : „Interessenten und Kunden: 3 Jahre nach dem letzten von der Person ausgehenden Kontakt. Geldwäscheunterlagen: 5 Jahre nach Ende der Beziehung. Buchhaltungsbelege: 10 Jahre. Fragen an die Assistentin Eléna: 90 Tage. Besuchsstatistik: höchstens 13 Monate."

Les 90 jours d'Eléna ne sont vrais qu'une fois `45_securite.sql` exécuté.

**2. Cartes des biens.** Les fiches de biens chargent leur carte depuis les serveurs d'OpenStreetMap : l'adresse IP du visiteur leur parvient. La page n'en parle pas. Texte proposé :

- FR : « Les cartes des fiches de biens sont chargées depuis les serveurs d'OpenStreetMap, qui reçoivent à cette occasion votre adresse IP. »
- EN : "The maps on property pages are loaded from OpenStreetMap servers, which receive your IP address when this happens."
- DE : „Die Karten auf den Objektseiten werden von den Servern von OpenStreetMap geladen, die dabei Ihre IP-Adresse erhalten."

## C. Textes d'écran de l'admin

Les nouveaux écrans (Connexions, Journal de sécurité, carte de la page Sécurité, bandeaux rouges) sont à relire directement dans l'admin. Leurs textes sont dans `messages/fr.json`, sections `admin_connections`, `admin_security_journal` et `admin_security`.
