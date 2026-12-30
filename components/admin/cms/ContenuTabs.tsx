"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { RafraichirSite } from "@/components/admin/RafraichirSite";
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
  const [tab, setTab] = useState<Tab>("content");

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
        <RafraichirSite />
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
