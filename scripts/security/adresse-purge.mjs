// Adresse vers laquelle le secret de purge peut partir (D21, 28 dec. 2026) : le
// vrai site en https, ou ce Mac. Toute autre adresse est refusee avant l'envoi.
/** @param {unknown} brut @returns {string | null} adresse sans barre finale, ou null si elle est refusee */
export function adresseDePurge(brut) {
  let u;
  try {
    u = new URL(String(brut));
  } catch {
    return null;
  }
  if (u.username || u.password) return null;
  if (u.origin === "https://mapaproperty.lu") return u.origin;
  return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1") ? u.origin : null;
}
