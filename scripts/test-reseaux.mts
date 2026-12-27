// Publications reseaux sociaux (25 dec. 2026) : textes, chiffres officiels,
// calendrier, images, validation obligatoire, notification, suivi.
// Fausse base, aucun reseau. Lancement : node --import tsx scripts/test-reseaux.mts
import { as } from "./test-helpers/fake-next";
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
const db = installFakeSupabase();
const C = await import("@/lib/reseaux/catalogue");
const P = await import("@/lib/reseaux/publications");
const A = await import("@/app/admin/reseaux/actions");
const R = await import("@/app/admin/reseaux/image/[cle]/[langue]/[format]/[n]/route");
const { supabaseService } = await import("@/lib/supabase-service");
const { sanitizeAttribution } = await import("@/lib/pilotage/attribution");
const { prixAppartementsCommune } = await import("@/lib/data/observatoire-appartements");
const vider = () => { for (const k of Object.keys(db.tables)) delete db.tables[k]; db.missing.clear(); db.calls.length = 0; };
const tous = C.PUBLICATIONS.flatMap((p) => C.LANGUES.map((l) => ({ p, l, c: C.contenuDe(p, l) })));

await test("trois langues, pays et six localites, aucun champ vide ni reste de gabarit", () => {
  assert.equal(C.PUBLICATIONS.length, 42);
  for (const { p, l, c } of tous) {
    const t = JSON.stringify(c);
    assert.doesNotMatch(t, /[{}]\w*[a-z]\}|\{a\}|undefined/, `${p.cle} ${l}`);
    assert.doesNotMatch(t, /[\u2013\u2014]|mapaproperty\.com|\bRCS\b|\bB\s?\d{5,}/, `${p.cle} ${l}`);
    assert.ok(c.legende.includes("MAPA Synergy Sàrl") && c.mention.startsWith("MAPA Property"), p.cle);
    for (const s of c.slides) assert.ok(s.titre.trim() && s.titre.length <= 75, `${p.cle} ${l} ${s.titre}`);
  }
});

