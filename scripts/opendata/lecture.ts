// Lecture des fichiers officiels poses a la main dans data/opendata/. Aucun
// reseau, aucune base. Les titres de colonnes ne sont pas devines : ils sont
// ecrits dans le manifeste, recopies depuis le fichier.
import { UNITES, communeOfficielle, estJeu, rangTrimestre, JEUX, type Jeu, type Unite, type ValeurOfficielle } from "@/lib/marche/officiel";

export interface EntreeManifeste {
  fichier: string;
  jeu: Jeu;
  unite: Unite;
  source: string;
  /** AAAA-MM-JJ, date de publication sur data.public.lu. */
  publie_le: string;
  /** « 2026T2 », sauf si une colonne le donne. */
  trimestre?: string;
  /** Fichier .xlsx : nom de la feuille (la premiere sinon). */
  feuille?: string;
  /** Ligne des titres, comptee a partir de 1. */
  ligne_titres?: number;
  /** Signe des decimales dans les nombres ecrits en texte. */
  decimale?: "," | ".";
  colonnes: { zone: string; valeur: string; ventes?: string; min?: string; max?: string; trimestre?: string };
}

export type Cellule = string | number | null;

/** Verifie une entree du manifeste ; liste des problemes, vide si tout va bien. */
export function problemesManifeste(e: Partial<EntreeManifeste>): string[] {
  const p: string[] = [];
  if (!e.fichier || /[\\/]|^\./.test(e.fichier)) p.push("fichier : un nom simple, sans dossier");
  if (!estJeu(e.jeu)) p.push(`jeu : une valeur parmi ${Object.keys(JEUX).join(", ")}`);
  if (!e.unite || !UNITES.includes(e.unite)) p.push(`unite : une valeur parmi ${UNITES.join(", ")}`);
  if (!e.source?.trim()) p.push("source : obligatoire");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.publie_le ?? "") || Number.isNaN(Date.parse(e.publie_le ?? ""))) p.push("publie_le : AAAA-MM-JJ");
  if (!e.colonnes?.trimestre && (!e.trimestre || rangTrimestre(e.trimestre) === null)) p.push("trimestre : par exemple 2026T2, ou une colonne trimestre");
  if (!e.colonnes?.zone || !e.colonnes?.valeur) p.push("colonnes : zone et valeur obligatoires");
  if (e.ligne_titres !== undefined && !(Number.isInteger(e.ligne_titres) && e.ligne_titres >= 1)) p.push("ligne_titres : 1 ou plus");
  return p;
}

/** CSV : separateur trouve sur la ligne des titres, guillemets doubles compris. */
export function lireCsv(texte: string): Cellule[][] {
  const t = texte.replace(/^\uFEFF/, "");
  const compte = (s: string) => t.slice(0, 5000).split(s).length;
  const sep = [";", "\t", ","].sort((a, b) => compte(b) - compte(a))[0];
  const lignes: Cellule[][] = [];
  let ligne: Cellule[] = [];
  let cellule = "";
  let cite = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (cite) {
      if (c === '"' && t[i + 1] === '"') { cellule += '"'; i++; }
      else if (c === '"') cite = false;
      else cellule += c;
    } else if (c === '"') cite = true;
    else if (c === sep) { ligne.push(cellule); cellule = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && t[i + 1] === "\n") i++;
      ligne.push(cellule);
      lignes.push(ligne);
      ligne = [];
      cellule = "";
    } else cellule += c;
  }
  if (cellule !== "" || ligne.length) lignes.push([...ligne, cellule]);
  return lignes;
}

/** Nombre, ou null pour une case vide ou masquee par l'Observatoire (« * », « - »). */
export function lireNombre(v: Cellule | undefined, decimale: "," | "." = ","): number | null | "illisible" {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : "illisible";
  const s = v.replace(/[\s\u00a0\u202f€]/g, "");
  if (/^(?:|\*+|-+|\.+|n\.?d\.?|n\.?c\.?|s)$/i.test(s)) return null;
  const milliers = decimale === "," ? /\./g : /,/g;
  const n = s.replace(milliers, "").replace(decimale, ".");
  return /^-?\d+(?:\.\d+)?$/.test(n) ? Number(n) : "illisible";
}

/** « 2026T2 », « T2 2026 », « 2026-Q2 », « 2e trimestre 2026 » : vers « 2026T2 ». */
export function lireTrimestre(v: Cellule | undefined): string | null {
  const s = String(v ?? "").trim();
  const annee = /(?:^|\D)((?:19|20)\d{2})(?:\D|$)/.exec(s)?.[1];
  const reste = annee ? s.replace(annee, " ") : "";
  const n = /[TQ]\s*([1-4])(?:\D|$)/i.exec(reste)?.[1] ?? /(?:^|\D)([1-4])\s*(?:er|e|eme|ème)?\s*trim/i.exec(reste)?.[1];
  return annee && n ? `${annee}T${n}` : null;
}

const titre = (v: Cellule | undefined) => String(v ?? "").replace(/\s+/g, " ").trim().toLowerCase();

export interface ResultatLecture {
  valeurs: ValeurOfficielle[];
  /** Cases vides ou masquees (moins de 10 ventes) : normal, comptees. */
  masquees: number;
  /** Lignes ignorees, avec leur raison (total national, note de bas de page...). */
  ignorees: string[];
  /** Problemes qui arretent l'import. */
  erreurs: string[];
}

