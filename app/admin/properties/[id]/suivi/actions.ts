"use server";

// Lien prive du proprietaire et avis sur le prix (janv. 2027). Session admin
// verifiee en premier. Rien n'est envoye. L'adresse du lien n'est jamais
// ecrite dans un journal.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { creerLienProprietaire, enregistrerAvisPrix, revoquerLienProprietaire, type ErreurProprietaire } from "@/lib/proprietaire/gestion";
import type { AvisPrix } from "@/lib/proprietaire/regles";
import { supabaseService } from "@/lib/supabase-service";

export type RetourProprietaire = { ok: true; adresse?: string } | { ok: false; erreur: "session" | ErreurProprietaire };

const SESSION = { ok: false, erreur: "session" } as const;
const rafraichir = (bien: string) => revalidatePath(`/admin/properties/${bien}/suivi`);

export async function creerLienProprietaireAction(bien: string, mois: number, langue: string): Promise<RetourProprietaire> {
  const admin = await requireAdmin();
  if (!admin.ok) return SESSION;
  const r = await creerLienProprietaire(supabaseService(), bien, mois, langue);
  if (r.ok) rafraichir(bien);
  return r;
}

export async function revoquerLienProprietaireAction(bien: string, id: string): Promise<RetourProprietaire> {
  const admin = await requireAdmin();
  if (!admin.ok) return SESSION;
  const r = await revoquerLienProprietaire(supabaseService(), bien, id);
  if (r.ok) rafraichir(bien);
  return r;
}

export async function enregistrerAvisPrixAction(bien: string, avis: AvisPrix): Promise<RetourProprietaire> {
  const admin = await requireAdmin();
  if (!admin.ok) return SESSION;
  const r = await enregistrerAvisPrix(supabaseService(), bien, avis);
  if (r.ok) rafraichir(bien);
  return r;
}
