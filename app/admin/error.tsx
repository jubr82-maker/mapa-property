"use client";

// Page de l'admin en panne (audit IA2) : le menu reste en place, le message dit
// quoi faire, le bouton relance la page. Jamais le texte de l'erreur (il peut
// contenir une donnee). Textes dans lib/admin/aide : ceux de next-intl ne sont
// pas tous charges sans session complete.
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { AIDE } from "@/lib/admin/aide/libelles";

export default function ErreurAdmin({ retry }: { error: Error & { digest?: string }; reset: () => void; retry: () => void }) {
  return (
    <div role="alert" className="max-w-xl space-y-4 rounded-2xl border border-ink/15 bg-bg-soft p-6">
      <ErreurExpliquee cle="commun.page" />
      <button type="button" onClick={() => retry()} className="min-h-11 rounded-full bg-ink px-5 text-sm font-semibold text-bg">
        {AIDE.reessayer}
      </button>
    </div>
  );
}
