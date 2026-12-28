// Audit I86 (dec. 2026) : points cles, ecoles et regions des pages de ville en
// anglais et en allemand. Le francais reste dans lib/cities.ts ; memes points,
// meme ordre, meme nombre (verifie par scripts/test-audit-7-villes.mts).

export type LangueTraduite = "en" | "de";
type Deux = Record<LangueTraduite, string[]>;

export const REGIONS: Record<string, Record<LangueTraduite, string>> = {
  Capitale: { en: "Capital", de: "Hauptstadt" },
  "Luxembourg-Ville": { en: "Luxembourg City", de: "Luxemburg-Stadt" },
  Sud: { en: "South", de: "Süden" },
  Centre: { en: "Centre", de: "Zentrum" },
  Ouest: { en: "West", de: "Westen" },
  "Côte d'Azur": { en: "French Riviera", de: "Côte d'Azur" },
  Principauté: { en: "Principality", de: "Fürstentum" },
  Toscane: { en: "Tuscany", de: "Toskana" },
  Antilles: { en: "French West Indies", de: "Französische Antillen" },
};

export const ECOLES: Record<string, Deux> = {
  "luxembourg-ville": {
    en: ["European School I (Kirchberg, private, EU)", "Vauban (private, AEFE, Gasperich)", "ISL (private, Merl)", "EIGT Luxembourg City (public)"],
    de: ["Europaschule I (Kirchberg, privat, EU)", "Vauban (privat, AEFE, Gasperich)", "ISL (privat, Merl)", "EIGT Luxemburg-Stadt (öffentlich)"],
  },
  belair: {
    en: ["Vauban (private, AEFE, Gasperich, 2 km away)", "European School I (Kirchberg, private, EU)", "ISL (private, Merl, adjacent)"],
    de: ["Vauban (privat, AEFE, Gasperich, 2 km entfernt)", "Europaschule I (Kirchberg, privat, EU)", "ISL (privat, Merl, angrenzend)"],
  },
  limpertsberg: {
    en: ["Vauban (private, AEFE)", "Lycée Michel Lucius (public, EIMAB partner)", "European School I (Kirchberg)"],
    de: ["Vauban (privat, AEFE)", "Lycée Michel Lucius (öffentlich, EIMAB-Partner)", "Europaschule I (Kirchberg)"],
  },
  kirchberg: {
    en: ["European School I (private, EU)", "Vauban (private, AEFE, 4 km away)"],
    de: ["Europaschule I (privat, EU)", "Vauban (privat, AEFE, 4 km entfernt)"],
  },
  gasperich: {
    en: ["Vauban (private, AEFE, on site)", "European School I (Kirchberg, 10 min away)"],
    de: ["Vauban (privat, AEFE, vor Ort)", "Europaschule I (Kirchberg, 10 Min. entfernt)"],
  },
  hamm: {
    en: ["St. George's International School (private, British)"],
    de: ["St. George's International School (privat, britisch)"],
  },
  merl: {
    en: ["ISL, International School of Luxembourg (private, international)"],
    de: ["ISL, International School of Luxembourg (privat, international)"],
  },
  differdange: {
    en: ["Notre-Dame Sainte-Sophie (private, Differdange centre)"],
    de: ["Notre-Dame Sainte-Sophie (privat, Differdingen-Zentrum)"],
  },
  mamer: {
    en: ["European School II (private, EU)"],
    de: ["Europaschule II (privat, EU)"],
  },
};

