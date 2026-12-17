# MISSION : CORRECTIONS DU QUESTIONNAIRE D'ESTIMATION APRES L'ESSAI DE JULIEN (17 DECEMBRE 2026)

## REGLES ABSOLUES, PRIORITAIRES SUR TOUT
1. Aucune donnee personnelle. Aucune base (ni Supabase, ni locale), aucun export, aucun fichier .env ni coffre de cles. Jamais l'admin. Exemples visiblement fictifs uniquement (Client Exemple 1, +352 000 000 001, exemple1@domaine-test.lu).
2. Aucun reseau, aucune installation de paquet, aucun push, aucune mise en ligne, aucune action qui declenche une demande d'autorisation. Ne lance aucun script qui reecrit des fichiers (en particulier scripts/insecables-messages.mjs).
3. Ne touche qu'aux fichiers necessaires aux 6 points ci-dessous, plus leurs tests et messages. La liste commune des types de biens utilisee par les autres formulaires ne change pas.
4. Design : charte du questionnaire actuel, colonne unique centree, jamais deux blocs cote a cote, aucun texte coupe a aucune largeur, aucun emoji, jamais les mots "cliquez" ou "clic".

## PHASE 0 : SAUVEGARDE
git tag avant-corrections-questionnaire-20261217

## PHASE 1 : LES 6 CORRECTIONS DECIDEES PAR JULIEN

### 1. Bouton principal du resultat : demande d'estimation sur mesure en un geste
- Libelle : "Demander une estimation précise et sur mesure" (en : "Request a precise, tailored valuation" ; de : "Präzise, individuelle Bewertung anfordern"). Il remplace "Prendre rendez-vous pour une visite" et ne mene plus vers /contact.
- Action : envoie directement la demande a la route existante app/api/contact (ne pas la modifier, sauf si un champ indispensable manque : dans ce cas, ajout minimal et explique au bilan), avec :
  - subject = "estimation" (valeur existante de SUBJECT_OPTIONS dans ContactForm) ;
  - nom, e-mail, telephone : ceux deja saisis dans le questionnaire, le client ne retape RIEN ;
  - lang = langue courante ;
  - message = recapitulatif genere par le CODE (aucune IA) : type de bien, lieu, toutes les reponses du questionnaire en lignes courtes et lisibles, puis le resultat en ligne (prix arrondi et fourchette arrondie, voir point 4), puis "Demande envoyee depuis l'estimation en ligne". Respecte la longueur maximale acceptee par la route (RULES.message) : si besoin, raccourcis les lignes les moins utiles, jamais le resultat ni les coordonnees ;
  - captchaToken : un NOUVEAU jeton Turnstile. Le widget anti-robots doit donc etre present (discret, centre) sur l'ecran du resultat ; le bouton reste inactif tant que le jeton manque, avec le meme repli que le reste du questionnaire si Turnstile ne charge pas en 10 s.
- Apres envoi reussi : le bouton est remplace par une confirmation centree, en cuivre fonce et graisse forte : "Votre demande est bien envoyée. Nous vous recontactons très vite pour organiser l'estimation sur place." (en et de traduits avec soin). Aucun second envoi possible pour ce meme resultat (protection double geste).
- En cas d'echec : message d'erreur clair et possibilite de reessayer avec un nouveau jeton.
- Les deux autres liens restent : "Découvrir nos services" (/services) et "Recommencer une estimation".

### 2. Espaces insecables dans les textes du questionnaire
Dans messages/fr.json, pour TOUTES les cles du questionnaire d'estimation et du resultat (et seulement celles-la), remplace l'espace ordinaire devant ":", ";", "?" et "!" par une espace insecable (U+00A0 ou U+202F, comme le reste du site), et assure-toi qu'aucun ":" ne peut se retrouver en debut de ligne (cas vu par Julien : "Fiabilité indicative. Pour ce type de bien, les données officielles sont moins précises : la fourchette est plus large."). Fais-le a la main ou avec un script ecrit pour l'occasion et limite a ces cles, jamais avec scripts/insecables-messages.mjs.

### 3. Prix au m2
"Soit ~6 710 € / m² selon le profil renseigné." devient "Soit environ 6 710 € par m² selon le profil renseigné." (en : "That is about €6,710 per m² based on your answers." ; de : "Das entspricht etwa 6.710 € pro m² laut Ihren Angaben."). Plus aucun "~" affiche dans le questionnaire.

