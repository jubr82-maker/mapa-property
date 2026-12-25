// Notifications web (25 dec. 2026) : chiffrement du message (RFC 8291,
// encodage aes128gcm de la RFC 8188) et signature du serveur (VAPID,
// RFC 8292), avec le module crypto de Node seulement. Verifie avec les
// exemples officiels des RFC dans scripts/test-alertes-telephone.mts.
import { createCipheriv, createECDH, createHmac, createPrivateKey, createPublicKey, randomBytes, sign, type KeyObject } from "node:crypto";

export const b64u = (b: Buffer | Uint8Array): string => Buffer.from(b).toString("base64url");
export const deB64u = (s: string): Buffer => Buffer.from(s, "base64url");

const hmac = (cle: Buffer, donnees: Buffer): Buffer => createHmac("sha256", cle).update(donnees).digest();
/** HKDF (RFC 5869) limite a un seul bloc de 32 octets, suffisant ici. */
const hkdf = (sel: Buffer, secret: Buffer, info: Buffer, longueur: number): Buffer =>
  hmac(hmac(sel, secret), Buffer.concat([info, Buffer.from([1])])).subarray(0, longueur);

const TAILLE_ENREGISTREMENT = 4096;

/**
 * Corps chiffre pour un appareil. `essai` (cle ephemere et sel imposes) sert
 * uniquement a rejouer l'exemple officiel dans les tests.
 */
export function chiffrerMessage(message: string, p256dh: string, auth: string, essai?: { clePrivee: string; sel: string }): Buffer {
  const cleAppareil = deB64u(p256dh);
  const secretAppareil = deB64u(auth);
  if (cleAppareil.length !== 65 || cleAppareil[0] !== 4 || secretAppareil.length !== 16) throw new Error("cles_appareil");
  const clair = Buffer.from(message, "utf8");
  if (clair.length > 3000) throw new Error("message_trop_long");
  const ecdh = createECDH("prime256v1");
  if (essai) ecdh.setPrivateKey(deB64u(essai.clePrivee));
  else ecdh.generateKeys();
  const sel = essai ? deB64u(essai.sel) : randomBytes(16);
  const cleServeur = ecdh.getPublicKey();
  const partage = ecdh.computeSecret(cleAppareil);
  const ikm = hkdf(secretAppareil, partage, Buffer.concat([Buffer.from("WebPush: info\0"), cleAppareil, cleServeur]), 32);
  const cle = hkdf(sel, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
  const nonce = hkdf(sel, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
  const c = createCipheriv("aes-128-gcm", cle, nonce);
  // 0x02 : delimiteur du dernier (et seul) enregistrement.
  const chiffre = Buffer.concat([c.update(Buffer.concat([clair, Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const taille = Buffer.alloc(4);
  taille.writeUInt32BE(TAILLE_ENREGISTREMENT);
  return Buffer.concat([sel, taille, Buffer.from([cleServeur.length]), cleServeur, chiffre]);
}

function clePriveeVapid(publique: string, privee: string): KeyObject {
  const pub = deB64u(publique);
  const priv = deB64u(privee);
  if (pub.length !== 65 || pub[0] !== 4 || priv.length !== 32) throw new Error("cles_vapid");
  return createPrivateKey({ key: { kty: "EC", crv: "P-256", d: b64u(priv), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: "jwk" });
}

/** En-tete Authorization « vapid t=..., k=... » pour l'origine du service de notification. */
export function enteteVapid(endpoint: string, cles: { publique: string; privee: string; sujet: string }, maintenant = Date.now()): string {
  const partie = (o: object) => b64u(Buffer.from(JSON.stringify(o)));
  // 12 heures : la RFC interdit plus de 24 heures.
  const jeton = `${partie({ typ: "JWT", alg: "ES256" })}.${partie({ aud: new URL(endpoint).origin, exp: Math.floor(maintenant / 1000) + 12 * 3600, sub: cles.sujet })}`;
  const signature = sign("sha256", Buffer.from(jeton), { key: clePriveeVapid(cles.publique, cles.privee), dsaEncoding: "ieee-p1363" });
  return `vapid t=${jeton}.${b64u(signature)}, k=${cles.publique}`;
}

/** Cle publique VAPID au format KeyObject (verification dans les tests). */
export function clePubliqueVapid(publique: string): KeyObject {
  const pub = deB64u(publique);
  return createPublicKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33)) }, format: "jwk" });
}
