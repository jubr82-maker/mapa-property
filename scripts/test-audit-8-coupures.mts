// Audit du 28 dec. 2026, lot 8, coupures de reseau et messages bruts : IA36,
// IA85 a IA88, IA98, IA99, F37. Composants executes pour de vrai ; toutes les
// actions serveur echouent comme sans reseau, sauf reponse choisie ici.
// Lancement :
//   node --import ./scripts/test-helpers/no-network.mjs --import tsx scripts/test-audit-8-coupures.mts
import { as } from "./test-helpers/fake-next";
import { reponses } from "./test-helpers/coupure-reseau";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { installFakeSupabase } from "./test-helpers/fake-supabase";
import { rendre, texteDe, type MiniRendu, type Noeud } from "./test-helpers/mini-rendu";

let ok = 0;
let ko = 0;
const test = async (nom: string, fn: () => void | Promise<void>) => {
  for (const k of Object.keys(reponses)) delete reponses[k];
  try {
    await fn();
    ok++;
    console.log(`PASS ${nom}`);
  } catch (e) {
    ko++;
    console.log(`FAIL ${nom}\n  ${e instanceof Error ? e.message.slice(0, 400) : e}`);
  }
};
const sortie = (url: string) => void sorties.push(url);
const sorties: string[] = [];
const ecoutes: Record<string, unknown[]> = {};
// Une promesse rejetee que personne n'attrape : a l'ecran, rien ne se passe et le bouton reste bloque.
const perdues: unknown[] = [];
process.on("unhandledRejection", (e) => perdues.push(e));

installFakeSupabase({});
const { AdminLoginForm } = await import("../components/admin/AdminLoginForm");
const { ForgotPasswordForm } = await import("../components/admin/ForgotPasswordForm");
const { ResetPasswordForm } = await import("../components/admin/ResetPasswordForm");
const { MfaVerify, MfaEnroll } = await import("../components/admin/MfaPanel");
const { ChangePasswordCard, FactorsCard, SignOutEverywhereCard } = await import("../components/admin/SecurityClient");
const { PasskeysCard } = await import("../components/admin/PasskeyClient");
const { AdminLogoutButton } = await import("../components/admin/AdminLogoutButton");
const { AdminIdleWatcher } = await import("../components/admin/AdminIdleWatcher");
const { IndexRequestedCheckbox } = await import("../components/admin/pilotage/IndexRequestedCheckbox");
const { RunBackupButton } = await import("../components/admin/pilotage/RunBackupButton");
const { RunPerformanceButton } = await import("../components/admin/pilotage/RunPerformanceButton");
const { ControleRunPanel } = await import("../components/admin/pilotage/ControleRunPanel");
const { ListingTemplatesEditor } = await import("../components/admin/ListingTemplatesEditor");
const { ClaudeUsagePanel } = await import("../components/admin/ClaudeUsage");
const { SearchForm } = await import("../components/admin/SearchForm");
const { AdminNotes } = await import("../components/admin/AdminNotes");
const { BlogPostForm } = await import("../components/admin/BlogPostForm");
const PageModeles = (await import("../app/admin/settings/modeles/page")).default;
const PageRecherche = (await import("../app/admin/recherches/new/page")).default;
Object.assign(globalThis, {
  window: {
    addEventListener: (n: string, f: unknown) => (ecoutes[n] ??= []).push(f),
    removeEventListener: (n: string, f: unknown) => (ecoutes[n] = (ecoutes[n] ?? []).filter((x) => x !== f)),
    confirm: () => true, matchMedia: () => ({ matches: false }), setTimeout, clearTimeout,
    location: { assign: sortie, replace: sortie, set href(u: string) { sortie(u); } },
    localStorage: { getItem: () => null, setItem() {} },
  },
});
as("admin");

