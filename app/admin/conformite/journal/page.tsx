// Chantier 2B (dec. 2026) : journal des acces a la conformite, en lecture
// seule (ecran 16 du bilan 2A). 200 dernieres lignes, filtre par objet.
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { erreurSchema } from "@/lib/conformite/ecrans/espace";
import { estDans, OBJETS_JOURNAL } from "@/lib/conformite/listes";
import { supabaseService } from "@/lib/supabase-service";
import { JournalView, type LigneJournalEcran } from "../_components/JournalView";

export const dynamic = "force-dynamic";

export default async function JournalConformitePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const svc = supabaseService();
  const brut = (await searchParams).objet;
  const objet = estDans(OBJETS_JOURNAL, brut) ? brut : null;
  let q = svc.from("journal_acces_conformite").select("id,le,qui,objet,action,cible_reference").order("le", { ascending: false }).limit(200);
  if (objet) q = q.eq("objet", objet);
  const { data, error } = await q;
  const lignes: LigneJournalEcran[] = ((data ?? []) as Record<string, unknown>[]).map((l) => ({
    id: String(l.id),
    le: String(l.le ?? ""),
    qui: String(l.qui ?? ""),
    objet: String(l.objet ?? ""),
    action: String(l.action ?? ""),
    reference: typeof l.cible_reference === "string" ? l.cible_reference : null,
  }));
  return (
    <>
      <AidePage route="/admin/conformite/journal" />
      <JournalView lignes={lignes} objet={objet} sqlManquant={!!error && erreurSchema(error.code)} illisible={!!error && !erreurSchema(error.code)} />
    </>
  );
}
