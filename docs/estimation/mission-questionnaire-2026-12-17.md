# MISSION : REMPLACER LE FORMULAIRE D'ESTIMATION PAR LE QUESTIONNAIRE VALIDE (17 DECEMBRE 2026)

Phases 0 (sauvegarde) et 1 (lecture) : DEJA FAITES (tag avant-questionnaire-20261217 et bundle verifies). Reprendre a la phase 2.

## REGLES ABSOLUES, PRIORITAIRES SUR TOUT
1. Aucune donnee personnelle. Aucune base (ni Supabase, ni locale), aucun export, aucun fichier .env ni coffre de cles. Jamais l'admin. Exemples visiblement fictifs uniquement (Client Exemple 1, +352 000 000 001, exemple1@domaine-test.lu).
2. Aucun reseau, aucune installation de paquet, aucun push, aucune mise en ligne, aucune action qui declenche une demande d'autorisation. Ne lance aucun script qui reecrit des fichiers (en particulier scripts/insecables-messages.mjs).
3. Le moteur lib/estimation/engine.ts ne change pas. La route app/api/estimate/route.ts ne change que pour la phase 3.
4. Tu ne touches qu'aux fichiers cites ici, plus les tests et messages associes.
5. Design : la reference est docs/estimation/maquette-questionnaire-validee-2026-12-17.html (maquette validee par Julien, a reproduire fidelement dans la charte et les composants du site). Interdits : deux blocs cote a cote, cadres et bordures empilees, texte coupe ou tronque a n'importe quelle largeur, emoji, mots "cliquez" ou "clic".

## DECISIONS SUR LES TROIS POINTS SOULEVES EN PHASE 1
1. sessionId et locale : le questionnaire envoie les deux (la route les accepte deja).
2. Champ state (obligatoire pour la route, utilise par le calcul des maisons) : toujours envoye, traduit depuis condition : new et excellent -> new pour new, renovated pour excellent ; good -> good ; fair, to_renovate et major_works -> to_renovate. Classe energetique "Je ne la connais pas" : AUCUN champ energy envoye (le moteur applique alors un coefficient neutre de 1,0). Ne jamais envoyer "C" par defaut.
3. Nouveaux champs (cave, annee de construction, travaux a prevoir, parkings des maisons) : voulus, les estimations changeront par rapport a l'ancien formulaire.

## PHASE 2 : NOUVEAU COMPOSANT components/forms/EstimateQuestionnaire.tsx
Une question par ecran, colonne unique centree (largeur max 760 px), charte du site : fond creme, titres Big Shoulders graisse 600 (classes t-h1, t-h2 existantes), surtitres en JetBrains Mono majuscules espacees (classe t-eyebrow existante), texte Archivo, sapin #1F221A, cuivre fonce #7A5428 pour les textes importants, cuivre #e0af6e pour les accents.

En-tete centre : fine barre de progression, etape en lettres espacees, puis les reponses deja donnees sous forme de pastilles centrees ; une pastille ramene a sa question pour la modifier, les autres reponses sont gardees.

Navigation : bouton "Continuer" centre (inactif tant que la reponse manque), "Question precedente" dessous. Chaque etape a sa propre adresse dans l'URL (parametre ?etape=...), de sorte que le bouton retour du navigateur revienne a la question precedente sans rien perdre. Etat conserve dans sessionStorage (dans un try/catch) pour survivre a un rechargement.

### Parcours selon le type
- Appartement, penthouse, duplex : type ; lieu ; surface habitable (+ surface totale facultative) ; etage (+ ascenseur oui/non, vendu sur plan oui/non) ; type de logement (classique, studio, duplex, triplex, loft) ; composition (chambres, salles de bain) ; annee de construction (+ "Je ne connais pas l'annee") ; etat (6 niveaux) ; travaux realises ; travaux a prevoir ; classe energetique ; exterieurs (balcon ou loggia, terrasse, jardin privatif) ; parkings et cave (surface de la cave en m2) ; coordonnees ; resultat.
- Maison, villa : idem sans etage ni type de logement, avec l'ecran "terrain et sous-sol" (surface du terrain, sous-sol amenage) ; pas de jardin (le terrain le couvre) ; parkings et cave ("Cave ou sous-sol non amenage", jamais le mot "privative").
- Terrain a batir : type ; lieu ; surface du terrain ; coordonnees ; resultat.
- Immeuble : type ; lieu ; coordonnees ; reponse MANUAL_ESTIMATE (deja geree par la route).

