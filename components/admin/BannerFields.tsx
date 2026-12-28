"use client";

// Bandeaux "Sous compromis", "Vendu", "Loue" (nov. 2026, SQL 35) dans la
// fiche admin. Etape 1C (dec. 2026) : bandeau, position et couleur reunis
// dans la section 2 « Statut, bandeau et etiquette », avec un SEUL apercu
// de la carte du bien (PropertyCardPreview, plus bas), qui reflete en
// direct le bandeau ET l'etiquette commerciale avant enregistrement. Le
// serveur refuse toute combinaison hors liste (app/admin/properties/actions.ts).
import { useTranslations } from "next-intl";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { StatusBanner } from "@/components/property/StatusBanner";
import {
  BANNER_COLORS,
  BANNER_POSITIONS,
  bannersFor,
  isBannerColor,
  isBannerPosition,
  isStatusBanner,
} from "@/lib/property-banner";
import { resolveBadgeStyles } from "@/lib/badge-style";
import { effectiveBadge } from "@/lib/listing/families";
import { formatPrice } from "@/lib/format/numbers";
import { NomPropre, TexteEntier } from "@/components/ui/NomPropre";

type BannerKey = "status_banner" | "banner_position" | "banner_color";

const selectCls =
  "block w-full rounded-md border border-[#3D4F63]/20 bg-white px-3 py-2 font-mono text-sm text-[#1A1F2A] focus:border-[#e0af6e] focus:outline-none disabled:opacity-50";
const labelCls = "block font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/70";

/** Bandeau affiche sur la carte (ou aucun) : meme regle que le site public. */
function previewBanner(kind: string, position: string, color: string, transaction: string | null) {
  const allowed = bannersFor(transaction);
  return isStatusBanner(kind) && allowed.includes(kind)
    ? {
        kind,
        position: isBannerPosition(position) ? position : ("straight" as const),
        color: isBannerColor(color) ? color : ("sapin" as const),
      }
    : null;
}

/** Les trois listes du bandeau : bandeau, position, couleur (dans cet ordre). */
export function BannerFields({
  available,
  transaction,
  value,
  onChange,
}: {
  available: boolean;
  transaction: string | null;
  value: { kind: string; position: string; color: string };
  onChange: (key: BannerKey, v: string) => void;
}) {
  const t = useTranslations("admin_properties");
  const allowed = bannersFor(transaction);
  const none = value.kind === "";

  return (
    <div className="space-y-4 md:col-span-2" data-admin-banner>
      {!available && <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900"><TexteEntier texte={t("banner_unavailable")} /></p>}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <label className="block">
          <span className={labelCls}>{t("f_banner")}</span>
          <select
            value={value.kind}
            onChange={(e) => onChange("status_banner", e.target.value)}
            disabled={!available}
            className={`mt-1 ${selectCls}`}
            data-banner-kind
          >
            <option value="">{t("banner_none")}</option>
            {allowed.map((k) => (
              <option key={k} value={k}>
                {t(`banner_${k}`)}
              </option>
            ))}
            {/* Valeur enregistree devenue incoherente (transaction changee) : visible pour la retirer. */}
            {value.kind !== "" && !allowed.includes(value.kind as never) && <option value={value.kind}>{value.kind}</option>}
          </select>
        </label>
        <label className="block">
          <span className={labelCls}>{t("f_banner_position")}</span>
          <select
            value={value.position}
            onChange={(e) => onChange("banner_position", e.target.value)}
            disabled={!available || none}
            className={`mt-1 ${selectCls}`}
            data-banner-position-select
          >
            {BANNER_POSITIONS.map((p) => (
              <option key={p} value={p}>
                {t(`banner_position_${p}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelCls}>{t("f_banner_color")}</span>
          <select
            value={value.color}
            onChange={(e) => onChange("banner_color", e.target.value)}
            disabled={!available || none}
            className={`mt-1 ${selectCls}`}
            data-banner-color-select
          >
            {BANNER_COLORS.map((c) => (
              <option key={c} value={c}>
                {t(`banner_color_${c}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-[#3D4F63]/60">{t("hint_banner")}</p>
      {isStatusBanner(value.kind) ? (
        <div className="text-sm font-semibold text-ink">
          <StatutExplique statut={`bien_bandeau.${value.kind}`}>{t(`banner_${value.kind}`)}</StatutExplique>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Apercu unique de la carte du bien (etape 1C) : bandeau, etiquette
 * commerciale (taille et position), regle du mandat exclusif (etiquette
 * « Exclusivite » a la place de celle choisie) et regle « jamais
 * d'etiquette avec un bandeau », comme PropertyCard sur le site public.
 */
export function PropertyCardPreview({
  banner,
  badge,
  mandateType,
  card,
}: {
  banner: { kind: string; position: string; color: string; transaction: string | null };
  badge: { label: string; size: string; position: string };
  mandateType: string;
  card: { coverUrl: string | null; title: string; place: string; price: string; transaction: string | null };
}) {
  const t = useTranslations("admin_properties");
  const tb = useTranslations("status_banner");
  const shown = previewBanner(banner.kind, banner.position, banner.color, banner.transaction);
  // Meme envoi que l'enregistrement : taille et position seulement avec une etiquette choisie.
  const chosen = badge.label.length > 0;
  const label = effectiveBadge(chosen ? badge.label : null, mandateType || null);
  const badgeStyle = shown ? null : resolveBadgeStyles(label, chosen ? badge.size : null, chosen ? badge.position : null);
  const price =
    shown?.kind === "sold"
      ? tb("sold_price")
      : shown?.kind === "rented"
        ? tb("rented_price")
        : card.price
          ? `${formatPrice(Number(card.price), "fr")}${card.transaction === "rent" ? t("banner_preview_per_month") : ""}`
          : "";

  return (
    <div className="md:col-span-2" data-card-preview>
      <p className={labelCls}>{t("banner_preview")}</p>
      <div data-banner-preview className="mt-2 w-full max-w-[360px] overflow-hidden rounded-xl border border-border-subtle bg-bg">
        <div className="relative aspect-[4/3] overflow-hidden bg-bg-deep">
          {card.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={card.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center font-mono text-xs uppercase tracking-widest text-ink-soft">{t("banner_preview_no_photo")}</div>
          )}
          {shown && <StatusBanner banner={shown} variant="card" />}
          {badgeStyle && label && (
            <span
              data-preview-badge
              className={`absolute rounded-full font-mono uppercase backdrop-blur ${badgeStyle.sizeClass} ${badgeStyle.positionClass}`}
              style={badgeStyle.inlineStyle}
            >
              {label}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2 p-4">
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-ink-soft"><NomPropre texte={card.place} /></p>
          <p className="break-words font-display text-lg font-bold leading-tight text-ink"><TexteEntier texte={card.title} /></p>
          <p className="font-display text-xl font-black tracking-tight text-ink">{price}</p>
        </div>
      </div>
    </div>
  );
}
