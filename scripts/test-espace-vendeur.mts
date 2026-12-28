// Espace vendeur (25 dec. 2026) : lien personnel, isolement entre vendeurs,
// revocation, avis relus, confirmation par e-mail, page jamais indexee ni
// mesuree. Fausse base, aucun reseau.
// Lancement : node --import tsx scripts/test-espace-vendeur.mts
import { as, session } from "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

const lire = (p: string) => readFileSync(join(import.meta.dirname, "..", p), "utf8");
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY"]) delete process.env[k];
const db = installFakeSupabase();
const E = await import("@/lib/vendeur/espace");
const G = await import("@/lib/vendeur/gestion");
const A = await import("@/app/admin/properties/[id]/espace-vendeur/actions");
const { empreinteJeton, JETON } = await import("@/lib/email/jetons");
const { resetRateLimitMemory } = await import("@/lib/rate-limit");
const { supabaseService } = await import("@/lib/supabase-service");
const route = await import("@/app/api/espace-vendeur/demande/route");
const confirmer = await import("@/app/api/espace-vendeur/confirmer/route");

const NOW = new Date("2026-12-25T10:00:00.000Z");
const B1 = "00000000-0000-4000-8000-000000000101";
const B2 = "00000000-0000-4000-8000-000000000102";
const C1 = "00000000-0000-4000-8000-000000000201";
const C2 = "00000000-0000-4000-8000-000000000202";
const V1 = "00000000-0000-4000-8000-000000000301";
const V2 = "00000000-0000-4000-8000-000000000302";
const C9 = "00000000-0000-4000-8000-000000000209";
// 26 dec. 2026 : le lien est rattache a une affaire en cours du bien, dont le vendeur est partie.
const AF1 = "00000000-0000-4000-8000-000000000601";
const AF2 = "00000000-0000-4000-8000-000000000602";
const refDe = (id: string) => (id === C1 ? "C-2026-0001" : id === C2 ? "C-2026-0002" : "C-2026-0009");
const fiche = (id: string) => ({ id, reference: refDe(id), prenom: "Client", nom: "Exemple 1", email: id === C9 ? null : "exemple1@domaine-test.lu", langue: "fr", roles: ["vendeur"], fusionne_dans: null });
const parId = (async (_s: unknown, id: string) => fiche(id)) as never;
const destinataire = async () => ({ email: "exemple1@domaine-test.lu", langue: "fr" as const });

