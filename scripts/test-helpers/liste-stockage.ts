// Liste d'un dossier du faux stockage (non geree par fake-supabase.ts).
// A installer apres installFakeSupabase. `panne` : la liste echoue ; `muet` :
// l'effacement repond sans erreur mais n'efface rien (droit manquant).
export function installerListeStockage(db: { storage: Record<string, unknown> }) {
  const etat = { panne: false, muet: false };
  const base = globalThis.fetch;
  globalThis.fetch = (async (u: RequestInfo | URL, i?: RequestInit) => {
    const url = String(u instanceof Request ? u.url : u);
    const m = url.match(/\/storage\/v1\/object\/list\/([\w-]+)$/);
    if (m) {
      if (etat.panne) return new Response(JSON.stringify({ statusCode: "500", error: "internal", message: "panne simulee" }), { status: 500 });
      const { prefix, limit = 100, offset = 0 } = JSON.parse(String(i?.body)) as { prefix: string; limit?: number; offset?: number };
      const debut = `${m[1]}/${prefix.replace(/\/$/, "")}/`;
      const l = Object.keys(db.storage).filter((k) => k.startsWith(debut)).map((k) => ({ id: k, name: k.slice(debut.length), metadata: {} }));
      return new Response(JSON.stringify(l.slice(offset, offset + limit)), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (etat.muet && i?.method === "DELETE" && url.includes("/storage/v1/object/")) return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    return base(u, i);
  }) as typeof fetch;
  return etat;
}