export function lireTableau(lignes: Cellule[][], e: EntreeManifeste): ResultatLecture {
  const r: ResultatLecture = { valeurs: [], masquees: 0, ignorees: [], erreurs: [] };
  const rangTitres = (e.ligne_titres ?? 1) - 1;
  const titres = (lignes[rangTitres] ?? []).map(titre);
  const colonne = (nom: string | undefined) => {
    if (!nom) return -1;
    const trouves = titres.flatMap((t, i) => (t === titre(nom) ? [i] : []));
    if (trouves.length !== 1) r.erreurs.push(`colonne « ${nom} » : ${trouves.length === 0 ? "absente" : "presente plusieurs fois"} a la ligne ${rangTitres + 1}`);
    return trouves[0] ?? -1;
  };
  const c = { zone: colonne(e.colonnes.zone), valeur: colonne(e.colonnes.valeur), ventes: colonne(e.colonnes.ventes), min: colonne(e.colonnes.min), max: colonne(e.colonnes.max), trimestre: colonne(e.colonnes.trimestre) };
  if (r.erreurs.length) return r;

  const vues = new Set<string>();
  lignes.slice(rangTitres + 1).forEach((l, i) => {
    const num = rangTitres + 2 + i;
    const brut = String(l[c.zone] ?? "").trim();
    if (!brut) return;
    const zone = JEUX[e.jeu] === "commune" ? communeOfficielle(brut) : brut;
    if (!zone) return void r.ignorees.push(`ligne ${num} : « ${brut.slice(0, 60)} » n'est pas une commune`);
    const lu = { valeur: lireNombre(l[c.valeur], e.decimale), ventes: c.ventes < 0 ? null : lireNombre(l[c.ventes], e.decimale), min: c.min < 0 ? null : lireNombre(l[c.min], e.decimale), max: c.max < 0 ? null : lireNombre(l[c.max], e.decimale) };
    for (const [k, v] of Object.entries(lu)) if (v === "illisible") r.erreurs.push(`ligne ${num} : ${k} illisible`);
    if (Object.values(lu).includes("illisible")) return;
    const { valeur, ventes, min, max } = lu as Record<keyof typeof lu, number | null>;
    if (valeur === null) return void r.masquees++;
    const trimestre = c.trimestre < 0 ? (e.trimestre ?? null) : lireTrimestre(l[c.trimestre]);
    if (!trimestre) return void r.erreurs.push(`ligne ${num} : trimestre illisible`);
    if (valeur <= 0) return void r.erreurs.push(`ligne ${num} : valeur nulle ou negative`);
    if (ventes !== null && !(Number.isInteger(ventes) && ventes >= 0)) return void r.erreurs.push(`ligne ${num} : nombre de ventes invalide`);
    if ((min !== null && min > valeur) || (max !== null && max < valeur)) return void r.erreurs.push(`ligne ${num} : la valeur est hors de sa fourchette`);
    const cle = `${zone}|${trimestre}`;
    if (vues.has(cle)) return void r.erreurs.push(`ligne ${num} : ${zone}, ${trimestre} deja lu dans ce fichier`);
    vues.add(cle);
    r.valeurs.push({ jeu: e.jeu, zone, trimestre, valeur, valeur_min: min, valeur_max: max, nb_ventes: ventes, unite: e.unite, source: e.source.trim(), publie_le: e.publie_le });
  });
  if (r.valeurs.length === 0 && r.erreurs.length === 0) r.erreurs.push("aucune valeur lue");
  return r;
}

const texteSql = (s: string) => `'${s.replace(/'/g, "''")}'`;
const nombreSql = (n: number | null) => (n === null ? "NULL" : String(n));

/**
 * SQL a coller par Julien, apres le SQL 86. Rejouable : une valeur deja en base
 * n'est remplacee que par une publication plus recente ou de la meme date.
 */
export function sqlImport(valeurs: readonly ValeurOfficielle[]): string {
  if (valeurs.length === 0) throw new Error("aucune_valeur");
  const lignes = valeurs.map((v) =>
    `  (${[texteSql(v.jeu), texteSql(v.zone), texteSql(v.trimestre), nombreSql(v.valeur), nombreSql(v.valeur_min), nombreSql(v.valeur_max), nombreSql(v.nb_ventes), texteSql(v.unite), texteSql(v.source), `DATE ${texteSql(v.publie_le)}`].join(", ")})`);
  return [
    "-- Donnees officielles du marche, fichier produit par scripts/opendata/importer.mts.",
    `-- ${valeurs.length} valeurs. A coller en entier dans l'editeur SQL, apres le SQL 86.`,
    "BEGIN;",
    "INSERT INTO public.marche_officiel_valeurs (jeu, zone, trimestre, valeur, valeur_min, valeur_max, nb_ventes, unite, source, publie_le) VALUES",
    `${lignes.join(",\n")}`,
    "ON CONFLICT (jeu, zone, trimestre) DO UPDATE SET",
    "  valeur = EXCLUDED.valeur, valeur_min = EXCLUDED.valeur_min, valeur_max = EXCLUDED.valeur_max,",
    "  nb_ventes = EXCLUDED.nb_ventes, unite = EXCLUDED.unite, source = EXCLUDED.source,",
    "  publie_le = EXCLUDED.publie_le, importe_le = now()",
    "WHERE public.marche_officiel_valeurs.publie_le <= EXCLUDED.publie_le;",
    "COMMIT;",
    "SELECT jeu, trimestre, count(*) AS valeurs, max(publie_le) AS publie_le FROM public.marche_officiel_valeurs GROUP BY jeu, trimestre ORDER BY jeu, trimestre;",
    "",
  ].join("\n");
}
