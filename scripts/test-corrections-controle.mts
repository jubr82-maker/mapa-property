// Corrections du controle neutre (26 dec. 2026) : les trois defauts serieux.
// Chaque test a ete lance d'abord sur le code d'avant (4fecbc1), ou il
// echoue, puis sur le code corrige, ou il reussit.
//   1. lien vendeur : rattache au bien et au mandat, destinataire revérifie
//      a l'envoi, blocage dans le doute ;
//   2. relances : une seule salutation et une seule formule de fin, et une
//      relance mal formee n'est ni proposee ni envoyee ;
//   3. IA : un nom inconnu sans civilite ne sort pas ; texte non reconnu :
//      appel bloque.
// Donnees visiblement fausses, fausse base, aucun reseau.
// Lancement : node --import tsx scripts/test-corrections-controle.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"]) delete process.env[k];
// Sans cle, le refus d'une adresse ne se lit pas et rien ne part (G1).
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");

const db = installFakeSupabase();
const G = await import("@/lib/vendeur/gestion");
const V = await import("@/lib/crm/vendeurs");
const { emailClient } = await import("@/lib/email/layout");
const { TEXTES_EMAIL } = await import("@/lib/email/modeles-clients");
const { appelerIA } = await import("@/lib/ia/passerelle");
const { supabaseService } = await import("@/lib/supabase-service");

const NOW = new Date("2026-12-26T09:00:00.000Z");
const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const B1 = ID(101);
const C1 = ID(201);
const C2 = ID(202);

// ------------------------------------------------------------ 1. lien vendeur

type Fiche = { id: string; reference: string; prenom: string; nom: string; email: string | null; langue: string; roles: string[]; fusionne_dans: string | null };
const fiches: Record<string, Fiche> = {};
const remettreFiches = () => {
  fiches["C-2026-0001"] = { id: C1, reference: "C-2026-0001", prenom: "Client", nom: "Exemple 1", email: "exemple1@domaine-test.lu", langue: "fr", roles: ["vendeur"], fusionne_dans: null };
  fiches["C-2026-0002"] = { id: C2, reference: "C-2026-0002", prenom: "Client", nom: "Exemple 2", email: "exemple2@domaine-test.lu", langue: "fr", roles: ["acheteur"], fusionne_dans: null };
};
const contactParId = (async (_s: unknown, id: string) => Object.values(fiches).find((c) => c.id === id) ?? null) as never;
const mails: { to: unknown; text: string }[] = [];
const envoyer = (async (m: { to: unknown; text: string }) => { mails.push(m); return { ok: true }; }) as never;

const AF1 = ID(301);
function poserBien() {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.missing.clear();
  mails.length = 0;
  remettreFiches();
  db.tables.properties = [{ id: B1, slug: "bien-exemple", reference: "REF-EX-1", title_fr: "Maison exemple", city: "Mamer", is_published: true, mandate_type: "exclusive" }];
  db.tables.crm_affaires = [{ id: AF1, reference: "AF-EX-1", property_id: B1, type_affaire: "vente", statut: "en_cours" }];
  db.tables.crm_parties = [{ affaire_id: AF1, contact_id: C1, role: "vendeur" }, { affaire_id: AF1, contact_id: C2, role: "acquereur" }];
  db.tables.vendeur_acces = [];
}
// Serie 2 (26 dec. 2026) : le lien est rattache a une affaire du bien et a un
// vendeur partie de cette affaire ; plus de saisie de reference.
const creer = (contactId: string) => G.creerAcces(supabaseService(), { bienId: B1, affaireId: AF1, contactId, qui: "admin" }, NOW, { contact: contactParId } as never);
const envoyerLien = (jeton: string, contactId: string, contact: unknown = contactParId) => G.envoyerLien(supabaseService(), { bienId: B1, jeton, affaireId: AF1, contactId, emailVu: Object.values(fiches).find((f) => f.id === contactId)?.email ?? "" }, NOW, { envoyer, contact } as never);

