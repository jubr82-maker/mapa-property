"use client";

// Envoi « non confirme » (27 dec. 2026) : avis, rapport, affinage, relances des
// vendeurs et du CRM. Julien verifie dans Outlook, puis choisit. Un nouvel
// envoi se rouvre une seule fois, et seulement si le precedent est termine.
// `interrompu` : l'envoi n'a jamais fini (serveur arrete), il ne se rouvre pas.
// Le serveur et la base controlent tout (envoi-actions.ts, SQL 74).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { EvenementEnvoi,GenreEnvoi } from "@/lib/estimation/envoi-unique";
import { trancherEnvoiAction } from "../envoi-actions";

export interface EnvoiNonConfirmeProps {
  id: string;
  genre: GenreEnvoi;
  rouvert: boolean;
  interrompu?: boolean;
  /** Copie dans « Elements envoyes » allumee (OUTLOOK_COPIE_ENVOYES_ACTIF). */
  copieActive: boolean;
}

export function EnvoiNonConfirme({ id, genre, rouvert, interrompu = false, copieActive }: EnvoiNonConfirmeProps) {
  const t = useTranslations("admin_envoi");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const choisir = (choix: EvenementEnvoi) =>
    demarrer(async () => {
      const r = await trancherEnvoiAction(id, genre, choix).catch(() => ({ ok: false as const, erreur: "reponse" }));
      setErreur(r.ok ? null : t(`erreur_${t.has(`erreur_${r.erreur}`) ? r.erreur : "enregistrement"}`));
      router.refresh();
    });
  return (
    <div className="kn-pile" data-non-confirme={genre}>
      <p className="kn-fort">{t("verifier")}</p>
      {copieActive ? null : <p className="kn-note" data-copie-eteinte>{t("copie_eteinte")}</p>}
      <BoutonFerme className="ka-ferme-large" enCours={enCours}>
        <div className="kn-rang">
          <button type="button" className="kn-btn" disabled={enCours} onClick={() => choisir("confirme_parti")}>{t("parti")}</button>
          {rouvert || interrompu ? null : <button type="button" className="kn-btn kn-btn-2" disabled={enCours} onClick={() => choisir("rouvert")}>{t("rouvrir")}</button>}
        </div>
      </BoutonFerme>
      {interrompu ? <p><TexteEntier texte={t("interrompu")} /></p> : rouvert ? <p><TexteEntier texte={t("erreur_deja_rouvert")} /></p> : null}
      {erreur ? <p className="kn-bandeau kn-bandeau-alerte" role="alert">{erreur}</p> : null}
    </div>
  );
}

/** Choix deja faits sur cet envoi, avec leur date (journal des envois). */
export function JournalEnvois({ lignes }: { lignes: string[] }) {
  const t = useTranslations("admin_envoi");
  if (!lignes.length) return null;
  return (
    <div className="kn-pile" data-journal-envois>
      <p className="kn-fort">{t("journal")}</p>
      <ul className="kn-note">{lignes.map((l) => <li key={l}>{l}</li>)}</ul>
    </div>
  );
}
