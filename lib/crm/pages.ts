// Lecture complete d'une table, page par page (audit du 28 dec. 2026, I155).
// La base rend 1 000 lignes au plus par lecture, meme avec un limit plus
// grand : sans pages, un contact, un doublon ou une demande etait oublie sans
// rien dire. L'appelant trie sur une colonne unique (deux pages ne se
// recouvrent jamais) ; une page en echec rend l'erreur, jamais une liste
// partielle presentee comme complete.
type Brut = Record<string, unknown>;
type Reponse = { data: unknown; error: { code?: string; message?: string } | null };

const TAILLE = 1000;

export async function toutesPages(page: (de: number, a: number) => PromiseLike<Reponse>): Promise<{ data: Brut[]; error: Reponse["error"] }> {
  const out: Brut[] = [];
  for (let de = 0; ; de += TAILLE) {
    const { data, error } = await page(de, de + TAILLE - 1);
    if (error) return { data: [], error };
    const lignes = (data as Brut[] | null) ?? [];
    out.push(...lignes);
    if (lignes.length < TAILLE) return { data: out, error: null };
  }
}
