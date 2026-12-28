// scripts/proof-t7.mjs — BUG T7 : prévention pollution leads E2E.
//  1) isTestEmail (la vraie règle de lib/test-email.ts, jamais une copie) :
//     reconnaît nos adresses d'essai, laisse passer toute vraie personne (F18).
//  2) Les 4 endpoints (lead, nda-request, contact, estimate) appellent
//     vraiment shouldDropTestLead.
//  3) Migration de purge présente.
// Lancement : node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/proof-t7.mjs
import { readFileSync } from "node:fs";
import { isTestEmail } from "../lib/test-email.ts";

const drop = [
  "exemple111@example.test",
  "exemple113@example.org",
  "Exemple116@Example.com ",
  "exemple117@mail.example.net",
  "exemple118@essai.invalid",
  "e2e@mapaproperty.lu",
  "e2e.exemple104@mapaproperty.lu",
  "scan.exemple112@mapagroup.org",
];
const keep = [
  "julien@mapaproperty.lu",
  "j.brebion@mapagroup.org",
  "exemple114@domaine-test.lu",
  // Une vraie personne n'est jamais prise pour un essai (F18).
  "scan.exemple112@domaine-test.lu",
  "e2e.exemple104@domaine-test.lu",
  "exemple115@example.lu",
  "exemple100@exemple.lu", // 'exemple' (FR) != 'example'
  "scanner@mapagroup.org",
];
let unitOk = true;
for (const e of drop) {
  const r = isTestEmail(e);
  if (!r) unitOk = false;
  console.log(`${r ? "OK " : "KO "}drop  ${e}`);
}
for (const e of keep) {
  const r = isTestEmail(e);
  if (r) unitOk = false;
  console.log(`${!r ? "OK " : "KO "}keep  ${e}`);
}

const routes = [
  "app/api/lead/route.ts",
  "app/api/nda-request/route.ts",
  "app/api/contact/route.ts",
  "app/api/estimate/route.ts",
];
let wiringOk = true;
for (const f of routes) {
  const src = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  // L'import ne suffit pas : la règle doit décider d'une sortie (if ... return).
  const wired =
    src.includes('from "@/lib/test-email"') &&
    /if \(shouldDropTestLead\([^\n]*\)\)\s*\{?\s*return\b/.test(src);
  if (!wired) wiringOk = false;
  console.log(`${wired ? "OK " : "KO "}wired ${f}`);
}

let migOk = true;
try {
  const m = readFileSync("supabase/migrations/20260518_clean_e2e_leads.sql", "utf8");
  migOk = /DELETE FROM public\.leads/i.test(m) && /estimation_requests/i.test(m);
} catch {
  migOk = false;
}
console.log(`${migOk ? "OK " : "KO "}migration purge presente`);

const ok = unitOk && wiringOk && migOk;
console.log(ok ? "T7 PROOF: OK" : "T7 PROOF: KO");
process.exit(ok ? 0 : 1);
