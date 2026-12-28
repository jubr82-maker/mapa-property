// Reseau coupe entre l'ecran et le serveur (audit du 28 dec. 2026, lot 8) :
// chaque action serveur appelee par un composant de l'admin echoue comme dans
// un navigateur sans reseau, sauf si le controle a choisi sa reponse.
// A importer apres fake-next.ts et AVANT les composants.
import * as nodeModule from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

type Resolu = { url: string; format?: string; shortCircuit?: boolean };
const { registerHooks } = nodeModule as unknown as {
  registerHooks: (h: { resolve: (s: string, c: unknown, n: (s: string, c: unknown) => Resolu) => Resolu }) => void;
};
const url = pathToFileURL(join(import.meta.dirname, "stubs", "actions-coupees.cjs")).href;

registerHooks({
  resolve(specifier, context, next) {
    if (/^@\/app\/admin\/(?:.*\/)?(?:[\w-]+-)?actions$/.test(specifier)) return { url, format: "commonjs", shortCircuit: true };
    return next(specifier, context);
  },
});

/** Reponses choisies par le controle, par nom d'action ; une action absente echoue. */
export const reponses = ((globalThis as { __reponsesActions?: Record<string, (...a: unknown[]) => unknown> }).__reponsesActions ??= {});
