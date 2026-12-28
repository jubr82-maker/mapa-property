// Liste des contacts enrichie (16 dec. 2026, maquette
// docs/emails/maquette-liste-contacts.html) : lignes, vues, filtres, tri.
// Fonctions pures (sans base, sans reseau, sans cle) : utilisees par la
// page /admin/contacts, par la preparation d'un envoi d'e-mails (« a partir
// d'une vue de la liste des contacts ») et par les tests. Aucun texte
// d'ecran ici : seulement des codes.
import { correspondRecherche } from "@/lib/crm/contacts-outils";
import { sansAccents } from "@/lib/conformite/noms";
import { luxembourgIsoDate } from "@/lib/datetime";
import { CRM_SEARCH_TYPES, type CrmSearchType } from "@/lib/taxonomy/property-types";
import type { EtatAccord } from "@/lib/email/regles-envoi";

export type ProjetListe = "achat" | "location" | "vente";
export const PROJETS_LISTE: readonly ProjetListe[] = ["achat", "location", "vente"];
export type EtapeListe = "nouveau" | "en_cours" | "visite" | "offre" | "cloture";
export const ETAPES_LISTE: readonly EtapeListe[] = ["nouveau", "en_cours", "visite", "offre", "cloture"];
export type KycListe = "verifie" | "en_cours" | "refuse" | "pas_commence" | "sans_objet";
export const ACCORDS_LISTE: readonly EtatAccord[] = ["oui", "a_demander", "non"];
export const LANGUES_LISTE = ["fr", "en", "de", "lb"] as const;

export type LigneListe = {
  id: string;
  reference: string;
  nom: string | null;
  prenom: string | null;
  type_contact: string;
  langue: string;
  roles: string[];
  projet: ProjetListe | null;
  /** Projet deduit des demandes (Apimo ou site), pas saisi sur la fiche. */
  projet_deduit: boolean;
  telephone: string | null;
  email: string | null;
  recherche: { types: string[]; communes: string[]; chambres_min: number | null; budget_min: number | null; budget_max: number | null };
  vend: { types: string[]; commune: string | null; prix: number | null };
  /** Derniere demande : date et heure, origine, bien (titre ou libelle Apimo). */
  demande: { le: string | null; origine: string | null; bien: string | null } | null;
  nb_demandes: number;
  etape: EtapeListe;
  accord: EtatAccord;
  kyc: KycListe;
  /** Biens compatibles (8 km, score 50 % et plus) : identifiants, du meilleur au moins bon. */
  compatibles: string[];
  prochaine_action: string | null;
  prochaine_action_le: string | null;
  retard: boolean;
  /** Client : affaire conclue (acte ou bail signe) OU marque a la main « transaction conclue avec MAPA Property ». */
  client: boolean;
  /** Marque a la main (SQL 61) : « Client : transaction conclue avec MAPA Property ». */
  client_mapa?: boolean;
  /** « Je le connais personnellement » (SQL 61) : version « Personnel » des e-mails. */
  connu_perso?: boolean;
  anonymise: boolean;
  a_anonymiser: boolean;
  de_demande: boolean;
  suivi_envoye: boolean;
  dernier_contact_le: string | null;
  cree_le: string | null;
  saluer_prenom: boolean;
  empreinte_telephone: string | null;
};

// ---------------------------------------------------------------------------
// Projet : fiche, roles, puis demandes (Apimo : type, categorie)
// ---------------------------------------------------------------------------

const motsLocation = /\b(location|louer|loue|locataire|rent|rental|let|lease|miete|mieten|vermietung|lounen)\b/;
const motsAchat = /\b(achat|acheter|acquereur|acquisition|buy|buyer|purchase|kauf|kaufen|sale|vente|a vendre|for sale)\b/;
const motsVente = /\b(estimation|estimer|vendre|vendeur|mandat de vente|avis de valeur|valuation|verkaufen|bewertung)\b/;

/** Projet d'une demande d'apres son type et sa categorie (texte libre d'Apimo ou du site), sinon null. */
export function projetDeDemande(type: string | null, categorie: string | null): ProjetListe | null {
  const t = sansAccents(`${type ?? ""} ${categorie ?? ""}`).toLowerCase();
  if (!t.trim()) return null;
  if (motsVente.test(t)) return "vente";
  if (motsLocation.test(t)) return "location";
  if (motsAchat.test(t)) return "achat";
  return null;
}

