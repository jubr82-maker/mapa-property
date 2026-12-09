// Chantier 2A (dec. 2026) : detection des doublons du CRM.
//   - meme telephone ou meme e-mail : comparaison des EMPREINTES (HMAC),
//     sans rien dechiffrer ;
//   - nom proche : ressemblance des noms (lib/conformite/noms.ts), sur les
//     noms deja dechiffres par l'appelant, cote serveur uniquement.
// Resultat : references des contacts concernes et motifs, jamais de nom.
import { empreinteEmail, empreinteTelephone } from "@/lib/conformite/chiffrement";
import { ressemblance } from "@/lib/conformite/noms";

export const SEUIL_NOM_PROCHE = 0.93;

export type MotifDoublon = "meme_telephone" | "meme_email" | "nom_proche";

export type ContactConnu = {
  reference: string;
  empreinte_telephone?: string | null;
  empreinte_email?: string | null;
  /** Nom et prenom deja dechiffres (serveur), ou absents. */
  nom?: string | null;
  prenom?: string | null;
};

export type Doublon = { reference: string; motifs: MotifDoublon[]; score_nom: number | null };

export const LIBELLES_MOTIF: Record<MotifDoublon, string> = {
  meme_telephone: "Même téléphone",
  meme_email: "Même e-mail",
  nom_proche: "Nom proche",
};

function nomComplet(c: { nom?: string | null; prenom?: string | null }): string {
  return [c.prenom, c.nom].filter((x) => typeof x === "string" && x.trim()).join(" ");
}

/**
 * Contacts deja connus qui ressemblent au nouveau. Les doublons par
 * telephone ou e-mail viennent en premier, puis par nom (score decroissant).
 */
export function trouverDoublons(
  nouveau: { telephone?: string | null; email?: string | null; nom?: string | null; prenom?: string | null },
  connus: readonly ContactConnu[],
  opts: { key?: Buffer; seuilNom?: number } = {},
): Doublon[] {
  const tel = empreinteTelephone(nouveau.telephone, opts);
  const mail = empreinteEmail(nouveau.email, opts);
  const nom = nomComplet(nouveau);
  const seuil = opts.seuilNom ?? SEUIL_NOM_PROCHE;
  const out: Doublon[] = [];
  for (const c of connus) {
    const motifs: MotifDoublon[] = [];
    if (tel && c.empreinte_telephone === tel) motifs.push("meme_telephone");
    if (mail && c.empreinte_email === mail) motifs.push("meme_email");
    let score: number | null = null;
    const autre = nomComplet(c);
    if (nom && autre) {
      score = Math.round(ressemblance(nom, autre) * 1000) / 1000;
      if (score >= seuil) motifs.push("nom_proche");
    }
    if (motifs.length) out.push({ reference: c.reference, motifs, score_nom: score });
  }
  return out.sort((a, b) => {
    const fa = a.motifs.some((m) => m !== "nom_proche") ? 1 : 0;
    const fb = b.motifs.some((m) => m !== "nom_proche") ? 1 : 0;
    return fb - fa || (b.score_nom ?? 0) - (a.score_nom ?? 0);
  });
}
