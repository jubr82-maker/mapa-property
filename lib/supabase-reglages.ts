// Reglages communs des clients Supabase (audit du 28 dec. 2026, F34 et I28).
// Regle du projet : une cle absente ne fait jamais tomber le site. Sans cle, la
// bibliotheque levait une erreur a la creation du client. Ici, chaque demande
// recoit a la place une reponse 503 « supabase_absent », comme une base en
// panne : l'appelant lit `error` et suit son chemin habituel. Rien ne part sur
// le reseau. Aucune valeur de cle n'est ecrite dans un journal.
const ABSENTE = "https://supabase-absent.invalid";

const reponse503: typeof fetch = async () =>
  new Response(JSON.stringify({ code: "supabase_absent", error: "supabase_absent", message: "supabase_absent", statusCode: "503" }), { status: 503, headers: { "content-type": "application/json" } });

let signale = false;

export function reglagesSupabase(url: string | undefined, cle: string | undefined): { url: string; cle: string; global?: { fetch: typeof fetch } } {
  if (url && cle) return { url, cle };
  if (!signale) {
    signale = true;
    console.error("[supabase] adresse ou cle absente des variables : la base est traitee comme en panne");
  }
  return { url: ABSENTE, cle: "absente", global: { fetch: reponse503 } };
}
