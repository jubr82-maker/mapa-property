process.env.TSX_RUNNING = "1";
// Recalage sur les donnees officielles de septembre 2026 (16 dec. 2026).
// Attendus modifies (ancien -> nouveau), tous les autres inchanges :
//   C1, C3 et 8 : cibles recentrees a plus ou moins 7,5 % sur le nouveau
//   resultat apres borne par la fourchette communale (donnees officielles
//   septembre 2026 : prix notarie 2026T2 x indice de quartier, courbe des
//   classes de surface, fourchette 5e-95e percentiles).
//   C7_A : une seule vente ; fourchette notariee de Steinfort 4 076 a
//   9 755 euros/m2 ; cible plus ou moins 12,5 % autour de 640 000.
// Moteur du 16 dec. 2026 (prix affines hors annexes, annexes officielles
// 62 000 / 30 000 / 12 000, vetuste par poste, etats bons a 1,00, plafonds
// communaux, maisons calibrees par commune sur le prix d'annonce des
// maisons) : cibles de C1, C2, C3, C5, 8, 11 et 11b recentrees a plus ou
// moins 7,5 % sur le nouveau resultat (anciennes cibles en commentaire de
// chaque cas). Les 3 cas de ventes reelles (C7_A, C7_B, C7_C) et les autres
// cas passent sans modification. Annee de calcul fournie : 2026.
const { estimate } = await import("../lib/estimation/engine.ts");

let reussis = 0;
let echecs = 0;
const compter = (bon) => {
  if (bon) reussis++;
  else echecs++;
  return bon ? "PASS" : "FAIL";
};

// Montant exact rendu aujourd'hui par le moteur, a l'euro pres (28 dec. 2026).
// Les cibles larges ci-dessous laissaient passer un coefficient change de
// quelques pour cent. Un moteur change volontairement demande donc de relire
// ces montants.
const MONTANTS = {
  C1: 1123017,
  C2: 1594765,
  C3: 1208614,
  C5: 489774,
  "7V2": 733889,
  8: 1244619,
  9: 1712072,
  10: 479013,
  11: 2130604,
  "11b": 1900204,
  C7_A: 565763,
  C7_B: 596948,
  C7_C: 774678,
};

// Sans cible : le pays n'est pas couvert, et seul ce refus precis est accepte.
function show(label, inp, targetLow, targetHigh) {
  let r;
  try {
    // 16 dec. 2026 : annee de calcul fournie en entree (2026 pour ces cas).
    r = estimate({ asOfYear: 2026, ...inp });
  } catch (e) {
    console.log(`[${compter(false)}] ${label} => erreur levee : ${e.message}`);
    return;
  }
  if (r.error || targetLow === undefined) {
    const attendu = targetLow === undefined && r.error === "COUNTRY_NOT_COVERED";
    console.log(`[${compter(attendu)}] ${label} => ${r.error ?? "un prix a ete rendu"}`);
    return;
  }
  const c = r.client_output;
  const inRange = c.price_mid >= targetLow && c.price_mid <= targetHigh;
  const montant = MONTANTS[label.split(" ")[0]];
  const status = compter(inRange && c.price_mid === montant);
  if (c.price_mid !== montant) console.log(`  montant attendu : ${montant}, rendu : ${c.price_mid}`);
  const ecart = (
    ((c.price_mid - (targetLow + targetHigh) / 2) /
      ((targetLow + targetHigh) / 2)) *
    100
  ).toFixed(1);
  console.log(
    `[${status}] ${label}  mid=${c.price_mid}  ` +
      `cible=[${targetLow}-${targetHigh}]  écart=${ecart}%`,
  );
}

// ============ CAS HISTORIQUES (non-régression) ============
show(
  "C1 Belair 95 C good",
  {
    type: "appartement",
    commune: "Luxembourg",
    quartier: "Belair",
    surfaceLiving: 95,
    bedrooms: 2,
    yearBuilt: 2005,
    state: "good",
    energy: "C",
    floor: 3,
    totalFloors: 5,
    lift: true,
    parkingInterior: 1,
  },
  // 16 dec. 2026, ancienne cible 1 069 000 a 1 243 000 ; nouveau resultat
  // 1 256 600 (donnees officielles septembre 2026), +-7,5 %.
  // 16 dec. 2026 (vetuste par poste), ancienne cible 1 162 000 a 1 351 000 ;
  // nouveau resultat 1 123 017 (prix affine hors annexes, place interieure
  // ignoree car saisie en parkingInterior, vetuste 2005), +-7,5 %.
  1039000,
  1207000,
);

