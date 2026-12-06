"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";
import { track } from "@/lib/tracking/track";

interface Props {
  propertyId: string;
  type?: string;
  commune?: string;
  price?: number | null;
  offmarket?: boolean;
}

/**
 * Composant invisible qui :
 *  - fire `property_view` dans le système d'events unifié (`/api/track`),
 *    qui compte aussi la vue du bien (property_views, anti-doublon DB)
 */
export function PropertyViewTracker({
  propertyId,
  type,
  commune,
  price,
  offmarket,
}: Props) {
  const locale = useLocale();

  useEffect(() => {
    if (!propertyId) return;
    // Etape 0 (dec. 2026, quotas Vercel) : un seul appel. /api/track compte
    // aussi la vue du bien (property_views) a partir de property_view, avec
    // le meme consentement "Statistiques" (track() ne part pas sans lui).
    track("property_view", {
      property_id: propertyId,
      type: type ?? undefined,
      commune: commune ?? undefined,
      price: price ?? undefined,
      offmarket: offmarket ?? undefined,
    });
  }, [propertyId, locale, type, commune, price, offmarket]);

  return null;
}