let j1 = "";
let j2 = "";
async function poser() {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.missing.clear();
  resetRateLimitMemory();
  let n = 0;
  db.tables.properties = [
    { id: B1, slug: "bien-un", title_fr: "Maison exemple un", city: "Mamer", is_published: true, mandate_type: "exclusive" },
    { id: B2, slug: "bien-deux", title_fr: "Maison exemple deux", city: "Steinfort", is_published: true, mandate_type: "simple" },
  ];
  db.tables.property_views = [B1, B1, B2, B2, B2].map((property_id, i) => ({ property_id, viewed_at: i === 0 ? "2026-06-01T00:00:00.000Z" : "2026-12-20T00:00:00.000Z" }));
  db.tables.leads = [{ id: String(++n), property_ref: "bien-un", email: "exemple9@domaine-test.lu", first_name: "Client" }, { id: String(++n), property_ref: "bien-deux" }, { id: String(++n), property_ref: "bien-deux" }];
  db.tables.vendeur_visites = [
    { id: V1, property_id: B1, visite_le: "2026-12-10T10:00:00.000Z", statut: "faite", avis: "SECRET UN NON RELU", avis_montre_le: null },
    { id: V2, property_id: B2, visite_le: "2026-12-11T10:00:00.000Z", statut: "faite", avis: "SECRET DEUX MONTRE", avis_montre_le: "2026-12-12T00:00:00.000Z" },
  ];
  db.tables.vendeur_vues_immotop = [{ property_id: B1, vues: 120, releve_le: "2026-12-14" }, { property_id: B1, vues: 180, releve_le: "2026-12-21" }, { property_id: B2, vues: 999, releve_le: "2026-12-21" }];
  db.tables.vendeur_etapes = [{ property_id: B2, texte: "SECRET ETAPE DEUX", prevue_le: null }];
  db.tables.vendeur_acces = [];
  db.tables.crm_affaires = [
    { id: AF1, reference: "A-2026-0001", property_id: B1, type_affaire: "vente", statut: "en_cours" },
    { id: AF2, reference: "A-2026-0002", property_id: B2, type_affaire: "vente", statut: "en_cours" },
  ];
  db.tables.crm_parties = [{ affaire_id: AF1, contact_id: C1, role: "vendeur" }, { affaire_id: AF1, contact_id: C9, role: "vendeur" }, { affaire_id: AF2, contact_id: C2, role: "vendeur" }];
  const a = await G.creerAcces(supabaseService(), { bienId: B1, affaireId: AF1, contactId: C1, qui: "admin" }, NOW, { contact: parId });
  const b = await G.creerAcces(supabaseService(), { bienId: B2, affaireId: AF2, contactId: C2, qui: "admin" }, NOW, { contact: parId });
  assert.ok(a.ok && b.ok);
  j1 = a.jeton; j2 = b.jeton;
  db.tables.vendeur_acces.forEach((x, i) => { x.id = `00000000-0000-4000-8000-00000000040${i + 1}`; });
}
const ouvrir = (j: unknown, ip = "203.0.113.1", quand = NOW) => E.ouvrirEspace(supabaseService(), j, ip, "fr", quand);

await test("jeton long et aleatoire, seule l'empreinte est en base, duree limitee, vendeur sous mandat seulement", async () => {
  await poser();
  assert.match(j1, JETON); assert.notEqual(j1, j2);
  assert.doesNotMatch(JSON.stringify(db.tables), new RegExp(`${j1}|${j2}`));
  assert.equal(db.tables.vendeur_acces[0].empreinte, empreinteJeton(j1));
  assert.equal(db.tables.vendeur_acces[0].expire_le, "2027-06-25T10:00:00.000Z");
  db.tables.properties[0].mandate_type = null;
  const creer = (id: string) => G.creerAcces(supabaseService(), { bienId: B1, affaireId: AF1, contactId: id, qui: "admin" }, NOW, { contact: parId });
  assert.deepEqual(await creer(C1), { ok: false, erreur: "sans_mandat" });
  db.tables.properties[0].mandate_type = "simple";
  assert.deepEqual(await creer(C9), { ok: false, erreur: "email" });
  db.missing.add("vendeur_acces");
  assert.deepEqual(await creer(C1), { ok: false, erreur: "sql67" });
  assert.equal((await ouvrir(j1)).etat, "invalide", "sans SQL 67 : lien non valable, pas d'erreur");
});

await test("chaque vendeur voit SON bien, et rien de l'autre", async () => {
  await poser();
  const a = await ouvrir(j1); const b = await ouvrir(j2);
  assert.ok(a.etat === "ok" && b.etat === "ok");
  assert.equal(a.espace.titre, "Maison exemple un");
  assert.deepEqual([a.espace.vuesSite, a.espace.demandes, a.espace.immotop!.vues, a.espace.faites], [{ mois: 1, total: 2 }, 1, 180, 1]);
  assert.deepEqual([b.espace.vuesSite, b.espace.demandes, b.espace.immotop!.vues], [{ mois: 3, total: 3 }, 2, 999]);
  assert.doesNotMatch(JSON.stringify(a), /DEUX|deux|999|Steinfort/);
  assert.doesNotMatch(JSON.stringify(b), /UN|exemple un|180|Mamer/);
});

