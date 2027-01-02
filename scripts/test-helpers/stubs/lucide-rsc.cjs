/* eslint-disable @typescript-eslint/no-require-imports -- doublure CommonJS, chargee par rendu-serveur.ts */
// Doublure de lucide-react pour les composants SERVEUR : chaque icone est un
// composant du serveur qui pose l'icone du navigateur, comme dans le paquet.
// Une icone confiee telle quelle au navigateur reste une erreur, comme en ligne.
const { createElement } = require("react");
const icones = new Map();
module.exports = new Proxy({ __esModule: true }, {
  get(cible, nom) {
    if (typeof nom !== "string" || !/^[A-Z]/.test(nom)) return cible[nom];
    if (!icones.has(nom)) icones.set(nom, (props) => createElement(globalThis.__rscReference("lucide-react", nom), props));
    return icones.get(nom);
  },
});
