// Lancement (10 dec. 2026) : ecrans hors ligne des listes admin a tableaux
// de chiffres (biens, demandes, estimations, mandats) et des cartes
// d'annonces publiques en allemand (titres longs a trait d'union, point 2f).
// Donnees de demonstration FICTIVES uniquement (13 dec. 2026) : « Client
// Exemple N », « +352 000 000 0NN », « exemple101@domaine-test.lu »,
// « 1, rue de l'Exemple, L-0000 Ville-Test ». Rien n'est lu dans la base.
// Rendu par construire.tsx.
import { readFileSync } from "node:fs";
import path from "node:path";
import { createTranslator } from "next-intl";
import type { Ecran } from "./construire";
import { PropertiesTable, type PropertiesTableLabels } from "@/components/admin/PropertiesTable";
import { LeadsTable } from "@/components/admin/LeadsTable";
import { EstimationsTableau, type EstimationRow } from "@/app/admin/estimations/EstimationsTableau";
import { MandatsListe, type MandatRow } from "@/app/admin/mandats/MandatsListe";
import { PropertyCard } from "@/components/property/PropertyCard";
import type { PropertyWithCover } from "@/lib/data";

const fr = JSON.parse(readFileSync(path.join(process.cwd(), "messages/fr.json"), "utf8")) as Record<string, Record<string, unknown>>;
type T = { (cle: string, valeurs?: Record<string, string | number>): string; has: (cle: string) => boolean; raw: (cle: string) => unknown };
const traducteur = (ns: string) => createTranslator({ locale: "fr", messages: { n: fr[ns] } as never, namespace: "n" as never }) as unknown as T;

const tProp = traducteur("admin_properties");
const libelles: PropertiesTableLabels = {
  archive: tProp("archive"),
  restore: tProp("restore"),
  delete: tProp("delete"),
  purgeMedia: tProp("purge_media"),
  archivedCol: tProp("archived_col"),
  archiveConfirm: tProp("archive_confirm"),
  deleteTitle: tProp("delete_title"),
  deleteBodyTemplate: tProp.raw("delete_body") as string,
  deleteInputLabel: tProp("delete_input_label"),
  deleteMismatch: tProp("delete_mismatch"),
  cancel: tProp("cancel"),
  deletedMediaTitle: tProp("deleted_media_title"),
  deletedNoMedia: tProp("deleted_no_media"),
  purgeConfirm: tProp("purge_confirm"),
  purgeDoneTemplate: tProp.raw("purge_done") as string,
  errorTemplate: tProp.raw("error") as string,
  emptyList: tProp("empty_list"),
};

const bien = (i: number, o: Partial<Parameters<typeof PropertiesTable>[0]["rows"][number]>) => ({
  id: `00000000-0000-4000-8000-00000000000${i}`,
  slug: `bien-demo-${i}`,
  title: null,
  city: "Dudelange",
  country: "Luxembourg",
  transaction: "sale",
  transaction_label: "Vente",
  price: null,
  surface: null,
  bedrooms: null,
  energy: null,
  cover: null,
  is_published: true,
  is_featured: false,
  ...o,
});

const biens = [
  bien(1, { title: "Maison de démonstration, 12 rue de l'Exemple", city: "Esch-sur-Alzette", price: 1_249_000, surface: 186.5, bedrooms: 4, energy: "B", is_featured: true }),
  bien(2, { title: "Appartement duplex avec terrasse sur le toit", city: "Luxembourg", price: 2_385_000, surface: 142, bedrooms: 3, energy: "A" }),
  bien(3, { title: "Studio meublé", city: "Bettembourg", transaction: "rent", transaction_label: "Location", price: 1_450, surface: 34, bedrooms: 0, energy: "C", is_published: false }),
  bien(4, { title: "Terrain à bâtir en lotissement", city: "Mondercange", price: 395_000, surface: 612, energy: null, gaps_label: "Photos, description en allemand" }),
  bien(5, { title: "Local professionnel au rez-de-chaussée", city: "Rumelange", transaction: "rent", transaction_label: "Location", price: 12_800, surface: 420.75, bedrooms: null, energy: "D" }),
];