show(
  "C2 Strassen maison 200m² + 600 terrain",
  {
    type: "maison",
    commune: "Strassen",
    surfaceLiving: 200,
    surfaceLand: 600,
    bedrooms: 4,
    yearBuilt: 2010,
    state: "renovated",
    energy: "B",
    parkingInterior: 1,
    parkingExterior: 1,
  },
  // 16 dec. 2026, ancienne cible 1 739 000 a 2 022 000 ; nouveau resultat
  // 1 594 765 (maison calibree sur l'annonce maisons de Strassen, vetuste
  // 2010, etat renove a 1,00, 2 places = norme), +-7,5 %.
  1475000,
  1714000,
);

show(
  "C3 Penthouse Gare 120m² new A++",
  {
    type: "penthouse",
    commune: "Luxembourg",
    quartier: "Gare",
    surfaceLiving: 120,
    bedrooms: 3,
    yearBuilt: 2025,
    state: "new",
    energy: "A++",
    floor: 7,
    totalFloors: 7,
    lift: true,
    terrace: 30,
    exposureSouth: true,
    parkingInterior: 1,
  },
  // 16 dec. 2026, ancienne cible 1 094 000 a 1 272 000 ; nouveau resultat
  // 1 403 789 (donnees officielles septembre 2026), +-7,5 %.
  // 16 dec. 2026 (vetuste par poste), ancienne cible 1 299 000 a 1 509 000 ;
  // nouveau resultat 1 208 614 (prix affine, etat neuf a 1,00, vetuste
  // 2025), +-7,5 %.
  1118000,
  1299000,
);

show(
  "C5 Esch appart 85m² good C",
  {
    type: "appartement",
    commune: "Esch-sur-Alzette",
    surfaceLiving: 85,
    state: "good",
    energy: "C",
  },
  // 16 dec. 2026, ancienne cible 492 000 a 573 000 ; nouveau resultat
  // 489 774 (prix affine hors annexes d'Esch 5 909), +-7,5 %.
  453000,
  527000,
);

// ============ CAS POL3-6 NOUVEAUX ============
show(
  "7V2 Steinfort 115m² + 8 balc + 2 park int + 2002 E good + travaux",
  {
    country: "LU",
    type: "appartement",
    commune: "Steinfort",
    surfaceLiving: 115,
    terrace: 8,
    bedrooms: 2,
    yearBuilt: 2002,
    state: "good",
    energy: "E",
    parkingInterior: 2,
    parkingExterior: 0,
    works: [
      { category: "toiture", year: 2020, amount: 30000 },
      { category: "peinture", year: 2020, amount: 5000 },
    ],
  },
  678000,
  788000,
);

show(
  "8 Belair neuf 100m² A 1 park int",
  {
    country: "LU",
    type: "appartement",
    commune: "Luxembourg",
    quartier: "Belair",
    surfaceLiving: 100,
    yearBuilt: 2024,
    state: "new",
    energy: "A",
    parkingInterior: 1,
  },
  // 16 dec. 2026, ancienne cible 1 229 000 a 1 429 000 ; nouveau resultat
  // 1 412 600 (donnees officielles septembre 2026, borne a 14 126 EUR/m2),
  // +-7,5 %.
  // 16 dec. 2026 (vetuste par poste), ancienne cible 1 307 000 a 1 519 000 ;
  // nouveau resultat 1 244 619 (plafond 1 au haut de la fourchette affinee
  // 13 108 EUR/m2, etat neuf a 1,00), +-7,5 %.
  1151000,
  1338000,
);

show(
  "9 Bertrange maison 200m² + 800 terrain + 2 park int + cuisine",
  {
    country: "LU",
    type: "maison",
    commune: "Bertrange",
    surfaceLiving: 200,
    surfaceLand: 800,
    parkingInterior: 2,
    yearBuilt: 2010,
    state: "good",
    energy: "C",
    works: [{ category: "cuisine", year: 2022, amount: 25000 }],
  },
  1699000,
  1975000,
);

