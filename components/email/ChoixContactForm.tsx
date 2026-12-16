"use client";

// E-mails clients (16 dec. 2026) : confirmation du choix « garder le
// contact ». Le choix part par un POST (/api/garder-contact) seulement
// quand la personne appuie sur le bouton : un robot qui ouvre le lien
// (antivirus de messagerie) ne change rien.
import { useState } from "react";
import { useTranslations } from "next-intl";

type Etat = "attente" | "envoi" | "oui" | "non" | "refus" | "expire" | "inconnu" | "erreur";

export function ChoixContactForm({ jeton, choix }: { jeton: string; choix: "oui" | "non" }) {
  const t = useTranslations("garder_contact");
  const [etat, setEtat] = useState<Etat>("attente");
  const confirmer = async () => {
    setEtat("envoi");
    try {
      const res = await fetch("/api/garder-contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jeton, choix }) });
      const r = (await res.json().catch(() => ({}))) as { resultat?: string };
      const x = r.resultat;
      setEtat(x === "oui" || x === "non" || x === "refus" || x === "expire" || x === "inconnu" ? x : "erreur");
    } catch {
      setEtat("erreur");
    }
  };
  const fini = etat !== "attente" && etat !== "envoi";
  return (
    <div className="mt-6 space-y-6">
      {!fini ? (
        <>
          <p className="break-words text-base text-ink-mid">{t(choix === "oui" ? "question_oui" : "question_non")}</p>
          <button
            type="button"
            onClick={confirmer}
            disabled={etat === "envoi"}
            className={`min-h-11 rounded-full px-6 py-3 text-base font-semibold disabled:opacity-60 ${choix === "oui" ? "bg-ink text-bg" : "border-2 border-ink text-ink"}`}
          >
            {t(choix === "oui" ? "confirmer_oui" : "confirmer_non")}
          </button>
        </>
      ) : null}
      <p role="status" aria-live="polite" className={`break-words text-base font-semibold ${etat === "erreur" || etat === "inconnu" || etat === "expire" ? "text-red-700" : "text-ink"}`}>
        {etat === "envoi" ? t("envoi") : fini ? t(`resultat_${etat}`) : ""}
      </p>
    </div>
  );
}
