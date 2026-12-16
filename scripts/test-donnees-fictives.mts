// Donnees visiblement fausses (13 dec. 2026) : parcourt SEULEMENT docs/ et
// scripts/ (maquettes de docs/chantier2b/maquettes, captures de
// docs/chantier2b/captures et generateurs compris). Echoue s'il trouve un
// numero de telephone, un e-mail ou un nom qui n'est ni dans la forme
// fictive ni dans la liste des contacts publics autorises. N'affiche JAMAIS
// une valeur trouvee : seulement le fichier, le genre et le nombre de cas.
//
// Forme fictive :
//   - noms : « Client Exemple 1 », « Client Exemple 2 »... (prenom « Client »,
//     nom « Exemple 1 » quand les deux sont separes) ;
//   - telephones : « +352 000 000 001 »... Pour les tests qui demandent un
//     numero au format valide (indicatifs etrangers, verification du
//     numero) : partie nationale avec quatre zeros de suite au moins
//     (« +33 6 00 00 00 01 », « +352 621 000 012 »), visiblement faux ;
//   - e-mails : « exemple1@domaine-test.lu »... ;
//   - adresses : « 1, rue de l'Exemple, L-0000 Ville-Test ».
// Autorises en plus : contacts publics de MAPA Property (ceux du site),
// adresses de MAPA (mapagroup.org, mapaproperty.lu) et des autorites
// (*.etat.lu, *.public.lu), adresses pieges des tests de securite
// construites sur le domaine de MAPA (« ...@mapagroup.org.<autre> »),
// noms des personnes de MAPA (lib/crm/fiche.ts, PERSONNES_MAPA).
// Lancement : node --import tsx scripts/test-donnees-fictives.mts
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const EXTENSIONS = new Set([".html", ".htm", ".md", ".mts", ".ts", ".tsx", ".mjs", ".js", ".cjs", ".txt", ".json", ".sql", ".sh", ".csv", ".svg", ".xml", ".yml", ".yaml"]);
const IGNORES = new Set(["node_modules", ".git"]);

const fichiers: string[] = [];
const parcourir = (d: string) => {
  for (const f of readdirSync(d)) {
    if (IGNORES.has(f)) continue;
    const p = join(d, f);
    const st = statSync(p);
    if (st.isDirectory()) parcourir(p);
    else if (EXTENSIONS.has(extname(f).toLowerCase()) && st.size < 20 * 1024 * 1024) fichiers.push(p);
  }
};
for (const d of ["docs", "scripts"]) parcourir(join(root, d));

// ---------------------------------------------------------------------------
// Contacts publics autorises (site) et regles
// ---------------------------------------------------------------------------
const TEL_PUBLICS = new Set(["+352691620127", "+352691113018"]);
const emailAutorise = (e: string): boolean => {
  const [local, domaine] = e.toLowerCase().split("@");
  if (/^exemple\d+$/.test(local) && domaine === "domaine-test.lu") return true;
  // Adresses de preuve E2E : prefixe e2e. ou scan. (ecartees par
  // lib/test-email.ts), ou domaine reserve aux essais (RFC 2606 : example.*,
  // *.test, *.invalid), toujours avec la partie locale fictive.
  if (/^((e2e|scan)\.)?exemple\d+$/.test(local) && (domaine === "domaine-test.lu" || /^example\.[a-z]+$/.test(domaine) || /\.(test|invalid)$/.test(domaine))) return true;
  if (domaine === "mapagroup.org" || domaine === "mapaproperty.lu" || domaine.endsWith(".mapaproperty.lu")) return true;
  if (domaine.startsWith("mapagroup.org.")) return true; // adresse piege (tests de securite)
  if (domaine.endsWith(".etat.lu") || domaine.endsWith(".public.lu")) return true;
  return false;
};
const telAutorise = (brut: string): boolean => {
  const n = brut.replace(/[^\d+]/g, "");
  if (/^\+352000000\d{3}$/.test(n)) return true;
  if (TEL_PUBLICS.has(n)) return true;
  return /0000/.test(n.slice(2));
};