const lead = (i: number, o: Record<string, unknown>) => ({
  id: `10000000-0000-4000-8000-00000000000${i}`,
  created_at: "2026-12-09T10:00:00Z",
  created_label: "09/12/2026 11:00",
  updated_label: null,
  first_name: "Client",
  last_name: `Exemple ${30 + i}`,
  email: `exemple${30 + i}@domaine-test.lu`,
  phone: `+352 000 000 0${30 + i}`,
  type: "contact",
  source: "site",
  country: "Luxembourg",
  city: "Dudelange",
  message: "Message de démonstration, 12 rue de l'Exemple.",
  status: "new",
  property_ref: null,
  subject: null,
  workflow_status: "new",
  ...o,
});

const demandes = [
  lead(1, { type: "estimate", message: "Je souhaite faire estimer ma maison de 186 m² avec jardin de 4 ares.", workflow_status: "in_progress", updated_label: "Modifié le 10/12/2026 08:40" }),
  lead(2, { type: "buy", first_name: "Client", last_name: "Exemple 29", city: "Esch-sur-Alzette", property_ref: "B-2026-0031", message: "Visite possible samedi ? Budget 1 250 000 €." }),
  lead(3, { type: "mandate_exclusive", city: "Kayl", email: "exemple21@domaine-test.lu", message: null }),
  lead(4, { type: "offmarket_request", country: "Deutschland", city: "Saarbrücken", message: "Suche Off-Market-Wertsteigerung, Budget 3 500 000 €." }),
];

const estimation = (i: number, inputs: Record<string, unknown>, mid: number, o: Partial<EstimationRow> = {}): EstimationRow => ({
  id: `20000000-0000-4000-8000-00000000000${i}`,
  inputs,
  client_output: { price_low: Math.round(mid * 0.93), price_mid: mid, price_high: Math.round(mid * 1.07), confidence: "MEDIUM" },
  contact_email: `exemple${40 + i}@domaine-test.lu`,
  contact_phone: `+352 000 000 0${40 + i}`,
  engine: "evs_5_methods",
  status: "new",
  created_at: "2026-12-08T09:00:00Z",
  updated_at: null,
  ...o,
});

const estimations: EstimationRow[] = [
  estimation(1, { type: "maison", commune: "Dudelange", livingSurface: 186.5, state: "good", energy: "B" }, 1_185_000, { status: "in_progress" }),
  estimation(2, { type: "appartement", commune: "Esch-sur-Alzette", livingSurface: 92, state: "renovated", energy: "C" }, 689_000),
  estimation(3, { type: "duplex", commune: "Luxembourg", livingSurface: 142, state: "excellent", energy: "A" }, 2_315_000, { status: "avis_sent", client_output: { price_low: 2_150_000, price_mid: 2_315_000, price_high: 2_480_000, confidence: "HIGH" } }),
  estimation(4, { type: "terrain", commune: "Mondercange", livingSurface: null, state: null, energy: null }, 395_000, { engine: "manual_admin", status: "closed" }),
];

const mandat = (i: number, o: Partial<MandatRow>): MandatRow => ({
  id: `30000000-0000-4000-8000-00000000000${i}`,
  created_at: "2026-12-07T14:00:00Z",
  client_name: `Client Exemple ${50 + i}`,
  client_email: `exemple${50 + i}@domaine-test.lu`,
  client_phone: `+352 000 000 0${50 + i}`,
  client_country: "Luxembourg",
  client_city: "Dudelange",
  property_type: "maison",
  type_transaction: "vente",
  type_mandat: "exclusif",
  bien_adresse: "1, rue de l'Exemple, L-0000 Ville-Test",
  prix_mise_en_vente: 1_249_000,
  budget_min: null,
  budget_max: null,
  zones: null,
  status: "nouveau",
  notes: null,
  workflow_status: "new",
  next_follow_up: null,
  ...o,
});

