// Controle des entrees des actions admin (etape 1, dec. 2026) : identifiant,
// statut de la liste fermee, textes et dates bornes, AVANT toute lecture ou
// ecriture. Le motif du refus s'affiche a l'ecran (namespace admin_notices).
import { getTranslations } from "next-intl/server";
import { ActionFailure } from "@/lib/admin/action-result";
import { WORKFLOW_STATUSES } from "@/components/admin/WorkflowBadge";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { ADMIN_NOTE_MAX, workflowIssue, type WorkflowIssue } from "@/lib/validators/input";

/** Motif clair d'une saisie refusee. */
export async function inputMessage(issue: WorkflowIssue): Promise<string> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_notices" });
  return t(`err_input_${issue}`, { max: ADMIN_NOTE_MAX });
}

/** Leve ActionFailure (motif clair) si une entree est refusee. */
export async function checkInput(
  input: { id: unknown; status?: unknown; reason?: unknown; note?: unknown; date?: unknown },
  statuses: readonly string[] = WORKFLOW_STATUSES,
): Promise<void> {
  const issue = workflowIssue(input, statuses);
  if (issue) throw new ActionFailure(await inputMessage(issue));
}

/** Texte d'un formulaire admin plus long que la limite : refuse, jamais coupe. */
export async function checkLengths(fields: Iterable<[string, unknown]>, limits: Record<string, number>, fallback: number): Promise<string | null> {
  for (const [key, value] of fields) {
    // Champs techniques de Next.js ("$ACTION_...") : hors controle.
    if (typeof value !== "string" || key.startsWith("$")) continue;
    const max = limits[key] ?? fallback;
    if (value.length > max || value.includes("\u0000")) {
      const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_notices" });
      return t("err_input_field_too_long", { field: key, max });
    }
  }
  return null;
}
