import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { revalidatePath, revalidateTag } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase-ssr-server";
import { SITE_CONTENT_TAG, SITE_DESIGN_TOKENS_TAG } from "@/lib/site-content";
import { FAQS_ALL_TAG } from "@/lib/faq/data";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { logAdminAction } from "@/lib/pilotage/audit";

/**
 * POST /api/admin/cms/revalidate
 * Bouton « Rafraichir le site » (components/admin/RafraichirSite.tsx), dans
 * Questions frequentes et dans Contenu du site : toutes les pages publiques
 * sont reconstruites, chacune a sa prochaine visite.
 *
 * 30 dec. 2026, demande de Julien : revalidatePath("/", "layout") revient. Il
 * avait ete retire (sprint OPTIM-1A) pour les quotas Vercel : chaque clic
 * fait reconstruire toutes les pages. Le clic est donc volontaire, reserve a
 * l'admin et inscrit au journal ; aucune autre action du site ne l'appelle.
 */
export async function POST(req: Request) {
  // Messages d'erreur affiches a l'ecran, dans la langue de l'admin.
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_cms" });
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: t("api_unauthorized") }, { status: 401 });
  }
  // Oct. 2026 : connecte ne suffit pas. Compte de la liste admin ET
  // session aal2 (double authentification), comme le reste de l'admin.
  const adminCheck = await requireAdminRoute();
  if (!adminCheck.ok) return adminCheck.response;
  // Appel venant d'une autre origine que l'admin : refuse (meme regle que les photos d'un bien).
  const origin = req.headers.get("origin");
  if (origin && origin !== new URL(req.url).origin) return NextResponse.json({ error: t("api_unauthorized") }, { status: 403 });

  // Next 16 : revalidateTag exige un 2e arg `profile`. `{ expire: 0 }`
  // = invalidation immédiate (équivalent ancienne signature 1-arg).
  for (const tag of [SITE_CONTENT_TAG, SITE_DESIGN_TOKENS_TAG, FAQS_ALL_TAG]) revalidateTag(tag, { expire: 0 });
  revalidatePath("/", "layout");
  await logAdminAction({ actorEmail: user.email, action: "site_refreshed" });

  return NextResponse.json({ ok: true });
}
