// Audit du 28 dec. 2026, defaut B12 et regle commune des telephones :
//   - lib/security/mask-pii.ts suit la regle de lib/ia/telephones.ts ;
//   - chatbot_logs (question et reponse) et elena_unanswered ne gardent aucun
//     nom, numero ni adresse d'un visiteur (route du chatbot executee) ;
//   - base des noms illisible : le texte n'est pas garde ;
//   - la copie SQL pii_mask (supabase/manual/83) masque les memes numeros. Le
//     SQL n'est jamais lance : ses regles sont relues et rejouees ici.
// Personnes et numeros inventes, fausse base en memoire, sans reseau.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-3-journal.mts
import "./test-helpers/fake-next";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";

for (const k of ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "TURNSTILE_SECRET_KEY", "ANTHROPIC_API_KEY"]) delete process.env[k];
const db = installFakeSupabase();
const { maskPii } = await import("@/lib/security/mask-pii");
const { viderIndexContacts } = await import("@/lib/ia/contacts-base");
const { resetRateLimitMemory } = await import("@/lib/rate-limit");
const route = await import("@/app/api/chatbot/route");

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  try { await fn(); ok++; console.log(`OK   ${nom}`); } catch (e) { ko++; console.log(`FAIL ${nom}\n     ${e instanceof Error ? e.message : String(e)}`); }
};
for (const n of ["warn", "error"] as const) console[n] = () => {};

const chiffres = (s: string) => s.replace(/\D/g, "");
const SEPARATEURS = [" ", "-", " - ", "/", " / ", ".", ",", ", ", " , ", "\u2013", " \u2014 ", "_", " | ", " : ", "\u00a0", "\n"];
const NUMEROS: string[][] = [["621", "123", "456"], ["691", "000", "001"], ["26", "12", "34", "56"], ["26", "123", "456"], ["51", "23", "45"], ["06", "12", "34", "56", "78"], ["+352", "621", "123", "456"], ["00352", "26", "12", "34", "56"], ["+33", "6", "12", "34", "56", "78"]];
const cas = NUMEROS.flatMap((g) => SEPARATEURS.map((s) => ({ texte: g.join(s), numero: chiffres(g.join("")) }))).concat([{ texte: "261234", numero: "261234" }, { texte: "621123 - 456789", numero: "621123456789" }]);
const fuit = (s: string, numero: string) => { for (let i = 0; i + 6 <= numero.length; i++) if (chiffres(s).includes(numero.slice(i, i + 6))) return true; return false; };
const LISIBLES = ["Je cherche un appartement à 750 000 € de 120 m2", "budget 1 250 000 euros", "Haus in Esch für 900.000 €", "3 bedrooms under 2 500 EUR", "budget 12 500", "entre 450 000 et 621 000 €", "budget 450 000 - 500 000 €", "budget 650000", "terrain de 6,21 ares", "120 m2, 3 chambres, 2 bains"];

const PORTEURS = [(t: string) => `Rappelez-moi au ${t}`, (t: string) => `maison avec jardin ${t} merci`];
/**
 * Limite connue (docs/audit-20261228/etat-lot-3.md) : « 26, 123, 456 », liste
 * qui ne fait que monter, sans mot qui annonce un numero, reste une liste.
 */
const listeQuiMonte = (t: string) => /^maison avec jardin 26(?: ?[,|:] ?| ?, )123/.test(t);
const verifierRegle = (mask: (s: string) => string) => {
  const fuites = cas.flatMap((c) => PORTEURS.map((p) => p(c.texte)).filter((t) => !listeQuiMonte(t) && fuit(mask(t), c.numero)));
  assert.equal(fuites.length, 0, `${fuites.length} fuites :\n       ${fuites.slice(0, 25).map((f) => `${JSON.stringify(f)} -> ${JSON.stringify(mask(f))}`).join("\n       ")}`);
  for (const t of LISIBLES) assert.equal(mask(t), t, t);
};

await test(`maskPii : ${cas.length} ecritures de numeros masquees, prix et surfaces intacts`, () => verifierRegle(maskPii));