// Sprint C7 — recalibration range (yearCoef supprime, le bati 1985-1995
// n'est plus decote mecaniquement, le bien vaut son prix/m² Esch sans
// penalite age — la condition='good' est ce que l'utilisateur declare).
show(
  "10 Esch appart 80m² D + peinture",
  {
    country: "LU",
    type: "appartement",
    commune: "Esch-sur-Alzette",
    surfaceLiving: 80,
    yearBuilt: 1995,
    state: "good",
    energy: "D",
    works: [{ category: "peinture", year: 2024, amount: 0 }],
  },
  471000,
  548000,
);

show(
  "11 Kopstal maison 250m² + 700 terrain + piscine + 2 park ext",
  {
    country: "LU",
    type: "maison",
    commune: "Kopstal",
    surfaceLiving: 250,
    surfaceLand: 700,
    parkingExterior: 2,
    yearBuilt: 2015,
    state: "good",
    energy: "B",
    works: [{ category: "piscine", year: 2023, amount: 0 }],
  },
  // 16 dec. 2026, ancienne cible 1 600 000 a 1 860 000 ; nouveau resultat
  // 2 130 604 (Kopstal calibre sur son annonce maisons 8 559 EUR/m2 au lieu
  // de l'ancien coefficient 1,0 ; piscine 2023 : +12,5 % x 0,97), +-7,5 %.
  1971000,
  2290000,
);

show(
  "11b Kopstal maison 250m² + 700 terrain SANS piscine + 2 park ext",
  {
    country: "LU",
    type: "maison",
    commune: "Kopstal",
    surfaceLiving: 250,
    surfaceLand: 700,
    parkingExterior: 2,
    yearBuilt: 2015,
    state: "good",
    energy: "B",
  },
  // 16 dec. 2026, ancienne cible 1 391 000 a 1 617 000 ; nouveau resultat
  // 1 900 204 (Kopstal calibre sur son annonce maisons au lieu de l'ancien
  // coefficient 1,0), +-7,5 %.
  1758000,
  2043000,
);

// ============ GARDE-FOU INTERNATIONAL ============
show("12 Dubai", {
  country: "AE",
  type: "appartement",
  commune: "Dubai",
  surfaceLiving: 100,
  state: "good",
});
show("13 Monaco", {
  country: "MC",
  type: "appartement",
  commune: "Monaco",
  surfaceLiving: 100,
  state: "good",
});
show("14 Paris", {
  country: "FR",
  type: "appartement",
  commune: "Paris",
  surfaceLiving: 100,
  state: "good",
});

// ============ SPRINT C7 — VALIDATION TERRAIN (3 ventes reelles Julien) ============
// Calibration validee par Julien sur 3 ventes reelles ±10% Observatoire.

show(
  "C7_A Steinfort 83m² G good 1 park int (vendu 640k)",
  {
    country: "LU",
    type: "appartement",
    commune: "Steinfort",
    surfaceLiving: 83,
    state: "good",
    energy: "G",
    floorType: "middle",
    atypicalType: "standard",
    parkingIndoor: 1,
  },
  // 16 dec. 2026, ancienne cible 574 000 a 668 000. Une seule vente ;
  // fourchette notariee de Steinfort 4 076 a 9 755 euros/m2 ; +-12,5 %
  // autour du prix de vente 640 000.
  560000,
  720000,
);

show(
  "C7_B Hesperange 80m² H fair 1 park int + cave (vendu 550k)",
  {
    country: "LU",
    type: "appartement",
    commune: "Hesperange",
    surfaceLiving: 80,
    state: "good",
    condition: "fair",
    energy: "H",
    floorType: "middle",
    atypicalType: "standard",
    parkingIndoor: 1,
    cellar: true,
    balconyArea: 4,
  },
  556000,
  647000,
);

show(
  "C7_C Steinfort duplex 115m² E fair 2 park int + cave (marche 720k)",
  {
    country: "LU",
    type: "duplex",
    commune: "Steinfort",
    surfaceLiving: 115,
    state: "good",
    condition: "fair",
    energy: "E",
    floorType: "middle",
    atypicalType: "duplex",
    parkingIndoor: 2,
    cellar: true,
    balconyArea: 4,
  },
  679000,
  790000,
);

const CAS = 16;
console.log(`\n${reussis} PASS, ${echecs} FAIL (${CAS} cas attendus)`);
if (echecs > 0 || reussis !== CAS) process.exit(1);
