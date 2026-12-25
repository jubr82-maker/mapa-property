"use server";

// Publications reseaux sociaux (25 dec. 2026) : valider, dater, corriger le
// texte, noter comme publiee. Aucune connexion a un reseau social.
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin/require-admin";
import { estLangue, publicationDe } from "@/lib/reseaux/catalogue";
import { annoncerPublicationsDuJour, appliquer, type Geste } from "@/lib/reseaux/publications";
import { supabaseService } from "@/lib/supabase-service";

export type Retour = { ok: true } | { ok: false; erreur: string };

function geste(g: unknown): Geste | null {
  const x = (g ?? {}) as { type?: unknown; date?: unknown; langue?: unknown; texte?: unknown };
  if (x.type === "valider" || x.type === "retirer" || x.type === "publiee") return { type: x.type };
  if (x.type === "date" && (x.date === null || (typeof x.date === "string" && /^20\d{2}-\d{2}-\d{2}$/.test(x.date) && !Number.isNaN(Date.parse(x.date))))) return { type: "date", date: x.date };
  if (x.type === "texte" && estLangue(x.langue) && typeof x.texte === "string") return { type: "texte", langue: x.langue, texte: x.texte };
  return null;
}

export async function publicationAction(cle: string, demande: Geste): Promise<Retour> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, erreur: "interdit" };
  const g = geste(demande);
  if (!g || !publicationDe(cle)) return { ok: false, erreur: "invalide" };
  const r = await appliquer(supabaseService(), cle, g, admin.user.email ?? "inconnu");
  // Validee ou datee apres le passage du matin : annoncee tout de suite si elle est pour aujourd'hui.
  if (r === "ok" && (g.type === "valider" || g.type === "date")) await annoncerPublicationsDuJour(supabaseService()).catch(() => null);
  revalidatePath("/admin/reseaux");
  revalidatePath(`/admin/reseaux/${cle}`);
  return r === "ok" ? { ok: true } : { ok: false, erreur: r };
}
