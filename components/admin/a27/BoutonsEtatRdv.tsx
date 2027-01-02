"use client";

// Fait, reporter, annuler un rendez-vous, en un geste. Rien n'est supprime :
// un rendez-vous annule ou fait peut redevenir prevu.
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { changerEtatRendezVousAction, type RetourRdv } from "@/app/admin/agenda/actions";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { EtatRdv } from "@/lib/crm/rendez-vous";
import { erreurRdv } from "@/lib/crm/rendez-vous-textes";

export function BoutonsEtatRdv({ id, etat, nom }: { id: string; etat: EtatRdv; nom: string }) {
  const t = useTranslations("admin_2027");
  const router = useRouter();
  const enCours = useRef(false);
  const [message, setMessage] = useState<string | null>(null);
  const passer = async (vers: EtatRdv) => {
    // Un second clic pendant l'enregistrement ne fait rien.
    if (enCours.current) return;
    enCours.current = true;
    setMessage(null);
    const r = await changerEtatRendezVousAction(id, vers).catch((): RetourRdv => ({ ok: false, erreur: "ecriture" }));
    enCours.current = false;
    if (!r.ok) return setMessage(erreurRdv(t, r.erreur));
    router.refresh();
  };
  const gestes: [EtatRdv, string][] = etat === "prevu" ? [["fait", t("geste_fait")], ["reporte", t("geste_reporter")], ["annule", t("geste_annuler")]] : [["prevu", t("geste_prevu")]];
  return (
    <div className="a27-gestes" role="group" aria-label={t("gestes", { nom })}>
      {gestes.map(([vers, texte]) => <button key={vers} type="button" className="a27-btn a27-btn-doux" onClick={() => void passer(vers)}>{texte}</button>)}
      {message ? <p role="status"><strong><TexteEntier texte={message} /></strong></p> : null}
    </div>
  );
}
