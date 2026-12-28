"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ContentTab, type ContentRow } from "./ContentTab";
import { FontsTab, type TokenRow } from "./FontsTab";
import { ColorsTab } from "./ColorsTab";

type Tab = "content" | "fonts" | "colors";

export function ContenuTabs({
  initialContent,
  initialTokens,
}: {
  initialContent: ContentRow[];
  initialTokens: TokenRow[];
}) {
  const t = useTranslations("admin_cms");
  const tn = useTranslations("admin_notices");
  const [tab, setTab] = useState<Tab>("content");
  const [revalidating, setRevalidating] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  async function onRevalidate() {
    setRevalidating(true);
    setFlash(null);
    try {
      const r = await fetch("/api/admin/cms/revalidate", { method: "POST" });
      if (!r.ok) {
        const json = (await r.json().catch(() => ({}))) as { error?: unknown };
        setFlash(r.status === 401 || r.status === 403 ? tn("err_session") : typeof json.error === "string" ? json.error : tn("err_http", { status: r.status }));
      } else {
        // Seule la reussite s'efface toute seule ; un refus reste affiche.
        setFlash(t("refresh_ok"));
        setTimeout(() => setFlash(null), 4000);
      }
    } catch {
      setFlash(tn("err_network"));
    } finally {
      setRevalidating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex gap-1 rounded-lg border border-[#3D4F63]/15 bg-white p-1">
          <TabButton active={tab === "content"} onClick={() => setTab("content")}>
            {t("tab_texts")}
          </TabButton>
          <TabButton active={tab === "fonts"} onClick={() => setTab("fonts")}>
            {t("tab_fonts")}
          </TabButton>
          <TabButton active={tab === "colors"} onClick={() => setTab("colors")}>
            {t("tab_colors")}
          </TabButton>
        </nav>
        <div className="flex items-center gap-3">
          {flash && (
            <span role="status" className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#3D4F63]/70">
              {flash}
            </span>
          )}
          <BoutonFerme enCours={revalidating}>
            <button
              type="button"
              onClick={onRevalidate}
              disabled={revalidating}
              className="rounded-lg border border-[#3D4F63]/20 bg-[#3D4F63] px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F5EFE1] transition-colors hover:bg-[#2D3F53] disabled:opacity-50"
            >
              {revalidating ? t("busy") : t("refresh")}
            </button>
          </BoutonFerme>
        </div>
      </div>

      {/* Les trois onglets restent dans la page (audit IA39) : changer d'onglet
          ne perd ni la saisie en cours ni la valeur qui vient d'etre enregistree. */}
      <div hidden={tab !== "content"}><ContentTab initial={initialContent} /></div>
      <div hidden={tab !== "fonts"}><FontsTab initial={initialTokens} /></div>
      <div hidden={tab !== "colors"}><ColorsTab initial={initialTokens} /></div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md px-4 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.2em] transition-colors ${
        active
          ? "bg-[#3D4F63] text-[#F5EFE1]"
          : "text-[#3D4F63] hover:bg-[#3D4F63]/10"
      }`}
    >
      {children}
    </button>
  );
}
