// Chantier 2A (dec. 2026) : tests d'attaque cote code (la partie base de
// donnees est dans supabase/sql/49b_test_attaque_conformite.sql, a lancer par
// Julien). Sans reseau.
//  - un non-admin ne lit rien : chaque entree serveur de la conformite
//    verifie l'admin en premier, aucune page publique ne touche ces tables ;
//  - une alerte n'est lisible que par les deux responsables ;
//  - aucun champ personnel n'arrive a l'IA.
// Lancement : node --import tsx scripts/test-chantier2a-attaque.mts
import { strict as assert } from "node:assert";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { claudeRequestBody } from "../lib/claude/client";
import { preparerContact, sceller } from "../lib/conformite/chiffrement";
import { ouvrirAlerte, alerteOuverteSurAffaire } from "../lib/conformite/donnees";
import { listeVersIA, texteVersIA, versIA } from "../lib/conformite/versia";

let ok = 0;
let ko = 0;
const test = async (name: string, fn: () => Promise<void> | void) => {
  try {
    await fn();
    ok++;
    console.log(`OK   ${name}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${name}\n     ${e instanceof Error ? e.message : String(e)}`);
  }
};
process.env.FIELD_ENCRYPTION_KEY = randomBytes(32).toString("base64");

const walk = (dir: string): string[] =>
  !existsSync(dir) ? [] : readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(e) ? [p] : [];
  });
const lire = (f: string) => readFileSync(f, "utf8");
const TABLES = ["crm_contacts", "crm_affaires", "crm_parties", "kyc_dossiers", "kyc_beneficiaires", "kyc_pieces", "kyc_filtrages", "kyc_alertes", "sanctions_listes", "sanctions_entrees", "conformite_reglages", "registre_", "journal_acces_conformite", "envois_documents_client"];