### 4. Arrondi des prix affiches
Le prix et les deux bornes de la fourchette affiches au client sont arrondis aux 5 000 € les plus proches (exemple : 1 341 915 € -> 1 340 000 € ; 1 174 176 € -> 1 175 000 € ; 1 509 654 € -> 1 510 000 €), dans le resultat a l'ecran ET dans l'e-mail envoye au client (lib/email/estimation-emails.ts). Le prix au m2 affiche est calcule a partir du prix arrondi et arrondi a l'euro. Les valeurs EXACTES restent enregistrees telles quelles cote serveur et dans l'e-mail interne a l'agence (l'admin voit le detail). Une fonction unique de mise en forme, testee.

### 5. Etage : "Penthouse" au lieu de "Attique"
Sur l'ecran de l'etage, le choix "Attique" avec la phrase "Dernier étage en retrait" devient simplement "Penthouse", SANS aucune phrase en dessous (en : "Penthouse" ; de : "Penthouse"). Valeur envoyee inchangee (floorType "penthouse"). "Dernier étage" reste un choix distinct. Plus aucune occurrence des mots "Attique" ou "en retrait" dans le questionnaire, dans les 3 langues.
Verifie et ecris au bilan, chiffres a l'appui : un appartement de 100 m2 a Luxembourg-Belair choisi avec l'etage "Penthouse" donne-t-il la meme valeur qu'avant le questionnaire quand le type "penthouse" etait envoye ? Si non, ne change PAS le moteur : donne les deux valeurs au bilan, Julien decidera.

### 6. Moteur : suppression de la prime villa
Dans lib/estimation/engine.ts, la prime de type "villa" passe a 1,0 partout (getTypePremium : villa 1.15 -> 1.0 ; TYPE_COEF : villa 1.2 -> 1.0), commentaires mis a jour ("une villa est une maison, decision de Julien du 17 dec. 2026"). Rien d'autre ne change dans le moteur. Adapte les tests qui attendaient l'ancienne prime.

## PHASE 2 : TESTS
- Tests a ajouter ou adapter dans scripts/test-questionnaire-estimation.mts : corps envoye a /api/contact par le bouton (subject estimation, coordonnees reprises, recapitulatif present, longueur acceptee, aucun envoi double) ; arrondi a 5 000 € (les 3 exemples ci-dessus) ; prix au m2 sans "~" ; "Penthouse" present et "Attique" absent dans les 3 langues ; aucune espace ordinaire devant ":" ";" "?" "!" dans les cles fr du questionnaire.
- Lance : tsc, scripts/test-questionnaire-estimation.mts, scripts/test-engine.mjs, scripts/test-estimateur-2026-12.mts, scripts/test-emails-clients.mts. Tout doit passer. pnpm build et pnpm test:security ne sont pas a lancer ici (Julien les lance a la mise en ligne).
- Si tout passe : un commit "Estimation : demande sur mesure en un geste, prix arrondis, penthouse, typographie, sans prime villa" sans fichiers temporaires (_px.tmp.mjs, _tw.tmp.mjs, scripts/_*.tmp.mts, docs/chantier2b/captures, docs/confort-visuel). Sinon aucun commit.

## CONTROLE FINAL PAR UN AGENT NEUTRE
Un agent qui n'a pas fait le travail verifie point par point les 6 corrections contre ce fichier : bouton et envoi en un geste (coordonnees reprises, nouveau jeton, confirmation, pas de double envoi), espaces insecables, "environ ... par m²", arrondi a l'ecran et dans l'e-mail client mais valeurs exactes conservees cote serveur, "Penthouse" sans phrase, prime villa a 1,0 et rien d'autre change dans le moteur (git diff), 3 langues completes, aucune donnee personnelle, tests passes. Il ne valide aucun point incomplet ; un point non bloquant mal fait est note et il passe au suivant.

## BILAN DANS LE TERMINAL, EN FRANCAIS SIMPLE
1. Les 6 points : VERIFIE ou NON FAIT, avec une phrase chacun.
2. Penthouse : les deux valeurs (avant et maintenant) pour l'appartement de 100 m2 a Belair.
3. Ce que recoit l'agence quand un client utilise le nouveau bouton (exemple fictif).
4. Numero du commit, ou raison de l'absence de commit.
