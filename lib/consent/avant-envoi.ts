// Filtre donne a Vercel Analytics et Speed Insights (navigateur seulement).
// Leurs scripts restent dans la page apres un retrait de l'accord ; ce filtre
// relit l'accord a chaque envoi et rend null sans lui, ou sur une page a jeton
// personnel. Separe de mesure.ts, que le serveur importe aussi (/api/track) :
// le serveur ne charge plus le module du navigateur (store.ts).
import { adresseMesuree } from "@/lib/consent/mesure";
import { estPageAJeton } from "@/lib/consent/pages-a-jeton";
import { hasStatsConsent } from "@/lib/consent/store";

/** Filtre « beforeSend » de Vercel Analytics et Speed Insights. */
export function avantEnvoi<E extends { url: string }>(evenement: E): E | null {
  if (!hasStatsConsent() || estPageAJeton(evenement.url)) return null;
  const url = adresseMesuree(evenement.url);
  return url ? { ...evenement, url } : null;
}
