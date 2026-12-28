// Enregistrement reel de la fiche d'un bien (audit du 28 dec. 2026, H29).
// Vraie page admin (ses proprietes), vrai formulaire (mini-rendu.ts), vraie
// action serveur, fausse base : ce qui est compare est ce qui est ECRIT dans
// la table properties, colonne par colonne, et non plus le texte du code.
// A importer apres fake-next.ts (session) ; bien et valeurs inventes.
import { installFakeSupabase } from "./fake-supabase";
import { MiniRendu, rendre, type Noeud } from "./mini-rendu";

type Ligne = Record<string, unknown>;
export const BIEN = "00000000-0000-4000-8000-000000000642";

/** Bien complet : chaque colonne du formulaire a une valeur differente. */
export const LIGNE: Ligne = {
  id: BIEN, slug: "bien-exemple", transaction: "sale", transaction_detail: "vente", archived_at: null, created_at: "2026-12-01T09:00:00.000Z",
  property_type: "maison", mandate_type: "simple", country: "LU", city: "Mamer",
  title_fr: "Maison exemple", title_en: "Example house", title_de: "Beispielhaus",
  description_fr: "<p>Texte exemple.</p>", description_en: "<p>Example text.</p>", description_de: "<p>Beispieltext.</p>",
  short_description_fr: "Court", short_description_en: "Short", short_description_de: "Kurz",
  surface: 161, living_surface: 161, usable_surface: 172, land_surface: 603, terrace_surface: 24, balcony_surface: 7, garden_surface: 305, kitchen_surface: 14, area_total: 188,
  bedrooms: 4, bathrooms: 2, douches: 1, wc: 3, bureaux: 1, locaux_stockage: 2, floor: "1", has_laundry: true, has_dressing: false, has_pool: true, parking: 5,
  energy: "C", thermal: "D", ges: "E", year: 1998, year_built: 1997, price: 985000, price_on_demand: false, price_min: 950000, price_max: 1010000,
  amenities: "Cheminee", current_use: "Habitation", potential_use: "Bureaux", status: "published", is_published: true,
  badge: "Nouveau", badge_size: "L", badge_position: "top-right", status_banner: null, banner_position: null, banner_color: null, listing_data: null, video_url: null,
};

const ECRIT_VIDE = { affectation: "", ambiance: "", highlights: "", history: "", location_custom: "", qualifier: "", seo_description: "", view: "" };
/** Donnees d'annonce d'un bien qui n'en avait pas : tout est vide, et les
 *  textes deja en place ne passent PAS en automatique. */
export const ANNONCE_VIDE = {
  v: 1,
  auto: { title_fr: false, title_en: false, title_de: false, description_fr: false, description_en: false, description_de: false },
  facts: {
    available_from: null, available_now: false, building_levels: null, cellar: false, city_commune: null, city_page: null, construction: null, current_rent: null,
    deposit_months: null, elevator: false, garage_spaces: null, heritage: null, home_automation: false, landscaped_garden: false, location_formula: null,
    monthly_charges: null, orientation: null, outbuildings: null, parking_indoor: null, parking_outdoor: null, private_elevator: false, renovation_year: null,
    rent_charges: null, servicing: null, shopfront: false, shopfront_length: null, top_floor: false, yield_percent: null, zone_pag: null,
  },
  levels: [],
  written: { fr: ECRIT_VIDE, en: ECRIT_VIDE, de: ECRIT_VIDE },
};

const db = installFakeSupabase({});
/** Lignes ecrites dans properties (corps des PATCH), dans l'ordre. */
export const ecrits: Ligne[] = [];
const servir = globalThis.fetch;
globalThis.fetch = (async (entree: RequestInfo | URL, init?: RequestInit) => {
  const u = new URL(typeof entree === "string" ? entree : entree instanceof URL ? entree.href : entree.url);
  if ((init?.method ?? "GET") === "PATCH" && u.pathname === "/rest/v1/properties") ecrits.push(JSON.parse(String(init!.body)) as Ligne);
  return servir(entree, init);
}) as typeof fetch;
/** Le formulaire regarde la largeur de l'ecran : grand ecran. Pose APRES les
 *  imports, pour que Next et React se chargent comme sur le serveur. */