await test("adresse modifiee : aucun autre bien ne s'ouvre", async () => {
  await poser();
  const autres = [B2, "bien-deux", empreinteJeton(j2), `${j1.slice(0, -1)}${j1.endsWith("A") ? "B" : "A"}`, `${j1}${B2}`, `${j1}?bien=${B2}`, `${j1}/../${j2}`, "", null, { eq: j2 }, [j2], "%", "*".repeat(43), "_".repeat(43)];
  for (const [i, x] of autres.entries()) assert.equal((await ouvrir(x, `203.0.113.${i + 10}`)).etat, "invalide", String(x));
  const page = lire("app/[locale]/espace-vendeur/[jeton]/page.tsx");
  assert.doesNotMatch(page, /searchParams/, "aucun parametre d'adresse n'est lu");
  assert.match(lire("lib/vendeur/espace.ts"), /contenuEspace\(svc, acces\.property_id, locale, now\)/);
  // Preuve que le controle sait echouer : un acces rattache a l'autre bien montre bien l'autre bien.
  db.tables.vendeur_acces[0].property_id = B2;
  db.tables.vendeur_acces[0].mandat = "simple";
  db.tables.vendeur_acces[0].affaire_id = AF2;
  db.tables.vendeur_acces[0].contact_id = C2;
  assert.match(JSON.stringify(await ouvrir(j1)), /exemple deux/);
});

await test("lien coupe, expire ou remplace : ferme tout de suite, meme reponse", async () => {
  await poser();
  assert.equal((await ouvrir(j1, "203.0.113.2", new Date("2027-06-25T10:00:00.000Z"))).etat, "invalide");
  assert.deepEqual(await G.revoquerAcces(supabaseService(), B2, String(db.tables.vendeur_acces[0].id), "admin", NOW), { ok: false, erreur: "absent" }, "rien de coupe : dit clairement");
  assert.equal((await ouvrir(j1)).etat, "ok", "couper depuis un autre bien ne touche pas ce lien");
  const n = await G.creerAcces(supabaseService(), { bienId: B1, affaireId: AF1, contactId: C1, qui: "admin" }, NOW, { contact: parId });
  assert.ok(n.ok);
  assert.deepEqual(await ouvrir(j1), { etat: "invalide" }, "l'ancien lien est coupe");
  assert.equal((await ouvrir(n.jeton)).etat, "ok");
  assert.equal((await ouvrir(j2)).etat, "ok", "l'autre vendeur n'est pas touche");
  await G.revoquerAcces(supabaseService(), B2, String(db.tables.vendeur_acces[1].id), "admin", NOW);
  assert.deepEqual(await ouvrir(j2), { etat: "invalide" });
});

await test("defauts 9 et 18 du controle : lecture en echec = indisponible, jamais un faux zero ; visite passee comptee", async () => {
  await poser();
  db.tables.vendeur_visites.push({ id: "00000000-0000-4000-8000-000000000303", property_id: B1, visite_le: "2026-12-20T10:00:00.000Z", statut: "prevue", avis: null, avis_montre_le: null });
  const a = await ouvrir(j1);
  assert.ok(a.etat === "ok");
  assert.equal(a.espace.aConfirmer, 1, "visite prevue passee : comptee a part");
  assert.deepEqual(a.espace.indisponible, { visites: false, immotop: false, etape: false });
  db.missing.add("vendeur_visites"); db.missing.add("vendeur_vues_immotop"); db.missing.add("vendeur_etapes");
  const b = await ouvrir(j1, "203.0.113.3");
  assert.ok(b.etat === "ok");
  assert.deepEqual(b.espace.indisponible, { visites: true, immotop: true, etape: true });
  const page = lire("app/[locale]/espace-vendeur/[jeton]/page.tsx");
  assert.match(page, /e\.indisponible\.visites \? <p className="text-base text-ink-mid">\{t\("lecture_indisponible"\)\}/);
});

