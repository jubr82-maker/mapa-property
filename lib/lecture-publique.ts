// Lectures des pages en cache (28 dec. 2026, I46 et sa suite). Une page
// publique est gardee jusqu'a 30 jours. Si la base ne repond pas au moment ou
// la page se refait, la lecture doit lever une erreur : Next.js garde alors la
// version precedente et reessaie a la visite suivante (guide ISR, « Handling
// uncaught exceptions »). Une liste vide n'est rendue que si la base a repondu
// et n'a rien, ou si l'erreur est durable : attendre n'y changerait rien.

/** Table ou colonne pas encore creee, lecture pas encore permise : SQL non lance, ce n'est pas une panne. */
const DURABLES = new Set(["42P01", "42703", "42501", "PGRST204", "PGRST205"]);

/** Adresse ou cle absente des variables : le site se construit et s'affiche sans les donnees de la base. */
export function baseAbsente(): boolean {
  return !process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
}

/** Erreur durable : `vide`. Panne : l'erreur est levee, la page precedente est gardee. */
export function videOuPanne<T>(erreur: unknown, vide: T): T {
  if (baseAbsente() || DURABLES.has((erreur as { code?: string } | null)?.code ?? "")) return vide;
  throw erreur instanceof Error ? erreur : new Error("lecture_indisponible");
}
