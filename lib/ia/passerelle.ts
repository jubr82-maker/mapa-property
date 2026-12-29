// POINT DE PASSAGE UNIQUE vers une IA (25 dec. 2026). Aucun autre fichier ne
// peut appeler lib/claude/client.ts : le test scripts/test-passerelle-ia.mts
// echoue sinon (trouverContournements, lib/ia/contournements.ts).
//
//   1. liste fermee : chaque fonction declare ses champs et leur famille ; un
//      champ non declare fait refuser TOUT l'appel ;
//   1 bis. trois barrieres (serie 4, lib/ia/barrieres.ts), sur chaque champ,
//      AVANT tout nettoyage : formule qui introduit une personne, nom d'un
//      contact de la base, telephone, e-mail, IBAN, adresse exacte, cadastre
//      ou date de naissance. Une barriere BLOQUE l'envoi (zero appel) et dit
//      quel passage est en cause, pour l'ecran d'apercu de l'admin ;
//   2. nettoyage selon la famille (lib/ia/nettoyage.ts) ;
//   3. texte d'annonce : accord de Julien obligatoire, pour CE texte
//      (lib/ia/accord.ts), verifie ici, cote serveur ;
//   4. controle final sur TOUTES les chaines envoyees (consigne et messages),
//      quel que soit l'appel : au moindre doute, rien ne part (code « doubt ») ;
//   5. au retour, les reperes [[R1]] sont remplaces chez nous par le texte
//      d'origine ;
//   6. journal : date, fonction, liste des CHAMPS et cout, jamais le contenu
//      (`champs` du resultat, enregistre par lib/claude/record.ts).
// Serveur seulement.
import { callClaudeMessages, type ClaudeCall, type ClaudeTurn, type Fetcher } from "@/lib/claude/client";
import { CLAUDE_FAST_MODEL, CLAUDE_MODEL, type ClaudeModel } from "@/lib/claude/pricing";
import type { ValeurConnue } from "@/lib/conformite/versia";
import { cleMot, gardeParLeVisiteur, masqueValide, MOTS_AUSSI_NOMS, mettreReperes, NOMS_FREQUENTS, nettoyerTexteVisiteur, normaliser, remettreReperes, REPERE_RE, resteDouteux, type Reperes, type Signal } from "@/lib/ia/nettoyage";
import { empreinteEnvoi, verifierAccord } from "@/lib/ia/accord";
import { barriereDonnees, barrieres, masquerContactsVisiteur, type Blocage } from "@/lib/ia/barrieres";
import { indexDesContacts } from "@/lib/ia/contacts-base";
import { ORGANIZATION_ADDRESS } from "@/lib/seo";
import { vocabulaireDuSite } from "@/lib/ia/vocabulaire";

const echapper = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Famille d'un champ :
 *   - publie   : texte deja en ligne sur le site, envoye tel quel ;
 *   - visiteur : tape par un visiteur, reduit aux mots connus du site ;
 *   - annonce  : texte d'annonce, donnees personnelles remplacees par des reperes ;
 *   - code     : valeur courte (langue), lettres minuscules seulement.
 */
export type FamilleChamp = "publie" | "visiteur" | "annonce" | "code";

type Regle = { modele: ClaudeModel; champs: Record<string, FamilleChamp>; champsNumerotes?: Record<string, FamilleChamp> };

/** Liste FERMEE des fonctions et de leurs champs. Rien d'autre ne peut sortir. */
export const FONCTIONS_IA = {
  elena: { modele: CLAUDE_FAST_MODEL, champs: { langue: "code", contenu_publie: "publie", question: "visiteur" }, champsNumerotes: { historique_visiteur: "visiteur", historique_elena: "visiteur" } },
  recherche: { modele: CLAUDE_FAST_MODEL, champs: { phrase: "visiteur" } },
  traduction: { modele: CLAUDE_MODEL, champs: { langue: "code", title: "annonce", description: "annonce", short: "annonce", short_pitch: "annonce" }, champsNumerotes: { hl: "annonce" } },
  import: { modele: CLAUDE_FAST_MODEL, champs: { texte_annonce: "annonce" } },
} as const satisfies Record<string, Regle>;
export type FonctionIA = keyof typeof FONCTIONS_IA;

