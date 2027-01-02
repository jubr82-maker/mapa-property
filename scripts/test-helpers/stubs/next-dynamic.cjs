/* eslint-disable @typescript-eslint/no-require-imports -- doublure CommonJS, chargee par rendu-navigateur.ts */
// Doublure de next/dynamic : comme dans l'App Router de Next.js, le composant
// est charge a la demande et le rendu l'attend (celui du paquet, hors de
// Next.js, rend du vide au premier passage).
const { lazy } = require("react");
exports.__esModule = true;
exports.default = (charger) => lazy(async () => {
  const m = await charger();
  return { default: m.default ?? m };
});
