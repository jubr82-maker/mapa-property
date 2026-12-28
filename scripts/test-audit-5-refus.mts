// Audit du 28 dec. 2026, lot 5 : aucun e-mail a une personne qui a refuse.
//  - G1 : l'e-mail « affinage » d'une estimation ;
//  - G2 : « Proposer » un bien depuis la fiche d'un contact.
// Les vraies actions serveur s'executent en memoire : fausse session, fausse
// base, faux envoi SMTP. Personnes inventees, aucun reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-5-refus.mts
import { as } from "./test-helpers/fake-next";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { lignesTarifs } from "./test-helpers/tarifs";
import { strict as assert } from "node:assert";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const racine = join(import.meta.dirname, "..");
const lire = (p: string) => readFileSync(join(racine, p), "utf8");
const vraiLog = console.log;
const muet = () => {};
Object.assign(console, { log: muet, info: muet, warn: muet, error: muet });
let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    ok++;
    vraiLog(`PASS ${nom}`);
  } catch (e) {
    ko++;
    vraiLog(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 700) : e}`);
  }
};

for (const k of ["OUTLOOK_BROUILLONS_ACTIF", "NEXT_PUBLIC_SITE_URL", "VERCEL_ENV"]) delete process.env[k];
const CLE = randomBytes(32).toString("base64");
process.env.FIELD_ENCRYPTION_KEY = CLE;
Object.assign(process.env, { SMTP_HOST: "smtp.fictif.invalid", SMTP_PORT: "465", SMTP_USER: "fictif", SMTP_PASSWORD: "fictif" });

type Ligne = Record<string, unknown>;
const db = installFakeSupabase({
  estimation_requests: [], estimation_envois: [], reglages_prix: lignesTarifs(), email_log: [], email_preferences: [], security_journal: [],
  crm_contacts: [], crm_historique: [], crm_demandes: [], crm_parties: [], crm_affaires: [], journal_acces_conformite: [], email_envois: [], email_envoi_destinataires: [], properties: [],
});
db.unique.estimation_envois = "estimation_id,genre";
db.unique.email_preferences = "email";
const envois: { to: unknown }[] = [];
(createRequire(import.meta.url)("nodemailer") as { createTransport: () => unknown }).createTransport = () => ({ sendMail: async (m: { to: unknown }) => void envois.push(m) });

const { sendRefinement } = await import("../app/admin/estimations/actions");
const C = await import("../lib/crm/contacts");
const { supabaseService } = await import("../lib/supabase-service");
const svc = supabaseService();
const LANGUES = ["fr", "en", "de"] as const;
const messages = Object.fromEntries(LANGUES.map((l) => [l, JSON.parse(lire(`messages/${l}.json`))]));
const TIRETS = /[\u2013\u2014]/;

let numero = 100;
/** Contact invente : reference et identifiant poses comme par la vraie base. */
db.defauts.crm_contacts = () => ({ id: randomUUID(), reference: `C-2026-${String(++numero).padStart(4, "0")}`, cree_le: new Date().toISOString(), fusionne_dans: null });
const creer = async (o: { email: string | null; accord: boolean | null; langue?: "fr" | "en" | "de" | "lb" }): Promise<Ligne> => {
  const r = await C.enregistrerContact(svc, "test", { type_contact: "personne_physique", nom: `Exemple ${numero}`, prenom: "Client", telephone: `+352 621 000 ${numero}`, email: o.email, langue: o.langue ?? "fr", roles: ["acheteur"], communes: ["Mamer"], consentement_offres: o.accord });
  if (!r.ok) throw new Error(`creation refusee : ${r.erreur}`);
  return db.tables.crm_contacts.find((c) => c.reference === r.valeur.reference)!;
};
const vider = () => {
  as("admin");
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  envois.length = 0;
  db.missing.clear();
  for (const t of ["crm_contacts", "crm_historique", "crm_affaires", "crm_parties", "email_preferences", "estimation_envois", "estimation_requests", "email_log"]) db.tables[t] = [];
};

// ---------------------------------------------------------------------------
// G1 : e-mail « affinage »
// ---------------------------------------------------------------------------
const ID = "00000000-0000-4000-8000-0000000000e5";
const ADRESSE = "exemple.refus@domaine-test.lu";
const estimation = () => {
  vider();
  db.tables.estimation_requests = [{ id: ID, created_at: "2026-12-20T10:00:00Z", contact_email: ADRESSE, consent: true, locale: "fr", refinement_sent_at: null, inputs: { type: "appartement", commune: "Mamer", livingSurface: 85, delaiVente: "3_mois" } }];
};
/** Rien n'est parti, rien n'est reserve, rien n'est note. */
const rienParti = () => {
  assert.equal(envois.length, 0, "aucun e-mail");
  assert.equal(db.tables.estimation_envois.length, 0, "aucun envoi reserve");
  assert.equal(db.tables.estimation_requests[0].refinement_sent_at, null, "aucune date d'envoi");
};

await test("G1 temoin : personne sans refus, un e-mail part", async () => {
  estimation();
  const r = await sendRefinement(ID);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(envois.length, 1);
});
await test("G1 : desinscrite par le lien de l'e-mail, rien ne part (adresse ecrite avec des majuscules comprise)", async () => {
  estimation();
  db.tables.estimation_requests[0].contact_email = "Exemple.Refus@Domaine-Test.lu";
  db.tables.email_preferences = [{ email: ADRESSE, token: "x".repeat(32), topics: [], unsubscribed_all: true }];
  assert.deepEqual(await sendRefinement(ID), { ok: false, reason: "opted_out" });
  rienParti();
});
await test("G1 : refus note dans la fiche du contact, rien ne part", async () => {
  estimation();
  await creer({ email: ADRESSE, accord: false });
  assert.deepEqual(await sendRefinement(ID), { ok: false, reason: "opted_out" });
  rienParti();
});
await test("G1 : verification impossible (preferences, contacts ou cle), rien ne part et l'admin le sait", async () => {
  for (const table of ["email_preferences", "crm_contacts"]) {
    estimation();
    db.missing.add(table);
    assert.deepEqual(await sendRefinement(ID), { ok: false, reason: "refusal_unreadable" }, table);
    rienParti();
  }
  estimation();
  delete process.env.FIELD_ENCRYPTION_KEY;
  const sansCle = await sendRefinement(ID);
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  assert.deepEqual(sansCle, { ok: false, reason: "refusal_unreadable" }, "cle absente");
  rienParti();
});
await test("G1 : la verification se fait juste avant l'envoi, apres la lecture des tarifs", async () => {
  estimation();
  db.calls.length = 0;
  await sendRefinement(ID);
  const rang = (c: string) => db.calls.indexOf(c);
  assert.ok(rang("reglages_prix:GET") >= 0 && rang("crm_contacts:GET") > rang("reglages_prix:GET"), db.calls.join(" "));
  assert.ok(db.calls.findIndex((c) => c.startsWith("estimation_envois:")) > rang("crm_contacts:GET"), db.calls.join(" "));
});
await test("G1 : les deux motifs ont un message clair dans les trois langues", () => {
  for (const l of LANGUES) for (const k of ["opted_out", "refusal_unreadable"]) {
    const m = messages[l].admin_estimations.refinement[k];
    assert.ok(typeof m === "string" && m.length > 30 && !TIRETS.test(m), `${l} ${k}`);
  }
  assert.ok(lire("app/admin/estimations/[id]/EstimationDetailClient.tsx").includes("t(`refinement.${res.reason}`)"), "l'ecran affiche le motif");
});

// ---------------------------------------------------------------------------
// G2 : « Proposer » un bien depuis la fiche d'un contact
// ---------------------------------------------------------------------------
const { proposerBienAction } = await import("../app/admin/contacts/actions");
const BIEN = "B-2026-0031";
type Reponse = { ok: boolean; erreur?: string; mailto?: string | null };
const proposer = async (c: Ligne, bien = BIEN) => (await proposerBienAction({ reference: String(c.reference), bien })) as Reponse;
const departBien = () => {
  vider();
  db.tables.properties = [
    { id: "p-1", reference: BIEN, title_fr: "Maison fictive", title_en: "Fictional house", title_de: "Fiktives Haus", city: "Mamer", country: "LU", price: 900000, bedrooms: 4, property_type: "maison", transaction: "sale", is_published: true, archived_at: null },
    { id: "p-2", reference: "B-2026-0032", title_fr: "Bien retire", is_published: false },
  ];
};
/** Refus : code attendu, aucun message prepare, rien dans l'historique. */
const refuse = (r: Reponse, code: string, ou = "") => {
  assert.deepEqual(r, { ok: false, erreur: code }, ou);
  assert.equal(db.tables.crm_historique.length, 0, `historique vide ${ou}`);
};

await test("G2 : contact en refus, accord inconnu, ou desinscrit par le lien d'un e-mail : refuse par le serveur, rien n'est note", async () => {
  departBien();
  refuse(await proposer(await creer({ email: "exemple.a@domaine-test.lu", accord: false })), "refus");
  refuse(await proposer(await creer({ email: "exemple.b@domaine-test.lu", accord: null })), "sans_accord");
  db.tables.email_preferences = [{ email: "exemple.c@domaine-test.lu", token: "y".repeat(32), topics: [], unsubscribed_all: true }];
  refuse(await proposer(await creer({ email: "exemple.c@domaine-test.lu", accord: true })), "refus", "desinscrit");
  refuse(await proposer(await creer({ email: null, accord: null })), "sans_accord", "sans adresse");
});
await test("G2 : meme regle que les campagnes : client sans accord accepte, client en refus et contact de plus de 3 ans refuses", async () => {
  departBien();
  const vieux = await creer({ email: "exemple.d@domaine-test.lu", accord: true });
  Object.assign(vieux, { cree_le: "2020-01-01T00:00:00Z", consentement_le: "2020-01-01" });
  refuse(await proposer(vieux), "plus_de_3_ans");
  const nonClient = await creer({ email: "exemple.e@domaine-test.lu", accord: false });
  nonClient.client_mapa = true;
  refuse(await proposer(nonClient), "refus", "client en refus");
  const client = await creer({ email: "exemple.f@domaine-test.lu", accord: null });
  client.client_mapa = true;
  assert.equal((await proposer(client)).ok, true);
});
await test("G2 : verification impossible (preferences, fiches, cle) ou lien impossible a creer : rien n'est prepare", async () => {
  for (const table of ["email_preferences", "crm_contacts"]) {
    departBien();
    const c = await creer({ email: "exemple.g@domaine-test.lu", accord: true });
    db.missing.add(table);
    refuse(await proposer(c), "verification_impossible", table);
  }
  departBien();
  const c = await creer({ email: "exemple.g@domaine-test.lu", accord: true });
  delete process.env.FIELD_ENCRYPTION_KEY;
  const sansCle = await proposer(c);
  process.env.FIELD_ENCRYPTION_KEY = CLE;
  refuse(sansCle, "verification_impossible", "cle absente");
  // La lecture marche, mais le jeton du lien ne peut pas s'ecrire.
  const base = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request, i?: RequestInit) => (String(u instanceof Request ? u.url : u).includes("/email_preferences") && i?.method === "POST" ? new Response(JSON.stringify({ code: "53100", message: "panne" }), { status: 500 }) : base(u, i))) as typeof fetch;
  const sansLien = await proposer(c);
  globalThis.fetch = base;
  refuse(sansLien, "lien_desinscription");
});
await test("G2 : accord donne : message dans la langue du contact, avec SON lien de desinscription, puis une ligne d'historique", async () => {
  const attendu = {
    fr: { titre: "Maison fictive", debut: "Bonjour,", page: "fr", lien: "me désinscrire" },
    en: { titre: "Fictional house", debut: "Hello,", page: "en", lien: "unsubscribe" },
    de: { titre: "Fiktives Haus", debut: "Guten Tag,", page: "de", lien: "abmelden" },
    lb: { titre: "Maison fictive", debut: "Bonjour,", page: "fr", lien: "me désinscrire" },
  } as const;
  for (const langue of ["fr", "en", "de", "lb"] as const) {
    departBien();
    const a = attendu[langue];
    const r = await proposer(await creer({ email: `exemple.${langue}+x@domaine-test.lu`, accord: true, langue }));
    assert.ok(r.ok && typeof r.mailto === "string", `${langue} ${JSON.stringify(r)}`);
    const m = new URL(r.mailto!);
    const params = new URLSearchParams(m.search.slice(1).replace(/\+/g, "%2B"));
    const corps = params.get("body") ?? "";
    const { token } = db.tables.email_preferences[0] as { token: string };
    assert.equal(decodeURIComponent(m.pathname), `exemple.${langue}+x@domaine-test.lu`);
    assert.ok((params.get("subject") ?? "").includes(BIEN), langue);
    assert.ok(corps.startsWith(a.debut) && corps.includes(a.titre), `${langue} : ${corps.slice(0, 120)}`);
    assert.ok(corps.trimEnd().endsWith(`: https://mapaproperty.lu/${a.page}/preferences-email/${token}`) && corps.includes(a.lien), `${langue} : ${corps.slice(-200)}`);
    assert.ok(!/suite à votre demande|following your request|aufgrund Ihrer Anfrage/.test(corps), `${langue} : aucune phrase fausse`);
    assert.ok(!TIRETS.test(r.mailto! + corps) && !/\n{3,}|[{}]/.test(corps), langue);
    assert.equal(db.tables.crm_historique.length, 1, langue);
  }
});
await test("G2 : accord sans adresse : ligne d'historique, aucun message ; bien retire du site : refuse", async () => {
  departBien();
  const c = await creer({ email: null, accord: true });
  refuse(await proposer(c, "B-2026-0032"), "bien");
  assert.deepEqual(await proposer(c), { ok: true, mailto: null });
  assert.equal(db.tables.crm_historique.length, 1);
});
await test("G2 : ecran : raison ecrite et aucun bouton en cas de refus ; le message n'est plus construit dans la page", async () => {
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { AppRouterContext } = await import("next/dist/shared/lib/app-router-context.shared-runtime");
  const { NextIntlClientProvider } = createRequire(import.meta.url)("next-intl") as typeof import("next-intl");
  const { FicheView } = await import("../app/admin/contacts/_components/FicheView");
  const rien = () => {};
  const biens = { non_situes: 0, biens: [{ reference: BIEN, titre: "Maison fictive", commune: "Mamer", prix: 900000, chambres: 4, score: 90, au_dessus_pct: null, distance_km: 1 }] };
  const fiche = (l: string, accord: boolean | null, refus?: string | null) => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: l, messages: messages[l], timeZone: "Europe/Luxembourg" } as never, createElement(AppRouterContext.Provider, { value: { back: rien, forward: rien, refresh: rien, push: rien, replace: rien, prefetch: rien } as never }, createElement(FicheView, {
    contact: { reference: "C-2026-0142", nom: "Exemple", prenom: "Client", type_contact: "personne_physique", langue: "fr", roles: ["acheteur"], telephone: null, email: "exemple@domaine-test.lu", adresse: null, projet: "achat", types_bien: [], communes: [], chambres_min: null, budget_min: null, budget_max: null, options_bien: [], prochaine_action: null, prochaine_action_le: null, consentement_offres: accord, consentement_le: null, source: null, reference_externe: null, origine_table: null, charge_par: null },
    historique: [], biens: { memePays: biens, tousPays: biens }, doublons: [], conformite: { kyc: "aucun", piece_fichiers: 0, fin_conservation: null }, fusions: [], typesEchange: [], maintenantIso: "2026-12-28T10:00:00Z", sql50: true, cle: true, illisible: false, ...(refus === undefined ? {} : { propositionRefus: refus }),
  } as never)))).replace(/&#x27;/g, "'");
  for (const l of LANGUES) {
    const t = messages[l].admin_contacts;
    const bouton = `>${t.proposer}</button>`;
    assert.ok(fiche(l, true, null).includes(bouton), `${l} : bouton present`);
    for (const code of ["refus", "sans_accord", "plus_de_3_ans", "anonymise", "verification_impossible", "lien_desinscription"]) {
      const phrase = t.erreurs[code];
      assert.ok(typeof phrase === "string" && phrase.length > 30 && !TIRETS.test(phrase), `${l} ${code}`);
      const h = fiche(l, true, code);
      const espaces = (s: string) => s.replace(/[\u00a0\u202f]/g, " ");
      assert.ok(!h.includes(bouton) && espaces(h.replace(/<[^>]+>/g, "")).includes(espaces(phrase)), `${l} ${code} : raison ecrite, pas de bouton`);
    }
    // Verdict du serveur absent : ferme sans accord.
    for (const accord of [false, null]) assert.ok(!fiche(l, accord).includes(bouton), `${l} accord ${accord}`);
  }
  assert.ok(!/emailClient|mail_bien_|subject=/.test(lire("app/admin/contacts/_components/FicheView.tsx") + lire("app/admin/contacts/_components/FicheActions.tsx")));
  assert.ok(/propositionRefus=\{/.test(lire("app/admin/contacts/[ref]/page.tsx")) && /verifierProposition\(svc,/.test(lire("app/admin/contacts/[ref]/page.tsx")), "la page demande la decision au serveur");
});

await test("aucun appel reseau exterieur",() => assert.deepEqual(db.blocked, []));

vraiLog(`\n${ok} OK, ${ko} ECHEC`);
process.exit(ko ? 1 : 0);
