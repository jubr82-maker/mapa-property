// Finitions (dec. 2026) : fichiers de code qui portent des textes affiches
// sur les pages publiques (ou dans le chatbot). Leurs chaines
// suivent les regles d'espaces insecables (scripts/insecables-regles.mjs) ;
// controle : scripts/test-confort-visuel.mts. Hors liste volontairement :
// les donnees du moteur d'estimation (lib/data, lib/estimation : calibrage
// verrouille par test:engine), les exemples de saisie des outils, et les
// reponses d'Elena (lib/elena/elena-qa.json) : recopiees mot pour mot dans
// la base par le SQL 37 deja execute ; les changer demanderait un SQL.
export const FICHIERS_TEXTES = [
  "lib/legal/honoraires.ts",
  "lib/legal/cgv.ts",
  "lib/legal/cgu.ts",
  "lib/legal/rgpd.ts",
  "lib/legal/mentions.ts",
  "lib/legal-fees.ts",
  "lib/cities.ts",
  "lib/mandates.ts",
  "lib/rates.ts",
  "lib/acquisition/country-rules.ts",
  "lib/acquisition/countries/belgium.ts",
  "lib/acquisition/countries/france.ts",
  "lib/acquisition/countries/germany.ts",
  "lib/acquisition/countries/italy.ts",
  "lib/acquisition/countries/luxembourg.ts",
  "lib/acquisition/countries/monaco.ts",
  "lib/acquisition/countries/portugal.ts",
  "lib/acquisition/countries/spain.ts",
  "lib/acquisition/countries/switzerland.ts",
  // Reponses figees d'Elena et leur source (l'ancien chatbot-knowledge.ts, que
  // rien ne lisait plus, a ete retire le 28 dec. 2026).
  "lib/chatbot/locked-topics.ts",
  "lib/legal/broker-position.ts",
  "lib/offmarket/marche.ts",
];
