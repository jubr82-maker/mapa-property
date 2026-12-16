"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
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
    // 16 dec. 2026 : page du choix « garder le contact », meme regle.
    if (pathname.includes("/garder-contact/")) return;
    const qs = sp.toString();
    track("page_view", {
      pathname,
      search: qs ? `?${qs}` : "",
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, sp]);

  return null;
}
