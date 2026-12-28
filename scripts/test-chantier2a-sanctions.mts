// Chantier 2A (dec. 2026) : listes de sanctions. Lecteurs testes UNIQUEMENT
// sur les petits fichiers d'exemple fabriques (scripts/exemples/exemple-*),
// telechargement simule (aucun reseau), base simulee en memoire.
// Lancement : node --import tsx scripts/test-chantier2a-sanctions.mts
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parcourirXml, decoderEntites } from "../lib/conformite/sanctions/xml";
import { lireListeUE, URL_LISTE_UE } from "../lib/conformite/sanctions/ue";
import { lireListeONU, URL_LISTE_ONU } from "../lib/conformite/sanctions/onu";
import { rechercherNom } from "../lib/conformite/sanctions/recherche";
import { telechargerListe, USER_AGENT_NEUTRE } from "../lib/conformite/sanctions/telechargement";
import { mettreAJourListe } from "../lib/conformite/sanctions/mise-a-jour";
import { filtrerPersonne } from "../lib/conformite/sanctions/filtrer";
import { estPdf } from "../lib/conformite/ppe";

let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
const lire = (f: string) => readFileSync(join(import.meta.dirname, "exemples", f), "utf8");
const XML_UE = lire("exemple-liste-ue.xml");
const XML_ONU = lire("exemple-liste-onu.xml");

// ---------------------------------------------------------------------------
await test("lecteur XML : balises, attributs, entites, CDATA, commentaires, espaces de noms", () => {
  const ev: string[] = [];
  parcourirXml(`<?xml version="1.0"?><!-- c --><a:r xmlns:a="x" k='1 &amp; 2'><b x="&lt;&#233;&#xE9;"/>t&amp;t<![CDATA[<raw>]]></a:r>`, {
    ouverture: (n, a) => ev.push(`+${n}${JSON.stringify(a)}`),
    fermeture: (n) => ev.push(`-${n}`),
    texte: (t) => ev.push(`"${t}"`),
  });
  assert.deepEqual(ev, ['+r{"k":"1 & 2"}', '+b{"x":"<éé"}', "-b", '"t&t"', '"<raw>"', "-r"]);
  assert.equal(decoderEntites("&inconnue; &#0;"), "&inconnue; &#0;");
});

await test("lecteur XML : document mal forme refuse, entite declaree jamais developpee", () => {
  assert.throws(() => parcourirXml("<a><b></a>", {}), /xml_invalide/);
  assert.throws(() => parcourirXml("<a>", {}), /xml_invalide/);
  const textes: string[] = [];
  parcourirXml(`<!DOCTYPE r [<!ENTITY x SYSTEM "file:///etc/passwd">]><r>&x;</r>`, { texte: (t) => textes.push(t) });
  assert.deepEqual(textes, ["]>", "&x;"].filter((t) => textes.includes(t)));
  assert.ok(!textes.join("").includes("root:"));
});

await test("liste UE (exemple) : version, personnes, entite, alias, naissance, nationalite", () => {
  const l = lireListeUE(XML_UE);
  assert.equal(l.liste, "ue");
  assert.equal(l.version, "2026-12-08T17:30:12.345+01:00");
  assert.equal(l.entrees.length, 3);
  const ivan = l.entrees[0];
  assert.equal(ivan.identifiant_source, "EU.9001.01");
  assert.equal(ivan.type_entree, "personne");
  assert.equal(ivan.nom_principal, "Ivan Petrovitch Fiktivov");
  assert.ok(ivan.noms.includes("Iwan Fiktiwow") && ivan.noms.includes("Иван Фиктивов"));
  assert.deepEqual(ivan.dates_naissance, ["1961-05-04"]);
  assert.deepEqual(ivan.nationalites, ["XA"]);
  assert.equal(ivan.programme, "EXA");
  assert.ok(ivan.noms_normalises.includes("FIKTIVOV IVAN PETROVITCH"));
  assert.deepEqual(l.entrees[1].dates_naissance, ["1975"]);
  assert.equal(l.entrees[2].type_entree, "entite");
  assert.equal(l.entrees[2].nom_principal, "Exempla Trading & Shipping LLC");
});