const mandatsVente = [
  mandat(1, { notes: "Rappeler après la visite du 12/12." }),
  mandat(2, { type_mandat: "semi-exclusif", property_type: "appartement", prix_mise_en_vente: 689_000, client_city: "Esch-sur-Alzette", workflow_status: "in_progress" }),
  mandat(3, { type_mandat: "simple", property_type: "terrain", prix_mise_en_vente: 395_000, client_city: "Mondercange" }),
];
const mandatsRecherche = [
  mandat(4, { type_transaction: "recherche", type_mandat: null, bien_adresse: null, prix_mise_en_vente: null, budget_min: 850_000, budget_max: 1_350_000, zones: ["Dudelange", "Kayl", "Rumelange", "Esch-sur-Alzette"] }),
];

const tEst = traducteur("admin_estimations");
const tDate = traducteur("admin_datetime");
const tMand = traducteur("admin_mandats");
const tWork = traducteur("admin_workflow");
const dateFixe = () => <span className="font-mono text-xs">07/12/2026</span>;

const annonce = (i: number, titre: string, o: Partial<PropertyWithCover> = {}): PropertyWithCover =>
  ({
    id: `40000000-0000-4000-8000-00000000000${i}`,
    slug: `annonce-demo-${i}`,
    transaction: "sale",
    country: "Luxembourg",
    city: "Esch-sur-Alzette",
    title_fr: titre,
    title_en: titre,
    title_de: titre,
    description_fr: null,
    description_en: null,
    description_de: null,
    price: 1_249_000,
    surface: 186.5,
    living_surface: 186.5,
    land_surface: null,
    terrace_surface: null,
    bedrooms: 4,
    bathrooms: 2,
    badge: null,
    badge_size: null,
    badge_position: null,
    parking: 2,
    year: 2019,
    energy: "B",
    is_featured: false,
    featured_order: null,
    is_published: true,
    cover_url: null,
    ...o,
  }) as PropertyWithCover;

const annoncesDe = [
  annonce(1, "2-Zimmer-Duplex-Wohnung mit Dachterrasse"),
  annonce(2, "Off-Market-Wertsteigerung: Mehrfamilienhaus-Investitionsobjekt", { city: "Luxemburg-Stadt", price: 3_450_000 }),
  annonce(3, "Einfamilienhaus-Neubauprojekt im Energieeffizienz-Standard", { city: "Bettemburg", badge: "Nouveau" }),
  annonce(4, "Penthouse-Maisonette-Wohnung", { city: "Düdelingen", transaction: "rent", price: 4_850 }),
];

function GrilleCartes({ compact = false }: { compact?: boolean }) {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
      {annoncesDe.map((p) => (
        <PropertyCard key={p.id} property={p} locale="de" compact={compact} />
      ))}
    </div>
  );
}

export const ecrans: Ecran[] = [
  { nom: "liste-biens", chemin: "/admin/properties", rendu: () => <PropertiesTable rows={biens} labels={libelles} archiveEnabled /> },
  { nom: "liste-demandes", chemin: "/admin/leads", rendu: () => <LeadsTable leads={demandes as never} createdColumnLabel={tDate("created_col")} /> },
  { nom: "liste-estimations", chemin: "/admin/estimations", rendu: () => <EstimationsTableau rows={estimations} t={tEst} tDate={tDate} unknown="?" dateCell={dateFixe} /> },
  {
    nom: "liste-mandats",
    chemin: "/admin/mandats",
    rendu: () => (
      <div className="space-y-6">
        <MandatsListe rows={mandatsVente} section="vente" sectionLabel={tMand("section_vente")} t={tMand} tw={tWork} dateCell={dateFixe} />
        <MandatsListe rows={mandatsRecherche} section="recherche" sectionLabel={tMand("section_recherche")} t={tMand} tw={tWork} dateCell={dateFixe} />
      </div>
    ),
  },
  { nom: "cartes-annonces-de", public: true, langue: "de", chemin: "/de/kaufen", rendu: () => <GrilleCartes /> },
  { nom: "cartes-annonces-de-compactes", public: true, langue: "de", chemin: "/de/kaufen", rendu: () => <GrilleCartes compact /> },
];
