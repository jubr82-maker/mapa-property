# Textes en luxembourgeois à relire

Ces textes sont des traductions faites la nuit du 2 janvier 2027. Ils n'ont pas été relus par une personne qui parle luxembourgeois. Chaque e-mail reste modifiable dans l'admin, page E-mails clients, version luxembourgeoise.

## 1. E-mails modèles

Fichier : `lib/email/modeles-emails.json`. Clé : identifiant du modèle, puis `objet.lb` ou `paragraphes.lb` (version générique), et `personnel.objet.lb` ou `personnel.paragraphes.lb` (version personnelle).

### relance-vendeur, objet (les deux versions)

| Français | Luxembourgeois |
| --- | --- |
| Votre avis de valeur, [commune du bien] | Är Wäertaschätzung, [commune du bien] |

### relance-vendeur, version générique

| Français | Luxembourgeois |
| --- | --- |
| Bonjour [prénom], | Moien [prénom], |
| Je reviens vers vous au sujet de l'avis de valeur de [votre maison à Mamer] que je vous ai envoyé. Avez-vous pu le parcourir ? | Ech komme wéinst der Wäertaschätzung vun [Ärem Haus zu Mamer], déi ech Iech geschéckt hunn, op Iech zréck. Hutt Dir se scho kënnen duerchkucken? |
| Si des questions se posent, sur le prix, sur le bon moment pour vendre ou sur la façon de présenter votre bien, je vous réponds volontiers, par téléphone, en visioconférence ou chez vous. | Wann Dir Froen hutt, zum Präis, zum richtege Moment fir ze verkafen oder zur Aart a Weis, wéi Är Immobilie presentéiert gëtt, äntweren ech Iech gär, um Telefon, per Videokonferenz oder bei Iech doheem. |
| Dites-moi simplement le moment qui vous convient. | Sot mir einfach, wéi ee Moment Iech passt. |

### relance-vendeur, version personnelle

| Français | Luxembourgeois |
| --- | --- |
| Bonjour [prénom], | Moien [prénom], |
| J'espère que vous allez bien. Je me permets de revenir vers vous au sujet de l'avis de valeur de [votre maison à Mamer]. | Ech hoffen, et geet Iech gutt. Ech erlabe mir, wéinst der Wäertaschätzung vun [Ärem Haus zu Mamer] op Iech zréckzekommen. |
| Je serais heureux d'en parler avec vous, même quelques minutes, pour répondre à vos questions et voir ensemble ce qui est le mieux pour vous. | Et géif mech freeën, mat Iech doriwwer ze schwätzen, och nëmmen e puer Minutten, fir Är Froen ze beäntweren an zesummen ze kucken, wat fir Iech dat Bescht ass. |
| Rien ne presse : dites-moi simplement quand cela vous arrange. | Et presséiert net: sot mir einfach, wéini et Iech passt. |

### demande-offmarket, objet (les deux versions)

| Français | Luxembourgeois |
| --- | --- |
| Votre recherche de biens confidentiels | Är Sich no vertrauleche Immobilien |

### demande-offmarket, version générique

| Français | Luxembourgeois |
| --- | --- |
| Bonjour [prénom], | Moien [prénom], |
| Merci pour votre demande concernant nos biens confidentiels. Pour vous présenter ceux qui correspondent vraiment à votre projet, je vous propose un court échange d'une dizaine de minutes : vos critères, votre calendrier et le financement envisagé. | Merci fir Är Ufro zu eise vertrauleche Immobilien. Fir Iech déi ze presentéieren, déi wierklech zu Ärem Projet passen, proposéieren ech Iech e kuerzt Gespréich vun ongeféier zéng Minutten: Är Critèren, Äre Kalenner an d'Finanzéierung, déi Dir plangt. |
| Comme pour chacun de nos acquéreurs, les dossiers complets sont ensuite communiqués après la signature d'un accord de confidentialité et la vérification de votre capacité financière. | Wéi bei jidderengem vun eise Keefer ginn déi komplett Dossieren duerno eréischt no der Ënnerschrëft vun engem Confidentialitéitsaccord an der Verifikatioun vun Äre finanzielle Méiglechkeeten iwwermëttelt. |
| Quel moment vous conviendrait le mieux ? | Wéi ee Moment géif Iech am beschte passen? |

