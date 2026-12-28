"use client";

// Espace vendeur (25 dec. 2026) : demande d'action. Liste fermee, aucun texte
// libre ; la demande part chez l'agence apres confirmation par e-mail.
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Turnstile, type TurnstileHandle } from "@/components/ui/Turnstile";
import { posterFormulaire } from "@/lib/forms/envoi-formulaire";
import { ACTIONS_VENDEUR } from "@/lib/vendeur/actions-possibles";

type Etat = "attente" | "envoi" | "ok" | "limite" | "erreur";
const turnstile = Boolean(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);

export function DemandeAction({ jeton }: { jeton: string }) {
  const t = useTranslations("espace_vendeur");
  const [action, setAction] = useState<string>(ACTIONS_VENDEUR[0]);
  const [verif, setVerif] = useState<string | null>(null);
  const [sansVerif, setSansVerif] = useState(false);
  const [etat, setEtat] = useState<Etat>("attente");
  const turnstileRef = useRef<TurnstileHandle>(null);
  const envoyer = async () => {
    setEtat("envoi");
    const r = await posterFormulaire("/api/espace-vendeur/demande", { jeton, action, turnstile_token: verif ?? undefined }, () => {
      // Jeton anti-robots a usage unique : un nouveau pour un nouvel essai.
      turnstileRef.current?.reset();
      setVerif(null);
    });
    setEtat(r.ok ? "ok" : r.erreur === "limite" ? "limite" : "erreur");
  };
  if (etat === "ok") return <p role="status" className="text-lg font-semibold text-ink break-words">{t("demande_envoyee")}</p>;
  return (
    <div className="flex flex-col items-start gap-4">
      <label className="flex w-full min-w-0 flex-col gap-1.5">
        <span className="text-base text-ink">{t("action_label")}</span>
        <select value={action} onChange={(e) => setAction(e.target.value)} className="min-h-11 w-full rounded-md border border-line bg-bg px-4 py-2.5 text-base text-ink focus:border-gold focus:outline-none">
          {ACTIONS_VENDEUR.map((a) => <option key={a} value={a}>{t(`action_${a}`)}</option>)}
        </select>
      </label>
      {turnstile ? <Turnstile ref={turnstileRef} onToken={setVerif} onUnavailable={() => setSansVerif(true)} /> : null}
      <button type="button" onClick={envoyer} disabled={etat === "envoi" || (turnstile && !verif && !sansVerif)} className="min-h-11 rounded-full bg-ink px-6 py-3 text-base font-semibold text-bg disabled:opacity-60">{t("demander_bouton")}</button>
      <p role="status" aria-live="polite" className="text-base font-semibold text-ink break-words">{etat === "limite" ? t("demande_limite") : etat === "erreur" ? t("erreur") : ""}</p>
    </div>
  );
}
