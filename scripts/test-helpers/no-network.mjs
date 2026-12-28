// Charge avant chaque test par scripts/test-tout.mjs (etape 1, dec. 2026) :
// aucune connexion ne sort de la machine, meme si un test lit .env.local.
// Seules les adresses locales restent permises (faux serveur SMTP).
import net from "node:net";
import "./json-exact.mjs";

const LOCAL = /^(localhost|127\.\d+\.\d+\.\d+|::1|\[::1\])$/;
const refuse = (host) => Object.assign(new Error(`reseau coupe pendant les tests (${host})`), { code: "ENETWORKOFF" });

const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? String(input) : input.url);
  if (url.protocol.startsWith("http") && !LOCAL.test(url.hostname)) throw refuse("fetch");
  return realFetch(input, init);
};

const realConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function connect(...args) {
  // Node normalise parfois les arguments dans un tableau [options, rappel].
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof first === "object" && first !== null ? (first.path ? "localhost" : (first.host ?? "localhost")) : typeof args[1] === "string" ? args[1] : "localhost";
  if (!LOCAL.test(String(host))) {
    process.nextTick(() => this.destroy(refuse("connexion")));
    return this;
  }
  return realConnect.apply(this, args);
};