await test("liste ONU (exemple) : version, personnes, entite, alias vides ignores", () => {
  const l = lireListeONU(XML_ONU);
  assert.equal(l.version, "2026-12-08T09:00:02.123Z");
  assert.equal(l.entrees.length, 3);
  const k = l.entrees[0];
  assert.equal(k.identifiant_source, "XXi.001");
  assert.equal(k.nom_principal, "KARIM EXEMPLAR AL-FICTIF");
  assert.deepEqual(k.noms, ["KARIM EXEMPLAR AL-FICTIF", "Kareem Exemplaar"]);
  assert.deepEqual(k.dates_naissance, ["1970-07-17"]);
  assert.deepEqual(k.nationalites, ["Exemplia"]);
  assert.equal(k.programme, "EXEMPLE");
  assert.deepEqual(l.entrees[1].dates_naissance, ["1980"]);
  assert.equal(l.entrees[2].type_entree, "entite");
  assert.ok(l.entrees[2].noms.includes("F.H.G. Limited"));
});

const entrees = [...lireListeUE(XML_UE).entrees, ...lireListeONU(XML_ONU).entrees];

await test("recherche : accents, majuscules, ordre des mots, traits d'union, variantes", () => {
  for (const nom of ["fiktivov ivan", "IVAN FIKTIVOV", "Fiktiwow Iwan", "anne sophie demonstration", "Démonstrâtion Anne-Sophie", "Karim Al Fictif Exemplar", "Jose Modele", "exempla trading"]) {
    const r = rechercherNom(nom, entrees);
    assert.equal(r.resultat, "a_examiner", nom);
    assert.ok(r.meilleur_score >= 0.85, `${nom} ${r.meilleur_score}`);
  }
  assert.equal(rechercherNom("Fiktivov Ivan", entrees).correspondances[0].identifiant_source, "EU.9001.01");
});

await test("recherche : nom sans rapport -> aucune correspondance ; seuil reglable", () => {
  const r = rechercherNom("Clientine Exemplaire", entrees);
  assert.equal(r.resultat, "aucune_correspondance");
  assert.equal(r.correspondances.length, 0);
  // Faute de frappe : a examiner au seuil par defaut, rien au seuil 0.99.
  assert.equal(rechercherNom("Ivan Fiktivof", entrees).resultat, "a_examiner");
  assert.equal(rechercherNom("Ivan Fiktivof", entrees, { seuil: 0.99 }).resultat, "aucune_correspondance");
  // Audit I197 (28 dec. 2026) : un nom vide ou non latin n'a pas ete compare, il n'est jamais « aucune correspondance ».
  for (const n of ["", "Иван Фиктивов"]) assert.deepEqual([rechercherNom(n, entrees).resultat, rechercherNom(n, entrees).raison], ["a_examiner", "nom_non_lisible"]);
  // Jamais « confirmee » automatiquement.
  assert.notEqual(rechercherNom("Ivan Petrovitch Fiktivov", entrees).resultat, "confirmee");
});

// ---------------------------------------------------------------------------
// Telechargement simule
const appels: { url: string; init: RequestInit }[] = [];
const fetcherDe = (corps: string, status = 200) => async (url: string, init: RequestInit) => {
  appels.push({ url, init });
  return new Response(corps, { status });
};