await test("chiffres : seulement dans « prix, la reponse », officiels, dates, moyenne, nature precisee", () => {
  for (const { p, l, c } of tous) {
    const t = c.slides.map((s) => `${s.titre} ${s.sous ?? ""}`).join(" ") + c.legende.replace(/https:\S+/g, "");
    if (p.modele !== "prix_reponse") { assert.doesNotMatch(t, /\d[\d\s.,]*€|€\s?\d/, `${p.cle} ${l}`); continue; }
    const note = c.slides[0].note!;
    assert.match(note, /2026/); assert.match(note, /Observatoire de l'Habitat/); assert.match(note, /moyenne|average|duerchschnëtt/i);
    assert.ok(c.legende.includes(note));
    assert.match(c.slides[0].sous!, /vente|annoncé|sale|asking|Verkaf|ugekënnegt/);
  }
  assert.deepEqual(C.chiffreDe("mamer"), { valeur: prixAppartementsCommune("Mamer")!.existant_m2, nature: "appartement_vente" });
  assert.equal(C.chiffreDe("garnich")!.nature, "maison_annonce", "moins de 10 ventes : prix annonce, et dit comme tel");
  assert.match(C.contenuDe(C.publicationDe("prix_reponse-capellen")!, "fr").slides[0].sous!, /commune de Mamer/);
});

await test("dates des sources identiques aux donnees du projet", async () => {
  const O = await import("@/lib/data/observatoire-appartements");
  assert.equal(O.OBSERVATOIRE_APPARTEMENTS_PERIODE, "2025-07-01/2026-06-30");
  assert.equal(O.OBSERVATOIRE_APPARTEMENTS_PUBLIE_LE, "2026-09-24");
  assert.match(lire("lib/data/luxembourg-prices.ts"), /mise à jour 2026-03-26/);
  assert.match(lire("messages/reseaux/fr.json"), /24 septembre 2026/);
  assert.match(lire("messages/reseaux/fr.json"), /26 mars 2026/);
});

await test("calendrier : 24 publications, trois par semaine sur huit semaines, reponse le lendemain", () => {
  const l = [...C.CALENDRIER_PROPOSE];
  assert.equal(l.length, 24);
  const semaines = new Map<number, number>();
  for (const [cle, d] of l) {
    assert.ok(C.publicationDe(cle), cle);
    const s = Math.floor((Date.parse(d) - Date.parse(C.DEBUT_CALENDRIER)) / (7 * 86_400_000));
    semaines.set(s, (semaines.get(s) ?? 0) + 1);
    if (cle.startsWith("prix_question")) assert.equal(C.CALENDRIER_PROPOSE.get(C.paireDe(cle)!), C.ajouterJours(d, 1));
  }
  assert.deepEqual([...semaines.values()], Array(8).fill(3));
  assert.equal(new Date(`${C.DEBUT_CALENDRIER}T00:00:00Z`).getUTCDay(), 1);
  assert.equal(new Set(l.map(([c]) => C.publicationDe(c)!.lieu)).size, 7, "pays et six localites");
});

await test("lien suivi : bonne page, accepte par le suivi existant, retrouve la publication", () => {
  for (const p of C.PUBLICATIONS) for (const l of C.LANGUES) {
    const u = new URL(C.lienSuivi(p, l));
    assert.equal(u.hostname, "mapaproperty.lu");
    assert.ok(u.pathname.endsWith(C.serieDe(p.modele) === "vendeurs" ? "/services/estimer" : "/liste-attente"));
    const a = sanitizeAttribution({ utmSource: u.searchParams.get("utm_source"), utmMedium: u.searchParams.get("utm_medium"), utmCampaign: u.searchParams.get("utm_campaign") });
    assert.equal(C.cleDeCampagne(a!.utmCampaign), p.cle);
  }
});

const demander = async (cle: string, langue = "fr", format = "portrait", n = "0") => R.GET(new Request("http://test"), { params: Promise.resolve({ cle, langue, format, n }) });
await test("images : reservees aux admins, bonnes dimensions, marquees tant que non validees", async () => {
  vider();
  for (const k of ["anonymous", "no_second_factor", "stranger"] as const) { as(k); assert.equal((await demander("carrousel_vendeurs-mamer")).status, 401, k); }
  as("admin");
  const png = async (r: Response) => Buffer.from(await r.arrayBuffer());
  const a = await png(await demander("carrousel_vendeurs-mamer"));
  assert.deepEqual([a.readUInt32BE(16), a.readUInt32BE(20)], [1080, 1350]);
  const s = await png(await demander("sondage_vendeurs-mamer", "lb", "story"));
  assert.deepEqual([s.readUInt32BE(16), s.readUInt32BE(20)], [1080, 1920]);
  db.tables.reseaux_publications = [{ cle: "carrousel_vendeurs-mamer", statut: "validee", valide_le: "2026-12-26T08:00:00Z" }];
  const b = await png(await demander("carrousel_vendeurs-mamer"));
  assert.ok(!a.equals(b), "la mention disparait apres validation");
  db.missing.add("reseaux_publications");
  assert.ok((await png(await demander("carrousel_vendeurs-mamer"))).equals(a), "sans SQL 66 : toujours marquee");
  for (const x of [["../secret"], ["carrousel_vendeurs-paris"], ["carrousel_vendeurs-mamer", "it"], ["sondage_vendeurs-mamer", "fr", "portrait"], ["carrousel_vendeurs-mamer", "fr", "portrait", "9"]]) assert.equal((await demander(...(x as [string]))).status, 404, x.join());
});

await test("validation : obligatoire avant « publiee », annulee si le texte change, jamais par un inconnu", async () => {
  vider();
  const cle = "carrousel_vendeurs-mamer";
  as("stranger");
  assert.equal((await A.publicationAction(cle, { type: "valider" }).catch(() => ({ ok: false }))).ok, false);
  as("admin");
  assert.deepEqual(await A.publicationAction(cle, { type: "publiee" }), { ok: false, erreur: "non_validee" });
  assert.deepEqual(await A.publicationAction(cle, { type: "valider" }), { ok: true });
  let e = await P.chargerPublication(supabaseService(), cle);
  assert.equal(e.p!.statut, "validee"); assert.ok(e.p!.valide_le);
  assert.equal(e.p!.prevue_le, C.CALENDRIER_PROPOSE.get(cle), "date proposee gardee");
  assert.deepEqual(await A.publicationAction(cle, { type: "texte", langue: "fr", texte: "Un autre texte pour cette publication." }), { ok: true });
  e = await P.chargerPublication(supabaseService(), cle);
  assert.equal(e.p!.statut, "a_valider");
  assert.equal(P.contenuEffectif(e.p!, "fr").legende, "Un autre texte pour cette publication.");
  assert.equal((await A.publicationAction(cle, { type: "supprimer" } as never)).ok, false);
  assert.equal((await A.publicationAction(cle, { type: "date", date: "demain" })).ok, false);
  db.missing.add("reseaux_publications");
  assert.deepEqual(await A.publicationAction(cle, { type: "valider" }), { ok: false, erreur: "sql66" });
});

await test("ecran : partager, enregistrer et copier fermes avant validation ; aucune adresse de reseau social", () => {
  const s = lire("app/admin/reseaux/_components/Atelier.tsx");
  assert.match(s, /if \(!valide\) return;/);
  assert.equal((s.match(/disabled=\{!prets\}/g) ?? []).length, 1, "enregistrer les images");
  assert.equal((s.match(/disabled=\{!valide\}/g) ?? []).length, 2, "copier le lien, copier le lien court (27 dec. 2026)");
  // Defaut 13 du controle : un texte change mais pas enregistre ne se partage ni ne se copie.
  assert.match(s, /disabled=\{!prets \|\| modifie\}/);
  assert.match(s, /disabled=\{!valide \|\| modifie\} onClick=\{\(\) => copier\(x\.legende\)\}/);
  assert.match(s, /navigator\.share\(\{ files: f, text: x\.legende \}\)/);
  for (const f of ["app/admin/reseaux/_components/Atelier.tsx", "app/admin/reseaux/actions.ts", "lib/reseaux/publications.ts", "lib/reseaux/catalogue.ts"]) assert.doesNotMatch(lire(f), /facebook|graph\.|linkedin\.com|instagram\.com|api_key|access_token/i, f);
});

await test("question et reponse deplacees ensemble", async () => {
  vider(); as("admin");
  assert.deepEqual(await A.publicationAction("prix_reponse-mamer", { type: "date", date: "2027-05-12" }), { ok: true });
  assert.equal((await P.chargerPublication(supabaseService(), "prix_question-mamer")).p!.prevue_le, "2027-05-11");
  assert.deepEqual(await A.publicationAction("prix_question-mamer", { type: "date", date: null }), { ok: true });
  assert.equal((await P.chargerPublication(supabaseService(), "prix_reponse-mamer")).p!.prevue_le, null);
});

await test("notification du jour : seulement si validee, une seule fois, lien vers la publication", async () => {
  vider();
  const envois: unknown[][] = [];
  const prevenir = (async (...a: unknown[]) => { envois.push(a); return 1; }) as never;
  const NOW = new Date("2027-01-10T23:30:00Z"); // 11 janvier a Luxembourg
  db.tables.reseaux_publications = [
    { cle: "carrousel_vendeurs-steinfort", prevue_le: "2027-01-11", statut: "validee", notifiee_le: null },
    { cle: "sondage_vendeurs-pays", prevue_le: "2027-01-11", statut: "a_valider", notifiee_le: null },
    { cle: "carrousel_vendeurs-pays", prevue_le: "2027-01-10", statut: "validee", notifiee_le: null },
  ];
  await P.annoncerPublicationsDuJour(supabaseService(), NOW, prevenir);
  await P.annoncerPublicationsDuJour(supabaseService(), NOW, prevenir);
  assert.deepEqual(envois, [["publication", "/admin/reseaux/carrousel_vendeurs-steinfort"]]);
  db.missing.add("reseaux_publications");
  assert.deepEqual(await P.annoncerPublicationsDuJour(supabaseService(), NOW, prevenir), { ok: true, detail: "sql66_absent" });
  assert.match(lire("lib/pilotage/daily-task.ts"), /step\("publications_jour"/);
});

await test("defaut 14 du controle : aucun appareil atteint, rien n'est note ; validation dans la journee : annonce tout de suite", async () => {
  vider();
  const NOW = new Date("2027-01-10T23:30:00Z");
  db.tables.reseaux_publications = [{ cle: "carrousel_vendeurs-steinfort", prevue_le: "2027-01-11", statut: "validee", notifiee_le: null }];
  const personne = (async () => 0) as never;
  assert.deepEqual(await P.annoncerPublicationsDuJour(supabaseService(), NOW, personne), { ok: true, detail: "aucun_appareil" });
  assert.equal(db.tables.reseaux_publications[0].notifiee_le, null, "a retenter");
  const envois: unknown[] = [];
  await P.annoncerPublicationsDuJour(supabaseService(), NOW, (async (...a: unknown[]) => { envois.push(a); return 1; }) as never);
  assert.equal(envois.length, 1);
  assert.notEqual(db.tables.reseaux_publications[0].notifiee_le, null);
  assert.match(lire("app/admin/reseaux/actions.ts"), /g\.type === "valider" \|\| g\.type === "date"\)\) await annoncerPublicationsDuJour/);
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
if (ko) process.exit(1);
