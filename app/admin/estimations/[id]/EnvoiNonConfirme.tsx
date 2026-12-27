"use client";

// Envoi « non confirme » de l'avis ou du rapport (27 dec. 2026) : Julien
// verifie dans Outlook, puis choisit. Un nouvel envoi se rouvre une seule fois
// par document. Le serveur controle tout (envoi-actions.ts).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { EvenementEnvoi, GenreEnvoi } from "@/lib/estimation/envoi-unique";
import { trancherEnvoiAction } from "../envoi-actions";

export function EnvoiNonConfirme({ id, genre, rouvert }: { id: string; genre: GenreEnvoi; rouvert: boolean }) {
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
      <p className="kn-note">{t("attention")}</p>
      <div className="kn-rang">
        <button type="button" className="kn-btn" disabled={enCours} onClick={() => choisir("confirme_parti")}>{t("parti")}</button>
        {rouvert ? null : <button type="button" className="kn-btn kn-btn-2" disabled={enCours} onClick={() => choisir("rouvert")}>{t("rouvrir")}</button>}
      </div>
      {rouvert ? <p>{t("erreur_deja_rouvert")}</p> : null}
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
