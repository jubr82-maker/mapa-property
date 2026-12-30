"use client";

// Ordre des questions d'une page (oct. 2026) : monter ou descendre.
// 30 dec. 2026 : une fleche fermee est grisee, sans encadre dessous. Sa raison
// reste la meme : info-bulle au survol, et texte lu par un lecteur d'ecran.
// aria-disabled et non disabled : la fleche garde le survol et le clavier.
import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { moveFaq } from "@/app/admin/faq/actions";
import { FERMES } from "@/lib/admin/aide/fermes";
import { FERME_LIBELLE } from "@/lib/admin/aide/fermes/compte";

export function FaqMoveButtons({ id, first, last }: { id: string; first: boolean; last: boolean }) {
  const t = useTranslations("admin_faq");
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const idRaison = useId();
  const move = (direction: "up" | "down") =>
    start(async () => {
      setError(null);
      const r = await moveFaq(id, direction).catch(() => ({ ok: false as const, error: t("err_network") }));
      if (!r.ok) setError(r.error);
      router.refresh();
    });
  const fleche = (direction: "up" | "down", ferme: boolean) => {
    const cle = first && last ? "faq.seule" : direction === "up" ? "faq.premiere" : "faq.derniere";
    const raison = ferme ? `${FERME_LIBELLE} ${FERMES[cle].raison} ${FERMES[cle].ouvrir}` : null;
    const idTexte = raison ? `${idRaison}-${direction}` : undefined;
    const nom = t(direction === "up" ? "move_up" : "move_down");
    return (
      <span className="inline-flex">
        <button
          type="button"
          onClick={() => {
            if (!busy && !ferme) move(direction);
          }}
          aria-disabled={ferme}
          aria-busy={busy}
          aria-describedby={idTexte}
          data-raison-ecrite
          aria-label={nom}
          title={raison ?? nom}
          className="rounded-md border border-[#3D4F63]/30 px-2 py-1 font-mono text-xs text-[#3D4F63] hover:bg-[#3D4F63]/5 aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
        >
          {direction === "up" ? "↑" : "↓"}
        </button>
        {raison ? (
          <span id={idTexte} className="sr-only">
            {raison}
          </span>
        ) : null}
      </span>
    );
  };
  return (
    <span className="inline-flex items-center gap-1">
      {fleche("up", first)}
      {fleche("down", last)}
      {error ? <span className="text-xs text-red-700">{error}<ErreurExpliquee cle="commun.enregistrement" suite /></span> : null}
    </span>
  );
}