export const POINTS_CLES: Record<string, Deux> = {
  "luxembourg-ville": {
    en: ["Economic and political heart of the Grand Duchy", "European banking and institutional network", "UNESCO since 1994 (old town and fortifications)", "Kirchberg business district and historic centre", "The country's largest property market by value"],
    de: ["Wirtschaftliches und politisches Herz des Großherzogtums", "Europäisches Banken- und Institutionennetz", "UNESCO seit 1994 (Altstadt und Festungsanlagen)", "Geschäftsviertel Kirchberg und historisches Zentrum", "Wertmäßig größter Immobilienmarkt des Landes"],
  },
  belair: {
    en: ["The capital's most sought-after residential district", "Manor houses and villas from the 1920s to the 1970s", "New-build A++ developments with terraces and views", "Belair Park, quick access to the centre and Kirchberg", "Stable community of expatriate senior executives"],
    de: ["Gefragtestes Wohnviertel der Hauptstadt", "Herrenhäuser und Villen der 1920er bis 1970er Jahre", "Neubauten der Klasse A++ mit Terrassen und Aussicht", "Park Belair, schnell im Zentrum und in Kirchberg", "Stabile Gemeinschaft internationaler Führungskräfte"],
  },
  limpertsberg: {
    en: ["Mix of period townhouses and new residences", "University of Luxembourg (Limpertsberg Campus)", "Gardens, theatres, Glacis market", "Excellent tram and bus connections"],
    de: ["Bürgerhäuser und neue Wohnanlagen", "Universität Luxemburg (Campus Limpertsberg)", "Gärten, Theater, Markt am Glacis", "Hervorragende Anbindung mit Straßenbahn und Bus"],
  },
  kirchberg: {
    en: ["European business and institutional district", "Contemporary architecture by Pei, Foster and Bofill", "T1 tram to the station", "Recent A++/A+ new-build developments", "Auchan shopping centre, Philharmonie, Mudam"],
    de: ["Europäisches Geschäfts- und Institutionsviertel", "Zeitgenössische Architektur von Pei, Foster und Bofill", "Straßenbahn T1 bis zum Bahnhof", "Jüngere Neubauten der Klassen A++/A+", "Einkaufszentrum Auchan, Philharmonie, Mudam"],
  },
  bonnevoie: {
    en: ["Southern district, urban mix", "Close to the station and Cloche d'Or", "Gentrifying since 2018", "Renovated older homes alongside new-build"],
    de: ["Südliches Viertel, urbane Mischung", "Nahe Bahnhof und Cloche d'Or", "Aufwertung seit 2018", "Sanierter Altbau neben Neubau"],
  },
  cents: {
    en: ["Quiet residential district in the east", "Close to Findel airport and Kirchberg", "Houses and villas from the 1960s to the 1990s", "Popular with international families"],
    de: ["Ruhiges Wohnviertel im Osten", "Nahe Flughafen Findel und Kirchberg", "Häuser und Villen der 1960er bis 1990er Jahre", "Beliebt bei internationalen Familien"],
  },
  cessange: {
    en: ["Southern district, growing with Cloche d'Or", "Detached houses and new-build developments", "Close to schools and the A4"],
    de: ["Südliches Viertel, wächst mit der Cloche d'Or", "Einfamilienhäuser und Neubauten", "Nahe Schulen und A4"],
  },
  clausen: {
    en: ["Historic district below the upper town", "Converted former breweries (Rives de Clausen)", "UNESCO heritage, nightlife atmosphere", "Niche market, rare properties"],
    de: ["Historisches Viertel unterhalb der Oberstadt", "Umgenutzte ehemalige Brauereien (Rives de Clausen)", "UNESCO-Erbe, lebhaftes Nachtleben", "Nischenmarkt, seltene Objekte"],
  },
  eich: {
    en: ["North-eastern district, near Dommeldange", "Quiet houses and condominiums", "Quick access to Kirchberg and the A1 motorway"],
    de: ["Nordöstliches Viertel, nahe Dommeldingen", "Ruhige Häuser und Eigentumswohnungen", "Schnell in Kirchberg und auf der Autobahn A1"],
  },
  gasperich: {
    en: ["Cloche d'Or hub, Vauban school", "High-end A++ new-build developments", "Strong rental demand from offices", "National stadium next door"],
    de: ["Standort Cloche d'Or, Vauban-Schule", "Gehobene Neubauten der Klasse A++", "Starke Mietnachfrage durch Büros", "Nationalstadion nebenan"],
  },
  grund: {
    en: ["UNESCO district below the upper town", "Remarkable heritage from the 17th to the 19th century", "Very narrow market, rare properties", "Local life and restaurants"],
    de: ["UNESCO-Viertel unterhalb der Oberstadt", "Bemerkenswertes Erbe des 17. bis 19. Jahrhunderts", "Sehr enger Markt, seltene Objekte", "Lokales Leben und Restaurants"],
  },
  hamm: {
    en: ["St. George's school (private, British)", "Green district on the edge of the forest", "Houses and condominiums"],
    de: ["Schule St. George's (privat, britisch)", "Grünes Viertel am Waldrand", "Häuser und Eigentumswohnungen"],
  },
  hollerich: {
    en: ["Western district, changing fast", "Converted former warehouses", "Good access to the station and the A6"],
    de: ["Westliches Viertel im Wandel", "Umgenutzte ehemalige Lagerhäuser", "Gute Anbindung an Bahnhof und A6"],
  },
  merl: {
    en: ["Family residential district", "ISL school (private, international)", "Merl Park, quality of life"],
    de: ["Familienfreundliches Wohnviertel", "Schule ISL (privat, international)", "Merler Park, Lebensqualität"],
  },
  neudorf: {
    en: ["North-eastern valley, access to Kirchberg", "Mix of houses and apartment buildings", "Findel airport nearby"],
    de: ["Nordöstliches Tal, Zugang zu Kirchberg", "Häuser und Mehrfamilienhäuser", "Flughafen Findel in der Nähe"],
  },
  pfaffenthal: {
    en: ["Historic valley below the upper town", "Panoramic lift to the Pescatore", "T1 tram, bridge station", "Narrow market, distinctive properties"],
    de: ["Historisches Tal unterhalb der Oberstadt", "Panoramaaufzug zum Pescatore", "Straßenbahn T1, Bahnhof an der Brücke", "Enger Markt, besondere Objekte"],
  },
  weimerskirch: {
    en: ["Small northern district next to Kirchberg", "Preserved village character", "Major changes since 2015"],
    de: ["Kleines nördliches Viertel neben Kirchberg", "Erhaltener Dorfcharakter", "Starker Wandel seit 2015"],
  },
  "esch-sur-alzette": {
    en: ["Second city of the Grand Duchy", "Belval (university campus, Rockhal)", "Successful conversion of the steel industry sites", "European Capital of Culture 2022"],
    de: ["Zweitgrößte Stadt des Großherzogtums", "Belval (Universitätscampus, Rockhal)", "Gelungene Umnutzung der Stahlindustrie", "Europäische Kulturhauptstadt 2022"],
  },
  differdange: {
    en: ["Third city in the country", "Industrial conversion, Gerlach Park", "Notre-Dame Sainte-Sophie private school", "Quick access to France and Belgium"],
    de: ["Drittgrößte Stadt des Landes", "Industrielle Umnutzung, Park Gerlach", "Privatschule Notre-Dame Sainte-Sophie", "Schnell in Frankreich und Belgien"],
  },
  dudelange: {
    en: ["Fourth city, on the French border", "Houses and new-build developments", "CNA cultural centre", "Connections to Esch and Luxembourg City"],
    de: ["Viertgrößte Stadt, an der französischen Grenze", "Häuser und Neubauten", "Kulturzentrum CNA", "Anbindung an Esch und Luxemburg-Stadt"],
  },
  mamer: {
    en: ["European School II (private, EU)", "Western ring around the capital", "Family houses and condominiums", "Quick access to the A6"],
    de: ["Europaschule II (privat, EU)", "Westlicher Ring um die Hauptstadt", "Familienhäuser und Eigentumswohnungen", "Schnell auf der A6"],
  },
  strassen: {
    en: ["Premium western ring", "Mostly family houses", "Shops and restaurants", "In high demand with international families"],
    de: ["Gehobener westlicher Ring", "Überwiegend Familienhäuser", "Geschäfte und Restaurants", "Sehr gefragt bei internationalen Familien"],
  },
  bertrange: {
    en: ["Western ring", "Belle Étoile shopping centre", "Mix of houses and condominiums", "European School II nearby"],
    de: ["Westlicher Ring", "Einkaufszentrum Belle Étoile", "Häuser und Eigentumswohnungen", "Europaschule II in der Nähe"],
  },
  walferdange: {
    en: ["Northern ring", "Alzette valley", "Mostly detached houses", "Direct access to Kirchberg"],
    de: ["Nördlicher Ring", "Alzette-Tal", "Überwiegend Einfamilienhäuser", "Direkter Zugang zu Kirchberg"],
  },
  paris: {
    en: ["French capital and European reference market", "20 districts with contrasting profiles", "Concentration of Trophy Assets (Golden Triangle, 6th, 16th)", "Private mansions from the 17th to the 19th century"],
    de: ["Französische Hauptstadt und europäischer Referenzmarkt", "20 Arrondissements mit unterschiedlichen Profilen", "Viele Trophy Assets (Triangle d'Or, 6., 16.)", "Stadtpalais des 17. bis 19. Jahrhunderts"],
  },
  cannes: {
    en: ["Croisette, Film Festival, MIPIM", "Californie and Super Cannes villas", "Seafront penthouses", "Highly international market"],
    de: ["Croisette, Filmfestspiele, MIPIM", "Villen in Californie und Super Cannes", "Penthouses am Meer", "Sehr internationaler Markt"],
  },
  nice: {
    en: ["Fifth French city, capital of the Riviera", "Old Nice, Promenade des Anglais, Mont Boron", "Côte d'Azur airport (3rd in France)", "Broader market than Cannes"],
    de: ["Fünftgrößte Stadt Frankreichs, Hauptstadt der Côte d'Azur", "Altstadt, Promenade des Anglais, Mont Boron", "Flughafen Côte d'Azur (3. in Frankreich)", "Breiterer Markt als Cannes"],
  },
  "saint-tropez": {
    en: ["Riviera legend, highly seasonal market", "Capon, Pampelonne and Ramatuelle villas", "South-east of St-Tropez: the premium belt", "Almost exclusively Trophy Assets"],
    de: ["Mythos Côte d'Azur, stark saisonaler Markt", "Villen in Capon, Pampelonne und Ramatuelle", "Südosten von St-Tropez: die Premium-Lage", "Fast ausschließlich Trophy Assets"],
  },
  monaco: {
    en: ["The world's most expensive property market per sqm", "Carré d'Or, Larvotto, Monte-Carlo", "Tax stability (residence)", "Penthouses, sea views, security"],
    de: ["Teuerster Immobilienmarkt der Welt pro m²", "Carré d'Or, Larvotto, Monte-Carlo", "Steuerliche Stabilität (Wohnsitz)", "Penthouses, Meerblick, Sicherheit"],
  },
  geneve: {
    en: ["UN hub, private banking", "Cologny, Vandœuvres and Versoix, premium", "Lex Koller governs non-resident access", "Narrow market, high prices"],
    de: ["UN-Standort, Private Banking", "Cologny, Vandœuvres und Versoix, Premium-Lagen", "Lex Koller regelt den Zugang Nichtansässiger", "Enger Markt, hohe Preise"],
  },
  lausanne: {
    en: ["IOC, EPFL, university", "Next to the Lavaux UNESCO vineyards", "Pully, Lutry and Saint-Sulpice, premium", "Broader market than Geneva"],
    de: ["IOC, EPFL, Universität", "Neben dem UNESCO-Weinbaugebiet Lavaux", "Pully, Lutry und Saint-Sulpice, Premium-Lagen", "Breiterer Markt als Genf"],
  },
  zurich: {
    en: ["Economic capital of Switzerland", "Private banking, Big Tech hub (Google EMEA)", "Goldküste (north shore), premium", "Lex Koller and cantonal restrictions"],
    de: ["Wirtschaftshauptstadt der Schweiz", "Private Banking, Big-Tech-Standort (Google EMEA)", "Goldküste (Nordufer), Premium-Lage", "Lex Koller und kantonale Beschränkungen"],
  },
  bruxelles: {
    en: ["Capital of Belgium and of the EU", "Uccle, Ixelles and Châtelain, premium", "Active European market", "19th-century townhouses"],
    de: ["Hauptstadt Belgiens und der EU", "Uccle, Ixelles und Châtelain, Premium-Lagen", "Aktiver europäischer Markt", "Stadthäuser des 19. Jahrhunderts"],
  },
  anvers: {
    en: ["Second Belgian city, major port", "Diamond trade, fashion (Dries Van Noten)", "Gentrified southern district (Het Zuid)", "Rich Flemish heritage"],
    de: ["Zweitgrößte Stadt Belgiens, bedeutender Hafen", "Diamantenhandel, Mode (Dries Van Noten)", "Aufgewertetes Südviertel (Het Zuid)", "Reiches flämisches Erbe"],
  },
  amsterdam: {
    en: ["Dutch capital, post-Brexit financial hub", "UNESCO canals", "Oud-Zuid, Jordaan, Vondelpark", "Chronic housing shortage"],
    de: ["Niederländische Hauptstadt, Finanzplatz nach dem Brexit", "UNESCO-Grachten", "Oud-Zuid, Jordaan, Vondelpark", "Chronische Wohnungsknappheit"],
  },
  londres: {
    en: ["Mayfair, Belgravia, Knightsbridge and Kensington, premium", "The most liquid global market", "Flows refocused by Brexit"],
    de: ["Mayfair, Belgravia, Knightsbridge und Kensington, Premium-Lagen", "Liquidester Markt der Welt", "Brexit hat die Ströme neu ausgerichtet"],
  },
  madrid: {
    en: ["Spanish capital, economic engine", "Salamanca, Chamberí and Centro, premium", "Rising market, return of international capital"],
    de: ["Spanische Hauptstadt, Wirtschaftsmotor", "Salamanca, Chamberí und Centro, Premium-Lagen", "Steigender Markt, Rückkehr internationalen Kapitals"],
  },
  barcelone: {
    en: ["Eixample, Pedralbes and Sarrià, premium", "Highly international Mediterranean market", "Catalan Modernism", "Stricter rental regulation"],
    de: ["Eixample, Pedralbes und Sarrià, Premium-Lagen", "Sehr internationaler Mittelmeermarkt", "Katalanischer Modernisme", "Verschärfte Mietregulierung"],
  },
  lisbonne: {
    en: ["Chiado, Príncipe Real and Lapa, premium", "Climate, quality of life, taxation", "Golden Visa reworked", "Market being restructured"],
    de: ["Chiado, Príncipe Real und Lapa, Premium-Lagen", "Klima, Lebensqualität, Besteuerung", "Goldenes Visum neu geregelt", "Markt im Umbau"],
  },
  porto: {
    en: ["Second Portuguese city", "Foz do Douro, Boavista, UNESCO centre", "More accessible market than Lisbon", "Heritage and port wine cellars"],
    de: ["Zweitgrößte Stadt Portugals", "Foz do Douro, Boavista, UNESCO-Zentrum", "Zugänglicherer Markt als Lissabon", "Kulturerbe und Portweinkeller"],
  },
  rome: {
    en: ["Italian capital, UNESCO heritage", "Centro storico, Parioli and Aventino, premium", "Conservative market, rare properties"],
    de: ["Italienische Hauptstadt, UNESCO-Erbe", "Centro storico, Parioli und Aventino, Premium-Lagen", "Konservativer Markt, seltene Objekte"],
  },
  milan: {
    en: ["Economic capital of Italy", "Quadrilatero della Moda, Brera, CityLife", "Strongly growing market", "Fashion, finance, design"],
    de: ["Wirtschaftshauptstadt Italiens", "Quadrilatero della Moda, Brera, CityLife", "Stark wachsender Markt", "Mode, Finanzen, Design"],
  },
  florence: {
    en: ["UNESCO Renaissance heritage", "Centro storico and Oltrarno, premium", "Residential Tuscany (villas, fattorie)", "Conservative market"],
    de: ["UNESCO-Erbe der Renaissance", "Centro storico und Oltrarno, Premium-Lagen", "Wohnen in der Toskana (Villen, fattorie)", "Konservativer Markt"],
  },
  vienne: {
    en: ["Austrian capital, world no. 1 for quality of life", "1st district (Innere Stadt), 19th (Döbling)", "Stable market, clear taxation"],
    de: ["Österreichische Hauptstadt, weltweit Nr. 1 bei der Lebensqualität", "1. Bezirk (Innere Stadt), 19. Bezirk (Döbling)", "Stabiler Markt, klare Besteuerung"],
  },
  berlin: {
    en: ["German capital, cultural scene", "Mitte, Charlottenburg, Prenzlauer Berg (districts)", "Rent cap and strict regulations", "Changing market"],
    de: ["Deutsche Hauptstadt, Kulturszene", "Bezirke Mitte, Charlottenburg, Prenzlauer Berg", "Mietendeckel und strenge Vorschriften", "Markt im Wandel"],
  },
  munich: {
    en: ["Germany's most expensive city", "Schwabing, Bogenhausen and Lehel, premium", "BMW, Allianz, Siemens (head offices)", "Very tight market"],
    de: ["Teuerste Stadt Deutschlands", "Schwabing, Bogenhausen und Lehel, Premium-Lagen", "Sitz von BMW, Allianz und Siemens", "Sehr angespannter Markt"],
  },
  francfort: {
    en: ["Financial capital of Germany", "ECB, Bundesbank, banks", "Westend, Sachsenhausen, Bornheim", "Major European air hub"],
    de: ["Finanzhauptstadt Deutschlands", "EZB, Bundesbank, Banken", "Westend, Sachsenhausen, Bornheim", "Bedeutendes europäisches Luftfahrtdrehkreuz"],
  },
  hambourg: {
    en: ["Second German city, major port", "HafenCity, Eppendorf and Blankenese, premium", "Media, trade, logistics"],
    de: ["Zweitgrößte Stadt Deutschlands, bedeutender Hafen", "HafenCity, Eppendorf und Blankenese, Premium-Lagen", "Medien, Handel, Logistik"],
  },
  dubai: {
    en: ["United Arab Emirates, global hub", "Palm Jumeirah, Downtown, DIFC, Emirates Hills", "No income tax, favourable taxation for residents", "Highly international market"],
    de: ["Vereinigte Arabische Emirate, globales Drehkreuz", "Palm Jumeirah, Downtown, DIFC, Emirates Hills", "Keine Einkommensteuer, günstige Besteuerung für Ansässige", "Sehr internationaler Markt"],
  },
  "new-york": {
    en: ["Manhattan: Tribeca, SoHo, Upper East/West Side", "Brooklyn: Williamsburg, DUMBO", "Premium global market", "Cooperatives, condominiums, brownstones"],
    de: ["Manhattan: Tribeca, SoHo, Upper East/West Side", "Brooklyn: Williamsburg, DUMBO", "Globaler Premium-Markt", "Cooperatives, Condominiums, Brownstones"],
  },
  miami: {
    en: ["South Beach, Miami Beach and Brickell, premium", "Latin American hub", "Florida tax appeal (no state income tax)", "Highly international market"],
    de: ["South Beach, Miami Beach und Brickell, Premium-Lagen", "Drehkreuz für Lateinamerika", "Steuervorteil Florida (keine Einkommensteuer des Bundesstaats)", "Sehr internationaler Markt"],
  },
  "saint-barthelemy": {
    en: ["French West Indies, highly confidential market", "Gustavia, Saint-Jean and Lurin villas", "Almost exclusively Trophy Assets", "Mostly off-market"],
    de: ["Französische Antillen, sehr vertraulicher Markt", "Villen in Gustavia, Saint-Jean und Lurin", "Fast ausschließlich Trophy Assets", "Überwiegend Off-Market"],
  },
};