await test("telechargement : adresses officielles verifiees, User-Agent neutre, sans aucun nom", async () => {
  assert.equal(URL_LISTE_UE, "https://webgate.ec.europa.eu/fsd/fsf/public/files/xmlFullSanctionsList_1_1/content?token=dG9rZW4tMjAxNw");
  assert.equal(URL_LISTE_ONU, "https://scsanctions.un.org/resources/xml/en/consolidated.xml");
  appels.length = 0;
  const t = await telechargerListe("onu", { fetcher: fetcherDe(XML_ONU) });
  assert.ok(t.ok);
  assert.equal(appels[0].url, URL_LISTE_ONU);
  const h = appels[0].init.headers as Record<string, string>;
  assert.equal(h["user-agent"], USER_AGENT_NEUTRE);
  const tout = JSON.stringify(h).toLowerCase();
  for (const interdit of ["mapa", "brebion", "julien", "mannis", "synergy", "property", "@"]) assert.ok(!tout.includes(interdit), interdit);
  assert.equal(Object.keys(h).sort().join(","), "accept,user-agent");
  const e = await telechargerListe("ue", { fetcher: fetcherDe("", 503) });
  assert.deepEqual(e, { ok: false, erreur: "http_503" });
});

// ---------------------------------------------------------------------------
// Base simulee : enregistre chaque operation.
type Op = { table: string; op: string; valeurs?: unknown; filtres: [string, unknown][] };
function fausseBase(donnees: Record<string, Record<string, unknown>[]>) {
  const ops: Op[] = [];
  let seq = 0;
  const from = (table: string) => {
    const o: Op = { table, op: "select", filtres: [] };
    let plage: [number, number] | null = null;
    let sansNoms = false;
    const lignes = () => (donnees[table] ?? []).filter((r) => (!sansNoms || !(r.noms as unknown[] | null | undefined)?.length) &&o.filtres.every(([k, v]) => (Array.isArray(v) ? v.includes(r[k]) : r[k] === v)));
    const q = {
      select: () => q,
      eq: (k: string, v: unknown) => (o.filtres.push([k, v]), q),
      in: (k: string, v: unknown[]) => (o.filtres.push([k, v]), q),
      // Seul filtre « or » employe : une entree sans aucun nom (audit I202).
      or: (f: string) => (assert.equal(f, "noms.is.null,noms.cd.{}"), (sansNoms = true), q),
      limit: (n: number) => ((plage = [0, n - 1]), q),
      order: () => q,
      range: (a: number, b: number) => ((plage = [a, b]), q),
      insert: (v: unknown) => {
        o.op = "insert";
        o.valeurs = v;
        for (const r of Array.isArray(v) ? v : [v]) (donnees[table] ??= []).push({ id: `id${++seq}`, ...(r as object) });
        return q;
      },
      update: (v: unknown) => ((o.op = "update"), (o.valeurs = v), q),
      delete: () => ((o.op = "delete"), q),
      maybeSingle: async () => (ops.push(o), { data: lignes()[0] ?? null, error: null }),
      single: async () => {
        ops.push(o);
        const all = donnees[table] ?? [];
        return { data: o.op === "insert" ? all[all.length - 1] : lignes()[0], error: null };
      },
      then: (res: (v: unknown) => void) => {
        ops.push(o);
        if (o.op === "update") for (const r of lignes()) Object.assign(r, o.valeurs as object);
        if (o.op === "delete") donnees[table] = (donnees[table] ?? []).filter((r) => !lignes().includes(r));
        const l = lignes();
        res({ data: plage ? l.slice(plage[0], plage[1] + 1) : l, error: null });
      },
    };
    return q;
  };
  return { svc: { from } as never, ops, donnees };
}

