"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { rechercheMesuree } from "@/lib/consent/mesure";
import { estPageAJeton } from "@/lib/consent/pages-a-jeton";
import { track } from "@/lib/tracking/track";

/**
 * Auto-track les page_view à chaque navigation.
 * Inclure une fois dans le root layout.
 */
export function TrackPageView() {
  const pathname = usePathname();
  const sp = useSearchParams();

  useEffect(() => {
    // Etape 0 : la page de preferences e-mail porte un jeton personnel dans
    // son adresse ; elle n'est jamais suivie.
    if (pathname.includes("/preferences-email/")) return;
    // 16 et 25 dec. 2026 : « garder le contact » et espace vendeur, meme regle.
    if (estPageAJeton(pathname)) return;
    // Filtres connus seulement : jamais le texte libre ni la ville saisis.
    track("page_view", { pathname, search: rechercheMesuree(sp.toString()) });
  }, [pathname, sp]);

  return null;
}
