// Audit du 28 dec. 2026, reprise 3 : fiche off-market.
// IA N1 : un second enregistrement sur le meme ecran remettait l'ancien statut
// (bien remis en ligne sans accord), et un refus effacait la saisie.
// Vrai formulaire, vraie action, fausse base, biens inventes.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-r3-offmarket.mts
import { as } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { Ecran } from "./test-helpers/navigateur";
import { texteDe } from "./test-helpers/mini-rendu";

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
db.rpc.security_journal_add = () => null;
const { OffmarketForm } = await import("../components/admin/OffmarketForm");
const { updateOffmarket } = await import("../app/admin/offmarket/actions");
const { PropertyPrice } = await import("../components/property/PropertyPrice");
as("admin");

const BIEN = "00000000-0000-4000-8000-000000000931";
const om = () => db.tables.properties_offmarket[0];
const ouvrir = (l: Ligne = {}) => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.tables.properties_offmarket = [{ id: BIEN, reference: "OM-EXEMPLE-9", title: "Bien exemple", title_en: "Example", title_de: "Beispiel", country: "LU", property_type: "maison", transaction: "sale", energy_class: "C", price_mode: "exact", price_estimate: 900000, price_display: "900000", status: "draft", is_published: false, short_pitch: "Phrase", description: "<p>Texte</p>", highlights: [], prestations: [], ...l }];
  return new Ecran(OffmarketForm, { row: { ...om() }, mode: "edit" });
};
/** Enregistre, puis la page relit la fiche (revalidatePath). */
const enregistrer = async (e: Ecran) => {
  await e.envoyer();
  e.rafraichir({ row: { ...om() }, mode: "edit" });
};
const alerte = (e: Ecran) => e.rendu.tous((n) => n.props.role === "alert").map(texteDe).join(" ");

await test("N1 : publie, passe en brouillon et enregistre, puis second enregistrement : reste en brouillon", async () => {
  const e = ouvrir({ status: "published", is_published: true });
  e.saisir("status", "draft");
  await enregistrer(e);
  assert.deepEqual([om().status, om().is_published], ["draft", false], alerte(e));
  assert.equal(e.lire("status"), "draft", "le menu montre l'ancien statut");
  e.saisir("region", "Centre");
  await enregistrer(e);
  assert.equal(om().region, "Centre");
  assert.deepEqual([om().status, om().is_published], ["draft", false], "remis en ligne sans accord");
});
await test("N1 : l'inverse, brouillon publie puis corrige : reste en ligne", async () => {
  const e = ouvrir();
  e.saisir("status", "published");
  await enregistrer(e);
  await enregistrer(e);
  assert.deepEqual([om().status, om().is_published], ["published", true]);
});
await test("N1 : fiche retiree ailleurs entre-temps : deux enregistrements ici ne la remettent pas en ligne", async () => {
  const e = ouvrir({ status: "published", is_published: true });
  Object.assign(om(), { status: "withdrawn", is_published: false });
  await enregistrer(e);
  assert.equal(e.lire("status"), "withdrawn", "le menu ne montre pas l'etat reel");
  await enregistrer(e);
  assert.deepEqual([om().status, om().is_published], ["withdrawn", false]);
});
await test("N1 : pays, transaction et classe energie gardent le choix fait au second enregistrement", async () => {
  const e = ouvrir();
  e.saisir("country", "BE");
  e.saisir("transaction", "rent");
  e.saisir("classe_energetique", "A");
  await enregistrer(e);
  await enregistrer(e);
  assert.deepEqual([om().country, om().transaction, om().energy_class], ["BE", "rent", "A"]);
});
await test("N1 : enregistrement refuse : rien de ce qui est saisi n'est perdu", async () => {
  const e = ouvrir();
  e.saisir("status", "published");
  e.saisir("city_real", "Ville exemple");
  e.saisir("price_estimate", "");
  await enregistrer(e);
  assert.match(alerte(e), /prix/i);
  assert.equal(om().status, "draft");
  assert.deepEqual([e.lire("status"), e.lire("city_real"), e.lire("price_estimate")], ["published", "Ville exemple", ""]);
});

// BC N1 : price_display et price_label gardaient l'ancien prix exact quand le
// mode de prix changeait ; la page s'en sert en dernier recours.
const affiche = () => {
  const l = om();
  return (PropertyPrice({ priceOnDemand: l.price_on_demand as boolean, priceMode: l.price_mode as string, priceMin: l.price_min as number, priceMax: l.price_max as number, priceEstimate: l.price_estimate as number, priceDisplay: l.price_display as string, locale: "fr" }) as unknown as { props: { children: string } }).props.children;
};
await test("BC N1 : prix exact, puis fourchette incomplete, texte libre, sur demande : l'ancien prix ne se voit plus", async () => {
  for (const [mode, champs] of [["range", { price_min: "800000" }], ["custom", { price_custom_text: "Nous consulter" }], ["on_request", {}]] as [string, Record<string, string>][]) {
    const e = ouvrir({ price_label: "900 000 €" });
    e.saisir("price_mode", mode);
    for (const [k, v] of Object.entries(champs)) e.saisir(k, v);
    await enregistrer(e);
    assert.equal(alerte(e), "", mode);
    assert.equal(om().price_mode, mode);
    assert.equal(om().price_display, null, `${mode} : price_display`);
    assert.doesNotMatch(String(om().price_label), /900/, `${mode} : price_label`);
    assert.equal(affiche(), "Prix sur demande", mode);
    assert.equal(om().price_estimate, 900000, "le prix interne reste dans la fiche");
  }
});
await test("BC N1 : fourchette complete, puis retour au prix exact change : les bons montants", async () => {
  const e = ouvrir();
  e.saisir("price_mode", "range");
  e.saisir("price_min", "800000");
  e.saisir("price_max", "850000");
  await enregistrer(e);
  assert.match(affiche(), /800.000.*850.000/);
  e.saisir("price_mode", "exact");
  e.saisir("price_estimate", "870000");
  await enregistrer(e);
  assert.equal(om().price_display, "870000");
  assert.match(String(om().price_label), /870/);
  assert.match(affiche(), /870.000/);
});
await test("BC N1 : texte libre encore affiche aujourd'hui (price_display egal au texte) : garde ; texte change : retire", async () => {
  const e = ouvrir({ price_mode: "custom", price_custom_text: "950 000 € environ", price_display: "950 000 € environ" });
  const avant = affiche();
  assert.match(avant, /950.000/);
  await enregistrer(e);
  assert.equal(affiche(), avant);
  e.saisir("price_custom_text", "Nous consulter");
  await enregistrer(e);
  assert.equal(affiche(), "Prix sur demande");
});
await test("BC N1 : formulaire sans la partie Prix : rien n'est touche", async () => {
  ouvrir({ price_mode: null, price_display: "640000", price_label: "Ancien texte" });
  const f = new FormData();
  for (const [k, v] of Object.entries({ property_type: "maison", title: "Bien exemple", region: "Nord" })) f.set(k, v);
  assert.equal((await updateOffmarket(BIEN, f)).ok, true);
  assert.deepEqual([om().region, om().price_display, om().price_label], ["Nord", "640000", "Ancien texte"]);
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