function poserFenetre(): void {
  // Une session par rendu : l'avertissement de Supabase sur les sessions multiples ne dit rien ici.
  if (!(globalThis as { window?: unknown }).window) {
    const avertir = console.warn;
    console.warn = (...a: unknown[]) => { if (!String(a[0]).startsWith("GoTrueClient@")) avertir(...a); };
  }
  const g = globalThis as unknown as { window?: unknown; document?: unknown };
  g.document ??= { addEventListener() {}, removeEventListener() {}, querySelector: () => null, querySelectorAll: () => [], body: {}, documentElement: { style: {}, dataset: {}, removeAttribute() {}, setAttribute() {}, classList: { contains: () => false } } };
  g.window ??= { matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {}, confirm: () => true };
}

type Element = { type?: { name?: string }; props?: Ligne & { children?: unknown } };
function trouver(x: unknown, nom: string): Ligne | null {
  if (Array.isArray(x)) {
    for (const e of x) {
      const r = trouver(e, nom);
      if (r) return r;
    }
    return null;
  }
  if (!x || typeof x !== "object") return null;
  const e = x as Element;
  if (typeof e.type === "function" && (e.type as { name?: string }).name === nom) return e.props ?? {};
  return e.props ? trouver(Object.values(e.props), nom) : null;
}

export type Fiche = { ecran: MiniRendu; enregistrer: () => Promise<Ligne>; choisir: (libelle: string, valeur: string) => void; ligne: () => Ligne };

/** Ouvre la fiche admin d'un bien et rend de quoi la remplir et l'enregistrer. */
export async function ouvrirFiche(valeurs: Ligne = {}): Promise<Fiche> {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.tables.properties = [structuredClone({ ...LIGNE, ...valeurs })];
  const page = (await import("../../app/admin/properties/[id]/page")).default as unknown as (p: unknown) => Promise<unknown>;
  const props = trouver(await page({ params: Promise.resolve({ id: BIEN }), searchParams: Promise.resolve({}) }), "PropertyEditForm");
  if (!props) throw new Error("la page du bien ne montre pas PropertyEditForm");
  const { PropertyEditForm } = await import("../../components/admin/PropertyEditForm");
  poserFenetre();
  const ecran = rendre(PropertyEditForm, props);
  const texte = (n: Noeud | string): string => (typeof n === "string" ? n : n.enfants.map(texte).join(" "));
  return {
    ecran,
    ligne: () => db.tables.properties[0],
    /** Champ reconnu par son libelle affiche. */
    choisir(libelle, valeur) {
      const bloc = ecran.un((n) => n.type === "label" && texte(n).trim().startsWith(libelle), `libelle ${libelle}`);
      const champs: Noeud[] = [];
      const voir = (n: Noeud) => { if (["input", "select", "textarea"].includes(n.type)) champs.push(n); for (const e of n.enfants) if (typeof e !== "string") voir(e); };
      voir(bloc);
      if (champs.length) return ecran.taper(champs.find((n) => n.props.type === "date") ?? champs[0], valeur);
      // Statut et mandat : des boutons, choisis par le texte affiche.
      const boutons = ecran.tous((n) => n.props.role === "radio" && texte(n).trim() === valeur);
      const dedans = boutons.filter((n) => { for (let p = n.parent; p; p = p.parent) if (p === bloc) return true; return false; });
      if (dedans.length !== 1) throw new Error(`${libelle} : ${dedans.length} bouton(s) « ${valeur} »`);
      ecran.agir(dedans[0], "onClick");
    },
    async enregistrer() {
      ecrits.length = 0;
      ecran.agir(ecran.un((n) => n.type === "form", "formulaire"), "onSubmit");
      await ecran.attendre(60);
      if (ecran.erreurs.length) throw ecran.erreurs[0];
      if (ecrits.length !== 1) {
        const affiche = ecran.tous((n) => typeof n.props.className === "string" && /red|warn|error/.test(n.props.className)).map(texte).join(" | ");
        throw new Error(`${ecrits.length} ecriture(s) du bien ; ecran : ${affiche}`);
      }
      return ecrits[0];
    },
  };
}
