"use client";

// Etapes d'une publication (telecharger, copier, publier) et resultat d'une
// story, partages par le calendrier de la semaine et la page Aujourd'hui.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { etapeAction,resultatAction } from "@/app/admin/reseaux/semaine/actions";
import type { Etape } from "@/lib/reseaux/semaine";

const ETAPES: Etape[] = ["telecharger", "copier", "publier"];
const LETTRES = ["A", "B", "C", "D"];

export function EtapesPublication({ id, etapes, titre }: { id: string; etapes: Etape[]; titre: string }) {
  const t = useTranslations("admin_semaine");
  const router = useRouter();
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const cocher = (etape: Etape, faite: boolean) =>
    demarrer(async () => {
      const r = await etapeAction(id, etape, faite).catch(() => ({ ok: false as const, erreur: "enregistrement" as const }));
      setErreur(r.ok ? null : r.erreur);
      if (r.ok) router.refresh();
    });
  return (
    <div role="group" aria-label={t("etapes_de", { titre })}>
      <div className="kn-rang">
        {ETAPES.map((e) => (
          <label key={e} className="kn-case">
            <input type="checkbox" checked={etapes.includes(e)} disabled={enCours} onChange={(x) => cocher(e, x.target.checked)} />
            <span>{t(`etape_${e}`)}</span>
          </label>
        ))}
      </div>
      {erreur ? <p className="kn-fort" role="alert">{t(`erreur_${erreur}`)}</p> : null}
    </div>
  );
}

export function ResultatStory({ id, reponses }: { id: string; reponses: number }) {
  const t = useTranslations("admin_semaine");
  const router = useRouter();
  const [v, setV] = useState<string[]>(() => Array.from({ length: reponses }, () => ""));
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  return (
    <form
      className="kn-pile"
      onSubmit={(e) => {
        e.preventDefault();
        demarrer(async () => {
          const r = await resultatAction(id, v.map(Number)).catch(() => ({ ok: false as const, erreur: "enregistrement" as const }));
          setErreur(r.ok ? null : r.erreur);
          if (r.ok) router.refresh();
        });
      }}
    >
      <p className="kn-note">{t("resultat_aide")}</p>
      <div className="kn-rang">
        {v.map((x, i) => (
          <label key={i} className="kn-champ">
            {t("resultat_champ", { lettre: LETTRES[i] })}
            <input className="kn-saisie kn-saisie-court" type="number" inputMode="numeric" min={0} max={100} step={1} required value={x} onChange={(e) => setV((l) => l.map((y, j) => (j === i ? e.target.value : y)))} />
          </label>
        ))}
        <BoutonFerme className="self-end" enCours={enCours}><button type="submit" className="kn-btn kn-btn-2" disabled={enCours}>{t("resultat_noter")}</button></BoutonFerme>
      </div>
      {erreur ? <p className="kn-fort" role="alert">{t(`erreur_${erreur}`)}</p> : null}
    </form>
  );
}