await test("defaut 1 : un contact sans role Vendeur ou Bailleur ne recoit pas de lien", async () => {
  poserBien();
  const r = await creer(C2);
  assert.equal(r.ok, false, "un acheteur de l'affaire ne doit pas recevoir l'acces au suivi du bien");
  assert.equal(db.tables.vendeur_acces.length, 0);
});

await test("defaut 1 : aucun choix par defaut, le nom et l'adresse sont montres avant la creation", async () => {
  poserBien();
  const c = await G.choixDestinataires(supabaseService(), B1, { contact: contactParId } as never);
  assert.ok(c.ok, "choix lisible");
  if (!c.ok) return;
  const v = c.affaires.flatMap((a) => a.vendeurs);
  assert.equal(v.length, 1, "seul le vendeur partie de l'affaire est propose");
  assert.equal(v[0].nom, "Client Exemple 1");
  assert.equal(v[0].email, "exemple1@domaine-test.lu");
  assert.equal(db.tables.vendeur_acces.length, 0, "rien n'est cree a l'affichage");
});

await test("defaut 1 : a l'envoi, le destinataire est reverifie ; dans le doute, rien ne part", async () => {
  poserBien();
  const r = await creer(C1);
  assert.ok(r.ok, "creation pour le bon vendeur");
  const jeton = (r as { jeton: string }).jeton;
  assert.equal((await envoyerLien(jeton, C2)).ok, false, "autre destinataire attendu");
  db.tables.properties[0].mandate_type = "simple";
  assert.equal((await envoyerLien(jeton, C1)).ok, false, "mandat change depuis la creation");
  poserBien();
  const r2 = await creer(C1);
  const j2 = (r2 as { jeton: string }).jeton;
  assert.equal((await envoyerLien(j2, C1, async () => undefined)).ok, false, "fiche illisible : doute");
  fiches["C-2026-0001"].fusionne_dans = C2;
  assert.equal((await envoyerLien(j2, C1)).ok, false, "fiche fusionnee");
  fiches["C-2026-0001"].fusionne_dans = null;
  assert.equal(mails.length, 0, "aucun e-mail dans le doute");
  assert.deepEqual(await envoyerLien(j2, C1), { ok: true });
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, "exemple1@domaine-test.lu");
});

// ---------------------------------------------------------------- 2. relances

const compter = (s: string, x: string) => s.split(x).length - 1;

await test("defaut 2 : relance proposee avec une seule salutation et une seule formule de fin (trois langues)", async () => {
  for (const lang of ["fr", "en", "de"] as const) {
    for (const palier of ["annee_3m", "parti_3m"] as const) {
      const { corps } = await V.texteRelance(palier, lang, "Mamer");
      const m = emailClient({ lang, corps });
      assert.equal(compter(m.text, TEXTES_EMAIL.salutations.sans_civilite[lang]), 1, `${lang} ${palier} : salutation`);
      assert.equal(compter(m.text, TEXTES_EMAIL.formule_fin[lang]), 1, `${lang} ${palier} : formule de fin`);
    }
  }
});

const est = (n: number) => ({
  id: ID(n), status: "new", locale: "fr", created_at: "2026-06-20T10:00:00.000Z", contact_name: `Client Exemple ${n}`, contact_email: `exemple${n}@domaine-test.lu`, contact_phone: "+352 000 000 001",
  inputs: { commune: "Mamer", delaiVente: "annee", relanceAccord: true, relanceAccordLe: "2026-06-20T10:00:00.000Z" },
});
const relances: unknown[] = [];
const envoyeurRelance = (async (m: unknown) => { relances.push(m); return { ok: true }; }) as never;
const empreinte = (e: string) => `empreinte-${e}`;

