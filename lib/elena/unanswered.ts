// Questions sans bonne reponse (etape 0, dec. 2026). Quand Elena n'a pas
// l'information, la question est notee MASQUEE (lib/security/mask-pii.ts),
// avec la date et la langue, dans public.elena_unanswered (SQL 44). Julien
// la voit dans l'admin (« Questions sans bonne réponse ») et peut rediger
// une reponse validee. Best effort : table absente, rien ne plante.
import { supabaseService } from "@/lib/supabase-service";
import { maskPii } from "@/lib/security/mask-pii";

export const UNANSWERED_MAX_CHARS = 500;

export function unansweredRow(question: string, locale: string): { question_masked: string; locale: string } {
  const l = locale === "en" || locale === "de" ? locale : "fr";
  return { question_masked: maskPii(question).replace(/\s+/g, " ").trim().slice(0, UNANSWERED_MAX_CHARS), locale: l };
}

export async function recordUnanswered(question: string, locale: string): Promise<void> {
  const row = unansweredRow(question, locale);
  if (!row.question_masked) return;
  try {
    const { error } = await supabaseService().from("elena_unanswered").insert(row);
    if (error && error.code !== "PGRST205" && error.code !== "42P01") console.warn("[elena] question sans reponse non notee", { code: error.code });
  } catch {
    console.warn("[elena] question sans reponse non notee");
  }
}
