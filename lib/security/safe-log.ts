// Historiques techniques sans donnees clients (etape 0, dec. 2026).
// Une erreur de base ou de reseau peut recopier la valeur fautive dans son
// message (« Key (email)=(x@y.lu) already exists », « invalid input syntax :
// "Jean Dupont" »). Dans la console du serveur, on n'ecrit donc que son
// code et son type, jamais son message ni ses details.
/**
 * Cause d'un echec pour un journal, un e-mail ou l'ecran (audit du 28 dec.
 * 2026, D11) : nos propres codes, en un seul mot, passent tels quels ; tout
 * autre message (stockage, reseau, base) est remplace par son code et son type.
 */
export function codeErreur(e: unknown): string {
  const m = e instanceof Error ? e.message : typeof e === "string" ? e : "";
  if (/^[A-Za-z]\w{2,100}$/.test(m) || /^backup_key_invalid \(/.test(m)) return m;
  if (/^(?:Backup )?R2 not configured/i.test(m)) return "r2_absent";
  const { code, name } = safeError(e);
  return `${name}_${code}`;
}

export function safeError(e: unknown): { code: string; name: string } {
  const o = (e ?? {}) as { code?: unknown; name?: unknown; status?: unknown };
  const code = typeof o.code === "string" || typeof o.code === "number" ? String(o.code) : typeof o.status === "number" ? `http_${o.status}` : "unknown_error";
  const name = typeof o.name === "string" ? o.name : e instanceof Error ? e.name : typeof e;
  return { code: code.slice(0, 40), name: name.slice(0, 40) };
}
