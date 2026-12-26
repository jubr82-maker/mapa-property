// Ecran « Voici exactement ce qui part vers l'IA » (A1 du 26 dec. 2026).
// Serveur seulement, TOUJOURS apres la garde administrateur.
//   - apercuPour : texte nettoye tel qu'il partira, mots douteux signales ;
//   - accordPour : au clic « J'accepte », recalcule le texte, verifie qu'il
//     est celui que Julien a vu, puis signe l'accord pour CE texte.
import { signerAccord } from "@/lib/ia/accord";
import { choixValide, type Signal } from "@/lib/ia/nettoyage";
import type { Blocage } from "@/lib/ia/barrieres";
import { preparerEnvoi, type FonctionIA } from "@/lib/ia/passerelle";

export const MASQUES_MAX = 60;

export type Apercu =
  | { ok: true; champs: { nom: string; texte: string }[]; signales: Signal[]; empreinte: string }
  | { ok: false; raison: string; blocage?: Blocage };

/** Choix recus de l'ecran (mots a masquer, et "=mot" pour un mot normal) : liste courte, mots valables seulement. */
export function lireMasques(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.filter(choixValide))].slice(0, MASQUES_MAX);
}

export async function apercuPour(fonction: FonctionIA, champs: Record<string, string>, masques: readonly string[]): Promise<Apercu> {
  const p = await preparerEnvoi({ fonction, champs, masques });
  // Barriere (serie 4) : le passage en cause est montre a Julien, sur son
  // ecran seulement ; il peut masquer le mot ou corriger le texte.
  if (!p.ok) return p.blocage ? { ok: false, raison: p.raison, blocage: p.blocage } : { ok: false, raison: p.raison };
  return { ok: true, champs: Object.entries(p.propres).map(([nom, texte]) => ({ nom, texte })), signales: p.signales, empreinte: p.empreinte };
}

export type Accord = { ok: true; accord: string } | { ok: false; raison: string };

/**
 * Accord de Julien. `empreinteVue` : celle de l'apercu qu'il a lu. Le texte a
 * change depuis (fiche modifiee, autre mot masque) : pas d'accord, il faut
 * relire le nouvel apercu.
 */
export async function accordPour(fonction: FonctionIA, champs: Record<string, string>, masques: readonly string[], empreinteVue: unknown): Promise<Accord> {
  const p = await preparerEnvoi({ fonction, champs, masques });
  if (!p.ok) return { ok: false, raison: p.raison };
  if (typeof empreinteVue !== "string" || empreinteVue !== p.empreinte) return { ok: false, raison: "texte_change" };
  const accord = signerAccord(p.empreinte);
  return accord ? { ok: true, accord } : { ok: false, raison: "accord_indisponible" };
}
