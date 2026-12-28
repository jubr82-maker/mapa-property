// Chantier 2B (dec. 2026) : nouvelle affaire. Garde admin en tete.
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { biensAuChoix, cleDisponible, erreurSchema } from "@/lib/crm/affaires";
import { estRefContact } from "@/lib/crm/contacts-outils";
import { ROLES, type Role } from "@/lib/conformite/listes";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { NouvelleView } from "../_components/NouvelleView";
import "../_components/affaires.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_affaires" });
  return { title: t("nouvelle.titre"), robots: { index: false, follow: false } };
}

/** Role de partie propose d'apres les roles du contact (le choix reste a faire dans la liste fermee). */
const ROLE_DE_CONTACT: Record<string, Role> = { acheteur: "acquereur", investisseur: "acquereur", vendeur: "vendeur", bailleur: "bailleur", locataire: "locataire" };

export default async function Page({ searchParams }: { searchParams: Promise<{ contact?: string | string[] }> }) {
  await requireAdminPage();
  const svc = supabaseService();
  const biens = await biensAuChoix(svc);
  const illisible = <><AidePage route="/admin/affaires/nouvelle" /><LectureImpossible parent="/admin/affaires" /></>;
  if (!biens) return illisible;
  // « Creer l'affaire » depuis un contact : l'affaire s'ouvre deja reliee a ce contact (reference seulement, rien n'est dechiffre).
  const sp = await searchParams;
  const ref = typeof sp.contact === "string" && estRefContact(sp.contact) ? sp.contact : null;
  let contact: { reference: string; role: Role | null } | null = null;
  if (ref) {
    const { data, error } = await svc.from("crm_contacts").select("reference,roles,fusionne_dans").eq("reference", ref).maybeSingle();
    // Sans cela, l'affaire s'ouvrirait sans le contact, sans le dire.
    if (error && !erreurSchema(error.code)) return illisible;
    const r = data as { reference?: unknown; roles?: unknown; fusionne_dans?: unknown } | null;
    if (r && !r.fusionne_dans) {
      const roles = Array.isArray(r.roles) ? r.roles.filter((x): x is string => typeof x === "string") : [];
      const propose = roles.map((x) => ROLE_DE_CONTACT[x]).find((x) => x && ROLES.some((y) => y.code === x)) ?? null;
      contact = { reference: String(r.reference), role: propose };
    }
  }
  return <><AidePage route="/admin/affaires/nouvelle" /><NouvelleView biens={biens} cle={cleDisponible()} contact={contact} /></>;
}
