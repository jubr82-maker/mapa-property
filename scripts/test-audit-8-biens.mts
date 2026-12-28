// Audit du 28 dec. 2026, lot 8, fiche et liste des biens : IA65 et IA83 (prix
// refuse s'il n'est pas un multiple de 1000), IA66 (saisie effacee pendant
// l'enregistrement), IA67 (valeurs videes qui reviennent), IA68 a IA75.
// Pages, composants et actions executes pour de vrai, fausse base, biens inventes.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-biens.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase, FAKE_SUPABASE_URL } from "./test-helpers/fake-supabase";
import { installerPanneLecture } from "./test-helpers/panne-lecture";
import { installerListeStockage } from "./test-helpers/liste-stockage";
import { rendre, texteDe, type MiniRendu } from "./test-helpers/mini-rendu";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};
type Ligne = Record<string, unknown>;
const db = installFakeSupabase({});
installerListeStockage(db);
const panne = installerPanneLecture();
const P = await import("../app/admin/properties/actions");
const Page = (await import("../app/admin/properties/[id]/page")).default;
const { PropertyEditForm } = await import("../components/admin/PropertyEditForm");
const { PropertyCreateForm } = await import("../components/admin/PropertyCreateForm");
const { EditMandatForm } = await import("../components/admin/EditMandatForm");
const { PropertiesTable } = await import("../components/admin/PropertiesTable");
const { PhotoAltEditor } = await import("../components/admin/PhotoAltEditor");
const { PropertyPhotosSection } = await import("../components/admin/PropertyPhotosSection");
// Fausse fenetre, posee apres le chargement : next/image la prendrait pour un vrai navigateur.
Object.assign(globalThis, { window: { addEventListener() {}, removeEventListener() {}, dispatchEvent: () => true, confirm: () => true, matchMedia: () => ({ matches: false }) } });
as("admin");

const BIEN = "00000000-0000-4000-8000-000000000865";
const PHOTO = (n: string) => `${FAKE_SUPABASE_URL}/storage/v1/object/public/property-images/${BIEN}/${n}`;
const semer = (l: Ligne = {}) => {
  panne.tables.clear();
  panne.apresLecture = undefined;
  db.storagePanne = false;
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  for (const k of Object.keys(db.storage)) delete db.storage[k];
  db.tables.properties = [{ id: BIEN, slug: "bien-exemple", title_fr: "Maison exemple", transaction: "sale", property_type: "maison", country: "LU", city: "Mamer", price: 749500, status: "draft", is_published: false, archived_at: null, mandate_type: null, status_banner: null, banner_position: null, banner_color: null, listing_data: null, ...l }];
};
const bien = () => db.tables.properties[0];

/** Element d'un composant dans le rendu d'une page serveur (sans suivre les autres composants). */
const chercher = (v: unknown, type: unknown, vus = new Set<unknown>()): { props: Record<string, unknown> } | null => {
  if (!v || typeof v !== "object" || vus.has(v)) return null;
  vus.add(v);
  if ((v as { type?: unknown }).type === type) return v as { props: Record<string, unknown> };
  for (const x of Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})) {
    const r = chercher(x, type, vus);
    if (r) return r;
  }
  return null;
};
const textes = (v: unknown, vus = new Set<unknown>()): string => {
  if (typeof v === "string") return v;
  if (!v || typeof v !== "object" || vus.has(v)) return "";
  vus.add(v);
  return (Array.isArray(v) ? v : Object.values((v as { props?: object }).props ?? {})).map((x) => textes(x, vus)).join(" ");
};
const page = (params: Record<string, string> = {}) => Page({ params: Promise.resolve({ id: BIEN }), searchParams: Promise.resolve(params) } as never);
const fiche = async (l: Ligne = {}): Promise<MiniRendu> => {
  semer(l);
  const e = chercher(await page(), PropertyEditForm);
  assert.ok(e, "formulaire absent de la page");
  return rendre(PropertyEditForm, e.props);
};
const enregistrer = async (r: MiniRendu) => {
  r.agir(r.un((n) => n.type === "form"), "onSubmit");
  await r.attendre();
  assert.equal(r.tous((n) => n.props.role === "alert").length, 0, texteDe(r.racine).slice(-300));
};
const prix = (r: MiniRendu) => r.un((n) => n.type === "input" && n.props.type === "number" && "step" in n.props && String(n.props.value) === "749500", "champ prix");

