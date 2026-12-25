// Cles des notifications (25 dec. 2026). A lancer par Julien, dans SON
// terminal (jamais dans une session d'IA) : node scripts/generer-cles-vapid.mjs
// Les valeurs s'affichent une seule fois et ne sont enregistrees nulle part.
import { createECDH, randomBytes } from "node:crypto";

if (!process.stdout.isTTY) {
  console.error("A lancer directement dans ton terminal.");
  process.exit(1);
}
const e = createECDH("prime256v1");
e.generateKeys();
const prive = Buffer.concat([Buffer.alloc(32 - e.getPrivateKey().length), e.getPrivateKey()]);
console.log("VAPID_PUBLIC_KEY    ", e.getPublicKey().toString("base64url"));
console.log("VAPID_PRIVATE_KEY   ", prive.toString("base64url"));
console.log("ALERTES_CRON_SECRET ", randomBytes(32).toString("base64url"));
