// Chantier 2B (dec. 2026) : registres manuels (ecran 13 du bilan 2A) :
// formations, controles internes, demandes des autorites, incidents de
// donnees, veille reglementaire, reprise des dossiers depuis 2024.
// Saisie et liste ; seules les colonnes de saisie partent vers l'ecran.
import { notFound } from "next/navigation";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { estTableChiffree, ouvrir } from "@/lib/conformite/chiffrement";
import { erreurSchema, estSlugRegistre, REGISTRES } from "@/lib/conformite/ecrans/espace";
import { supabaseService } from "@/lib/supabase-service";
import { un } from "../../_components/lecture";
import { RegistreView, type LigneRegistreEcran } from "../../_components/RegistreView";

export const dynamic = "force-dynamic";

export default async function RegistrePage({ params }: { params: Promise<{ registre: string }> }) {
  await requireAdminPage();
  const { registre } = await params;
  if (!estSlugRegistre(registre)) notFound();
  const def = REGISTRES[registre];
  const svc = supabaseService();
  const colonnes = ["id", ...def.champs.filter((c) => c.type !== "affaire").map((c) => c.nom)];
  const select = registre === "reprise-dossiers" ? `${colonnes.join(",")},crm_affaires(reference)` : colonnes.join(",");
  const { data, error } = await svc.from(def.table).select(select).order(def.ordre, { ascending: false, nullsFirst: false }).limit(500);
  // Textes chiffres (A16) : illisibles, la page le dit ; jamais le texte chiffre.
  const table = def.table;
  const ouvertes = ((data ?? []) as unknown as Record<string, unknown>[]).map((brute): Record<string, unknown> => (estTableChiffree(table) ? ouvrir(table, brute) : brute));
  const texteIllisible = ouvertes.some((l) => !!l.illisibles);
  const lignes: LigneRegistreEcran[] = ouvertes.map((l) => {
    const out: LigneRegistreEcran = { id: String(l.id) };
    for (const c of colonnes) {
      const v = l[c];
      if (c === "id") continue;
      out[c] = Array.isArray(v) ? v.map(String) : typeof v === "number" || typeof v === "boolean" || typeof v === "string" ? v : null;
    }
    if (registre === "reprise-dossiers") {
      const a = un(l.crm_affaires as Record<string, unknown> | Record<string, unknown>[] | null);
      out.affaire_reference = typeof a?.reference === "string" ? a.reference : null;
    }
    return out;
  });
  return (
    <>
      <AidePage route="/admin/conformite/registres/[registre]" />
      <RegistreView slug={registre} lignes={lignes} sqlManquant={!!error && erreurSchema(error.code)} illisible={texteIllisible || (!!error && !erreurSchema(error.code))} />
    </>
  );
}
