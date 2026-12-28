// Processus enfant : charge le build de production en memoire (sans port)
// et repond aux requetes recues par le canal IPC du processus parent
// (child_process.fork). Isole Next.js du chargeur TypeScript de Playwright.
import { createInProcessServer, type RequestOptions } from "./in-process-server";
import { protegerBuild, variablesServeurVides } from "./serveur-protege.mjs";

// D7 (28 dec. 2026) : avant next(), aucune cle du serveur et aucune ecriture dans le build.
Object.assign(process.env, variablesServeurVides(process.cwd()));
protegerBuild(process.cwd());

const server = await createInProcessServer();
process.on("message", async (msg: { id: number; url: string; opts?: RequestOptions }) => {
  try {
    const r = await server.request(msg.url, msg.opts);
    process.send!({ id: msg.id, ok: true, response: r });
  } catch (e) {
    process.send!({ id: msg.id, ok: false, error: String(e) });
  }
});
process.send!({ ready: true });
