// Prix ANNONCES de l'Observatoire de l'Habitat (25 dec. 2026) : lecture d'un
// fichier telecharge a la main par Julien (licence CC0, data.public.lu),
// appartements ou maisons. Les valeurs sont rangees a part (SQL 65) : elles
// ne changent NI le calcul NI les coefficients de l'estimateur. Module pur.
import { LUXEMBOURG_COMMUNES_PRICES } from "@/lib/data/luxembourg-prices";
import { nomOfficiel, normaliserCommune } from "@/lib/data/observatoire-appartements";

export const TYPES_ANNONCES = ["appartement", "maison"] as const;
export type TypeAnnonce = (typeof TYPES_ANNONCES)[number];
export const estTypeAnnonce = (v: unknown): v is TypeAnnonce => v === "appartement" || v === "maison";

export type LignePrix = { commune: string; nb: number | null; prix_m2: number | null; actuel: number | null };
export type Lecture = { ok: true; lignes: LignePrix[]; inconnues: string[] } | { ok: false; erreur: "colonnes" | "aucune_commune" };

const COMMUNES = new Map(LUXEMBOURG_COMMUNES_PRICES.map((c) => [normaliserCommune(c.commune), c]));
const PRIX_MIN = 1000;
const PRIX_MAX = 40000;

/** « 8.540,12 », « 8 540.12 », « 8540 » ; « * » ou vide : non publie. */
export function lireNombre(v: string): number | null {
  let s = String(v ?? "").replace(/[\s\u00a0\u202f€]/g, "");
  if (!s || !/^\d[\d.,]*$/.test(s)) return null;
  const virgule = s.lastIndexOf(",");
  const point = s.lastIndexOf(".");
  // Le dernier separateur est decimal, sauf s'il est suivi d'exactement trois chiffres (milliers).
  const dec = Math.max(virgule, point);
  if (dec >= 0) {
    const fin = s.slice(dec + 1);
    s = fin.length === 3 && !(virgule >= 0 && point >= 0) ? s.replace(/[.,]/g, "") : `${s.slice(0, dec).replace(/[.,]/g, "")}.${fin}`;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** `tableau` : toutes les lignes de la feuille, titres compris. */
export function lirePrixAnnonces(tableau: string[][], type: TypeAnnonce): Lecture {
  const net = (c: string) => normaliserCommune(String(c ?? "")).replace(/²/g, "2");
  let rang = -1, cCommune = -1, cPrix = -1, cNb = -1;
  for (let i = 0; i < Math.min(40, tableau.length) && rang < 0; i++) {
    const l = tableau[i].map(net);
    const a = l.findIndex((c) => /^communes?$/.test(c));
    const p = l.findIndex((c) => /prix/.test(c) && /m ?2|metre carre/.test(c));
    if (a >= 0 && p >= 0) { rang = i; cCommune = a; cPrix = p; cNb = l.findIndex((c) => /nombre|offres|annonces/.test(c) && !/prix/.test(c)); }
  }
  if (rang < 0) return { ok: false, erreur: "colonnes" };
  const lignes: LignePrix[] = [];
  const inconnues: string[] = [];
  const vues = new Set<string>();
  for (const l of tableau.slice(rang + 1)) {
    const brut = String(l[cCommune] ?? "").trim();
    if (!brut) continue;
    const ref = COMMUNES.get(normaliserCommune(brut)) ?? COMMUNES.get(normaliserCommune(nomOfficiel(brut)));
    if (!ref) { if (inconnues.length < 30 && brut.length <= 80) inconnues.push(brut); continue; }
    if (vues.has(ref.commune)) continue;
    vues.add(ref.commune);
    const p = lireNombre(String(l[cPrix] ?? ""));
    const nb = cNb >= 0 ? lireNombre(String(l[cNb] ?? "")) : null;
    lignes.push({
      commune: ref.commune,
      nb: nb === null ? null : Math.round(nb),
      prix_m2: p !== null && p >= PRIX_MIN && p <= PRIX_MAX ? Math.round(p) : null,
      actuel: Math.round((type === "maison" ? ref.announced_maison_avg_m2 : ref.announced_appart_avg_m2) ?? 0) || null,
    });
  }
  return lignes.length ? { ok: true, lignes, inconnues } : { ok: false, erreur: "aucune_commune" };
}