### Details des ecrans
Textes en francais repris de la maquette, a mettre dans messages/fr.json, en.json, de.json avec traductions soignees.
- Type : grandes tuiles avec icones au trait (appartement, maison, penthouse, duplex, villa, terrain a batir, immeuble), toujours empilees ou en grille centree qui ne coupe aucun texte.
- Lieu : reutilise PlaceCombobox exactement comme l'ancien formulaire (liste des lieux calculee par la page et passee en props, suggestions, aucune correction automatique), affiche en grand et centre.
- Surfaces, annee, terrain, sous-sol, chambres, salles de bain, balcon, terrasse, jardin, places, cave : grand chiffre a taper au clavier, boutons moins et plus d'une unite (1 m2, 1 an, 1 piece), curseur en plus pour la surface habitable, la surface du terrain et l'annee.
- Etat : 6 choix avec une phrase d'exemple chacun (neuf jamais habite, excellent, bon etat, a rafraichir, a renover, gros travaux a prevoir).
- Travaux realises : "Oui / Non". Si oui, postes en trois familles (gros oeuvre et energie : toiture, facade et isolation, fenetres et portes, pompe a chaleur, chauffage, panneaux solaires ; technique et pieces d'eau : electricite, cuisine, salle de bain, piscine ; finitions et exterieurs : peintures, sols, amenagements exterieurs). Chaque poste choisi demande son annee (obligatoire) et son montant (facultatif). L'ampleur envoyee (worksLevel) se deduit des postes : un poste de gros oeuvre = gros, sinon technique = moyens, sinon petits ; "Non" = aucun.
- Travaux a prevoir : "Oui / Non". Si oui, memes familles de postes et montant du devis facultatif.
- Classe energetique : etiquette en escalier coloree de A+ (vert) a I (rouge) + "Je ne la connais pas".
- Coordonnees : prenom, nom, e-mail, telephone (avec le choix du pays du telephone, Luxembourg par defaut), message facultatif, les deux consentements existants (recontact, et politique de confidentialite avec lien vers /legal/rgpd, envoye en rgpdConsent), et le captcha Turnstile existant. Memes validations et meme comportement que l'ancien formulaire : erreurs a la sortie d'un champ, toutes les erreurs et focus sur la premiere si envoi incomplet, nouvelle verification juste avant l'envoi, envoi permis si Turnstile ne charge pas en 10 s, jeton remis a zero apres tout echec.
- Resultat : prix en grand, jauge de la fourchette (bas, milieu, haut), prix au m2, fiabilite expliquee en clair selon confidence (HIGH, MEDIUM, LOW), puis la mention obligatoire (cle online_estimate_notice) en cuivre fonce et graisse forte, puis la phrase de methode (les deux versions existantes) et le lieu sur lequel le calcul se base, puis les boutons existants empiles et centres : "Prendre rendez-vous pour une visite" vers /contact (bouton principal), services vers /services, recommencer. Puis la liste de toutes les reponses avec "Modifier" (lignes fines, sans cadre), puis la note de methode de fin existante. Une modification apres le resultat relance le calcul. Apres un resultat : enregistrement du lead et evenement estimation_compute comme aujourd'hui.
- Refus et erreurs (mauvais pays, OUT_OF_COVERAGE avec suggestions qui relancent la demande, UNREALISTIC_ESTIMATE, NO_MARKET_DATA, MANUAL_ESTIMATE, captcha, erreur generale) : memes textes existants, meme mise en page centree, bouton de contact existant, et un bouton pour revenir a la question concernee.

### Correspondance avec la route (aucun champ perdu)
attribution (getAttribution()), country "LU", type, locality, commune, quartier, livingSurface, surfaceTotal, landSurface, basementFinishedSqm, floorType, vefa, atypicalType, bedrooms, year, condition, state (traduit comme ci-dessus), energy (absent si inconnue), works (category, year, amount, plus les totaux derives comme aujourd'hui), worksLevel, futureWorks (categories, amount), poolYear (annee du poste piscine s'il est coche), balconyArea, terraceArea, gardenArea, parkingIndoor et parkingOutdoor pour les appartements, parkingInterior et parkingExterior pour les maisons, caveArea, contact, message, consentements, captchaToken, sessionId, locale. Ascenseur et salles de bain : envoyes dans inputs, sans effet sur le prix.

## PHASE 3 : ROUTE
Ajoute basementFinishedSqm (nombre, 0 a 1 000, sinon ignore) dans app/api/estimate/route.ts, transmis au moteur et enregistre dans inputs. Rien d'autre ne change dans la route.

## PHASE 4 : BRANCHEMENT
app/[locale]/services/estimer/page.tsx utilise EstimateQuestionnaire a la place de EstimateForm, avec la meme liste de lieux. Supprime EstimateForm.tsx seulement si plus aucun fichier ne l'importe (il reste dans l'historique git). Verifie que l'adresse de la page et ses trois langues ne changent pas.

## PHASE 5 : TESTS ET CONTROLES
- Test du parcours sans navigateur : pour chaque type (appartement, maison, terrain, immeuble), le corps envoye a la route contient exactement les champs attendus, avec state toujours present et energy absent quand la classe est inconnue.
- Test : la mention obligatoire est presente dans le resultat dans les 3 langues.
- Test : aucune cle de message manquante en en et de.
- Lance : tsc, scripts/test-engine.mjs, scripts/test-estimateur-2026-12.mts, scripts/test-emails-clients.mts, et le test des textes d'aide (aucun "cliquez"). Tout doit passer. pnpm build et pnpm test:security ne sont pas a lancer ici.
- Si tout passe : un commit "Estimation : questionnaire une question par ecran, charte du site" (sans les fichiers temporaires _px.tmp.mjs, _tw.tmp.mjs, scripts/_*.tmp.mts, docs/chantier2b/captures, docs/confort-visuel). Sinon aucun commit.

## CONTROLE FINAL PAR UN AGENT NEUTRE
Un agent qui n'a pas fait le travail compare point par point le composant a la maquette et a ce fichier : parcours par type, champs envoyes, captcha et consentements conserves, retour du navigateur, pastilles modifiables, mention obligatoire, aucun bloc cote a cote, aucun texte coupe a 320 px de large (verification par lecture des styles), 3 langues completes, git diff limite aux fichiers autorises, aucune donnee personnelle. Il ne valide aucun point incomplet ; un point non bloquant mal fait est note et il passe au suivant.

## BILAN DANS LE TERMINAL, EN FRANCAIS SIMPLE
1. Phases 2 a 5 : VERIFIE ou NON FAIT.
2. Liste des ecrans par type de bien.
3. Ce qui a ete conserve du formulaire actuel.
4. Numero du commit, ou raison de l'absence de commit.