await test("aucune page publique, route publique ou composant ne touche les tables de conformite", () => {
  const fichiers = [...walk("app"), ...walk("components")].filter((f) => !f.startsWith("app/admin/") && !f.startsWith("app/api/admin/") && f !== "app/api/cron/sanctions/route.ts");
  const fautifs = fichiers.filter((f) => TABLES.some((t) => new RegExp(`["'\`]${t}`).test(lire(f))) || /@\/lib\/conformite\//.test(lire(f)));
  assert.deepEqual(fautifs, []);
});

await test("chaque action serveur et route de la conformite verifie l'admin (ou le secret du cron) en premier", () => {
  // Chantier 2B : les pages (page.tsx) et composants d'ecran sont gardes par
  // le gabarit de l'admin ; on verifie ici les actions serveur ("use server")
  // et les routes, partout dans l'admin du CRM et de la conformite.
  const entrees = [...walk("app/admin/conformite"), ...walk("app/api/admin/conformite"), ...walk("app/admin/contacts"), ...walk("app/admin/affaires"), "app/api/cron/sanctions/route.ts"].filter(
    (f) => f.endsWith("route.ts") || /^\s*["']use server["']/m.test(lire(f).split("\n").slice(0, 3).join("\n")),
  );
  assert.ok(entrees.length >= 3);
  for (const f of entrees) {
    const src = lire(f);
    const fonctions = [...src.matchAll(/export async function (\w+)\s*\(/g)];
    assert.ok(fonctions.length > 0, f);
    for (const m of fonctions) {
      const corps = src.slice(m.index!);
      const garde = Math.min(...["requireAdmin()", "requireAdminRoute()", "isAuthorizedCron("].map((g) => (corps.indexOf(g) < 0 ? Infinity : corps.indexOf(g))));
      const premiere = Math.min(...["supabaseService()", ".from(", "sendMail(", "fetch(", "chargerAffaire("].map((g) => (corps.indexOf(g) < 0 ? Infinity : corps.indexOf(g))));
      assert.ok(garde < premiere, `${f} ${m[1]}`);
    }
  }
});

await test("aucun client Supabase du navigateur ni cle publique dans la conformite", () => {
  for (const f of walk("lib/conformite")) {
    const src = lire(f);
    assert.ok(!/^\s*["']use client["']/.test(src), f);
    assert.ok(!/NEXT_PUBLIC_SUPABASE_ANON_KEY|createBrowserClient/.test(src), f);
  }
});

await test("blocage applique : le statut signe passe seulement par l'action qui verifie la regle de blocage", () => {
  const src = lire("app/admin/conformite/actions.ts");
  const corps = src.slice(src.indexOf("export async function changerStatutAffaireAction"));
  const i = (x: string) => corps.indexOf(x);
  assert.ok(i("requireAdmin()") > 0 && i("requireAdmin()") < i("supabaseService()"));
  assert.ok(i("blocageAffaire(") > 0 && i("blocageAffaire(") < i('.update({ statut'));
  assert.ok(/if \(raisons\.length\) return/.test(corps));
  const ecrivains = [...walk("app"), ...walk("lib")].filter((f) => /from\(["']crm_affaires["']\)\s*\.update\(/.test(lire(f)));
  // 2B : les affaires mettent a jour leurs controles et leur cloture par une
  // liste fermee de colonnes, sans jamais le statut.
  assert.deepEqual(ecrivains.sort(), ["app/admin/affaires/actions.ts", "app/admin/conformite/actions.ts"].filter((f) => ecrivains.includes(f) || f.includes("conformite")));
  if (ecrivains.includes("app/admin/affaires/actions.ts")) {
    const aff = lire("app/admin/affaires/actions.ts");
    const permis = aff.match(/const permis = \[([^\]]*)\]/);
    assert.ok(permis && !/statut/.test(permis[1]), "liste fermee de colonnes sans statut");
    assert.ok(!/\.update\(\{[^}]*statut/.test(aff), "aucune mise a jour du statut dans les affaires");
  }
});

// Fausse base : lignes en memoire, journal capture.
const base = (reglages: { responsable_email: string | null; suppleant_email: string | null }) => {
  const journal: Record<string, unknown>[] = [];
  let lectures = 0;
  const chaine = (table: string) => {
    const q: Record<string, unknown> = {};
    const api = {
      select: () => api,
      eq: () => api,
      maybeSingle: async () => {
        if (table === "conformite_reglages") return { data: reglages, error: null };
        if (table === "kyc_alertes") {
          lectures++;
          return { data: sceller("kyc_alertes", { id: "x", reference: "AL-2026-001", faits: "Faits fictifs" }), error: null };
        }
        return { data: null, error: null };
      },
      insert: async (row: Record<string, unknown>) => {
        if (table === "journal_acces_conformite") journal.push(row);
        return { error: null };
      },
      then: undefined,
      ...q,
    };
    return api;
  };
  const svc = { from: (t: string) => chaine(t) } as unknown as SupabaseClient;
  return { svc, journal, lectures: () => lectures };
};

await test("alerte : un admin qui n'est ni responsable ni suppleant est refuse, et le refus est journalise", async () => {
  const b = base({ responsable_email: "responsable@mapagroup.org", suppleant_email: "j.brebion@mapagroup.org" });
  const r = await ouvrirAlerte(b.svc, "admin@mapagroup.org", "x");
  assert.deepEqual(r, { ok: false, erreur: "reserve_responsables" });
  assert.equal(b.lectures(), 0, "aucune lecture de l'alerte");
  assert.equal(b.journal.length, 1);
  assert.equal(b.journal[0].action, "refus");
  assert.equal(await alerteOuverteSurAffaire(b.svc, "admin@mapagroup.org", "a"), undefined);
});

await test("alerte : le suppleant et le responsable l'ouvrent, avec une ligne de journal", async () => {
  for (const qui of ["j.brebion@mapagroup.org", "Responsable@MapaGroup.org"]) {
    const b = base({ responsable_email: "responsable@mapagroup.org", suppleant_email: "j.brebion@mapagroup.org" });
    const r = await ouvrirAlerte(b.svc, qui, "x");
    assert.ok(r.ok, qui);
    assert.equal(r.valeur.faits, "Faits fictifs");
    assert.equal(b.journal.at(-1)?.action, "ouverture");
  }
});

await test("alerte : responsable non renseigne (NULL) -> personne d'autre que le suppleant", async () => {
  const b = base({ responsable_email: null, suppleant_email: "j.brebion@mapagroup.org" });
  assert.equal((await ouvrirAlerte(b.svc, "", "x")).ok, false);
  assert.equal((await ouvrirAlerte(b.svc, "admin@mapagroup.org", "x")).ok, false);
});

// Donnees personnelles fictives, en clair et chiffrees.
const PERSONNES = Array.from({ length: 25 }, (_, i) => ({
  nom: `Exemple ${i}`,
  prenom: `Client`,
  telephone: `+352 621 ${String(100000 + i * 7919).slice(0, 3)} ${String(100 + i)}`,
  email: `aurelie.durand${i}@exemple-client.test`,
  adresse: `${i + 3} rue des Essais, L-4${String(100 + i)} Esch-sur-Alzette`,
  date_naissance: `19${60 + i}-0${(i % 9) + 1}-1${i % 9}`,
  lieu_naissance: `Villefictive${i}`,
  nationalite: "Luxembourgeoise",
  piece: `PX${1000000 + i}`,
}));
const sensibles = (p: (typeof PERSONNES)[number]) => [p.nom, p.prenom, p.email, p.telephone, p.telephone.replace(/\s/g, ""), p.adresse, p.piece, p.lieu_naissance];

await test("IA : aucune donnee personnelle ne sort d'un contact, d'un dossier, d'une partie ou d'une affaire", () => {
  PERSONNES.forEach((p, i) => {
    const ref = `C-2026-${String(i + 1).padStart(4, "0")}`;
    const clair = { id: "u", reference: ref, type_contact: "personne_physique", langue: "fr", ...p };
    const chiffre = { id: "u", reference: ref, type_contact: "personne_physique", langue: "fr", ...preparerContact({ nom: p.nom, prenom: p.prenom, telephone: p.telephone, email: p.email, adresse: p.adresse }) };
    const dossier = { reference: `KYC-2026-${String(i + 1).padStart(4, "0")}`, piece_numero: p.piece, piece_expiration: "2031-01-01", justification_risque: `Client ${p.nom} ${p.prenom}`, ppe_reponse_detail: p.nom, signal_ppe: true, niveau_risque: "eleve" };
    const affaire = { reference: "A-2026-0001", notaire: `Maitre ${p.nom}`, prix: 500000, type_affaire: "vente" };
    const partie = { role: "vendeur", contact: clair, contact_reference: ref };
    const sortie = JSON.stringify([versIA("contact", clair), versIA("contact", chiffre), versIA("dossier", dossier), versIA("affaire", affaire), versIA("partie", partie), listeVersIA("contact", [clair, chiffre])]);
    for (const s of sensibles(p)) assert.ok(!sortie.includes(s), `${s} dans ${sortie.slice(0, 200)}`);
    assert.ok(!/f1:|h1:/.test(sortie));
    assert.ok(sortie.includes(ref));
  });
});

await test("IA : un texte libre qui contient les donnees d'un client connu ne garde que sa reference", () => {
  PERSONNES.forEach((p, i) => {
    const ref = `C-2026-${String(i + 1).padStart(4, "0")}`;
    const connues = [p.nom, p.prenom, p.email, p.telephone, p.adresse].map((valeur) => ({ valeur, reference: ref }));
    const texte = `Rappeler ${p.prenom} ${p.nom} au ${p.telephone} ou ${p.email}, domicile ${p.adresse}, piece ${p.piece}. Dossier A-2026-0001.`;
    const sortie = texteVersIA(texte, connues);
    for (const s of [p.nom, p.prenom, p.email, p.telephone, p.adresse]) assert.ok(!sortie.includes(s), `${s} -> ${sortie}`);
    assert.ok(sortie.includes(ref) && sortie.includes("A-2026-0001"));
  });
});

await test("IA : derniere barriere, toute valeur chiffree ou empreinte est retiree de l'appel a Claude", () => {
  const c = preparerContact({ nom: "Exemple 10", prenom: "Client", telephone: "+352 621 000 010", email: "exemple124@domaine-test.lu" });
  const body = JSON.stringify(claudeRequestBody({ model: "m", system: `Contexte ${JSON.stringify(c)}`, messages: [{ role: "user", content: `voir ${c.nom} ${c.empreinte_email}` }], maxTokens: 10 } as unknown as Parameters<typeof claudeRequestBody>[0]));
  assert.ok(!/f1:[A-Za-z0-9+/=_-]{8,}|h1:[A-Za-z0-9+/=_-]{8,}/.test(body), body.slice(0, 300));
});

await test("IA : les modules de conformite (documents, mail, export, sanctions) n'appellent jamais une IA", () => {
  const fautifs = walk("lib/conformite").filter((f) => f !== "lib/conformite/versia.ts" && /@\/lib\/(claude|elena|chatbot|search\/claude)/.test(lire(f)));
  assert.deepEqual(fautifs, []);
  const appels = [...walk("app"), ...walk("lib")].filter((f) => /api\.anthropic\.com|api\.mistral\.ai|api\.openai\.com|api\.groq\.com/.test(lire(f)));
  assert.deepEqual(appels, ["lib/claude/client.ts"], "un seul point de sortie vers une IA");
});

console.log(`\n${ok} OK, ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