await test("limite de tentatives, avant toute lecture de la base", async () => {
  await poser();
  for (let i = 0; i < 30; i++) await ouvrir("x", "203.0.113.99");
  db.calls.length = 0;
  assert.equal((await ouvrir(j1, "203.0.113.99")).etat, "limite");
  assert.ok(!db.calls.some((c) => c.includes("vendeur_")), "aucune lecture");
  assert.equal((await ouvrir(j1, "203.0.113.98")).etat, "ok");
});

await test("avis : cache tant qu'il n'est pas relu ; coordonnees refusees ; toute correction le recache", async () => {
  await poser();
  const svc = supabaseService();
  assert.doesNotMatch(JSON.stringify(await ouvrir(j1)), /SECRET/);
  assert.deepEqual(await G.enregistrerAvis(svc, B1, V1, "Appeler le +352 000 000 001", true, "admin", NOW), { ok: false, erreur: "coordonnees" });
  assert.deepEqual(await G.enregistrerAvis(svc, B1, V1, "Ecrire a exemple1@domaine-test.lu", true, "admin", NOW), { ok: false, erreur: "coordonnees" });
  assert.equal(G.contientCoordonnees("Belle lumiere, 145 m² et 3 chambres, 850 000 euros semble haut"), false);
  for (const x of ["26 12 34", "621 000 001", "00352 1", "voir www.exemple"]) assert.ok(G.contientCoordonnees(x), x);
  await G.enregistrerAvis(svc, B1, V1, "Belle lumiere, cuisine a refaire.", true, "admin", NOW);
  assert.match(JSON.stringify(await ouvrir(j1)), /cuisine a refaire/);
  await G.enregistrerAvis(svc, B1, V1, "Nouvelle version.", false, "admin", NOW);
  assert.doesNotMatch(JSON.stringify(await ouvrir(j1)), /Nouvelle version|cuisine/);
  await G.enregistrerAvis(svc, B1, V2, "Ecrit depuis le mauvais bien.", true, "admin", NOW);
  assert.equal(db.tables.vendeur_visites[1].avis, "SECRET DEUX MONTRE", "un avis d'un autre bien n'est pas modifiable");
});

await test("aucune identite d'acquereur ni de visiteur n'est lue", () => {
  const src = lire("lib/vendeur/espace.ts");
  assert.match(src, /from\("leads"\)\.select\("id", \{ count: "exact", head: true \}\)/, "les demandes sont comptees, jamais lues");
  assert.equal((src.match(/from\("leads"\)/g) ?? []).length, 1);
  assert.doesNotMatch(src, /crm_demandes|crm_parties|contact_name|first_name/);
  assert.doesNotMatch(lire("supabase/manual/67_espace_vendeur.sql").split("CREATE TABLE IF NOT EXISTS public.vendeur_visites")[1].split(");")[0], /contact|nom|email|telephone/);
});

