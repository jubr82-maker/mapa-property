// lib/lead-insert.ts : enregistrement des demandes du site. Une migration est
// lancée à la main par Julien, parfois après la mise en ligne : une colonne
// récente peut donc manquer. La demande est alors gardée sans elle (BUG 7).
//
// Audit du 28 dec. 2026 (F17, I65) :
//   - seules les colonnes de FACULTATIVES peuvent être retirées. L'e-mail, le nom,
//     le téléphone, le message ou le type absents : erreur, jamais un « envoyé »
//     sur une demande vide ;
//   - ce qu'une colonne retirée contenait est gardé dans le message ;
//   - l'agence est prévenue. Même chose si la clé de chiffrement manque (A3).

import type { SupabaseClient } from "@supabase/supabase-js";
import { ligneAccord, lignes, texteVisiteur } from "@/lib/forms/saisie";
import { isFieldCryptoConfigured } from "@/lib/security/field-crypto";
import { estTableFormulaire, scellerFormulaire, type TableFormulaire } from "@/lib/security/formulaires-crypto";

type Row = Record<string, unknown>;

/** Colonnes ajoutées par des migrations. Le libellé : valeur à garder dans le message si la colonne manque ; null : rien à garder. */
const FACULTATIVES: Record<string, string | null> = {
  envoi_id: null,
  empreinte_email: null,
  empreinte_telephone: null,
  // La date de l'accord et l'objet : écrits à part dans le message, voir insertLeadWithConsent.
  rgpd_consent_at: null,
  subject: "Objet",
  city: "Localité",
  country: "Pays",
  lang: "Langue",
  origin_channel: null,
  referrer_host: null,
  utm_source: null,
  utm_medium: null,
  utm_campaign: null,
};
/** Leur absence est attendue tant que le SQL 56 ou 85 n'est pas lancé : pas d'alerte. */
const SANS_ALERTE = new Set(["envoi_id", "empreinte_email", "empreinte_telephone"]);

/** Code Postgres / PostgREST signifiant "colonne inconnue". */
function isUnknownColumnError(err: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!err) return false;
  // 42703 = undefined_column (Postgres) ; PGRST204 = colonne absente du
  // cache de schéma PostgREST.
  return err.code === "42703" || err.code === "PGRST204";
}

/**
 * Extrait le nom de colonne fautif d'un message d'erreur PostgREST.
 * Format observé : 'Could not find the \'X\' column' / 'column "X" of
 * relation "Y" does not exist'.
 */
function extractMissingColumn(message: string | undefined): string | null {
  if (!message) return null;
  const m1 = message.match(/find the '([\w_]+)' column/i);
  if (m1) return m1[1];
  const m2 = message.match(/column "([\w_]+)" of relation/i);
  if (m2) return m2[1];
  return null;
}

/** Colonne absente de la base : son nom, "" si la base ne le dit pas, null pour toute autre erreur. */
export function colonneAbsente(err: { code?: string; message?: string } | null): string | null {
  return isUnknownColumnError(err) ? (extractMissingColumn(err?.message) ?? "") : null;
}

/** A3 : sans clé, scellerFormulaire écrit en clair. La demande est gardée, l'agence est prévenue. */
async function prevenirSansCle(): Promise<void> {
  if (!isFieldCryptoConfigured() && process.env.VERCEL_ENV === "production") await (await import("@/lib/forms/alerte-panne")).signalerPanneFormulaire("cle_chiffrement");
}

/**
 * Le même envoi du navigateur est-il déjà enregistré (F32, SQL 85) ? Relu dans la
 * base : un autre doublon refusé n'est jamais pris pour une demande gardée.
 */
export async function envoiDejaRecu(sb: SupabaseClient, table: string, envoiId: unknown, error: { code?: string } | null): Promise<boolean> {
  if (error?.code !== "23505" || typeof envoiId !== "string") return false;
  const { data } = await sb.from(table).select("id").eq("envoi_id", envoiId).limit(1);
  return ((data ?? []) as unknown[]).length === 1;
}