await test("mise a jour : nouvelle version activee, ancienne desactivee, meme fichier -> rien", async () => {
  const b = fausseBase({ sanctions_listes: [{ id: "ancienne", liste: "onu", empreinte_sha256: "0".repeat(64), version: "v0", active: true }], sanctions_entrees: [{ id: "e0", liste_id: "ancienne" }] });
  const r = await mettreAJourListe(b.svc, "onu", { fetcher: fetcherDe(XML_ONU), minEntrees: 1 });
  assert.equal(r.etat, "mise_a_jour");
  assert.equal(r.version, "2026-12-08T09:00:02.123Z");
  assert.equal(r.entrees, 3);
  const listes = b.donnees.sanctions_listes;
  assert.equal(listes.filter((l) => l.active).length, 1);
  assert.equal(listes.find((l) => l.active)?.version, "2026-12-08T09:00:02.123Z");
  assert.ok(!b.donnees.sanctions_entrees.some((e) => e.liste_id === "ancienne"), "entrees de l'ancienne version retirees");
  const r2 = await mettreAJourListe(b.svc, "onu", { fetcher: fetcherDe(XML_ONU), minEntrees: 1 });
  assert.equal(r2.etat, "a_jour");
});

await test("mise a jour : fichier trop court ou illisible -> refus, l'ancienne version reste active", async () => {
  const b = fausseBase({ sanctions_listes: [{ id: "ancienne", liste: "ue", empreinte_sha256: "0".repeat(64), version: "v0", active: true }] });
  const r = await mettreAJourListe(b.svc, "ue", { fetcher: fetcherDe(XML_UE) });
  assert.equal(r.etat, "erreur");
  assert.match(String(r.erreur), /trop_peu_entrees:3/);
  const r2 = await mettreAJourListe(b.svc, "ue", { fetcher: fetcherDe("<export><sanctionEntity>") });
  assert.equal(r2.etat, "erreur");
  assert.equal(b.donnees.sanctions_listes.length, 1);
  assert.ok(b.donnees.sanctions_listes[0].active);
});

await test("filtrage : enregistrement date avec la version, le nom ne sort jamais du serveur", async () => {
  const ue = lireListeUE(XML_UE).entrees;
  const b = fausseBase({
    conformite_reglages: [{ id: 1, seuil_ressemblance: 0.85 }],
    sanctions_listes: [{ id: "L1", liste: "ue", version: "2026-12-08T17:30:12.345+01:00", active: true }],
    sanctions_entrees: ue.map((e) => ({ liste_id: "L1", ...e })),
  });
  const nom = "Ivan Fiktivov";
  const r = await filtrerPersonne(b.svc, { dossierId: "D1", contactId: "C1", nom, maintenant: new Date("2026-12-09T10:00:00Z") });
  assert.equal(r[0].source, "sanctions_ue");
  assert.equal(r[0].recherche?.resultat, "a_examiner");
  assert.equal(r[1].erreur, "liste_absente");
  const f = b.donnees.kyc_filtrages;
  assert.equal(f.length, 1);
  assert.equal(f[0].version_liste, "2026-12-08T17:30:12.345+01:00");
  assert.equal(f[0].fait_le, "2026-12-09T10:00:00.000Z");
  assert.equal(f[0].resultat, "a_examiner");
  // Aucune operation envoyee a la base ne contient le nom recherche.
  assert.ok(!JSON.stringify(b.ops).includes("Fiktivov Ivan") && !JSON.stringify(b.ops.map((o) => [o.valeurs, o.filtres])).includes(nom));
});

await test("PPE : la preuve doit etre un vrai PDF", () => {
  assert.ok(estPdf(Buffer.from("%PDF-1.7\n...")));
  assert.ok(!estPdf(Buffer.from("<html>")));
  assert.ok(!estPdf(Buffer.from("")));
});

await test("route de mise a jour : secret verifie avant toute operation, aucune planification ajoutee", () => {
  const src = readFileSync(join(import.meta.dirname, "..", "app/api/cron/sanctions/route.ts"), "utf8");
  const g = src.indexOf("isAuthorizedCron(req)");
  assert.ok(g > 0 && g < src.indexOf("supabaseService()", src.indexOf("export async function GET")));
  const vercel = readFileSync(join(import.meta.dirname, "..", "vercel.json"), "utf8");
  assert.ok(!vercel.includes("sanctions"));
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