await test("demande : rien avant la confirmation ; confirmation unique, 24 h, liee au bon bien", async () => {
  await poser();
  const mails: { to: unknown; text: string }[] = [];
  const envoyer = (async (m: { to: unknown; text: string }) => { mails.push(m); return { ok: true }; }) as never;
  const alertes: string[] = [];
  const prevenir = (async (_t: string, lien: string) => { alertes.push(lien); return 1; }) as never;
  const svc = supabaseService();
  assert.equal(await E.demanderAction(svc, j1, "vendre", NOW, { envoyer, destinataire }), "invalide");
  assert.equal(await E.demanderAction(svc, "x", "prix", NOW, { envoyer, destinataire }), "invalide");
  assert.equal(await E.demanderAction(svc, j1, "prix", NOW, { envoyer, destinataire }), "ok");
  assert.equal(mails[0].to, "exemple1@domaine-test.lu");
  const jeton = /confirmer\/([A-Za-z0-9_-]{43})/.exec(mails[0].text)![1];
  assert.doesNotMatch(JSON.stringify(db.tables.vendeur_demandes), new RegExp(jeton));
  assert.equal((await G.demandesOuvertes(svc))?.length, 0); assert.equal(alertes.length, 0);
  assert.equal(await E.confirmerDemande(svc, jeton, new Date("2026-12-26T10:00:00.000Z"), { prevenir }), null, "trop tard");
  assert.equal(await E.confirmerDemande(svc, j1, NOW, { prevenir }), null, "le lien de l'espace ne confirme rien");
  db.tables.vendeur_demandes[0].id = "00000000-0000-4000-8000-000000000501";
  assert.equal(await E.confirmerDemande(svc, jeton, NOW, { prevenir }), "prix");
  assert.equal(await E.confirmerDemande(svc, jeton, NOW, { prevenir }), "prix");
  assert.deepEqual(alertes, [`/admin/properties/${B1}/espace-vendeur`], "une seule alerte");
  assert.deepEqual((await G.demandesOuvertes(svc))?.map((d) => d.bienId), [B1]);
  await G.traiterDemande(svc, B2, String(db.tables.vendeur_demandes[0].id), "admin", NOW);
  assert.equal((await G.demandesOuvertes(svc))?.length, 1, "pas depuis un autre bien");
  await G.traiterDemande(svc, B1, String(db.tables.vendeur_demandes[0].id), "admin", NOW);
  assert.equal((await G.demandesOuvertes(svc))?.length, 0);
  const rate = (async () => ({ ok: false })) as never;
  assert.equal(await E.demanderAction(svc, j1, "photos", NOW, { envoyer: rate, destinataire }), "echec");
  assert.equal(db.tables.vendeur_demandes.length, 1, "e-mail non parti : demande retiree");
  await E.demanderAction(svc, j1, "photos", NOW, { envoyer, destinataire });
  const j = /confirmer\/([A-Za-z0-9_-]{43})/.exec(mails.at(-1)!.text)![1];
  await G.revoquerAcces(svc, B1, String(db.tables.vendeur_acces[0].id), "admin", NOW);
  assert.equal(await E.confirmerDemande(svc, j, NOW, { prevenir }), null, "acces coupe entre-temps");
});

await test("envoi du lien : adresse de la fiche, et seulement le lien de ce bien", async () => {
  await poser();
  const mails: { to: unknown; text: string }[] = [];
  const envoyer = (async (m: { to: unknown; text: string }) => { mails.push(m); return { ok: true }; }) as never;
  assert.deepEqual(await G.envoyerLien(supabaseService(), { bienId: B1, jeton: j2, affaireId: AF2, contactId: C2, emailVu: "exemple2@domaine-test.lu" }, NOW, { envoyer, contact: parId }), { ok: false, erreur: "lien" });
  assert.deepEqual(await G.envoyerLien(supabaseService(), { bienId: B1, jeton: j1, affaireId: AF1, contactId: C1, emailVu: "exemple1@domaine-test.lu" }, NOW, { envoyer, contact: parId }), { ok: true });
  assert.equal(mails.length, 1); assert.ok(mails[0].text.includes(`https://mapaproperty.lu/fr/espace-vendeur/${j1}`) || mails[0].text.includes(`/fr/espace-vendeur/${j1}`));
});

await test("releve Immotop et prochaine etape : dates et nombres verifies", async () => {
  await poser();
  const svc = supabaseService();
  assert.deepEqual(await G.releverImmotop(svc, B1, "2027-02-01", 10, "admin", NOW), { ok: false, erreur: "date" });
  assert.deepEqual(await G.releverImmotop(svc, B1, "2026-12-25", -1, "admin", NOW), { ok: false, erreur: "vues" });
  assert.deepEqual(await G.releverImmotop(svc, B1, "2026-12-25", 200, "admin", NOW), { ok: true });
  assert.deepEqual(await G.definirEtape(svc, B1, "x".repeat(301), null, "admin", NOW), { ok: false, erreur: "etape" });
  assert.deepEqual(await G.definirEtape(svc, B1, "Visite groupee", "2027-01-05", "admin", NOW), { ok: true });
  const r = await ouvrir(j1); assert.ok(r.etat === "ok");
  assert.deepEqual([r.espace.immotop!.vues, r.espace.etape!.texte], [200, "Visite groupee"]);
});