await test("defaut 2 : une relance mal formee est refusee, rien ne part et rien n'est note", async () => {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.missing.clear();
  db.tables.estimation_requests = [est(2)];
  const a = { id: ID(2), palier: "annee_3m" as const, objet: "Votre projet immobilier", qui: "admin" };
  const mauvais = [
    "Bonjour,\n\nVotre projet a-t-il avance ? Nous pouvons passer voir votre bien.\n\nBien cordialement,\nMAPA Property",
    "Votre projet a-t-il avance ? Nous pouvons passer voir votre bien a {commune}.",
    "Guten Tag,\n\nIst Ihr Projekt vorangekommen? Wir kommen gerne vorbei.",
    "Votre projet a-t-il avance ? Nous pouvons passer voir votre bien.\n\nKind regards,\nMAPA Property",
  ];
  for (const corps of mauvais) assert.notEqual(await V.envoyerRelance(supabaseService(), { ...a, corps }, NOW, envoyeurRelance, empreinte), "ok", corps.slice(0, 30));
  assert.equal(relances.length, 0, "rien n'est parti");
  assert.equal((db.tables.vendeurs_relances ?? []).length, 0, "rien n'est note comme envoye");
  assert.equal(await V.envoyerRelance(supabaseService(), { ...a, corps: "Votre projet a-t-il avance ? Nous pouvons passer voir votre bien a Mamer." }, NOW, envoyeurRelance, empreinte), "ok");
  assert.equal(relances.length, 1);
});

// --------------------------------------------------------------------- 3. IA

