/**
 * Adresse du site (liens et images des e-mails), jamais un domaine .com. Une
 * seule fonction (audit du 28 dec. 2026, I189) ; sans import serveur, la mise
 * en page des e-mails sert aussi aux apercus de l'admin.
 */
export function baseSite(): string {
  const v = process.env.NEXT_PUBLIC_SITE_URL;
  return v && /^https?:\/\//.test(v) ? v.replace(/\/+$/, "") : "https://mapaproperty.lu";
}
