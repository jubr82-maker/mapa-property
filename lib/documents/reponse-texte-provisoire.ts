// Audit A44 (28 dec. 2026) : reponse d'un telechargement refuse parce que le
// document contient un texte a valider. Ces liens s'ouvrent directement dans
// le navigateur : la raison est donc une phrase lisible, pas un code.
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";

export async function reponseTexteProvisoire(texte: string): Promise<Response> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_protection" });
  return new Response(t("provisional_text", { texte }), {
    status: 409,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
}