/** Regle d'un champ : declare tel quel, ou numerote (« hl_3 » pour « hl »). */
export function familleDe(fonction: FonctionIA, champ: string): FamilleChamp | null {
  const r = FONCTIONS_IA[fonction] as Regle | undefined;
  if (!r) return null;
  if (Object.hasOwn(r.champs, champ)) return r.champs[champ];
  const m = /^([a-z_]+)_(\d{1,3})$/.exec(champ);
  return m && r.champsNumerotes && Object.hasOwn(r.champsNumerotes, m[1]) ? r.champsNumerotes[m[1]] : null;
}

/** Noms de champs pour le journal : numeros retires, sans doublon, dans l'ordre. */
export const champsJournal = (champs: readonly string[]): string[] => [...new Set(champs.map((c) => c.replace(/_\d{1,3}$/, "")))];

export type DemandeIA = {
  fonction: FonctionIA;
  /** Champs a envoyer, par nom declare dans FONCTIONS_IA. */
  champs: Record<string, string>;
  /** Compose la consigne et les messages a partir des champs NETTOYES, et d'eux seuls. */
  composer: (propres: Readonly<Record<string, string>>) => { consigne: string; messages: ClaudeTurn[] };
  maxTokens: number;
  effort?: "low" | "medium" | "high";
  noThinking?: boolean;
  cacheSystem?: boolean;
  timeoutMs?: number;
  /** Traduction : un repere perdu par l'IA rend la reponse incomplete. */
  reperesObligatoires?: boolean;
  valeursConnues?: readonly ValeurConnue[];
  /** Mots masques par Julien sur l'ecran d'apercu (texte d'annonce). */
  masques?: readonly string[];
  /** Accord de Julien pour CE texte d'annonce (lib/ia/accord.ts). */
  accord?: string | null;
};

/**
 * `technique` : le refus ne vient pas du texte de la personne (base illisible,
 * texte deja publie, erreur de code). Ne jamais lui dire qu'elle a ecrit des
 * coordonnees (29 dec. 2026).
 */
export type ReponseIA = ClaudeCall & { champs: string[]; raison?: string; technique?: boolean };

/** Texte d'annonce : au-dela de 4 mots inconnus ET de 35 % des mots, l'appel est bloque. */
const SEUIL_INCONNUS_MIN = 4;
const PART_INCONNUS_MAX = 0.35;

export type Preparation =
  | { ok: true; propres: Record<string, string>; reperes: Reperes; retires: Set<string>; signales: Signal[]; annonce: boolean; empreinte: string }
  | { ok: false; raison: string; blocage?: Blocage; publie?: boolean };

/**
 * Refus que personne ne voit a l'ecran et qui coupe l'IA pour tout le monde
 * (audit B20) : panne, erreur de code, ou texte deja publie qui contient une
 * donnee personnelle. Un numero tape par un visiteur ou un accord absent est
 * un refus ordinaire : il n'est pas signale.
 */
const REFUS_A_SIGNALER = /^(?:publie_|final_|contacts_illisibles$|nettoyage_impossible$|texte_brut$|fonction_inconnue$|champ_interdit$|code_invalide$)/;
async function signalerRefus(raison: string, usage: string): Promise<void> {
  if (!REFUS_A_SIGNALER.test(raison)) return;
  try {
    // Compte dans « appels bloques » du rapport du matin. Des codes, jamais le texte.
    const { noterEvenement } = await import("@/lib/security/alertes-securite");
    await noterEvenement("ia_bloquee", "orange", { raison, usage });
  } catch {
    console.warn("[ia/passerelle] refus non note", { raison });
  }
}

/**
 * Mots que Julien a masques sur l'ecran d'apercu : ils ne partent pas (ils
 * deviennent des reperes), les barrieres ne les lisent donc pas. Meme
 * reconnaissance que mettreReperes (lib/ia/nettoyage.ts).
 */
function sansMasques(texte: string, masques: readonly string[] | undefined): string {
  let s = normaliser(texte);
  for (const m of masques ?? []) {
    if (!masqueValide(m)) continue;
    s = s.replace(new RegExp(`(?<![\\p{L}\\d])${echapper(m)}(?![\\p{L}\\d])`, "giu"), " [[R0]] ");
  }
  return s;
}

/**
 * Adresse publique de l'agence (Dudelange, lib/seo.ts) : publiee sur le site
 * et dans les reponses d'Elena, ce n'est pas la donnee d'un client. Retiree
 * des textes deja publies et des reponses precedentes d'Elena avant la
 * barriere 3 (audit B10).
 */
