// Sous tsx, require("x.json") prend le voisin « x.json.js » quand il existe.
// libphonenumber-js a ce voisin : ses donnees arrivaient sous la forme
// { default }, et TOUT numero de telephone etait refuse dans les essais
// (28 dec. 2026). Le site, lui, n'a jamais eu ce defaut : il n'utilise pas tsx.
// Ici, un « .json » demande donne ce fichier-la, comme Node le fait seul.
import * as nodeModule from "node:module";

if (nodeModule.registerHooks && !globalThis.__jsonExact) {
  globalThis.__jsonExact = true;
  nodeModule.registerHooks({
    resolve(specifier, context, next) {
      const trouve = next(specifier, context);
      if (specifier.endsWith(".json") && /\.json\.js$/.test(trouve.url)) return { ...trouve, url: trouve.url.slice(0, -3), format: "json" };
      return trouve;
    },
  });
}
