"use client";

// E-mails clients (16 dec. 2026) : choix du modele (liste fermee) et
// preparation de l'envoi sur le serveur.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { preparerEnvoiAction } from "../actions";

export function PreparerForm({ modeles, modeleInitial, query, envoiId, desactive, listeVide = false, modeleFixe = false }: {
  modeles: { id: string; nom: string; groupe: string }[];
  modeleInitial: string;
  query: string;
  envoiId: string | null;
  desactive: boolean;
  /** `desactive` parce que la liste choisie est vide (sinon : base pas a jour). */
  listeVide?: boolean;
  modeleFixe?: boolean;
}) {
  const t = useTranslations("admin_emails");
  const router = useRouter();
  const [modele, setModele] = useState(modeleInitial);
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const groupes = [...new Set(modeles.map((m) => m.groupe))];
  const erreur = (c: string) => (t.has(`erreur.${c}`) ? t(`erreur.${c}`) : t("erreur.inconnue"));
  return (
    <section className="k-section">
      {!modeleFixe ? (
        <label className="k-field">
          <span className="k-lbl">{t("modele")}</span>
          <select className="k-input" value={modele} onChange={(e) => setModele(e.target.value)} disabled={enCours}>
            <option value="">{t("choisir_modele")}</option>
            {groupes.map((g) => (
              <optgroup key={g} label={g}>
                {modeles.filter((m) => m.groupe === g).map((m) => (
                  <option key={m.id} value={m.id}>{m.nom}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
      ) : null}
      <div className="ke-actions" style={{ marginTop: 14 }}>
        <BoutonFerme ferme={desactive || !modele} cle={listeVide ? "emails.liste_vide" : desactive ? "emails.base" : "emails.modele_absent"} enCours={enCours}>
        <button
          type="button"
          className="k-btn"
          disabled={desactive || enCours || !modele}
          onClick={() =>
            demarrer(async () => {
              setMessage(null);
              const r = await preparerEnvoiAction({ modele, query, envoiId }).catch(() => ({ ok: false as const, erreur: "inconnue" }));
              if (!r.ok) return setMessage(erreur(r.erreur));
              router.push(`/admin/emails/envoi/${r.id}`);
              router.refresh();
            })
          }
        >
          {enCours ? t("preparation_en_cours") : t("preparer")}
        </button>
        </BoutonFerme>
      </div>
      <p className="k-note">{t("preparer_aide")}</p>
      {message ? <p className="k-error" role="status">{message}<ErreurExpliquee cle="commun.enregistrement" suite /></p> : null}
    </section>
  );
}
