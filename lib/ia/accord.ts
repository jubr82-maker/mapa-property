// Accord de Julien avant tout envoi d'un texte d'annonce vers une IA
// (A1 et A2 du 26 dec. 2026). Serveur seulement.
//
// L'ecran « Voici exactement ce qui part vers l'IA » montre le texte nettoye.
// Quand Julien clique « J'accepte », l'action serveur recalcule ce texte,
// verifie qu'il est identique a celui qu'il a vu (empreinte), puis signe un
// accord valable 15 minutes pour CE texte precis. La passerelle
// (lib/ia/passerelle.ts) recalcule l'empreinte de ce qui part vraiment et
// refuse l'appel si l'accord manque, a expire ou porte sur un autre texte :
// un traitement automatique (enregistrement, import, tache planifiee) ne
// peut donc rien envoyer seul.
//
// Cle : derivee d'un secret serveur deja present (meme regle que
// lib/import-listing/token.ts), aucune nouvelle variable. Sans secret :
// aucun accord possible, donc aucun envoi.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const DUREE_ACCORD_MS = 15 * 60_000;

function cle(): string | null {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.CRON_SECRET || process.env.REVALIDATE_SECRET;
  return secret ? createHmac("sha256", secret).update("mapa-accord-ia-v1").digest("hex") : null;
}

/** Empreinte de ce qui part : fonction et champs nettoyes, dans un ordre fixe. */
export function empreinteEnvoi(fonction: string, propres: Readonly<Record<string, string>>): string {
  const champs = Object.keys(propres).sort().map((k) => [k, propres[k]]);
  return createHash("sha256").update(JSON.stringify([fonction, champs])).digest("hex");
}

const signer = (k: string, empreinte: string, exp: number) => createHmac("sha256", k).update(`${empreinte}\n${exp}`).digest("base64url");

/** Accord pour une empreinte, ou null si aucun secret serveur n'est configure. */
export function signerAccord(empreinte: string, now = Date.now()): string | null {
  const k = cle();
  if (!k || !/^[0-9a-f]{64}$/.test(empreinte)) return null;
  const exp = now + DUREE_ACCORD_MS;
  return `${exp}.${signer(k, empreinte, exp)}`;
}

export type EtatAccord = "valable" | "absent" | "expire" | "autre_texte";

export function verifierAccord(accord: unknown, empreinte: string, now = Date.now()): EtatAccord {
  const k = cle();
  if (!k || typeof accord !== "string" || !accord) return "absent";
  const [brut, mac] = accord.split(".");
  const exp = Number(brut);
  if (!Number.isFinite(exp) || !mac) return "absent";
  if (exp < now || exp > now + DUREE_ACCORD_MS + 60_000) return "expire";
  const attendu = Buffer.from(signer(k, empreinte, exp));
  const donne = Buffer.from(mac);
  return attendu.length === donne.length && timingSafeEqual(attendu, donne) ? "valable" : "autre_texte";
}
