// Barriere IA (15 dec. 2026) : evenements et alertes de securite.
//   - noterEvenement : ligne dans securite_evenements (SQL 56), pour le
//     rapport du jour et la page Securite ;
//   - alerteExport : chaque export de l'admin (contacts, demandes,
//     estimations, liste d'attente, off-market, KYC, journal) envoie tout de
//     suite a Julien « Export fait » : quoi, combien de lignes, quand, depuis
//     quel appareil. Plus de SEUIL_EXPORT_LIGNES lignes, ou plus de
//     SEUIL_EXPORTS_24H exports en 24 h : « inhabituel » ;
//   - signalerPiege : la fiche piege a ete lue, exportee, envoyee par
//     e-mail, vers une IA ou publiee ;
//   - signalerSortieIABloquee, signalerFuite.
// Les e-mails passent par sendAdminAlert (lib/pilotage/alerts.ts) : ils ne
// contiennent JAMAIS de donnee de client, seulement des references, des
// codes et des nombres. Best effort : jamais bloquant, jamais d'exception.
// Serveur seulement.
import { supabaseService } from "@/lib/supabase-service";
import { sendAdminAlert } from "@/lib/pilotage/alerts";

export const SEUIL_EXPORT_LIGNES = 50;
/** Ce qui peut etre exporte (cible du journal de securite) : libelle traduit dans l'alerte. */
export const QUOI_EXPORT = ["contacts", "leads", "waitlist", "estimation_requests", "offmarket_requests", "mandats", "conformite", "security_journal"] as const;
export const SEUIL_EXPORTS_24H = 3;

export const TYPES_EVENEMENT = [
  "export", "export_inhabituel", "piege_lu", "piege_export", "piege_email", "piege_ia", "piege_page",
  "ia_bloquee", "fuite_table", "fuite_espace", "fuite_page", "fuite_fichier", "cle_publiee", "piege_modifie",
] as const;
export type TypeEvenement = (typeof TYPES_EVENEMENT)[number];
export type Gravite = "info" | "orange" | "rouge";
type Detail = Record<string, string | number | boolean | null>;

/** Detail sans donnee : codes courts (lettres, chiffres, _ - . : /), nombres, booleens. */
export function detailSur(d: Record<string, unknown>): Detail {
  const out: Detail = {};
  for (const [k, v] of Object.entries(d)) {
    if (!/^[a-z_]{1,40}$/.test(k)) continue;
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean" || v === null) out[k] = v;
    else if (typeof v === "string" && /^[A-Za-z0-9_.:/-]{0,80}$/.test(v) && !v.includes("@")) out[k] = v;
  }
  return out;
}

export async function noterEvenement(type: TypeEvenement, gravite: Gravite, detail: Record<string, unknown> = {}): Promise<void> {
  try {
    const { error } = await supabaseService().from("securite_evenements").insert({ type, gravite, detail: detailSur(detail) });
    if (error) console.warn("[securite] evenement non note", { code: error.code, type });
  } catch {
    console.warn("[securite] evenement non note", { type });
  }
}

// Une meme alerte (type + objet) au plus une fois toutes les 10 minutes :
// une page rechargee en boucle n'envoie pas cent e-mails.
const dernieres = new Map<string, number>();
const ANTI_REPETITION_MS = 10 * 60_000;
function dejaEnvoyee(cle: string, now = Date.now()): boolean {
  const t = dernieres.get(cle);
  if (t && now - t < ANTI_REPETITION_MS) return true;
  dernieres.set(cle, now);
  return false;
}
export function oublierAlertesRecentes(): void {
  dernieres.clear();
}

/** Appareil de la derniere connexion reussie de ce compte (navigateur, systeme ; jamais l'adresse IP). */
async function appareilDe(qui: string | null | undefined): Promise<{ appareil: string | null; connu: boolean | null }> {
  if (!qui) return { appareil: null, connu: null };
  try {
    const { data } = await supabaseService()
      .from("admin_connections")
      .select("browser,system,new_device,created_at")
      .eq("account", qui.trim().toLowerCase())
      .eq("result", "ok")
      .order("created_at", { ascending: false })
      .limit(1);
    const r = ((data ?? []) as { browser?: string | null; system?: string | null; new_device?: boolean }[])[0];
    if (!r) return { appareil: null, connu: null };
    const appareil = [r.browser, r.system].filter(Boolean).join(", ").slice(0, 80) || null;
    return { appareil, connu: r.new_device !== true };
  } catch {
    return { appareil: null, connu: null };
  }
}