// Noms : mots de la forme fictive, et personnes de MAPA.
const MOTS_FICTIFS = new Set([
  "client", "exemple", "societe", "société", "sarl", "sa", "agent", "démo", "demo", "et", "d", "bis",
  // roles et libelles de test, jamais des noms de personnes
  "vendeur", "vendeuse", "acheteur", "parent", "testeur", "test", "attaque", "mapa", "inconnu", "totalement",
  "sans", "adresse", "ancien", "luxembourg", "nom", "prénom", "prenom",
]);
// Variantes visiblement fausses des mots de la forme fictive, pour les tests
// de noms proches (« Clientine Exemplaire » contre « Clientin Exemplaires »).
const RACINE_FICTIVE = /^(client|exempl|fictiv|fictif|fiktiv)/i;
// Liste de sanctions fictive (scripts/exemples) et tests qui la lisent : les
// entrees ont un prenom ordinaire pour tester la translitteration (« Ivan »,
// « Iwan »), toujours avec un nom visiblement faux (« Fiktivov », « Exempla »,
// « Al-Fictif ») : noms non controles dans ces trois fichiers (telephones et
// e-mails le restent).
const LISTES_FICTIVES = new Set([
  "scripts/exemples/exemple-liste-ue.xml",
  "scripts/test-chantier2a-sanctions.mts",
  "scripts/test-documents-exacts-kyc.mts",
]);
// Modeles d'e-mails valides (dec. 2026) : la cle « nom » y porte le titre
// du modele (« Votre recherche d'achat »), jamais le nom d'une personne.
// Noms non controles dans ce seul fichier (telephones et e-mails le restent).
const TITRES_DE_MODELES = new Set(["docs/emails/modeles-emails.json"]);
const fiche = readFileSync(join(root, "lib/crm/fiche.ts"), "utf8");
const PERSONNES_MAPA = new Set(
  [...(fiche.match(/PERSONNES_MAPA[\s\S]*?\];/)?.[0] ?? "").matchAll(/"([^"]+)"/g)].flatMap((m) => [m[1]]),
);
for (const n of ["Julien Brebion", "Julien", "Brebion", "Frédéric Mannis", "Frédéric", "Mannis"]) PERSONNES_MAPA.add(n);
const nomAutorise = (v: string, listeFictive = false): boolean => {
  const s = v.trim();
  if (!s || listeFictive || PERSONNES_MAPA.has(s)) return true;
  if (/^[A-Z]\w*\.[A-Z]\w*$/.test(s)) return true; // expression de code (« Intl.NumberFormat »), pas un nom
  const mots = s.replace(/\$\{[^}]*\}/g, " ").split(/[\s,.'&()-]+/).filter(Boolean);
  const fictif = (m: string) => /^\d+\w?$/.test(m) || MOTS_FICTIFS.has(m.toLowerCase()) || RACINE_FICTIVE.test(m);
  return mots.every(fictif);
};
const CLES_NOM = "nom|prenom|prénom|prenoms|nom_naissance|nom_usage|first_name|last_name|firstName|lastName|contactName|contactFirstName|contactLastName|full_name|fullName|client_name|clientName|nomA|nomB|personne_nom|contact_nom|nom_complet|titulaire";
const RE_NOM = new RegExp(`(?<![\\w-])(?:${CLES_NOM})["']?\\s*[:=]\\s*["'\`]([A-ZÀ-Ý][^"'\`\\n]{1,80})["'\`]`, "g");
const RE_NOM_HTML = /(?:name|id)="(?:nom|prenom|prénom)[^"]*"[^>]*\svalue="([A-ZÀ-Ý][^"]{1,80})"/g;

// Noms de demonstration remplaces le 13/12/2026 (hors noms qui sont aussi des
// localites du Luxembourg, presents dans les listes de lieux) (empreintes seulement : le
// test ne contient ni n'affiche aucun de ces noms). Un reste dans un fichier
// (capture regeneree d'un ancien generateur, copie d'une maquette) echoue.
const EMPREINTES_ANCIENS = new Set([
  "42258bfc34d01f00", "5eb624165748725e", "335b2989bd06bd4f", "a8b1fc83cb92ad90", "b25d0fb985efefed",
  "64499b97a2d21e6e", "f1b5536832942b98", "67bb2109ca0eeb27", "63bab5bdceeae07f", "691906956a6ccb6a",
  "10287cdc486c7c96", "e0b22bb8eb6e8b88", "3f56e90b04e7a4b5", "4a6772414963d8d2", "83fea2250f9bfa5e", "0c798dd2a3b84744",
]);
const empreinte = (s: string) => createHash("sha256").update(s.toLowerCase()).digest("hex").slice(0, 16);

const RE_EMAIL = /(?<![\w.%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const RE_TEL = /(?<![\w/+%=.-])\+[1-9]\d{0,2}(?:[ . -]?\(?\d{1,4}\)?)(?:[ . -]?\d{2,4}){2,5}(?![\w])/g;
// Portable luxembourgeois ecrit sans indicatif (« 621 123 456 »), hors numero deja precede de +352.
const RE_TEL_LU = /(?<![\d+\w.-])(?<!\+352[ .]?)6[2-9]1[ .]?\d{3}[ .]?\d{3}(?![\d\w])/g;

type Cas = { fichier: string; genre: "telephone" | "e-mail" | "nom"; n: number };
const cas: Cas[] = [];
const noter = (fichier: string, genre: Cas["genre"], n: number) => {
  if (n) cas.push({ fichier, genre, n });
};

for (const p of fichiers) {
  const rel = relative(root, p);
  if (rel === "scripts/test-donnees-fictives.mts") continue;
  // Echappements « \n » et « \t » des chaines lus comme des espaces (meme longueur).
  const s = readFileSync(p, "utf8").replace(/\\[nt]/g, "  ");
  let emails = 0;
  for (const m of s.matchAll(RE_EMAIL)) {
    const avant = s.slice(Math.max(0, (m.index ?? 0) - 12), m.index);
    if (/:\/\/[^\s]*$/.test(avant) || /:[^\s/]*$/.test(avant)) continue; // identifiant d'adresse de connexion (scheme://user:pass@hote)
    if (!emailAutorise(m[0])) emails++;
  }
  let tels = 0;
  for (const m of s.matchAll(RE_TEL)) {
    const chiffres = m[0].replace(/\D/g, "");
    if (chiffres.length < 8 || chiffres.length > 15) continue;
    if (!telAutorise(m[0])) tels++;
  }
  for (const m of s.matchAll(RE_TEL_LU)) if (!/000[ .]?000$/.test(m[0]) && !telAutorise(`+352${m[0]}`)) tels++;
  let noms = 0;
  const fictive = LISTES_FICTIVES.has(rel) || TITRES_DE_MODELES.has(rel);
  for (const m of s.matchAll(RE_NOM)) if (!nomAutorise(m[1], fictive)) noms++;
  for (const m of s.matchAll(RE_NOM_HTML)) if (!nomAutorise(m[1], fictive)) noms++;
  for (const mot of s.match(/[A-ZÀ-Ý][a-zà-ÿ]+(?:[ -][A-ZÀ-Ý][a-zà-ÿ]+)?/g) ?? []) if (EMPREINTES_ANCIENS.has(empreinte(mot))) noms++;
  noter(rel, "telephone", tels);
  noter(rel, "e-mail", emails);
  noter(rel, "nom", noms);
}

console.log(`${fichiers.length} fichiers lus (docs/ et scripts/)`);
if (cas.length) {
  for (const c of cas) console.log(`FAIL ${c.fichier} : ${c.n} ${c.genre}${c.n > 1 ? "s" : ""} hors forme fictive`);
  console.log(`\n${cas.length} cas, 0 valeur affichee`);
  process.exit(1);
}
console.log("PASS aucune donnee credible : noms, telephones et e-mails fictifs ou publics autorises");