await test("actions de l'admin : refusees sans session complete, rien n'est ecrit", async () => {
  await poser();
  const avant = JSON.stringify(db.tables);
  for (const qui of ["anonymous", "no_second_factor", "stranger"] as const) {
    as(qui);
    const r = await Promise.all([A.choixAction(B1), A.creerAccesAction(B1, AF1, C1), A.envoyerLienAction(B1, j1, AF1, C1, "exemple1@domaine-test.lu"), A.alerteVueAction(B1, V1), A.revoquerAction(B1, V1), A.visiteAction(B1, "2027-01-05T10:00"), A.statutVisiteAction(B1, V1, "annulee"), A.avisAction(B1, V1, "Bonjour", true), A.immotopAction(B1, "2026-12-25", 5), A.etapeAction(B1, "x", ""), A.traiterAction(B1, V1)]);
    assert.ok(r.every((x) => !x.ok), qui);
  }
  assert.equal(JSON.stringify(db.tables), avant);
  as("admin");
  assert.deepEqual(await A.visiteAction(B1, "2027-01-05T10:00"), { ok: true });
  assert.equal(db.tables.vendeur_visites.at(-1)!.visite_le, "2027-01-05T09:00:00.000Z", "heure de Luxembourg");
  assert.equal((await A.visiteAction("pas-un-bien", "2027-01-05T10:00")).ok, false);
});

await test("routes : jeton faux 404, limite de debit, anti-robots exige quand il est configure", async () => {
  await poser();
  const req = (corps: unknown, ip: string) => new Request("http://local.test/api", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(corps) });
  assert.equal((await route.POST(req({ jeton: "x", action: "prix" }, "198.51.100.1"))).status, 404);
  assert.equal((await confirmer.POST(req({ jeton: "x" }, "198.51.100.1"))).status, 404);
  let dernier = 0;
  for (let i = 0; i < 11; i++) dernier = (await confirmer.POST(req({ jeton: "x" }, "198.51.100.2"))).status;
  assert.equal(dernier, 429);
  process.env.TURNSTILE_SECRET_KEY = "exemple";
  assert.equal((await route.POST(req({ jeton: j1, action: "prix" }, "198.51.100.3"))).status, 403);
  delete process.env.TURNSTILE_SECRET_KEY;
});

await test("page exclue de Google, jamais mesuree, adresse jamais transmise", async () => {
  const { PRIVATE_PATHS } = await import("@/lib/robots-rules");
  const { estPageAJeton } = await import("@/lib/consent/pages-a-jeton");
  assert.ok((PRIVATE_PATHS as readonly string[]).includes("/*/espace-vendeur/"));
  for (const p of ["/fr/espace-vendeur/x", "/de/espace-vendeur/confirmer/x", "/en/garder-contact/x", "/fr/preferences-email/x"]) assert.ok(estPageAJeton(p), p);
  assert.ok(!estPageAJeton("/fr/biens"));
  for (const f of ["components/consent/ConsentGatedAnalytics.tsx", "components/tracking/TrackPageView.tsx", "lib/tracking/track.ts"]) assert.match(lire(f), /estPageAJeton\(/, f);
  assert.match(lire("next.config.ts"), /espace-vendeur\|garder-contact\|preferences-email\)[\s\S]{0,300}noindex[\s\S]{0,200}no-referrer/);
  for (const f of ["app/[locale]/espace-vendeur/[jeton]/page.tsx", "app/[locale]/espace-vendeur/confirmer/[jeton]/page.tsx"]) assert.match(lire(f), /robots: \{ index: false, follow: false \}, referrer: "no-referrer"/, f);
  assert.ok(session);
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
if (ko) process.exit(1);
