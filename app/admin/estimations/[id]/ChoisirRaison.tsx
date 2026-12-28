"use client";

// Raison de la demande (27 dec. 2026) : choisie ou changee dans la meme liste
// que le formulaire public, tant que le rapport ecrit n'est pas parti. Sans
// raison (« A qualifier »), le serveur refuse tout envoi. Chaque changement
// reste dans l'historique (visite-actions.ts, choisirRaisonAction).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import type { Parcours } from "@/lib/estimation/tarifs-visite";
import { choisirRaisonAction } from "../visite-actions";

export interface ChoisirRaisonProps {
  id: string;
  raisons: [string, string][];
  parcours: Parcours | null;
  /** Raison telle que la base la garde : le serveur refuse si un autre onglet l'a changee depuis. */
  vue: string;
  /** Raison du jour, valeur de la liste ; vide : aucune, ou ancienne reponse qui n'est plus proposee. */
  actuelle: string;
  /** Pourquoi la raison ne peut plus changer ; null : modifiable. */
  verrou: string | null;
  /** Phrases datees, de la plus recente a la plus ancienne. */
  historique: string[];
}

export function ChoisirRaison({ id, raisons, parcours, vue, actuelle, verrou, historique }: ChoisirRaisonProps) {
  const t = useTranslations("admin_visite");
  const router = useRouter();
  // null : la liste montre la raison du jour. Le message reste apres la mise a jour de la page.
  const [choix, setChoix] = useState<string | null>(null);
  const raison = choix ?? actuelle;
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  return (
    <section className="kn-bloc" aria-labelledby="qualifier-titre" data-raison-demande={parcours ?? "inconnu"} data-a-qualifier={parcours ? undefined : true}>
      <div className="kn-entete">
        <h2 className="kn-h2" id="qualifier-titre">{t(parcours ? "raison_titre" : "choisir_raison")}</h2>
        <StatutExplique statut={`estimations_parcours.${parcours ?? "inconnu"}`}>
          <span className={`kn-etiquette${parcours ? "" : " kn-etiquette-vive"}`}>{t(`parcours_${parcours ?? "inconnu"}`)}</span>
        </StatutExplique>
      </div>
      {verrou ? <p className="kn-fort" id="raison-verrou" data-raison-verrou>{verrou}</p> : <p>{t(parcours ? "raison_aide" : "choisir_raison_aide")}</p>}
      <form
        className="kn-rang"
        onSubmit={(e) => {
          e.preventDefault();
          demarrer(async () => {
            const r = await choisirRaisonAction(id, raison, vue).catch(() => ({ ok: false as const, erreur: "reponse" }));
            setChoix(null);
            setMessage(r.ok ? { ok: true, texte: t("raison_changee") } : { ok: false, texte: t(`erreur_${r.erreur}`) });
            router.refresh();
          });
        }}
      >
        <label className="kn-champ" style={{ flex: "1 1 260px" }}>
          {t("raison")}
          <select className="kn-saisie" value={raison} required disabled={verrou !== null} aria-describedby={verrou ? "raison-verrou" : undefined} onChange={(e) => { setChoix(e.target.value); setMessage(null); }}>
            <option value="">{t("choisir")}</option>
            {raisons.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        {/* Pleine largeur : le bouton passe sous la liste, sa raison juste en dessous. */}
        <BoutonFerme
          className="w-full"
          ferme={verrou !== null || !raison || raison === actuelle}
          cle={verrou !== null ? "estimations.raison_verrou" : !raison ? "estimations.raison_absente" : "estimations.raison_identique"}
          enCours={enCours}
        >
          <button type="submit" className="kn-btn" disabled={enCours || verrou !== null || !raison || raison === actuelle}>{t("raison_enregistrer")}</button>
        </BoutonFerme>
      </form>
      {message ? <p className={message.ok ? "kn-bandeau" : "kn-bandeau kn-bandeau-alerte"} role={message.ok ? "status" : "alert"}>{message.texte}</p> : null}
      {historique.length ? (
        <div className="kn-pile" data-historique-raisons>
          <h3 className="kn-h3">{t("raison_historique")}</h3>
          <ul className="kn-note">{historique.map((h) => <li key={h}>{h}</li>)}</ul>
        </div>
      ) : null}
    </section>
  );
}
