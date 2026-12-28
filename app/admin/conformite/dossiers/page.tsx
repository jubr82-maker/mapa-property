// Chantier 2B (dec. 2026) : liste des dossiers de conformite (KYC) et rappels.
// Admin seulement (garde en tete, dans la meme fonction que supabaseService()).
// Audit du 28 dec. 2026 (IA19, I168) : une ligne au journal avant la lecture
// des noms ; journal ou lecture en panne : aucun nom, et la page le dit.
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { aujourdhuiLux, chargerListeDossiers, correspond, FILTRES_LISTE, rappelsDossiers, type FiltreListe } from "@/lib/conformite/ecrans/dossier";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { DossiersListeView } from "./_components/DossiersListeView";
import "./_components/dossier.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_dossier" });
  return { title: t("liste.titre"), robots: { index: false, follow: false } };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ filtre?: string | string[] }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const sp = await searchParams;
  const brut = Array.isArray(sp.filtre) ? sp.filtre[0] : sp.filtre;
  const filtre: FiltreListe = (FILTRES_LISTE as readonly string[]).includes(String(brut)) ? (brut as FiltreListe) : "tous";
  const aujourdhui = aujourdhuiLux();
  const { lignes, sql50, cleAbsente, erreur } = await chargerListeDossiers(svc, user.email ?? "inconnu");
  const compteurs = erreur ? null : (Object.fromEntries(FILTRES_LISTE.map((f) => [f, lignes.filter((l) => correspond(l, f, aujourdhui)).length])) as Record<FiltreListe, number>);
  return (
    <>
    <AidePage route="/admin/conformite/dossiers" />
    <DossiersListeView
      lignes={lignes.filter((l) => correspond(l, filtre, aujourdhui))}
      rappels={rappelsDossiers(lignes, aujourdhui)}
      filtre={filtre}
      compteurs={compteurs}
      aujourdhui={aujourdhui}
      sql50={sql50}
      cleAbsente={cleAbsente}
      erreur={erreur}
    />
    </>
  );
}