### demande-offmarket, version personnelle

| Français | Luxembourgeois |
| --- | --- |
| Bonjour [prénom], | Moien [prénom], |
| Merci pour votre confiance. J'ai bien noté votre intérêt pour nos biens confidentiels. Je vous propose que l'on en parle de vive voix, une dizaine de minutes, pour que je vous présente uniquement ce qui correspond à ce que vous cherchez. | Merci fir Äert Vertrauen. Ech hunn Ären Interessi un eise vertrauleche Immobilie gutt notéiert. Ech proposéieren Iech, datt mir ongeféier zéng Minutte perséinlech doriwwer schwätzen, fir datt ech Iech nëmmen dat presentéieren, wat zu Ärer Sich passt. |
| Les dossiers complets suivent après la signature d'un accord de confidentialité. | Déi komplett Dossieren kommen no der Ënnerschrëft vun engem Confidentialitéitsaccord. |
| Quand puis-je vous appeler ? | Wéini däerf ech Iech uruffen? |

### piece-manquante, objet (les deux versions)

| Français | Luxembourgeois |
| --- | --- |
| Un document pour votre signature | En Dokument fir Är Ënnerschrëft |

### piece-manquante, version générique

| Français | Luxembourgeois |
| --- | --- |
| Bonjour [prénom], | Moien [prénom], |
| Pour préparer votre signature, il me manque un document : [document manquant]. | Fir Är Ënnerschrëft virzebereeden, feelt mir en Dokument: [document manquant]. |
| Nos obligations légales de vérification, dans le cadre de la lutte contre le blanchiment, nous imposent de le contrôler avant toute signature. | Eis gesetzlech Verifikatiounsflichten am Kader vum Kampf géint d'Geldwäsch verflichten eis, et virun all Ënnerschrëft ze kontrolléieren. |
| Je vous indique par retour le moyen sécurisé pour me le transmettre : merci de ne pas envoyer de pièce d'identité par simple e-mail. | Ech soen Iech ëmgoend, wéi Dir et mir op engem séchere Wee iwwermëttele kënnt: schéckt w.e.g. kee Pabeier mat Ärer Identitéit per einfacher E-Mail. |

### piece-manquante, version personnelle

| Français | Luxembourgeois |
| --- | --- |
| Bonjour [prénom], | Moien [prénom], |
| Tout avance bien pour votre signature. Il me manque seulement un document : [document manquant]. | Fir Är Ënnerschrëft geet alles gutt virun. Mir feelt nëmmen nach een Dokument: [document manquant]. |
| C'est une vérification que la loi nous impose avant chaque signature. | Dat ass eng Verifikatioun, déi d'Gesetz eis virun all Ënnerschrëft virschreift. |
| Je vous envoie le moyen sécurisé pour me le transmettre : merci de ne pas l'envoyer par simple e-mail. | Ech schécken Iech de séchere Wee, fir et mir z'iwwermëttelen: schéckt et w.e.g. net per einfacher E-Mail. |

### demande-en-attente, objet (les deux versions)

| Français | Luxembourgeois |
| --- | --- |
| Votre demande est bien reçue | Är Ufro ass gutt ukomm |

### demande-en-attente, version générique

| Français | Luxembourgeois |
| --- | --- |
| Bonjour [prénom], | Moien [prénom], |
| Merci pour votre message. Je l'ai bien reçu et je reviens vers vous aujourd'hui avec une réponse complète. | Merci fir Äre Message. Ech hunn e gutt kritt a mellen mech haut mat enger kompletter Äntwert bei Iech. |
| Si c'est plus simple pour vous, vous pouvez aussi me joindre par téléphone. | Wann et méi einfach fir Iech ass, kënnt Dir mech och um Telefon erreechen. |