const chercher = (v: unknown, type: unknown, vus = new Set<unknown>()): { props: Record<string, unknown> } => {
  const voir = (x: unknown): { props: Record<string, unknown> } | null => {
    if (!x || typeof x !== "object" || vus.has(x)) return null;
    vus.add(x);
    if ((x as { type?: unknown }).type === type) return x as { props: Record<string, unknown> };
    for (const y of Array.isArray(x) ? x : Object.values((x as { props?: object }).props ?? {})) {
      const r = voir(y);
      if (r) return r;
    }
    return null;
  };
  const r = voir(v);
  assert.ok(r, "composant absent de la page");
  return r;
};
const alertes = (r: MiniRendu) => r.tous((n) => n.props.role === "alert").map(texteDe).filter((x) => x.trim());
const debloque = (r: MiniRendu) => assert.equal(r.tous((n) => n.type === "button" && n.props["aria-busy"] === true).length, 0);
/** L'action part sans reseau : un message en alerte, rien de perdu, le bouton sert encore. */
const coupe = async (r: MiniRendu, n: () => Noeud, evenement: string, e: Record<string, unknown> = {}) => {
  perdues.length = 0;
  r.erreurs.length = 0;
  r.agir(n(), evenement, e);
  await r.attendre();
  assert.equal(r.erreurs.length, 0, `page d'erreur : ${r.erreurs[0]}`);
  assert.equal(perdues.length, 0, `echec avale : ${perdues[0]}`);
  assert.ok(alertes(r).length > 0, "aucun message");
  assert.doesNotMatch(alertes(r).join(" "), /Failed to fetch|TypeError/);
  debloque(r);
};
const formulaire = (r: MiniRendu) => () => r.un((n) => n.type === "form", "formulaire");
const FACTEURS = [{ id: "f1", name: "Telephone", status: "verified" }, { id: "f2", name: "Secours", status: "verified" }];