await test("IA65 : fiche et creation d'un bien, le prix accepte tous les montants", async () => {
  assert.equal(prix(await fiche()).props.step, "any");
  const c = rendre(PropertyCreateForm, { luPlaces: [], foreignSuggestions: {}, cityPages: [] });
  assert.equal(c.champ("price").props.step, "any");
});
await test("IA83 : mandat, le prix ou le loyer accepte tous les montants", () => {
  const initial = { type_transaction: "location", type_mandat: null, bien_adresse: null, bien_type: null, prix_mise_en_vente: 1850, commission: null, date_debut: null, date_fin: null, signed_at: null, status: "actif", notes: null };
  const r = rendre(EditMandatForm, { id: BIEN, initial });
  assert.equal(r.un((n) => n.props.type === "number").props.step, "any");
});
await test("IA66 : pendant l'enregistrement de la fiche, les champs sont fermes : rien de tape n'est efface", async () => {
  const r = await fiche();
  r.agir(r.un((n) => n.type === "form"), "onSubmit");
  let n: { props: Record<string, unknown>; parent: unknown } | null = prix(r);
  let ferme = false;
  for (; n; n = n.parent as typeof n) if (n.props.inert === true) ferme = true;
  assert.ok(ferme, "champs ouverts pendant l'attente");
  await r.attendre();
  for (n = prix(r); n; n = n.parent as typeof n) assert.notEqual(n.props.inert, true, "champs restes fermes");
});
await test("IA67 : une surface, un stationnement, des atouts ou des charges vides restent vides", async () => {
  const vide = { fr: {}, en: {}, de: {} };
  const r = await fiche({ living_surface: 120, surface: 120, parking: 2, amenities: "Jardin", listing_data: { facts: { parking_indoor: 2, rent_charges: 150 }, written: { ...vide, fr: { highlights: "Jardin" } }, levels: [], auto: {} }, transaction: "rent" });
  r.agir(r.un((n) => "data-main-surface" in n.props), "onChange", { target: { value: "" } });
  const indoor = r.un((n) => "data-parking-block" in n.props);
  r.taper(r.tous((n) => n.type === "input" && n.parent?.parent === indoor)[0], "");
  r.taper(r.un((n) => n.type === "textarea" && n.props.value === "Jardin"), "");
  r.taper(r.un((n) => "data-charges-single" in n.props), "");
  assert.equal(r.un((n) => "data-charges-single" in n.props).props.value, "", "charges revenues a l'ecran");
  await enregistrer(r);
  assert.deepEqual([bien().living_surface, bien().surface, bien().parking, bien().amenities], [null, null, null, null]);
});
await test("IA67 : un champ jamais rempli ne vide pas l'ancienne colonne", async () => {
  const r = await fiche({ living_surface: null, surface: 90, parking: 3, amenities: "Cave" });
  await enregistrer(r);
  assert.deepEqual([bien().surface, bien().parking, bien().amenities], [90, 3, "Cave"]);
});
await test("IA68 : apres la creation, la page dit que le bien est cree", async () => {
  semer();
  assert.match(textes(await page({ created: "1" })), /créé/);
  assert.doesNotMatch(textes(await page()), /Bien créé/);
});

