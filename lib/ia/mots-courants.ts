// Mots courants du francais, de l'anglais, de l'allemand et du
// luxembourgeois, surtout ceux de l'immobilier (serie 4, 26 dec. 2026).
// AUCUN nom de personne ni nom de localite ici : seulement des mots du
// dictionnaire. Certains sont aussi portes comme nom de famille ou prenom
// (« klein », « weiss », « lang », « pierre », « claire »...) : c'est
// justement leur role. Ils servent a deux barrieres de lib/ia/barrieres.ts :
//   - un nom de famille d'un contact de la base qui est aussi un mot courant
//     ne bloque l'envoi que s'il est colle a son prenom ;
//   - apres une formule qui n'est pas une civilite (« contactez », « famille »,
//     « call »...), un mot courant n'est pas pris pour un nom
//     (« famille nombreuse »). Apres « Madame », « Herr »... tout mot bloque.
// Ecriture : minuscules, sans accent, ß -> ss (forme de cleMot).
// Controle : scripts/test-serie4.mts verifie qu'aucune localite du
// Luxembourg (lib/geo/lu-localities.ts) n'y figure.

const FR =
  // mots outils
  "a au aux avec ce ces cet cette chez dans de des du elle elles en et il ils je la le les leur leurs lui ma mais me mes moi mon ne ni nos notre nous on ou par pas pour qu que qui sa sans se ses si son sur ta te tes toi ton tous tout toute toutes tres tu un une vos votre vous y " +
  "apres avant bien car comme comment depuis donc encore entre ici jamais la plus moins peu puis quand quel quelle quels quelles sous vers deja aussi alors ainsi assez beaucoup trop toujours souvent " +
  "est sont etre avoir ai as avons avez ont fait faire peut peuvent veux voudrais voudrait cherche cherchons recherche vend vends vendre acheter achete louer loue visite visiter habiter " +
  "bonjour bonsoir merci svp distinguees distingues meilleures meilleurs sinceres respectueuses amities rappel rappeler disponible disponibles possible rapidement directement nombreuse nombreux nombreuses recomposee monoparentale " +
  // logement
  "maison maisons appartement appartements studio duplex triplex penthouse loft villa chalet immeuble residence terrain terrains parcelle bureau bureaux commerce local locaux entrepot hangar ferme grange " +
  "piece pieces chambre chambres salon sejour salle salles bain bains douche cuisine equipee ouverte cellier buanderie cave caves grenier combles garage garages parking emplacement emplacements jardin jardins terrasse terrasses balcon balcons veranda piscine " +
  "etage etages rez chaussee sous-sol ascenseur escalier entree couloir dressing placard bureau mezzanine toit toiture facade fenetre fenetres porte portes sol sols parquet carrelage chauffage gaz electrique fioul pompe chaleur isolation " +
  "neuf neuve ancien ancienne renove renovee renover lumineux lumineuse clair claire calme spacieux spacieuse grand grande grands grandes petit petite petits petites beau belle beaux belles joli jolie haut haute bas basse large long longue " +
  "blanc blanche noir noire gris grise vert verte bleu bleue rouge jaune brun brune rose " +
  "pierre bois brique beton verre marbre acier " +
  "prix vente location loyer charges frais notaire agence agences mandat exclusif exclusive offre offres estimation estimer visite visites dossier contrat bail compromis acte " +
  "proche centre quartier rue route avenue place gare ecole ecoles commerces transports bus train autoroute frontiere vue sud nord est ouest campagne ville village " +
  "famille enfants enfant couple personne personnes investisseur investissement rendement " +
  // Serie 5 : mots d'annonce courants, masques a tort une fois les mots inconnus masques par defaut.
  "vis arbore arboree parental parentale " +
  "un deux trois quatre cinq six sept huit neuf dix vingt cent mille ";

const EN =
  "the an and or of to in on at by for with from about as is are be been was were have has had do does can could would should will this that these those there here it its my your our their his her we they you me us them " +
  "please thanks thank hello call contact more details info information form center centre today now soon directly back later again tomorrow asap anytime " +
  "house houses home flat flats apartment apartments studio penthouse villa building plot land office offices shop room rooms bedroom bedrooms bathroom bathrooms kitchen living dining garden gardens terrace balcony garage parking cellar attic basement floor floors lift elevator " +
  "new old renovated bright light quiet large big small little nice beautiful lovely spacious modern white black grey gray green blue red stone wood brick " +
  "price sale rent rental lease agency offer viewing visit near close city town village station school schools family children couple owner landlord seller buyer tenant " +
  "one two three four five six seven eight nine ten hundred thousand ";

const DE =
  "der die das den dem des ein eine einen einem einer eines und oder mit ohne fur von vom zu zum zur im in an am auf aus bei nach uber unter vor hinter neben zwischen ist sind war waren hat haben wird werden kann konnen ich du er sie es wir ihr ihre ihren ihnen uns unser unsere sehr auch noch nur schon " +
  "bitte danke hallo guten tag gerne kontakt anfrage information informationen heute jetzt direkt " +
  "haus hauser wohnung wohnungen zimmer raum raume kuche bad bader badezimmer dusche schlafzimmer wohnzimmer esszimmer arbeitszimmer keller dachboden speicher garage garagen stellplatz stellplatze garten garten terrasse balkon aufzug treppe flur diele etage stockwerk erdgeschoss obergeschoss dachgeschoss " +
  "grundstuck baugrundstuck bauland buro gewerbe laden lager halle hof bauernhof scheune fenster tur turen boden parkett fliesen heizung gas warmepumpe dach fassade " +
  "neu neue neuer neues alt alte alter altes renoviert saniert hell helle heller ruhig ruhige gross grosse grosser grosses klein kleine kleiner kleines schon schone schoner schones geraumig modern weiss weisse schwarz grau grun blau rot gelb braun lang lange breit hoch " +
  "stein holz ziegel beton glas wald feld wiese bach see " +
  "fein kellerabteil tiefgarage tiefgaragenstellplatz stellplatz einbaukuche " +
  "preis kauf kaufen verkauf verkaufen miete mieten pacht makler agentur angebot besichtigung termin vertrag nahe zentrum stadt dorf ort bahnhof schule schulen familie kinder paar eigentumer besitzer verkaufer vermieter mieter kaufer " +
  "eins zwei drei vier funf sechs sieben acht neun zehn hundert tausend ";

const LB =
  "an den d dat de der e eng een ass sinn mat fir vun op am aus bei no iwwer ech du hien si mir dir hir eis äis meng mäin w.e.g merci moien gudde gudden " +
  "haus hais wunneng zëmmer zemmer kichen buedzëmmer buedzemmer keller gaart terrass balkon garage parking stack etage kaf verkaf locatioun präis prais agence " +
  "nei neien al alen grouss grousse kleng klengen schéin schein hell roueg ";

/** Mots courants (forme de comparaison : minuscules, sans accent, ß -> ss). */
export const MOTS_COURANTS: ReadonlySet<string> = new Set(
  `${FR}${EN}${DE}${LB}`
    .split(/\s+/)
    .map((m) => m.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/ß/g, "ss"))
    .filter(Boolean),
);

export const estMotCourant = (cle: string): boolean => MOTS_COURANTS.has(cle);