type Corps = { messages?: { content: string }[]; system?: unknown };
const envoyes: string[] = [];
const fetcher = (async (_u: string, init: RequestInit) => {
  envoyes.push(String(init.body));
  const b = JSON.parse(String(init.body)) as Corps;
  const texte = (b.messages ?? []).map((m) => (typeof m.content === "string" ? m.content : JSON.stringify(m.content))).join("\n");
  return new Response(JSON.stringify({ content: [{ type: "text", text: texte }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200 });
}) as never;
// Serie 2 : une annonce ne part qu'avec l'accord de Julien pour ce texte.
process.env.CRON_SECRET ??= "secret-de-test-sans-valeur";
const { preparerEnvoi } = await import("@/lib/ia/passerelle");
const { signerAccord } = await import("@/lib/ia/accord");
const accordDe = async (champs: Record<string, string>) => {
  const p = await preparerEnvoi({ fonction: "traduction", champs });
  return p.ok ? (signerAccord(p.empreinte) ?? undefined) : undefined;
};
const traduire = async (description: string) =>
  appelerIA({ fonction: "traduction", champs: { langue: "en", description }, accord: await accordDe({ langue: "en", description }), composer: (p) => ({ consigne: "Traduire en anglais.", messages: [{ role: "user", content: p.description }] }), maxTokens: 200 }, { apiKey: "cle-de-test-sans-valeur", fetcher });

await test("defaut 3 : un nom inconnu sans civilite ne part pas vers l'IA, et revient chez nous au retour", async () => {
  envoyes.length = 0;
  // « Appelez », « Le propriétaire » : la barriere bloque l'envoi entier (serie 4).
  assert.equal((await traduire("Appelez Zorbax Quintillon pour visiter. Le propriétaire Vexmarel accepte les offres. Maison lumineuse à Mamer, trois chambres.")).ok, false);
  assert.equal(envoyes.length, 0, "rien ne part");
  // Sans ces formules : l'appel part, le nom est masque, puis remis chez nous.
  const r = await traduire("Maison lumineuse à Mamer, trois chambres. Vexmarel accepte les offres.");
  assert.doesNotMatch(envoyes.join("\n"), /Vexmarel/i, "le nom ne doit pas sortir");
  assert.equal(envoyes.length, 1, "appel fait");
  assert.ok(r.ok, "appel fait");
  assert.match((r as { text: string }).text, /Vexmarel/, "le nom est remis chez nous au retour");
  assert.match(envoyes.join("\n"), /Mamer/, "les lieux connus restent lisibles");
});

await test("defaut 3 : texte libre dont le nettoyage n'est pas sur : appel bloque, rien ne part", async () => {
  envoyes.length = 0;
  const r = await traduire("Zorbax Quintillon Vexmarel Plindor Trastagne Bolveric Kestrami Ulmavent Drovaski Pelmorin.");
  assert.equal(r.ok, false, "bloque");
  assert.equal(envoyes.length, 0, "aucun envoi dans le doute");
});

// ------------------------------------------------- defauts 15 et 17 (moins graves)

await test("defaut 15 : « 3 Zimmer » et « klein » restent des mots ; « Herr Zimmer » reste masque", async () => {
  const { nettoyerTexteVisiteur } = await import("@/lib/ia/nettoyage");
  const { vocabulaireDuSite } = await import("@/lib/ia/vocabulaire");
  const voc = await vocabulaireDuSite();
  const r = nettoyerTexteVisiteur("Wir suchen 3 Zimmer, klein aber hell, in Mamer", voc);
  assert.match(r, /3 Zimmer/); assert.match(r, /klein/); assert.match(r, /Mamer/);
  assert.doesNotMatch(nettoyerTexteVisiteur("Ich bin Herr Zimmer und Frau Klein", voc), /Zimmer|Klein/);
});

await test("defaut 17 : un texte brut glisse dans la consigne ou les messages est reconnu, rien ne part", async () => {
  envoyes.length = 0;
  const brut = "Je cherche une maison, appelez Zorbax au plus vite";
  const r1 = await appelerIA({ fonction: "recherche", champs: { phrase: brut }, composer: () => ({ consigne: "Rechercher.", messages: [{ role: "user", content: brut }] }), maxTokens: 50 }, { apiKey: "cle-de-test-sans-valeur", fetcher });
  assert.equal(r1.ok, false, "texte de visiteur glisse tel quel");
  const annonce = "Maison lumineuse à Mamer. Le propriétaire Vexmarel accepte les offres.";
  const r2 = await appelerIA({ fonction: "traduction", champs: { langue: "en", description: annonce }, accord: await accordDe({ langue: "en", description: annonce }), composer: (p) => ({ consigne: `Traduire : ${annonce}`, messages: [{ role: "user", content: p.description }] }), maxTokens: 50 }, { apiKey: "cle-de-test-sans-valeur", fetcher });
  assert.equal(r2.ok, false, "annonce glissee dans la consigne");
  assert.equal(envoyes.length, 0);
});

await test("defaut 10 : adresse exacte, numero et rue exiges, aussi cote serveur", async () => {
  const { adresseValide } = await import("@/lib/estimation/estimate-questionnaire-logic");
  const { nettoyerProjetVente } = await import("@/lib/crm/vendeurs-projet");
  for (const x of ["Centre", "Belair", "Mamer", "rue", "12"]) assert.equal(adresseValide(x), false, x);
  for (const x of ["12 rue de l'Exemple", "Exemplerstrooss 4", "4A, route d'Exemple"]) assert.equal(adresseValide(x), true, x);
  assert.equal(adresseValide("rue des Champs"), false, "maison sans numero");
  assert.equal(adresseValide("rue des Champs", true), true, "terrain : la voie suffit");
  assert.equal(adresseValide("Centre", true), false, "terrain : « Centre » ne suffit pas");
  const b: Record<string, unknown> = { type: "maison", adresseBien: "Centre" };
  nettoyerProjetVente(b);
  assert.equal(b.adresseBien, undefined);
  const { readFileSync } = await import("node:fs");
  const route = readFileSync(new URL("../app/api/estimate/route.ts", import.meta.url), "utf8");
  // Seule exception (a497790, 27 dec. 2026) : l'immeuble de rapport sur dossier,
  // les deux conditions ensemble, lues juste avant le refus.
  assert.match(route, /nettoyerProjetVente\(body\);\n(?:\s*\/\/[^\n]*\n)*\s*const surDossier = body\.type === "immeuble" && body\.dossier === true;\n\s*\/\/[^\n]*\n\s*if \(!surDossier && !body\.adresseBien\) return NextResponse\.json\(\{ error: "invalid_payload", field: "adresseBien"/, "la route refuse sans adresse valable");
  assert.equal(route.match(/surDossier =[^=]/g)?.length, 1, "exception definie une seule fois");
});

await test("defaut 6 : avertissement sur la fiche du bien quand des contacts attendent l'avant-premiere", async () => {
  // 28 dec. 2026 : le bloc de la fiche est affiche pour de vrai (avant, le
  // controle cherchait une ligne exacte du code, deplacee par 638e7d2).
  const { as } = await import("./test-helpers/fake-next");
  const { rendre, texteDe } = await import("./test-helpers/mini-rendu");
  const { CompatiblesBien } = await import("@/app/admin/properties/[id]/_compatibles/CompatiblesBien");
  const contact = (n: number, accord: boolean | null) => ({
    id: ID(600 + n), reference: `C-2026-060${n}`, type_contact: "personne_physique", langue: "fr", projet: "achat", types_bien: ["maison"], communes: ["Mamer"], roles: ["acheteur"],
    consentement_offres: accord, fusionne_dans: null, cree_le: "2026-12-20T10:00:00.000Z",
  });
  const poser = (accords: (boolean | null)[]) => {
    for (const k of Object.keys(db.tables)) delete db.tables[k];
    db.missing.clear();
    db.tables.properties = [{ id: B1, reference: "REF-EX-1", title_fr: "Maison exemple", city: "Mamer", city_commune: "Mamer", country: "LU", price: 900000, bedrooms: 3, property_type: "maison-individuelle", transaction: "sale", is_published: false }];
    db.tables.crm_contacts = accords.map((a, i) => contact(i + 1, a));
    db.tables.bien_avant_premiere = [];
  };
  const { default: fr } = await import("../messages/fr.json", { with: { type: "json" } });
  const { typographie } = await import("@/lib/format/typographie");
  const { createTranslator } = await import("next-intl");
  const attendu = (n: number) => typographie(createTranslator({ locale: "fr", messages: fr as never })("admin_avant_premiere.avertissement_sans_avant_premiere" as never, { n } as never));
  const bandes = async (publie: boolean) => {
    const element = await CompatiblesBien({ bienId: B1, publie });
    const r = rendre(() => element);
    const titres = r.tous((x) => x.type === "h2").map(texteDe).join(" ");
    return { titres, jaunes: r.tous((x) => x.type === "p" && x.props.className === "k-band k-band-jaune").map(texteDe) };
  };
  const { readFileSync } = await import("node:fs");
  const page = readFileSync(new URL("../app/admin/properties/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /<CompatiblesBien\s+bienId=/, "le bloc est pose sur la fiche du bien");
  as("admin");
  try {
    poser([true, true, null, false]);
    const v = await bandes(false);
    assert.match(v.titres, /4/, "les quatre contacts correspondent au bien");
    assert.deepEqual(v.jaunes, [attendu(2)], "deux contacts ont donne leur accord : le texte entier, avec leur nombre");
    assert.deepEqual((await bandes(true)).jaunes, [], "bien publie : plus d'avertissement");
    poser([null, false]);
    assert.deepEqual((await bandes(false)).jaunes, [], "personne n'a donne son accord : pas d'avertissement");
    poser([true]);
    db.tables.bien_avant_premiere = [{ id: ID(701), bien_id: B1, envoi_id: null, publier_apres: "2026-12-27T09:00:00.000Z", statut: "en_attente" }];
    assert.ok(!(await bandes(false)).jaunes.includes(attendu(1)), "avant-premiere deja en cours : pas d'avertissement");
  } finally {
    as("anonymous");
  }
});

console.log(`\n${ok} OK, ${ko} ECHEC`);
if (ko) process.exit(1);