async function exportsDernieres24h(now = new Date()): Promise<number | null> {
  try {
    const depuis = new Date(now.getTime() - 86_400_000).toISOString();
    const { count, error } = await supabaseService()
      .from("security_journal")
      .select("id", { count: "exact", head: true })
      .eq("action", "export")
      .gte("created_at", depuis);
    return error ? null : (count ?? 0);
  } catch {
    return null;
  }
}

/** Export inhabituel : plus de 50 lignes, ou plus de 3 exports en 24 h. */
export function exportInhabituel(lignes: number, exports24h: number | null): boolean {
  return lignes > SEUIL_EXPORT_LIGNES || (exports24h !== null && exports24h > SEUIL_EXPORTS_24H);
}

/**
 * Alerte « Export fait », envoyee tout de suite. `quoi` : code de ce qui
 * est exporte (contacts, leads, estimation_requests, waitlist...).
 */
export async function alerteExport(args: { quoi: string; format?: string | null; lignes: number; qui?: string | null }): Promise<void> {
  try {
    const lignes = Math.max(0, Math.round(args.lignes || 0));
    const [n24, app] = await Promise.all([exportsDernieres24h(), appareilDe(args.qui)]);
    const inhabituel = exportInhabituel(lignes, n24);
    await noterEvenement(inhabituel ? "export_inhabituel" : "export", inhabituel ? "rouge" : "info", { quoi: args.quoi, format: args.format ?? null, lignes, exports_24h: n24 });
    await sendAdminAlert(inhabituel ? "export_unusual" : "export_done", {
      export_what: (QUOI_EXPORT as readonly string[]).includes(args.quoi) ? `t:export_what_${args.quoi}` : args.quoi,
      export_rows: lignes,
      exports_24h: n24 ?? undefined,
      device: app.appareil ?? undefined,
      device_state: app.connu === null ? undefined : app.connu ? "t:device_known" : "t:device_new",
    });
  } catch {
    console.warn("[securite] alerte d'export impossible");
  }
}

export type CheminPiege = "piege_lu" | "piege_export" | "piege_email" | "piege_ia" | "piege_page" | "piege_modifie";

/** La fiche piege a ete touchee : evenement rouge et alerte immediate. */
export async function signalerPiege(type: CheminPiege, ou: string): Promise<void> {
  try {
    const lieu = String(ou ?? "").replace(/[^A-Za-z0-9_.:/-]/g, "").slice(0, 80) || "inconnu";
    await noterEvenement(type, "rouge", { lieu });
    if (dejaEnvoyee(`${type}|${lieu}`)) return;
    await sendAdminAlert("trap_touched", { trap_path: `t:trap_${type}`, trap_where: lieu });
  } catch {
    console.warn("[securite] alerte fiche piege impossible", { type });
  }
}

export const RAISONS_IA = ["chiffre", "empreinte", "piege", "valeur_connue"] as const;

/** Texte destine a une IA bloque par la garde de sortie (raison : code). */
export async function signalerSortieIABloquee(raison: string, usage?: string | null): Promise<void> {
  try {
    await noterEvenement("ia_bloquee", "rouge", { raison, usage: usage ?? null });
    if (dejaEnvoyee(`ia|${raison}|${usage ?? ""}`)) return;
    await sendAdminAlert("ai_blocked", { ai_reason: (RAISONS_IA as readonly string[]).includes(raison) ? `t:ai_reason_${raison}` : raison, ai_usage: usage ?? undefined });
  } catch {
    console.warn("[securite] alerte de sortie IA impossible");
  }
}

/** Fuite detectee par le controle quotidien (table, espace, page, fichier, cle). */
export async function signalerFuite(type: Extract<TypeEvenement, "fuite_table" | "fuite_espace" | "fuite_page" | "fuite_fichier" | "cle_publiee">, controle: string, nombre: number, objets: string[] = []): Promise<void> {
  try {
    const liste = objets.map((o) => String(o).replace(/[^A-Za-z0-9_.:/-]/g, "").slice(0, 60)).filter(Boolean).slice(0, 5).join(",");
    await noterEvenement(type, "rouge", { controle, nombre, objets: liste.slice(0, 80) });
    if (dejaEnvoyee(`${type}|${liste}`)) return;
    await sendAdminAlert("leak_detected", { leak_check: `t:leak_check_${controle}`, leak_count: nombre, leak_objects: liste || undefined });
  } catch {
    console.warn("[securite] alerte de fuite impossible", { type });
  }
}
