"use server";

// Espace conformite (dec. 2026) : bouton « Telecharger les listes
// maintenant ». Administrateur seulement (liste autorisee + double
// authentification, la meme regle que is_mapa_admin() dans la base),
// verifie EN PREMIER. Fichier separe de espace-actions.ts : « Verifier un
// nom » n'a jamais acces au reseau, ce bouton si (sites officiels de l'Union
// europeenne et des Nations unies seulement, en-tetes neutres).
//
//   1. garde administrateur ;
//   2. anti double clic cote serveur : une demande deja lancee il y a moins
//      de ANTI_DOUBLE_MIN minutes (plus que la duree maximale d'une mise a
//      jour, 300 secondes) est refusee ;
//   3. ligne au journal AVANT le telechargement (journal indisponible : refus),
//      avec un numero tire au hasard. Deux demandes au meme instant passent
//      toutes deux l'etape 2 : apres l'ecriture, seule la plus ancienne des
//      demandes recentes continue, l'autre est refusee ;
//   4. Union europeenne puis Nations unies, chacune isolee ;
//   5. bilan au journal (etat de chaque liste, jamais de nom de personne).
import { randomUUID } from "node:crypto";
import { requireAdmin } from "@/lib/admin/require-admin";
import { journaliser } from "@/lib/conformite/journal";
import { mettreAJourLesListes, resultatEcran, type ResultatListeEcran } from "@/lib/conformite/sanctions/planification";
import { supabaseService } from "@/lib/supabase-service";

export type ResultatTelechargement = { ok: true; listes: ResultatListeEcran[] } | { ok: false; raison: "interdit" | "en_cours" | "journal" };

const ANTI_DOUBLE_MIN = 6;
const DETAIL_DEMANDE = "listes_sanctions:demande";

export async function telechargerListesAction(): Promise<ResultatTelechargement> {
  const admin = await requireAdmin();
  if (!admin.ok) return { ok: false, raison: "interdit" };
  const debutMs = Date.now();
  const svc = supabaseService();
  const qui = admin.user.email ?? "inconnu";

  const depuis = new Date(debutMs - ANTI_DOUBLE_MIN * 60_000).toISOString();
  const recentes = () => svc.from("journal_acces_conformite").select("id,detail").like("detail", `${DETAIL_DEMANDE}%`).gte("le", depuis).order("le", { ascending: true }).order("id", { ascending: true }).limit(1);
  const avant = await recentes();
  if (avant.data && avant.data.length > 0) return { ok: false, raison: "en_cours" };

  const numero = `${DETAIL_DEMANDE}:${randomUUID()}`;
  const trace = await journaliser(svc, { qui, objet: "registre", action: "telechargement", detail: numero });
  if (!trace) return { ok: false, raison: "journal" };
  const apres = await recentes();
  const premiere = (apres.data?.[0] as { detail?: string } | undefined)?.detail;
  if (apres.error || premiere !== numero) return { ok: false, raison: "en_cours" };

  const bilans = await mettreAJourLesListes(svc, debutMs);
  await journaliser(svc, { qui, objet: "registre", action: "telechargement", detail: `listes_sanctions:${bilans.map((b) => `${b.liste}=${b.etat}`).join(",")}` });
  return { ok: true, listes: bilans.map(resultatEcran) };
}