/** Projet du contact : celui de la fiche, sinon ses roles, sinon ses demandes (de la plus recente a la plus ancienne). */
export function projetDuContact(c: { projet: string | null; roles: readonly string[] }, demandes: readonly { type: string | null; categorie: string | null }[]): { projet: ProjetListe | null; deduit: boolean } {
  if (c.projet === "achat" || c.projet === "location") return { projet: c.projet, deduit: false };
  if (c.roles.includes("vendeur")) return { projet: "vente", deduit: false };
  // Un investisseur cherche un bien, comme sur sa fiche (I180).
  if (c.roles.includes("acheteur") || c.roles.includes("investisseur")) return { projet: "achat", deduit: false };
  if (c.roles.includes("locataire") || c.roles.includes("bailleur")) return { projet: "location", deduit: false };
  for (const d of demandes) {
    const p = projetDeDemande(d.type, d.categorie);
    if (p) return { projet: p, deduit: true };
  }
  return { projet: null, deduit: false };
}

// ---------------------------------------------------------------------------
// Etape : affaires, puis demande Apimo, puis historique
// ---------------------------------------------------------------------------

/** Etape du contact (liste fermee) : affaire conclue = cloture ; compromis = offre ; etape Apimo reconnue ; visite ; ouvert ou non. */
export function etapeDuContact(x: { statutsAffaires: readonly string[]; etapeDemande: string | null; visite: boolean; ouvert: boolean }): EtapeListe {
  if (x.statutsAffaires.some((s) => s === "acte_signe" || s === "bail_signe")) return "cloture";
  if (x.statutsAffaires.includes("compromis_signe")) return "offre";
  const e = sansAccents(x.etapeDemande ?? "").toLowerCase();
  if (/(clotur|termin|perdu|gagn|abandon|annul|closed|lost|won)/.test(e)) return "cloture";
  if (/(offre|compromis|negociation|offer)/.test(e)) return "offre";
  if (/(visite|visit|besichtigung)/.test(e) || x.visite) return "visite";
  if (x.statutsAffaires.includes("en_cours")) return "en_cours";
  if (/(cours|traite|qualifi|contact|progress|suivi)/.test(e)) return "en_cours";
  return x.ouvert ? "en_cours" : "nouveau";
}

// ---------------------------------------------------------------------------
// Vues
// ---------------------------------------------------------------------------

export const VUES_LISTE = ["tous", "acquereurs", "location", "vendeurs", "a_relancer", "accord_a_demander", "a_anonymiser"] as const;
export type VueListe = (typeof VUES_LISTE)[number];
export const estVue = (v: unknown): v is VueListe => typeof v === "string" && (VUES_LISTE as readonly string[]).includes(v);

const VUE: Record<VueListe, (l: LigneListe) => boolean> = {
  tous: (l) => !l.anonymise,
  acquereurs: (l) => !l.anonymise && l.projet === "achat",
  location: (l) => !l.anonymise && l.projet === "location",
  vendeurs: (l) => !l.anonymise && l.projet === "vente",
  a_relancer: (l) => !l.anonymise && !l.a_anonymiser && l.etape !== "cloture" && l.accord !== "non",
  accord_a_demander: (l) => !l.anonymise && !l.a_anonymiser && l.accord === "a_demander",
  a_anonymiser: (l) => l.a_anonymiser,
};
export const dansVue = (v: VueListe, l: LigneListe): boolean => VUE[v](l);

// ---------------------------------------------------------------------------
// Filtres (lus depuis l'adresse, valeurs fermees) et tri
// ---------------------------------------------------------------------------

export const COLONNES_TRI = ["contact", "projet", "recherche", "demande", "etape", "accord", "kyc", "compatibles", "action"] as const;
export type ColonneTri = (typeof COLONNES_TRI)[number];

export type FiltresListe = {
  vue: VueListe;
  q: string;
  projet: ProjetListe | null;
  etape: EtapeListe | null;
  accord: EtatAccord | null;
  langue: string | null;
  commune: string | null;
  origine: string | null;
  /** Date de la derniere demande : du, au (AAAA-MM-JJ). */
  du: string | null;
  au: string | null;
  compatibles: "oui" | "non" | null;
  /** Contacts compatibles avec un bien (identifiant du bien). */
  bien: string | null;
  tri: ColonneTri;
  sens: "asc" | "desc";
};

export const FILTRES_DEFAUT: FiltresListe = {
  vue: "tous", q: "", projet: null, etape: null, accord: null, langue: null, commune: null, origine: null, du: null, au: null, compatibles: null, bien: null, tri: "demande", sens: "desc",
};

const un = (v: string | string[] | undefined): string => (typeof v === "string" ? v : Array.isArray(v) ? (v[0] ?? "") : "");
const dans = <T extends string>(l: readonly T[], v: string): T | null => ((l as readonly string[]).includes(v) ? (v as T) : null);
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const libre = (v: string, max: number): string | null => {
  const s = v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
  return s || null;
};

