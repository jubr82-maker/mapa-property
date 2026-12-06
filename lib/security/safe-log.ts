// Historiques techniques sans donnees clients (etape 0, dec. 2026).
// Une erreur de base ou de reseau peut recopier la valeur fautive dans son
// message (« Key (email)=(x@y.lu) already exists », « invalid input syntax :
// "Jean Dupont" »). Dans la console du serveur, on n'ecrit donc que son
// code et son type, jamais son message ni ses details.
export function safeError(e: unknown): { code: string; name: string } {
  const o = (e ?? {}) as { code?: unknown; name?: unknown; status?: unknown };
  const code = typeof o.code === "string" || typeof o.code === "number" ? String(o.code) : typeof o.status === "number" ? `http_${o.status}` : "unknown_error";
  const name = typeof o.name === "string" ? o.name : e instanceof Error ? e.name : typeof e;
  return { code: code.slice(0, 40), name: name.slice(0, 40) };
}