const libelles = new Proxy({}, { get: (_o, k) => String(k) });
const liste = (l: Ligne = {}, mode = "active") => rendre(PropertiesTable, { rows: [{ id: BIEN, slug: "bien-exemple", title: "Maison exemple", city: null, country: null, transaction: "sale", transaction_label: "Vente", price: 1, surface: 1, bedrooms: 1, energy: null, cover: null, is_published: false, is_featured: false, ...l }], mode, archiveEnabled: true, labels: libelles });
await test("IA70 : « Voir » seulement pour un bien en ligne", () => {
  const liens = (r: MiniRendu) => r.tous((n) => n.type === "a" && n.props.href === "/fr/biens/bien-exemple").length;
  assert.equal(liens(liste()), 0);
  assert.equal(liens(liste({ is_published: true })), 2);
});
await test("IA69 : session expiree ou reseau coupe pendant l'archivage : message a l'ecran, pas la page d'erreur ; reussite en vert", async () => {
  semer();
  // Session expiree : l'action leve une exception, comme une coupure du reseau.
  as("anonymous");
  let r = liste();
  try {
    r.agir(r.bouton("archive"), "onClick");
    await r.attendre();
  } finally {
    as("admin");
  }
  assert.equal(r.erreurs.length, 0, String(r.erreurs[0]));
  assert.ok(r.tous((n) => n.props.role === "alert").length > 0, "aucun message");
  semer({ archived_at: "2026-12-20T00:00:00.000Z" });
  r = liste({}, "archived");
  r.agir(r.bouton("purgeMedia"), "onClick");
  await r.attendre();
  const m = r.un((n) => /purgeDone/.test(texteDe(n)) && ["p"].includes(n.type), "message");
  assert.equal(m.props.role, "status");
  assert.doesNotMatch(String(m.props.className), /red/);
});
await test("IA69 : le message technique du navigateur n'est jamais montre", () => {
  for (const f of ["PropertyEditForm", "PropertyCreateForm", "PhotoAltEditor"]) assert.doesNotMatch(readFileSync(join(import.meta.dirname, `../components/admin/${f}.tsx`), "utf8"), /\be(rr)?\.message/, f);
});
await test("IA71 : base en panne, la fiche le dit ; elle n'est pas « introuvable »", async () => {
  semer();
  panne.tables.add("properties");
  assert.equal(chercher(await page(), PropertyEditForm), null);
});
await test("IA71 : photos illisibles : la partie des photos est fermee, jamais « aucune photo »", async () => {
  semer();
  panne.tables.add("property_images");
  const p = await page();
  assert.ok(chercher(p, PropertyEditForm));
  assert.equal(chercher(p, PropertyPhotosSection), null);
  assert.equal(chercher(p, PhotoAltEditor), null);
});
await test("IA72 : photos ajoutees ou retirees sur la meme page : la liste des textes suit, sans perdre une saisie", async () => {
  const ecoute: ((e: unknown) => void)[] = [];
  const f = globalThis.window as unknown as Record<string, unknown>;
  const avant = { ...f };
  f.addEventListener = (n: string, g: (e: unknown) => void) => { if (n === "mapa-photos-bien") ecoute.push(g); };
  try {
    const alt = (n: string) => ({ url: PHOTO(n), room_id: null, alt_fr: "", alt_en: "", alt_de: "" });
    const ctx = { fr: { seo: {}, typeLabel: "" }, en: { seo: {}, typeLabel: "" }, de: { seo: {}, typeLabel: "" } };
    const seo = new Proxy({}, { get: () => "" });
    for (const l of Object.values(ctx)) l.seo = seo;
    const r = rendre(PhotoAltEditor, { propertyId: BIEN, available: true, photos: [alt("a.webp"), alt("b.webp")], rooms: [], ctx, city: "Mamer", title: "x" });
    r.taper(r.tous((n) => n.type === "input")[0], "Salon");
    ecoute.forEach((g) => g({ detail: { propertyId: BIEN, photos: [PHOTO("c.webp"), PHOTO("a.enh.webp")] } }));
    r.stabiliser();
    assert.deepEqual(r.tous((n) => n.type === "img").map((n) => n.props.src), [PHOTO("c.webp"), PHOTO("a.enh.webp")]);
    assert.deepEqual(r.tous((n) => n.type === "input").map((n) => n.props.value), ["", "", "", "Salon", "", ""]);
  } finally {
    Object.assign(f, avant);
  }
});
await test("IA74 : « Supprimer les fichiers » retire aussi l'autre version et les lignes ; les photos hebergees ailleurs restent", async () => {
  semer({ archived_at: "2026-12-20T00:00:00.000Z" });
  const ailleurs = "https://media.apimo.pro/exemple.jpg";
  db.tables.property_images = [PHOTO("a.enh.webp"), ailleurs].map((url, sort) => ({ property_id: BIEN, url, sort }));
  for (const f of ["a.webp", "a.enh.webp"]) db.storage[`property-images/${BIEN}/${f}`] = Buffer.from("x");
  const r = await P.purgePropertyMedia(BIEN);
  assert.equal(r.ok, true);
  assert.deepEqual(Object.keys(db.storage), []);
  assert.deepEqual(db.tables.property_images.map((x) => x.url), [ailleurs]);
});
await test("IA74 : liste des fichiers illisible : ni suppression du bien, ni « 0 fichier »", async () => {
  semer({ archived_at: "2026-12-20T00:00:00.000Z" });
  db.tables.property_images = [{ property_id: BIEN, url: PHOTO("a.webp"), sort: 0 }];
  panne.tables.add("property_images");
  assert.equal((await P.purgePropertyMedia(BIEN)).ok, false);
  assert.equal((await P.deleteProperty(BIEN, "bien-exemple")).ok, false);
  assert.equal(db.tables.properties.length, 1);
});
await test("IA75 : liens vendeur impossibles a couper : le changement de mandat le dit", async () => {
  semer({ mandate_type: "exclusive" });
  db.tables.vendeur_acces = [{ id: "a1", property_id: BIEN, mandat: "exclusive", revoque_le: null, expire_le: "2099-01-01T00:00:00.000Z" }];
  const base = globalThis.fetch;
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => (i?.method === "PATCH" && String(u).includes("/vendeur_acces") ? new Response(JSON.stringify({ code: "57014", message: "x" }), { status: 400 }) : base(u, i))) as typeof fetch;
  try {
    const r = (await P.updateProperty(BIEN, { mandate_type: "simple", confirm_mandate_change: true })) as { ok: boolean; avertissement?: string };
    assert.equal(r.ok, true);
    assert.ok((r.avertissement ?? "").length > 20);
  } finally {
    globalThis.fetch = base;
  }
});
await test("IA75 : prix change alors que l'ancien prix etait illisible : la ligne du journal existe quand meme", async () => {
  semer();
  let lectures = 0;
  panne.apresLecture = (t) => {
    // L'ecriture reste possible : seule la lecture de l'ancien prix echoue.
    if (t === "properties" && ++lectures === 1) panne.tables.add("properties");
  };
  const r = await P.updateProperty(BIEN, { price: 700000 });
  panne.tables.clear();
  assert.equal(r.ok, true);
  assert.equal((db.tables.bo_audit_log ?? []).filter((x) => x.action === "property_price_changed").length, 1);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