### demande-en-attente, version personnelle

| Français | Luxembourgeois |
| --- | --- |
| Bonjour [prénom], | Moien [prénom], |
| Merci pour votre message, je l'ai bien reçu. Je vous réponds en détail dans la journée. | Merci fir Äre Message, ech hunn e gutt kritt. Ech äntweren Iech am Detail am Laf vum Dag. |
| Si c'est urgent, appelez-moi sans hésiter. | Wann et dréngend ass, da rufft mech ouni ze zécken un. |

## 2. Noms des documents

Fichier : `lib/email/documents-client.ts`, liste `DOCUMENTS_LB`. Ces mots remplacent [document manquant] dans l'e-mail « Un document pour votre signature ».

| Clé | Français | Luxembourgeois |
| --- | --- | --- |
| piece_identite | Pièce d'identité en cours de validité | Gültegt Identitéitsdokument |
| justificatif_domicile | Justificatif de domicile | Beweis vun der Adress |
| titre_sejour | Titre de séjour | Openthaltstitel |
| procuration_mandataire | Procuration et pièce d'identité du mandataire | Vollmacht an Identitéitsdokument vum Mandataire |
| extrait_rcs | Extrait du registre de commerce (RCS) | Auszuch aus dem Handelsregëster (RCS) |
| extrait_rbe | Extrait du registre des bénéficiaires effectifs (RBE) | Auszuch aus dem Regëster vun de wiertschaftlech Berechtegten (RBE) |
| statuts_coordonnes | Statuts coordonnés à jour | Aktuell koordinéiert Statuten |
| pouvoir_signataire | Pouvoir du signataire | Vollmacht vun der Persoun, déi ënnerschreift |
| identite_beneficiaire | Pièce d'identité de chaque bénéficiaire effectif | Identitéitsdokument vun all wiertschaftlech Berechtegtem |
| organigramme | Organigramme signé et daté | Ënnerschriwwenen an datéierten Organigramm |
| comptes_annuels | Derniers comptes annuels | Lescht Joreskonten |
| titre_propriete | Titre de propriété | Eegentumstitel |
| certificat_energetique | Certificat de performance énergétique (passeport énergétique) | Energiepass |
| extrait_cadastral | Extrait et plan cadastral | Katasterauszuch a Katasterplang |
| compte_reception_prix | Coordonnées du compte qui recevra le prix | Donnéeë vum Konto, op deen de Präis bezuelt gëtt |
| documents_copropriete | Documents de la copropriété | Dokumenter vun der Copropriétéit |
| autorisation_batir | Autorisation de bâtir et plans | Baugeneemegung a Pläng |
| pret_hypothecaire | Prêt hypothécaire en cours | Lafenden Hypothéikeprêt |
| acte_succession_donation | Acte de succession ou de donation | Ierfschafts- oder Schenkungsakt |
| accord_conjoint | Accord du conjoint ou partenaire | Averständnes vum Konjoint oder Partner |
| questionnaire_client | Questionnaire client sur le financement | Clientsquestionnaire iwwer d'Finanzéierung |
| preuve_fonds_propres | Preuve des fonds propres | Beweis vum Eegekapital |
| accord_pret | Accord de principe ou offre de prêt | Prinzipiellen Accord oder Kreditoffer vun der Bank |
| origine_apport | Justificatif de l'origine de l'apport | Beweis, wou den Apport hierkënnt |
| identite_payeur_tiers | Identité de la personne qui paie à votre place | Identitéit vun der Persoun, déi fir Iech bezilt |
| compte_reception_loyers | Coordonnées du compte qui recevra les loyers | Donnéeë vum Konto, op deen d'Loyere bezuelt ginn |
| reglement_copropriete | Règlement de copropriété | Reglement vun der Copropriétéit |
| justificatifs_revenus | Justificatifs de revenus | Akommesnoweiser |
| attestation_employeur | Attestation de l'employeur | Attestatioun vum Employeur |
| garant | Identité et revenus du garant | Identitéit an Akommes vum Garant |
