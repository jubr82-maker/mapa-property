// E-mails clients (16 dec. 2026) : liens des deux choix « garder le
// contact » (B4). Serveur seulement.
//   - un jeton par contact et par envoi : 32 octets aleatoires (base64url,
//     43 caracteres), impossible a deviner ;
//   - seule son empreinte SHA-256 est gardee en base (SQL 60), jamais le
//     jeton : une fuite de la base ne donne aucun lien valable ;
//   - valable 12 mois ; le choix n'est enregistre que par un POST lance par
//     la page (jamais par la simple ouverture du lien).
import { createHash, randomBytes } from "node:crypto";
import type { LangueEmail } from "@/lib/email/modeles-clients";

export const MOIS_VALIDITE_JETON = 12;
export const JETON = /^[A-Za-z0-9_-]{43}$/;
export const estJeton = (v: unknown): v is string => typeof v === "string" && JETON.test(v);

export const empreinteJeton = (jeton: string): string => createHash("sha256").update(jeton, "utf8").digest("hex");

export type NouveauJeton = { jeton: string; empreinte: string; expire_le: string };

export function nouveauJeton(maintenant = new Date()): NouveauJeton {
  const jeton = randomBytes(32).toString("base64url");
  const fin = new Date(maintenant);
  fin.setUTCMonth(fin.getUTCMonth() + MOIS_VALIDITE_JETON);
  return { jeton, empreinte: empreinteJeton(jeton), expire_le: fin.toISOString() };
}

/** Langue de la page publique : le site existe en fr, en, de ; le luxembourgeois ouvre la page en francais. */
export const localePage = (l: LangueEmail): "fr" | "en" | "de" => (l === "lb" ? "fr" : l);

export type LiensChoix = { oui: string; non: string; unClic: string };

/** Liens d'un e-mail : page du choix (oui, non) et adresse « One-Click » (en-tete List-Unsubscribe = non). */
export function liensChoix(base: string, l: LangueEmail, jeton: string): LiensChoix {
  const b = base.replace(/\/+$/, "");
  const page = `${b}/${localePage(l)}/garder-contact/${jeton}`;
  return { oui: `${page}?choix=oui`, non: `${page}?choix=non`, unClic: `${b}/api/garder-contact/un-clic/${jeton}` };
}

/** Adresse du site (liens des e-mails), jamais un domaine .com. */
export function baseSite(): string {
  const v = process.env.NEXT_PUBLIC_SITE_URL;
  return v && /^https?:\/\//.test(v) ? v.replace(/\/+$/, "") : "https://mapaproperty.lu";
}