const ADRESSE_AGENCE = new RegExp(echapper(ORGANIZATION_ADDRESS.streetAddress).replace(/\s+/g, "\\s+"), "giu");

/**
 * Ligne d'un texte deja publie que la barriere 3 refuserait (29 dec. 2026).
 * L'appelant l'ecarte : une seule annonce qui cite une rue ne coupe plus
 * Elena pour tout le monde. Le controle de preparerEnvoi reste entier.
 */
export const lignePublieeRefusee = (texte: string): boolean => barriereDonnees(normaliser(texte).replace(ADRESSE_AGENCE, " ")) !== null;

/**
 * Tour precedent d'une conversation (audit B10). S'il est arrete par une
 * barriere ou un doute, lui seul est ecarte (il part vide) : la question du
 * moment, elle, bloque toujours tout l'envoi.
 */
const TOUR_PRECEDENT = /^historique_(?:visiteur|elena)_\d{1,3}$/;

/**
 * Mot d'un nom de contact laisse tel quel chez un visiteur (serie 6) : le
 * nettoyage le traite deja comme celui d'un inconnu (prenom ou nom frequent,
 * mot courant qui est aussi un nom).
 */
const garderCommeInconnu = (mot: string): boolean => NOMS_FREQUENTS.has(cleMot(mot)) || MOTS_AUSSI_NOMS.has(cleMot(mot));

/**
 * Nettoyage de tous les champs, sans rien envoyer. Sert a l'appel et a
 * l'ecran d'apercu : Julien voit EXACTEMENT ce que l'appel enverra.
 */
