// Liste d'un espace entier du faux stockage, dossiers compris, comme le vrai :
// un dossier est rendu sans identifiant (id null). fake-supabase.ts ne la gere
// pas. A installer apres installFakeSupabase. `panne` : la liste echoue.
export function installerListeEspace(db: { storage: Record<string, Buffer> }) {
  const etat = { panne: false };
  const base = globalThis.fetch;
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => {
    const m = /\/storage\/v1\/object\/list\/([\w-]+)$/.exec(String(u instanceof Request ? u.url : u));
    if (!m) return base(u, i);
    const rendre = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { "content-type": "application/json" } });
    if (etat.panne) return rendre({ statusCode: "500", error: "internal", message: "panne simulee" }, 500);
    const { prefix = "", limit = 100, offset = 0 } = JSON.parse(String(i?.body)) as { prefix?: string; limit?: number; offset?: number };
    const debut = `${m[1]}/${prefix ? `${prefix.replace(/\/$/, "")}/` : ""}`;
    const vus = new Map<string, unknown>();
    for (const [k, contenu] of Object.entries(db.storage)) {
      if (!k.startsWith(debut)) continue;
      const [name, ...reste] = k.slice(debut.length).split("/");
      vus.set(name, reste.length ? { name, id: null, created_at: null, metadata: null } : { name, id: k, created_at: "2026-10-01T08:00:00Z", metadata: { size: contenu.length } });
    }
    return rendre([...vus].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => v).slice(offset, offset + limit));
  }) as typeof fetch;
  return etat;
}
