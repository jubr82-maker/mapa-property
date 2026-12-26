// Liste fermee des mots qu'un visiteur peut envoyer vers une IA (25 dec.
// 2026) : mots des textes du site (fr, en, de), reponses validees d'Elena,
// lieux officiels du Luxembourg et noms de pays. Tout autre mot est remplace
// par [mot] (lib/ia/nettoyage.ts). Construite une fois par instance, a partir
// de fichiers deja publies : aucune donnee de client. Serveur seulement.
import { cleMot, NOMS_FREQUENTS } from "@/lib/ia/nettoyage";
import { LU_PLACES } from "@/lib/geo/lu-localities";
import qa from "@/lib/elena/elena-qa.json";
import { MOTS_COURANTS as MOTS_COURANTS_IMMO } from "@/lib/ia/mots-courants";

/** Mots courants que les textes du site n'emploient pas toujours. */
const MOTS_COURANTS =
  "appelle appelez appeler contactez contacter demandez demander cordialement salutations " +
  "salut coucou merci svp slt bonsoir cherche cherchons voudrais voulons aimerais besoin combien quel quelle quels quelles quand comment pourquoi peut peux puis pouvez dois faut veux vends vend acheter vendre louer visiter habiter grand grande petite petites grands grandes joli jolie belle beau pas cher chere moins plus autour proche pres loin " +
  "hello thanks please looking want need would like how much many what which when where why can could should buy sell rent visit live big small nice cheap close near far around " +
  "hallo danke bitte suche suchen mochte brauche wie viel viele was welche welcher wann wo warum kann konnte soll kaufen verkaufen mieten besichtigen wohnen gross klein schon gunstig nahe weit " +
  "metz thionville nancy arlon treves trier saarbrucken longwy bastogne audun villerupt perl merzig bitburg virton messancy";

let cache: Promise<ReadonlyMap<string, string>> | null = null;

function ajouter(carte: Map<string, string>, texte: string) {
  for (const m of texte.matchAll(/\p{L}{2,}/gu)) {
    const cle = cleMot(m[0]);
    if (!carte.has(cle) && !NOMS_FREQUENTS.has(cle)) carte.set(cle, m[0].toLowerCase());
  }
}

function textes(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (v && typeof v === "object") for (const x of Object.values(v)) textes(x, out);
  return out;
}

export function vocabulaireDuSite(): Promise<ReadonlyMap<string, string>> {
  cache ??= (async () => {
    const carte = new Map<string, string>();
    const messages = await Promise.all([import("@/messages/fr.json"), import("@/messages/en.json"), import("@/messages/de.json")]);
    for (const m of messages) for (const t of textes(m.default)) ajouter(carte, t);
    for (const t of textes(qa)) ajouter(carte, t);
    for (const p of LU_PLACES) ajouter(carte, `${p.name} ${p.commune}`);
    for (const l of ["fr", "en", "de"]) {
      const noms = new Intl.DisplayNames([l], { type: "region" });
      for (const c of ["LU", "FR", "BE", "DE", "CH", "IT", "ES", "PT", "MC", "NL", "GB", "IE", "US", "AT", "GR"]) ajouter(carte, noms.of(c) ?? "");
    }
    ajouter(carte, MOTS_COURANTS);
    // Serie 4 : mots courants fr, en, de, lb de l'immobilier (lib/ia/mots-courants.ts),
    // pour qu'une question en allemand garde « Keller », « Garten », « Küche ».
    ajouter(carte, [...MOTS_COURANTS_IMMO].join(" "));
    return carte;
  })().catch((e: unknown) => {
    cache = null;
    throw e;
  });
  return cache;
}