export async function preparerEnvoi(d: Pick<DemandeIA, "fonction" | "champs" | "valeursConnues" | "masques">): Promise<Preparation> {
  const regle = FONCTIONS_IA[d.fonction] as Regle | undefined;
  if (!regle) return { ok: false, raison: "fonction_inconnue" };
  const reperes: Reperes = new Map();
  const retires = new Set<string>();
  const signales: Signal[] = [];
  const propres: Record<string, string> = {};
  let annonce = false;
  try {
    // Barrieres (serie 4), avant tout nettoyage et pour TOUS les champs.
    const familles = Object.keys(d.champs).map((nom) => familleDe(d.fonction, nom));
    if (familles.some((f) => !f)) return { ok: false, raison: "champ_interdit" };
    const base = familles.some((f) => f === "visiteur" || f === "annonce") ? await indexDesContacts() : null;
    // Controle neutre, N3 : noms de tables et de colonnes seulement, jamais une valeur.
    if (base?.absentes) console.error("[ia/passerelle] colonnes de noms absentes de la base", { absentes: base.absentes.join(", "), envoi: base.ok ? "autres colonnes lues" : "bloque" });
    if (base && !base.ok) return { ok: false, raison: "contacts_illisibles" };
    const ecartes = new Set<string>();
    const lu = (nom: string, valeur: unknown) => (nom.startsWith("historique_elena_") ? normaliser(String(valeur ?? "")).replace(ADRESSE_AGENCE, " ") : String(valeur ?? ""));
    for (const [nom, valeur] of Object.entries(d.champs)) {
      const famille = familleDe(d.fonction, nom);
      const brut = lu(nom, valeur);
      const blocage =
        famille === "publie" ? barriereDonnees(normaliser(brut).replace(ADRESSE_AGENCE, " "))
        // Serie 6 : chez un visiteur, pas de barriere 2 (contacts) ; le nom
        // d'un contact est masque plus bas, en silence, comme un nom inconnu.
        : famille === "visiteur" ? barrieres(normaliser(brut))
        : famille === "annonce" ? barrieres(sansMasques(brut, d.masques), { index: base?.ok ? base.index : undefined })
        : null;
      if (blocage && TOUR_PRECEDENT.test(nom)) ecartes.add(nom);
      else if (blocage) return { ok: false, raison: `barriere_${blocage.barriere}`, blocage, ...(famille === "publie" ? { publie: true } : {}) };
    }
    for (const [nom, valeur] of Object.entries(d.champs)) {
      const famille = familleDe(d.fonction, nom);
      if (!famille) return { ok: false, raison: "champ_interdit" };
      if (ecartes.has(nom)) { propres[nom] = ""; continue; }
      const brut = lu(nom, valeur);
      if (famille === "publie") propres[nom] = brut;
      else if (famille === "code") {
        if (!/^[a-z]{2,20}$/.test(brut)) return { ok: false, raison: "code_invalide" };
        propres[nom] = brut;
      } else if (famille === "visiteur") {
        // Serie 6 (decision de Julien) : personne ne doit pouvoir deviner
        // qui est client. Le nom d'un contact est masque en silence, puis la
        // question suit le meme chemin qu'avec un nom inconnu (meme
        // reponse, meme journal). Le controle des noms lit toujours le texte
        // entier, contact ou non.
        const index = base?.ok ? base.index : { paires: new Set<string>(), noms: new Map<string, string[][]>() };
        const vocabulaire = await vocabulaireDuSite();
        const masque = masquerContactsVisiteur(normaliser(brut), index, (mot) => garderCommeInconnu(mot) || gardeParLeVisiteur(mot, vocabulaire), retires);
        propres[nom] = nettoyerTexteVisiteur(masque, vocabulaire, d.valeursConnues, retires);
      } else {
        annonce = true;
        // Serie 4 : un mot a majuscule inconnu n'est plus masque (un texte
        // allemand perdait ses noms communs) ; les barrieres ci-dessus
        // bloquent ce qui ressemble a une personne.
        const r = mettreReperes(brut, reperes, await vocabulaireDuSite(), { masques: d.masques, signales });
        // Trop de mots inconnus du site et des mots courants (liste de noms,
        // autre langue) : rien ne part (defaut 3, garde telle quelle).
        if (r.inconnus > SEUIL_INCONNUS_MIN && r.inconnus > r.mots * PART_INCONNUS_MAX) return { ok: false, raison: "texte_non_reconnu" };
        propres[nom] = r.texte;
      }
      if (famille === "visiteur" || famille === "annonce") {
        const doute = resteDouteux(propres[nom], famille);
        if (doute && TOUR_PRECEDENT.test(nom)) propres[nom] = "";
        else if (doute) return { ok: false, raison: doute };
      }
    }
  } catch {
    // Nettoyage impossible : jamais d'envoi dans le doute.
    return { ok: false, raison: "nettoyage_impossible" };
  }
  // L'empreinte couvre aussi les valeurs mises en repere : changer un nom
  // masque demande un nouvel accord (A-7 du controle).
  const masquees = [...reperes.entries()].map(([r, v]) => `${r}=${v}`).join("\n");
  return { ok: true, propres, reperes, retires, signales, annonce, empreinte: empreinteEnvoi(d.fonction, masquees ? { ...propres, "\u0000reperes": masquees } : propres) };
}

/**
 * Controle final (defaut 17, A6 du 26 dec.) sur TOUTES les chaines qui
 * partent, consigne comprise, quel que soit l'appel : un appel ajoute plus
 * tard est controle sans que le developpeur y pense. Seul le contenu deja
 * publie (champs « publie ») est mis de cote ; tout le reste doit etre
 * propre :
 *   - aucun texte brut d'un champ nettoye, ni aucune valeur mise en repere ;
 *   - aucun mot retire d'un texte de visiteur ;
 *   - aucun e-mail, telephone, IBAN ou numero cadastral (resteDouteux).
 * Renvoie la raison du blocage, ou null.
 */