await test("IA87 : connexion", async () => {
  const params = Object.assign(Promise.resolve({}), { status: "fulfilled", value: {} });
  const r = rendre(AdminLoginForm, { searchParamsPromise: params });
  await coupe(r, formulaire(r), "onSubmit");
  assert.ok(!r.un((n) => n.props.type === "submit").props.disabled);
});
await test("IA87 : mot de passe oublie", async () => {
  const r = rendre(ForgotPasswordForm);
  await coupe(r, formulaire(r), "onSubmit");
  assert.ok(!r.un((n) => n.props.type === "submit").props.disabled);
});
await test("F37 : anti-robots bloque : la page le dit avant l'envoi, le message part si la verification arrive, l'envoi reste controle par le serveur", async () => {
  const params = Object.assign(Promise.resolve({}), { status: "fulfilled", value: {} });
  for (const [c, props, action] of [[AdminLoginForm, { searchParamsPromise: params }, "loginAction"], [ForgotPasswordForm, {}, "forgotPasswordAction"]] as const) {
    const r = rendre(c, props);
    const turnstile = () => r.proprietes("Turnstile") as { onToken: (t: string) => void; onUnavailable?: () => void };
    assert.equal(alertes(r).length, 0);
    assert.equal(typeof turnstile().onUnavailable, "function", `${action} : la page ne sait pas que l'anti-robots est bloque`);
    turnstile().onUnavailable!();
    r.stabiliser();
    assert.match(alertes(r).join(" "), /anti-robots ne s'est pas chargée.*rechargez la page/i, action);
    assert.ok(!r.un((n) => n.props.type === "submit").props.disabled);
    // Sans jeton, le serveur recoit un jeton vide et refuse : rien n'est contourne.
    let recu: unknown;
    reponses[action] = (x: unknown) => ((recu = (x as { captchaToken: string }).captchaToken), { ok: false, error: "captcha" });
    r.agir(formulaire(r)(), "onSubmit");
    await r.attendre();
    assert.equal(recu, "", action);
    turnstile().onToken("jeton-fictif");
    r.stabiliser();
    // Le refus du serveur reste affiche ; seul le message « pas chargee » doit partir.
    assert.doesNotMatch(alertes(r).join(" "), /ne s'est pas chargée/, `${action} : message reste apres la verification`);
  }
  for (const l of ["fr", "en", "de"]) {
    const m = JSON.parse(readFileSync(join(import.meta.dirname, `../messages/${l}.json`), "utf8"));
    assert.ok(m.admin_security.antirobots_bloque?.length > 40, l);
  }
});
const nouveau = (r: MiniRendu, ids: string[]) => ids.forEach((id) => r.taper(r.un((n) => n.type === "input" && n.props.id === id), "Exemple-de-phrase-14"));
await test("IA87 : nouveau mot de passe, et motif en francais (IA99, F37)", async () => {
  const r = rendre(ResetPasswordForm, { needsMfa: false, factors: [] });
  nouveau(r, ["password", "confirm"]);
  await coupe(r, formulaire(r), "onSubmit");
  reponses.resetPasswordAction = () => ({ ok: false, error: "New password should be different from the old password." });
  r.agir(formulaire(r)(), "onSubmit");
  await r.attendre();
  assert.doesNotMatch(alertes(r).join(" "), /should be/);
  assert.match(alertes(r).join(" "), /différent/);
});
await test("IA87 : code de connexion", async () => {
  const r = rendre(MfaVerify, { factors: FACTEURS, onSuccess() {} });
  await coupe(r, formulaire(r), "onSubmit");
});
await test("IA87 : ajout d'un appareil, debut et confirmation ; motif en francais (IA99)", async () => {
  const r = rendre(MfaEnroll, { defaultName: "Exemple", onSuccess() {} });
  await coupe(r, () => r.un((n) => n.type === "button"), "onClick");
  reponses.enrollStartAction = () => ({ ok: false, error: "A factor with the friendly name already exists" });
  r.agir(r.un((n) => n.type === "button"), "onClick");
  await r.attendre();
  assert.doesNotMatch(alertes(r).join(" "), /friendly/);
  reponses.enrollStartAction = () => ({ ok: true, factorId: "f3", qrCode: "data:,", secret: "exemple" });
  r.agir(r.un((n) => n.type === "button"), "onClick");
  await r.attendre();
  await coupe(r, formulaire(r), "onSubmit");
});
await test("IA87 : changement de mot de passe, message en alerte et en francais", async () => {
  const r = rendre(ChangePasswordCard);
  nouveau(r, ["current", "next", "confirm"]);
  await coupe(r, formulaire(r), "onSubmit");
  reponses.changePasswordAction = () => ({ ok: false, error: "Password is known to be weak and easy to guess" });
  r.agir(formulaire(r)(), "onSubmit");
  await r.attendre();
  assert.ok(alertes(r).length > 0);
  assert.doesNotMatch(alertes(r).join(" "), /known to be/);
});
await test("IA87 : retrait d'un appareil", async () => {
  const r = rendre(FactorsCard, { factors: FACTEURS, backupName: "x" });
  await coupe(r, () => r.tous((n) => n.type === "button" && /red/.test(String(n.props.className)))[0], "onClick");
});
await test("Fermer toutes les sessions", async () => {
  const r = rendre(SignOutEverywhereCard);
  await coupe(r, () => r.un((n) => n.type === "button"), "onClick");
});
await test("IA87 : cle d'acces, renommer et supprimer", async () => {
  const r = rendre(PasskeysCard, { available: true, passkeys: [{ id: "p1", name: "Mac", createdAt: "2026-12-01T10:00:00Z", lastUsedAt: null }] });
  await coupe(r, () => r.tous((n) => n.type === "button" && /red/.test(String(n.props.className)))[0], "onClick");
  r.agir(r.tous((n) => n.type === "button" && !/red/.test(String(n.props.className)))[0], "onClick");
  await coupe(r, () => r.un((n) => n.type === "form"), "onSubmit");
});
await test("IA87 : deconnexion", async () => {
  const r = rendre(AdminLogoutButton);
  await coupe(r, () => r.un((n) => n.type === "button"), "onClick");
  assert.ok(!r.un((n) => n.type === "button").props.disabled);
});
await test("IA88 : inactivite avec le reseau coupe : la page est quittee quand meme", async () => {
  const minuteur = globalThis.setTimeout;
  const heure = Date.now;
  let expirer: (() => void) | undefined;
  globalThis.setTimeout = ((f: () => void, ms?: number) => (ms && ms > 60_000 ? ((expirer = f), 0) : minuteur(f, ms))) as typeof setTimeout;
  perdues.length = 0;
  sorties.length = 0;
  try {
    const r = rendre(AdminIdleWatcher);
    assert.ok(expirer, "aucun delai pose");
    Date.now = () => heure() + 24 * 3_600_000;
    expirer();
    await r.attendre();
  } finally {
    globalThis.setTimeout = minuteur;
    Date.now = heure;
  }
  assert.equal(perdues.length, 0);
  assert.deepEqual(sorties, ["/admin/login?reason=idle"]);
});
await test("IA36 : case « indexation demandee »", async () => {
  const r = rendre(IndexRequestedCheckbox, { url: "https://mapaproperty.lu/fr", checked: false });
  await coupe(r, () => r.un((n) => n.type === "input"), "onChange", { currentTarget: { checked: true } });
  assert.equal(r.un((n) => n.type === "input").props.checked, false);
});
await test("IA36 : sauvegarde, mesure de vitesse, controle du site", async () => {
  for (const [c, props] of [[RunBackupButton, {}], [RunPerformanceButton, {}], [ControleRunPanel, { openRuns: [], quotaUsed: 0, keyConfigured: true, lockRunning: false }]] as const) {
    const r = rendre(c, props);
    await coupe(r, () => r.un((n) => n.type === "button"), "onClick");
    assert.ok(!r.un((n) => n.type === "button").props.disabled);
  }
});
await test("IA36 : controle coupe apres une etape : la progression n'est plus affichee comme en cours", async () => {
  let n = 0;
  reponses.runControleStepAction = () => (n++ ? Promise.reject(new TypeError("Failed to fetch")) : { ok: true, detail: "paused", progress: { done: 3, total: 9 } });
  const r = rendre(ControleRunPanel, { openRuns: [], quotaUsed: 0, keyConfigured: true, lockRunning: false });
  await coupe(r, () => r.un((x) => x.type === "button"), "onClick");
  assert.equal(r.tous((x) => "data-controle-live" in x.props).length, 0);
});
await test("IA86 : modeles d'annonces, enregistrer", async () => {
  const props = chercher(await PageModeles(), ListingTemplatesEditor).props;
  const r = rendre(ListingTemplatesEditor, props);
  r.taper(r.un((n) => n.type === "textarea"), "Texte exemple.");
  await coupe(r, () => r.un((n) => n.type === "button" && /px-6/.test(String(n.props.className))), "onClick");
});
await test("IA86 : credit, budget et date de la cle de Claude", async () => {
  const usage = { ready: true, last: null, todayUsd: 0, monthUsd: 0, monthCount: 0, remainingUsd: null, avgTranslationUsd: null, translationCount: 0, usdPerEur: null, credit: { amountUsd: 10, loadedOn: "2026-12-01" }, budget: { usd: 200, ready: true } };
  const r = rendre(ClaudeUsagePanel, { usage, deadlines: { apiKeyExpiresOn: "2027-12-31", remindersReady: true } });
  for (let i = 0; i < 3; i++) {
    const avant = alertes(r).length;
    await coupe(r, () => r.tous((n) => n.type === "form")[i], "onSubmit");
    assert.equal(alertes(r).length, avant + 1);
  }
});
const recherche = async (l: Record<string, unknown> = {}) => {
  const { initial, models } = chercher(await PageRecherche({ searchParams: Promise.resolve({}) }), SearchForm).props as { initial: Record<string, unknown>; models: unknown };
  return rendre(SearchForm, { initial: { ...initial, id: "00000000-0000-4000-8000-000000000086", reference: "R-2026-001", status: "draft", consent: true, version: "v", communes: ["Mamer"], ...l }, models, mandateLabel: null });
};
const actionRecherche = (r: MiniRendu, s: string) => () => r.un((n) => n.props["data-status-action"] === s, `action ${s}`);
await test("IA86 : recherche, enregistrer, changer le statut, supprimer", async () => {
  let r = await recherche();
  await coupe(r, () => r.un((n) => n.type === "button" && /px-6/.test(String(n.props.className))), "onClick");
  r = await recherche();
  await coupe(r, actionRecherche(r, "published"), "onClick");
  r = await recherche();
  await coupe(r, () => r.un((n) => n.type === "button" && /border-red-300/.test(String(n.props.className))), "onClick");
});
await test("IA85 : publier une recherche dont la saisie n'est pas enregistree : refus et avertissement a la sortie", async () => {
  let publiees = 0;
  reponses.setSearchStatus = () => (publiees++, { ok: true });
  reponses.saveSearch = () => ({ ok: true, id: "x", reference: "R-2026-001", version: "v2" });
  ecoutes.beforeunload = [];
  const r = await recherche();
  assert.equal(ecoutes.beforeunload.length, 0);
  r.taper(r.un((n) => n.type === "input" && n.props.value === "Mamer"), "Mamer, Strassen");
  assert.equal(ecoutes.beforeunload.length, 1, "aucun avertissement a la sortie");
  r.agir(actionRecherche(r, "published")(), "onClick");
  await r.attendre();
  assert.equal(publiees, 0, "publiee sans la saisie");
  assert.ok(alertes(r).length > 0);
  r.agir(r.un((n) => n.type === "button" && /px-6/.test(String(n.props.className))), "onClick");
  await r.attendre();
  assert.equal(ecoutes.beforeunload.length, 0);
  r.agir(actionRecherche(r, "published")(), "onClick");
  await r.attendre();
  assert.equal(publiees, 1);
});
await test("IA98 : relance non enregistree : l'ancienne date revient, le message est une alerte ; note avec un nom (IA96)", async () => {
  const r = rendre(AdminNotes, { leadId: "x", history: [], initialFollowUp: "2026-12-30", addNoteAction: async () => ({ ok: true }), setFollowUpAction: async () => ({ ok: false, error: "Refus exemple" }) });
  const date = () => r.un((n) => n.type === "input" && n.props.type === "date");
  r.agir(date(), "onChange", { target: { value: "2027-01-15" } });
  await r.attendre();
  assert.equal(date().props.value, "2026-12-30");
  assert.ok(alertes(r).some((x) => /Refus exemple/.test(x)));
  assert.ok(r.un((n) => n.type === "textarea").props["aria-label"]);
});
const ARTICLE = { id: "00000000-0000-4000-8000-000000000087", slug: "exemple", title_fr: "Exemple", published_at: "2026-12-01", is_published: false, author: "Exemple" };
await test("IA87 : image de couverture d'un article", async () => {
  const r = rendre(BlogPostForm, { mode: "edit", post: ARTICLE });
  await coupe(r, () => r.tous((n) => n.props.type === "file")[0], "onChange", { target: { files: [new File(["x"], "x.png", { type: "image/png" })], value: "x" } });
  assert.ok(!r.tous((n) => n.type === "button")[0].props.disabled);
});
await test("IA98 : article enregistre : un message le dit ; un echec est une alerte et la saisie reste", async () => {
  const r = rendre(BlogPostForm, { mode: "edit", post: ARTICLE });
  const f = r.un((n) => n.type === "form");
  // onSubmit : une action de formulaire viderait les champs libres, meme apres un echec.
  assert.equal(typeof f.props.onSubmit, "function", "formulaire remis a zero apres un echec");
  const Vrai = globalThis.FormData;
  globalThis.FormData = class extends Vrai { constructor() { super(); } } as typeof FormData;
  try {
    await coupe(r, formulaire(r), "onSubmit");
    reponses.updateBlogPost = () => ({ ok: true });
    r.agir(formulaire(r)(), "onSubmit");
    await r.attendre();
  } finally {
    globalThis.FormData = Vrai;
  }
  assert.equal(alertes(r).length, 0);
  assert.ok(r.tous((n) => n.props.role === "status" && /enregistré/i.test(texteDe(n))).length > 0, "aucun message");
});
await test("IA87, IA100, IA101 : editeur du blog : envoi d'image protege, description demandee, liens du site dans le meme onglet", async () => {
  const s = readFileSync(join(import.meta.dirname, "../components/admin/BlogBodyEditor.tsx"), "utf8");
  assert.match(s, /uploadBlogImage\(fd\)\.catch\(/);
  assert.match(s, /prompt\(tc\("image_description"\)/);
  assert.doesNotMatch(s, /alt: ""/);
  assert.match(s, /HTMLAttributes: \{ target: null, rel: null \}/);
  const { cibleLien } = (await import("../lib/blog/lien-externe")) as { cibleLien: (u: string) => { target: string | null } };
  for (const u of ["/fr/biens", "https://mapaproperty.lu/fr", "https://www.mapaproperty.lu/de", "mailto:exemple@domaine-test.lu", "#haut"]) assert.equal(cibleLien(u).target, null, u);
  for (const u of ["https://guichet.public.lu", "https://mapaproperty.lu.exemple.com/"]) assert.equal(cibleLien(u).target, "_blank", u);
});
await test("IA99, F37 : aucun message technique du compte n'est montre", () => {
  for (const f of ["ResetPasswordForm", "MfaPanel", "SecurityClient", "PasskeyClient"]) {
    assert.doesNotMatch(readFileSync(join(import.meta.dirname, `../components/admin/${f}.tsx`), "utf8"), /message: res\.error/, f);
  }
});

console.log(`\n${ok} PASS, ${ko} FAIL`);
process.exit(ko ? 1 : 0);
