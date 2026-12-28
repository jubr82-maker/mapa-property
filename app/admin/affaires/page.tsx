// Chantier 2B (dec. 2026) : liste des affaires. Garde admin en tete, puis
// lecture avec la cle de service ; l'alerte interne n'est comptee que pour
// le responsable et le suppleant (lib/crm/affaires.ts).
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { chargerListeAffaires } from "@/lib/crm/affaires";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { FILTRES, ListeView, type Filtre } from "./_components/ListeView";
import "./_components/affaires.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_affaires" });
  return { title: t("liste.titre"), robots: { index: false, follow: false } };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ filtre?: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { filtre } = await searchParams;
  const f: Filtre = (FILTRES as readonly string[]).includes(String(filtre)) ? (filtre as Filtre) : "toutes";
  const r = await chargerListeAffaires(svc, user.email ?? "");
  return (
    <>
      <AidePage route="/admin/affaires" />
      <ListeView lignes={r.ok ? r.lignes : []} filtre={f} erreur={r.ok ? null : r.erreur} />
    </>
  );
}