export function controleFinal(
  envoi: { consigne: string; messages: readonly ClaudeTurn[] },
  p: { bruts: Readonly<Record<string, string>>; propres: Readonly<Record<string, string>>; publies: readonly string[]; reperes: Reperes; retires: ReadonlySet<string>; annonce: boolean },
): string | null {
  let reste = normaliser([envoi.consigne, ...envoi.messages.map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content)))].join("\n"));
  for (const pub of [...p.publies].sort((a, b) => b.length - a.length)) if (pub.length >= 20) reste = reste.split(normaliser(pub)).join("\n");
  for (const [nom, brut] of Object.entries(p.bruts)) {
    const b = normaliser(brut).trim();
    if (b.length >= 8 && b !== normaliser(p.propres[nom] ?? "").trim() && reste.includes(b)) return "texte_brut";
  }
  // Morceau du texte brut (trois mots de suite) absent du texte nettoye :
  // un futur appel a recolle une partie du texte d'origine (A-4 du controle).
  const mots = (x: string) => (normaliser(x).toLowerCase().match(/[\p{L}\d]+/gu) ?? []);
  const suite = (x: string) => ` ${mots(x).join(" ")} `;
  const resteSuite = suite(reste);
  const propresSuite = suite(Object.values(p.propres).join("\n"));
  for (const [nom, brut] of Object.entries(p.bruts)) {
    if (brut === p.propres[nom]) continue;
    const m = mots(brut);
    for (let i = 0; i + 3 <= m.length; i++) {
      const g = ` ${m.slice(i, i + 3).join(" ")} `;
      if (resteSuite.includes(g) && !propresSuite.includes(g)) return "texte_brut";
    }
  }
  for (const v of p.reperes.values()) if (v.length >= 4 && new RegExp(`(?<![\\p{L}\\d])${echapper(v)}(?![\\p{L}\\d])`, "u").test(reste)) return "texte_brut";
  // Un mot retire comme nom peut rester ailleurs dans le texte nettoye pour
  // une autre raison (« je m'appelle pierre mersch, je cherche a Mersch ») :
  // il n'est alors pas une fuite.
  const propresTexte = Object.values(p.propres).join("\n");
  for (const mot of p.retires) {
    const re = new RegExp(`(?<!\\p{L})${echapper(mot)}(?!\\p{L})`, "giu");
    if ((reste.match(re)?.length ?? 0) > (propresTexte.match(re)?.length ?? 0)) return "texte_brut";
  }
  const doute = resteDouteux(reste.replace(REPERE_RE, " "), p.annonce ? "annonce" : "visiteur");
  return doute ? `final_${doute}` : null;
}

export async function appelerIA(d: DemandeIA, opts: { apiKey?: string | null; fetcher?: Fetcher } = {}): Promise<ReponseIA> {
  const champs = champsJournal(Object.keys(d.champs));
  const refus = async (raison: string, publie = false): Promise<ReponseIA> => {
    // Noms de champs et code seulement, jamais le texte.
    console.warn("[ia/passerelle] appel bloque", { fonction: d.fonction, raison, publie });
    const code = publie ? `publie_${raison}` : raison;
    await signalerRefus(code, d.fonction);
    return { ok: false, code: "doubt", usage: { inputTokens: 0, outputTokens: 0 }, champs, raison, ...(REFUS_A_SIGNALER.test(code) ? { technique: true } : {}) };
  };
  const regle = FONCTIONS_IA[d.fonction] as Regle | undefined;
  if (!regle) return refus("fonction_inconnue");
  const p = await preparerEnvoi(d);
  if (!p.ok) return refus(p.raison, p.publie);
  // Texte d'annonce : accord de Julien pour CE texte, verifie ici (A2).
  if (p.annonce) {
    const etat = verifierAccord(d.accord, p.empreinte);
    if (etat !== "valable") return refus(`accord_${etat}`);
  }
  const { consigne, messages } = d.composer(Object.freeze({ ...p.propres }));
  const publies = Object.keys(d.champs).filter((k) => familleDe(d.fonction, k) === "publie").map((k) => String(d.champs[k] ?? ""));
  const bruts = Object.fromEntries(Object.entries(d.champs).filter(([k]) => { const f = familleDe(d.fonction, k); return f === "visiteur" || f === "annonce"; }).map(([k, v]) => [k, String(v ?? "")]));
  const final = controleFinal({ consigne, messages }, { bruts, propres: p.propres, publies, reperes: p.reperes, retires: p.retires, annonce: p.annonce });
  if (final) return refus(final);
  const call = await callClaudeMessages(
    { model: regle.modele, system: consigne, messages, maxTokens: d.maxTokens, effort: d.effort ?? "low", noThinking: d.noThinking, cacheSystem: d.cacheSystem, timeoutMs: d.timeoutMs, valeursConnues: d.valeursConnues, usage: d.fonction },
    opts,
  );
  if (!call.ok) return { ...call, champs };
  const envoye = messages.map((m) => (typeof m.content === "string" ? m.content : "")).join("\n");
  if (d.reperesObligatoires && [...p.reperes.keys()].some((r) => envoye.includes(r) && !call.text.includes(r))) return { ok: false, code: "incomplete", usage: call.usage, champs };
  return { ...call, text: remettreReperes(call.text, p.reperes), champs };
}