const sql = readFileSync(join(import.meta.dirname, "..", "supabase/manual/83_masquage_questions_elena.sql"), "utf8");
const code = sql.replace(/^\s*--.*$/gm, "");
// Meme lecture que scripts/test-etape1-sql.mts : ecriture Postgres vers JavaScript.
const regles = [...code.matchAll(/regexp_replace\(s, '((?:[^']|'')*)', '((?:[^']|'')*)', '(g|gi)'\)/g)].map((m) => ({
  re: new RegExp(m[1].replace(/''/g, "'").replace(/\\y/g, "\\b").replace(/\[:alpha:\]/g, "\\p{L}").replace(/\[:alnum:\]/g, "\\p{L}\\p{N}"), m[3] + (/\[:al(?:pha|num):\]/.test(m[1]) ? "u" : "")),
  to: m[2].replace(/\\1/g, "$1"),
}));
const masqueSql = (s: string) => regles.reduce((x, r) => x.replace(r.re, r.to), s);
await test("SQL 83 : la copie pii_mask masque les memes numeros, prix intacts, relancer ne change rien", () => {
  assert.equal(regles.length, 18);
  verifierRegle(masqueSql);
  for (const c of cas) { const t = `Rappelez-moi au ${c.texte}`; assert.equal(masqueSql(masqueSql(t)), masqueSql(t), t); }
  // Toutes les regles du SQL 45 sont gardees, mot pour mot et dans le meme ordre.
  const ancien = readFileSync(join(import.meta.dirname, "..", "supabase/sql/45_securite.sql"), "utf8");
  const lignes = [...ancien.matchAll(/^ {2}s := regexp_replace\(.*$/gm)].map((m) => m[0]);
  assert.equal(lignes.length, 12);
  let pos = 0;
  for (const l of lignes) { pos = sql.indexOf(l, pos); assert.ok(pos > 0, l.slice(0, 80)); }
});
await test("SQL 83 : transaction, copie protegee avant modification, relancable, rien d'efface", () => {
  assert.ok(/BEGIN;[\s\S]*COMMIT;/.test(code));
  assert.ok(!/DELETE FROM|DROP |TRUNCATE|GRANT [^;]*\b(?:anon|authenticated|PUBLIC)\b/.test(code));
  assert.ok(code.includes("ALTER TABLE public.elena_textes_sauvegarde_83 ENABLE ROW LEVEL SECURITY;"));
  assert.ok(code.includes("REVOKE ALL ON TABLE public.elena_textes_sauvegarde_83 FROM PUBLIC, anon, authenticated, service_role;"));
  assert.ok(code.indexOf("INSERT INTO public.elena_textes_sauvegarde_83") < code.indexOf("PERFORM public.elena_mask_logs()"));
  for (const t of ["chatbot_logs", "elena_unanswered"]) assert.ok(code.includes(`to_regclass('public.${t}')`), t);
  for (const f of ["pii_mask(TEXT)", "elena_mask_logs()"]) assert.ok(code.includes(`REVOKE ALL ON FUNCTION public.${f} FROM PUBLIC, anon, authenticated, service_role;`), f);
  assert.ok(!/[\u2013\u2014]/.test(sql));
});

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
async function poser(question: string): Promise<{ statut: number; ecrit: string }> {
  for (const k of Object.keys(db.tables)) delete db.tables[k];
  db.tables.crm_contacts = [{ id: ID(1), prenom: "Wendeline", nom: "Ozymarck" }];
  viderIndexContacts();
  resetRateLimitMemory();
  const res = await route.POST(new Request("https://mapaproperty.lu/api/chatbot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ locale: "fr", messages: [{ role: "user", content: question }] }) }));
  return { statut: res.status, ecrit: JSON.stringify([db.tables.chatbot_logs ?? [], db.tables.elena_unanswered ?? []]) };
}
const PERSONNELS: [string, string][] = [
  ["Wendeline Ozymarck est-elle votre cliente ?", "ozymarck"], ["Qui est Valdemar Pravolsk chez vous ?", "pravolsk"], ["La famille Blanc a-t-elle un dossier ?", "blanc"], ["Le parking est-il gratuit ? Rappelez-moi au 621 - 123 - 456", "456"],
  ["Pouvez-vous passer Am Bach 12 demain ?", "bach"], ["mon mail est exemple9 arobase domaine-test point lu, et le parking ?", "exemple9"], ["Mon mari est né à Wiltz le 3 mai 1980, une remise ?", "1980"],
];
await test("route du chatbot : ni nom, ni numero, ni adresse dans chatbot_logs et elena_unanswered", async () => {
  const fuites: string[] = [];
  for (const [q, secret] of PERSONNELS) {
    const { statut, ecrit } = await poser(q);
    assert.equal(statut, 200, q);
    assert.ok(/"question"/.test(ecrit), `rien au journal : ${q}`);
    // Sans la date d'enregistrement : ses millisecondes (« .456Z ») peuvent valoir la fin du numero.
    if (ecrit.replace(/"created_at":"[^"]*"/g, "").toLowerCase().includes(secret)) fuites.push(`« ${q} » -> ${ecrit}`);
  }
  assert.equal(fuites.length, 0, `${fuites.length} fuites :\n       ${fuites.join("\n       ")}`);
});
await test("une question ordinaire reste lisible pour Julien", async () => {
  const { ecrit } = await poser("Le parking visiteurs est-il gratuit devant vos bureaux ?");
  assert.match(ecrit, /parking visiteurs/);
  assert.match(ecrit, /question_masked/);
});
await test("base des noms illisible : le texte de la question n'est garde nulle part, le visiteur a sa reponse", async () => {
  db.missing.add("crm_contacts");
  try {
    const { statut, ecrit } = await poser("Le parking visiteurs est-il gratuit devant vos bureaux ?");
    assert.equal(statut, 200);
    assert.ok(!/parking/.test(ecrit.replace(/"answer":"(?:[^"\\]|\\.)*"/g, "")), ecrit);
  } finally {
    db.missing.clear();
  }
});

console.log(`\n${ok} reussi(s), ${ko} echec(s)`);
process.exit(ko ? 1 : 0);