/** Filtres depuis les parametres de l'adresse (toute valeur hors liste est ignoree). */
export function lireFiltres(sp: Record<string, string | string[] | undefined> | URLSearchParams): FiltresListe {
  const g = (k: string) => (sp instanceof URLSearchParams ? (sp.get(k) ?? "") : un(sp[k]));
  const vue = g("vue");
  return {
    vue: estVue(vue) ? vue : "tous",
    q: g("q").slice(0, 120).trim(),
    projet: dans(PROJETS_LISTE, g("projet")),
    etape: dans(ETAPES_LISTE, g("etape")),
    accord: dans(ACCORDS_LISTE, g("accord")),
    langue: dans(LANGUES_LISTE, g("langue")),
    commune: libre(g("commune"), 80),
    origine: libre(g("origine"), 120),
    du: JOUR.test(g("du")) ? g("du") : null,
    au: JOUR.test(g("au")) ? g("au") : null,
    compatibles: g("compatibles") === "oui" ? "oui" : g("compatibles") === "non" ? "non" : null,
    bien: UUID.test(g("bien")) ? g("bien").toLowerCase() : null,
    tri: dans(COLONNES_TRI, g("tri")) ?? FILTRES_DEFAUT.tri,
    sens: g("sens") === "asc" ? "asc" : g("sens") === "desc" ? "desc" : FILTRES_DEFAUT.sens,
  };
}

/** Parametres d'adresse des filtres (valeurs par defaut omises). */
export function versQuery(f: FiltresListe, change: Partial<FiltresListe> = {}): string {
  const x = { ...f, ...change };
  const p = new URLSearchParams();
  for (const k of Object.keys(FILTRES_DEFAUT) as (keyof FiltresListe)[]) {
    const v = x[k];
    if (v !== null && v !== "" && v !== FILTRES_DEFAUT[k]) p.set(k, String(v));
  }
  return p.toString();
}

/** Les filtres sans la vue, le tri et le sens (ce qu'une vue enregistree garde). */
export const filtresSansVue = (f: FiltresListe): FiltresListe => ({ ...f, vue: "tous", tri: FILTRES_DEFAUT.tri, sens: FILTRES_DEFAUT.sens });

export type OutilsRecherche = { telNormalise?: string | null; empreinteTel?: string | null; normaliser?: (v: string | null) => string | null };

/** La ligne repond-elle a la recherche (nom, reference, commune, e-mail, telephone) ? */
export function correspondTexte(l: LigneListe, q: string, o: OutilsRecherche = {}): boolean {
  if (!q.trim()) return true;
  if (correspondRecherche(l, q, o)) return true;
  const n = sansAccents(q).toLowerCase().trim();
  if (n.length >= 2) {
    const communes = [...l.recherche.communes, l.vend.commune ?? ""].map((c) => sansAccents(c).toLowerCase());
    if (communes.some((c) => c.includes(n))) return true;
  }
  if (q.includes("@") || q.length >= 4) {
    if (l.email && l.email.toLowerCase().includes(q.trim().toLowerCase())) return true;
  }
  return false;
}

/** Filtres de la barre (sans la vue). */
export function passeFiltres(l: LigneListe, f: FiltresListe, o: OutilsRecherche = {}): boolean {
  if (f.projet && l.projet !== f.projet) return false;
  if (f.etape && l.etape !== f.etape) return false;
  if (f.accord && l.accord !== f.accord) return false;
  if (f.langue && l.langue !== f.langue) return false;
  if (f.commune && !l.recherche.communes.includes(f.commune) && l.vend.commune !== f.commune) return false;
  if (f.origine && l.demande?.origine !== f.origine) return false;
  if (f.du || f.au) {
    // Jour de Luxembourg, comme la date affichee.
    const jour = luxembourgIsoDate(l.demande?.le ?? null);
    if (!jour || (f.du && jour < f.du) || (f.au && jour > f.au)) return false;
  }
  if (f.compatibles === "oui" && !l.compatibles.length) return false;
  if (f.compatibles === "non" && l.compatibles.length) return false;
  if (f.bien && !l.compatibles.includes(f.bien)) return false;
  return correspondTexte(l, f.q, o);
}

const ORDRE_ETAPE: Record<EtapeListe, number> = { nouveau: 0, en_cours: 1, visite: 2, offre: 3, cloture: 4 };
const ORDRE_ACCORD: Record<EtatAccord, number> = { oui: 0, a_demander: 1, non: 2 };
const ORDRE_KYC: Record<KycListe, number> = { verifie: 0, en_cours: 1, pas_commence: 2, refuse: 3, sans_objet: 4 };
const nomTri = (l: LigneListe) => sansAccents(`${l.nom ?? ""} ${l.prenom ?? ""}`).toLowerCase().trim() || "~";

