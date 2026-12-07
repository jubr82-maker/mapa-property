// Cookies de la session admin (etape 1, dec. 2026). La bibliotheque Supabase
// les pose par defaut lisibles par le code de la page (httpOnly: false) et
// sans Secure. Depuis que la Passkey passe par le serveur, plus aucun code du
// navigateur n'a besoin de les lire :
//   httpOnly : un script injecte dans une page ne peut pas voler la session ;
//   secure   : jamais envoyes en clair (sauf en developpement local) ;
//   sameSite lax : jamais joints a un envoi (POST) venu d'un autre site. Pas
//   "strict" : un lien recu par e-mail (mot de passe oublie, alerte) arriverait
//   sans session, et le lien de mot de passe ne fonctionnerait plus.
const fixed = () => ({ httpOnly: true, secure: process.env.NODE_ENV !== "development", sameSite: "lax" as const, path: "/" });

export function sessionCookieOptions<T extends object>(options: T | undefined): Omit<T, "httpOnly" | "secure" | "sameSite" | "path"> & ReturnType<typeof fixed> {
  return { ...(options as T), ...fixed() };
}