export interface LeadInsertError {
  message: string;
  code?: string;
  details?: string;
  hint?: string;
}

/**
 * Insère `row` dans `table`, champs personnels chiffrés. Une colonne facultative
 * absente est retirée puis l'insertion est retentée. Pas de .select()/RETURNING.
 *
 * `degraded` : une colonne attendue manquait (agence déjà prévenue ici).
 * `dejaRecu` : ce même envoi est déjà enregistré, rien de plus à faire.
 */
export async function insertLeadWithConsent(
  sb: SupabaseClient,
  table: string,
  row: Row,
  consentAt?: string,
): Promise<{ ok: boolean; degraded: boolean; dejaRecu?: boolean; error?: LeadInsertError }> {
  const clair: Row = consentAt ? { ...row, rgpd_consent_at: consentAt } : { ...row };
  await prevenirSansCle();
  const retirees: string[] = [];
  for (let essai = 0; essai <= Object.keys(FACULTATIVES).length; essai++) {
    // Chiffre a chaque essai : les empreintes sont recalculees, donc retirees ici.
    const ligne: Row = { ...(estTableFormulaire(table) ? scellerFormulaire(table, clair) : clair) };
    for (const c of retirees) delete ligne[c];
    const { error } = await sb.from(table).insert(ligne as never);
    const degraded = retirees.some((c) => !SANS_ALERTE.has(c));
    if (!error) {
      if (degraded) await (await import("@/lib/forms/alerte-panne")).signalerPanneFormulaire("colonne", `${table} : ${retirees.filter((c) => !SANS_ALERTE.has(c)).join(", ")}`);
      return { ok: true, degraded };
    }
    if (await envoiDejaRecu(sb, table, clair.envoi_id, error)) return { ok: true, degraded, dejaRecu: true };
    const errInfo: LeadInsertError = { message: error.message, code: error.code, details: error.details, hint: error.hint };
    const col = colonneAbsente(error);
    if (!col || !(col in FACULTATIVES) || retirees.includes(col)) return { ok: false, degraded, error: errInfo };
    console.warn(`[lead-insert] ${table}.${col} absente (migration a appliquer), nouvel essai sans elle.`);
    retirees.push(col);
    const valeur = clair[col];
    delete clair[col];
    const message = typeof clair.message === "string" ? clair.message : "";
    if (col === "rgpd_consent_at" && consentAt) {
      if (!message.includes(consentAt)) clair.message = lignes(message, ligneAccord(consentAt));
    } else if (FACULTATIVES[col] && typeof valeur === "string" && !message.includes(`[OBJET] ${valeur}`)) {
      clair.message = lignes(message, `${FACULTATIVES[col]} : ${texteVisiteur(valeur)}`);
    }
  }
  return { ok: false, degraded: true, error: { message: "too_many_unknown_column_retries" } };
}

/**
 * Barriere IA (15 dec. 2026) : insertion d'une ligne d'un formulaire du
 * site, champs personnels chiffres et empreintes calculees
 * (scellerFormulaire). Si les colonnes d'empreinte n'existent pas encore
 * (SQL 56 pas lance), on retente une fois sans elles : jamais de demande
 * perdue. `select` : colonnes a relire (ex. "id"), ligne unique.
 */
export async function insertScelle(
  sb: SupabaseClient,
  table: TableFormulaire,
  row: Row,
  select?: string,
): Promise<{ data: unknown; error: { code?: string; message?: string } | null }> {
  await prevenirSansCle();
  let payload: Row = scellerFormulaire(table, row);
  for (let essai = 0; essai < 2; essai++) {
    const q = sb.from(table).insert(payload as never);
    const { data, error } = select ? await q.select(select).single() : await q;
    if (!error) return { data, error: null };
    const col = isUnknownColumnError(error) ? extractMissingColumn(error.message) : null;
    if (essai === 0 && col && col.startsWith("empreinte_")) {
      payload = { ...payload };
      delete payload.empreinte_email;
      delete payload.empreinte_telephone;
      continue;
    }
    return { data: null, error };
  }
  return { data: null, error: { message: "insert_impossible" } };
}
