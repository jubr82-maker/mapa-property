// Limite de debit des actions serveur de l'admin (oct. 2026). Une action
// serveur n'a pas d'objet Request : la cle est le compte admin. Etape 1 :
// compteur commun a toutes les instances (lib/rate-limit.ts).
import { hitLimit } from "@/lib/rate-limit";

export async function actionRateLimit(key: string, max: number, windowMs: number): Promise<{ ok: boolean; retryInSeconds: number }> {
  const r = await hitLimit(key, { windowMs, max, namespace: "admin-action" });
  return { ok: r.ok, retryInSeconds: r.ok ? 0 : Math.max(1, Math.ceil(r.resetIn / 1000)) };
}
