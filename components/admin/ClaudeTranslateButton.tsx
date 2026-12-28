"use client";

// Bouton "Traduire maintenant avec Claude API" (nov. 2026). L'API Claude
// n'est appelee QUE par un clic sur ce bouton (ou sur celui du resume
// d'import, qui envoie l'evenement CLAUDE_TRANSLATE_EVENT a la fiche).
// Avant l'appel : cout estime affiche ; si des champs anglais ou allemands
// sont deja remplis, confirmation AVANT l'appel. Apres : cout reel. Les
// textes sont places dans la fiche pour relecture ; rien n'est enregistre
// avant que Julien enregistre. Cle absente ou credit epuise : une phrase
// claire. Etape 0 (dec. 2026) : le bouton Mistral est retire, Claude est le
// seul outil de traduction. 26 dec. 2026 : le clic ouvre d'abord l'ecran
// « Voici exactement ce qui part vers l'IA » ; rien ne part sans « J'accepte
// d'envoyer ce texte » (ApercuEnvoiIA), accord verifie cote serveur.
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { estimateTranslationUsd } from "@/lib/claude/pricing";
import type { ClaudeUsageSummary } from "@/lib/claude/usage";
import type { ListingTranslation } from "@/lib/claude/translate-listing";
import { apercuTraduction, translateWithClaude } from "@/app/admin/properties/claude-actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ApercuEnvoiIA } from "@/components/admin/ApercuEnvoiIA";
import { ClaudeBudgetBanner, ClaudeUsageLine, useMoney } from "@/components/admin/ClaudeUsage";
import { budgetLevel } from "@/lib/claude/budget";
import { TexteEntier } from "@/components/ui/NomPropre";

export const CLAUDE_TRANSLATE_EVENT = "mapa-claude-translate";

export function ClaudeTranslateButton({
  source,
  filledCount,
  usage: initialUsage,
  propertyId,
  onTranslated,
}: {
  source: { title: string; description: string; short: string };
  /** Champs anglais et allemands deja remplis (confirmation avant l'appel). */
  filledCount: number;
  usage: ClaudeUsageSummary;
  propertyId: string;
  onTranslated: (en: ListingTranslation, de: ListingTranslation) => number;
}) {
  const t = useTranslations("admin_claude");
  const [usage, setUsage] = useState(initialUsage);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const money = useMoney(usage.usdPerEur);
  const empty = !source.title.trim() && !source.description.trim() && !source.short.trim();
  const estimate = estimateTranslationUsd([source.title, source.description, source.short]);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Budget du mois atteint (nov. 2026) : confirmation avant d'appeler Claude.
  const [askBudget, setAskBudget] = useState(false);
  const overBudget = usage.ready && budgetLevel(usage.monthUsd, usage.budget.usd) === "over";

  // Apercu ouvert pour CE texte ; une modification de la fiche le ferme.
  const [apercu, setApercu] = useState<{ budget: boolean; cle: string } | null>(null);
  const cleSource = JSON.stringify([source.title, source.description, source.short]);
  if (apercu && apercu.cle !== cleSource) setApercu(null);
  const { title, description, short } = source;
  const charger = useCallback((masques: string[]) => apercuTraduction({ title, description, short, masques }), [title, description, short]);

  function run(confirmOverBudget = false) {
    if (busy || empty) return;
    setMsg(null);
    if (overBudget && !confirmOverBudget) return setAskBudget(true);
    setAskBudget(false);
    if (filledCount > 0 && !window.confirm(t("confirm_overwrite", { count: filledCount }))) return;
    setApercu({ budget: confirmOverBudget, cle: cleSource });
  }

  async function envoyer(masques: string[], empreinte: string) {
    if (busy || !apercu) return;
    const confirmOverBudget = apercu.budget;
    setBusy(true);
    try {
      const r = await translateWithClaude({ ...source, propertyId, confirmOverBudget, masques, empreinte });
      setApercu(null);
      if (r.usage) setUsage(r.usage);
      if (!r.ok && r.code === "budget_confirm") return setAskBudget(true);
      if (!r.ok) return setMsg({ ok: false, text: r.costUsd ? `${r.error} ${t("cost_spent", { cost: money(r.costUsd) })}` : r.error });
      const applied = onTranslated(r.en, r.de);
      const cost = money(r.cost.usd);
      setMsg({ ok: true, text: [t("done", { count: applied, cost }), r.saved ? "" : t("not_saved_counter")].filter(Boolean).join(" ") });
    } catch {
      setMsg({ ok: false, text: t("err_network") });
    } finally {
      setBusy(false);
    }
  }

  // Bouton du resume d'import : amene ce bouton a l'ecran, cout estime
  // visible ; l'appel part seulement d'un clic sur ce bouton.
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const handler = () => {
      rootRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      buttonRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener(CLAUDE_TRANSLATE_EVENT, handler);
    return () => window.removeEventListener(CLAUDE_TRANSLATE_EVENT, handler);
  }, []);

  return (
    <div ref={rootRef} className="mt-3 space-y-1" data-claude-translate>
      <div className="flex flex-wrap items-center gap-3">
        <BoutonFerme ferme={empty} cle="biens.traduction_vide" enCours={busy}>
          <button
            ref={buttonRef}
            type="button"
            onClick={() => void run()}
            disabled={busy || empty}
            className="rounded-full bg-ink px-4 py-2 font-mono text-[11px] uppercase tracking-[0.2em] text-bg hover:bg-gold-deep disabled:opacity-50"
          >
            {busy ? t("running") : t("button")}
          </button>
        </BoutonFerme>
        {!empty && <span className="text-xs text-ink-mid">{t("estimate", { amount: money(estimate) })}</span>}
      </div>
      <p className="text-xs text-ink-soft">{t("hint")}</p>
      {apercu && <ApercuEnvoiIA charger={charger} onAccepter={(m, e) => void envoyer(m, e)} onAnnuler={() => setApercu(null)} occupe={busy} />}
      <ClaudeBudgetBanner usage={usage} />
      {askBudget && (
        <div role="alert" className="border-l-4 border-red-600 py-1.5 pl-3 text-sm text-red-800" data-claude-budget-confirm>
          <p><TexteEntier texte={t("budget_confirm_question")} /></p>
          <div className="mt-2 flex flex-wrap gap-3">
            <BoutonFerme enCours={busy}>
              <button type="button" onClick={() => void run(true)} disabled={busy} className="min-h-11 rounded-full bg-ink px-4 font-mono text-[11px] uppercase tracking-[0.2em] text-bg disabled:opacity-50">
                {t("budget_confirm_yes")}
              </button>
            </BoutonFerme>
            <button type="button" onClick={() => setAskBudget(false)} className="min-h-11 rounded-full border border-ink/30 px-4 font-mono text-[11px] uppercase tracking-[0.2em] text-ink">
              {t("budget_confirm_no")}
            </button>
          </div>
        </div>
      )}
      {msg && (
        <div role={msg.ok ? "status" : "alert"} className={`text-sm ${msg.ok ? "text-emerald-800" : "text-red-700"}`}>
          <span>{msg.text}</span>
        </div>
      )}
      <ClaudeUsageLine usage={usage} />
    </div>
  );
}
