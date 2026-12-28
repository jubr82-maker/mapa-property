// Doublure de toutes les actions serveur de l'admin (voir coupure-reseau.ts).
// Sans reponse choisie par le controle, l'appel echoue comme dans un navigateur
// dont le reseau est coupe.
const reponses = (globalThis.__reponsesActions ??= {});
module.exports = new Proxy(
  {},
  {
    get(_o, nom) {
      if (nom === "__esModule") return true;
      if (typeof nom !== "string" || nom === "then") return undefined;
      return (...args) => (nom in reponses ? Promise.resolve(reponses[nom](...args)) : Promise.reject(new TypeError("Failed to fetch")));
    },
  },
);
