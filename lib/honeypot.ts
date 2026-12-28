/** Faux si le champ piège, invisible pour une personne, a été rempli. */
export function checkHoneypot(value: unknown): boolean {
  return value === undefined || value === null || value === false || (typeof value === "string" && value.trim() === "");
}