function cle(l: LigneListe, c: ColonneTri): string | number {
  switch (c) {
    case "contact": return nomTri(l);
    case "projet": return l.projet ? PROJETS_LISTE.indexOf(l.projet) : 9;
    case "recherche": return sansAccents(l.recherche.communes[0] ?? l.vend.commune ?? "~").toLowerCase();
    case "demande": return l.demande?.le ?? "";
    case "etape": return ORDRE_ETAPE[l.etape];
    case "accord": return ORDRE_ACCORD[l.accord];
    case "kyc": return ORDRE_KYC[l.kyc];
    case "compatibles": return l.compatibles.length;
    case "action": return l.prochaine_action_le ?? (l.prochaine_action ? "9" : "");
  }
}

/** Tri stable sur une colonne, puis par reference. */
export function trier(lignes: readonly LigneListe[], c: ColonneTri, sens: "asc" | "desc"): LigneListe[] {
  const s = sens === "asc" ? 1 : -1;
  return [...lignes].sort((a, b) => {
    const x = cle(a, c);
    const y = cle(b, c);
    const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "fr");
    return r !== 0 ? r * s : a.reference.localeCompare(b.reference);
  });
}

/** Lignes d'une vue et des filtres, triees. */
export function appliquer(lignes: readonly LigneListe[], f: FiltresListe, o: OutilsRecherche = {}): LigneListe[] {
  return trier(lignes.filter((l) => dansVue(f.vue, l) && passeFiltres(l, f, o)), f.tri, f.sens);
}

/** Compteurs des vues (avec les filtres de la barre). */
export function compterVues(lignes: readonly LigneListe[], f: FiltresListe, o: OutilsRecherche = {}): Record<VueListe, number> {
  const passent = lignes.filter((l) => passeFiltres(l, f, o));
  return Object.fromEntries(VUES_LISTE.map((v) => [v, passent.filter((l) => dansVue(v, l)).length])) as Record<VueListe, number>;
}

/** Taille d'une page de la liste (chargement progressif au-dela). */
export const PAGE_LISTE = 100;

// ---------------------------------------------------------------------------
// Recherche remplie par une demande (Apimo) : seulement si elle est vide
// ---------------------------------------------------------------------------

/** Codes de type de la source unique (CRM_SEARCH_TYPES, lib/taxonomy/property-types.ts). */
const TYPE = Object.fromEntries(CRM_SEARCH_TYPES.map((t) => [t, t])) as { readonly [K in CrmSearchType]: K };
const MOTS_TYPE: [RegExp, string][] = [
  [/\b(maison|house|haus|villa|einfamilienhaus)\b/, TYPE.maison],
  [/\b(appartement|apartment|flat|wohnung|studio|duplex|penthouse|loft)\b/, TYPE.appartement],
  [/\b(terrain|land|plot|grundstuck|bauland)\b/, TYPE.terrain],
  [/\b(bureau|bureaux|office|buro)\b/, TYPE.bureau],
  [/\b(commerce|commercial|shop|local commercial|geschaft|laden)\b/, TYPE.commerce],
  [/\b(immeuble|building|immeuble de rapport|mehrfamilienhaus)\b/, TYPE.immeuble],
];

/** Type de bien cherche (liste fermee de la recherche) d'un libelle libre, sinon null. */
export function typeDeLibelle(v: string | null): string | null {
  const t = sansAccents(v ?? "").toLowerCase();
  for (const [re, code] of MOTS_TYPE) if (re.test(t)) return code;
  return null;
}

/**
 * Recherche deduite d'une demande (projet, type de bien, ville) pour un
 * contact dont la recherche est VIDE : jamais appele sur une recherche
 * saisie a la main (projet, types ou communes deja remplis). Projet :
 * achat ou location seulement (une demande d'estimation ne fait pas une
 * recherche). Commune : seulement une commune officielle connue.
 */
export function rechercheDeDemande(
  contact: { projet: string | null; types_bien: readonly string[]; communes: readonly string[] },
  d: { type: string | null; categorie: string | null; produit: string | null; ville: string | null },
  opts: { typeBien?: string | null; commune?: (ville: string) => string | null } = {},
): { projet?: "achat" | "location"; types_bien?: string[]; communes?: string[] } {
  if (contact.projet || contact.types_bien.length || contact.communes.length) return {};
  const out: { projet?: "achat" | "location"; types_bien?: string[]; communes?: string[] } = {};
  const p = projetDeDemande(d.type, d.categorie);
  if (p === "achat" || p === "location") out.projet = p;
  const type = opts.typeBien ?? typeDeLibelle(d.produit) ?? typeDeLibelle(`${d.type ?? ""} ${d.categorie ?? ""}`);
  if (type) out.types_bien = [type];
  const c = d.ville && opts.commune ? opts.commune(d.ville) : null;
  if (c) out.communes = [c];
  return out;
}
