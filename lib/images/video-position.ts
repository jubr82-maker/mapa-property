// Position GPS d'une video (audit du 28 dec. 2026, E14). Un telephone ecrit le
// lieu du tournage dans le fichier ; publiee telle quelle, la video donne
// l'adresse exacte d'un bien. Rien n'est recode ici : les blocs d'informations
// sont remplaces par des blocs vides DE MEME TAILLE, donc les images gardent
// leur place et la video se lit comme avant.
//
// Rend null (video a refuser) si le fichier est illisible, ou si la position
// est enregistree au fil du temps avec les images (camera d'action, drone) :
// la retirer demanderait un vrai outil video.
const CONTENEURS = new Set(["moov", "trak", "mdia", "minf", "stbl", "edts"]);
/** Informations sur la video, jamais necessaires a la lecture. */
const INFOS = new Set(["udta", "meta", "uuid"]);
const PISTES_POSITION = ["gpmd", "camm", "location.ISO6709"];

type Boite = { type: string; debut: number; contenu: number; fin: number };

/** Blocs d'un fichier mp4 ou mov, ou null si les tailles ne tiennent pas. */
function boites(b: Buffer, debut: number, fin: number): Boite[] | null {
  const out: Boite[] = [];
  let p = debut;
  while (p < fin) {
    if (p + 8 > fin) return fin - p === 4 && b.readUInt32BE(p) === 0 ? out : null;
    let taille = b.readUInt32BE(p);
    let entete = 8;
    if (taille === 1) {
      if (p + 16 > fin) return null;
      taille = Number(b.readBigUInt64BE(p + 8));
      entete = 16;
    } else if (taille === 0) taille = fin - p;
    if (taille < entete || p + taille > fin) return null;
    out.push({ type: b.toString("latin1", p + 4, p + 8), debut: p, contenu: p + entete, fin: p + taille });
    p += taille;
  }
  return out;
}

export function sansPosition(video: Buffer, ext: string): Buffer | null {
  if (ext === "webm") return video.includes("LOCATION") ? null : video;
  const b = Buffer.from(video);
  const vider = (x: Boite) => {
    b.write("free", x.debut + 4, "latin1");
    b.fill(0, x.contenu, x.fin);
  };
  let moov = false;
  const parcourir = (debut: number, fin: number): boolean => {
    const liste = boites(b, debut, fin);
    if (!liste) return false;
    for (const x of liste) {
      if (x.type === "moov") moov = true;
      if (x.type === "trak" && PISTES_POSITION.some((m) => b.subarray(x.contenu, x.fin).includes(m))) return false;
      if (INFOS.has(x.type)) vider(x);
      else if (CONTENEURS.has(x.type) && !parcourir(x.contenu, x.fin)) return false;
    }
    return true;
  };
  return parcourir(0, b.length) && moov ? b : null;
}
