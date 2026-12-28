"use client";

// Chantier 2B (dec. 2026) : parties interactives de la fiche contact
// (maquette 1) : prochaine action, ajout d'un echange, bien propose,
// annulation d'une fusion. Chaque bouton appelle une action serveur gardee.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ajouterEchangeAction, annulerFusionAction, definirProchaineActionAction, marquerFaitAction, proposerBienAction } from "../actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { erreur } from "./format";

function useEnvoi() {
  const t = useTranslations("admin_contacts");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const envoyer = <R extends { ok: boolean; erreur?: string }>(fn: () => Promise<R>, apres?: (r: R) => void) =>
    demarrer(async () => {
      setMessage(null);
      const r = await fn().catch(() => null);
      if (!r?.ok) {
        setMessage(erreur(t, r?.erreur));
        return;
      }
      apres?.(r);
      router.refresh();
    });
  return { t, enCours, message, envoyer };
}

/** Formulaire « Ajouter une action » (texte + date et heure). */
export function FormAction({ reference, initialTexte = "", initialLe = "", onFini }: { reference: string; initialTexte?: string; initialLe?: string; onFini?: () => void }) {
  const { t, enCours, message, envoyer } = useEnvoi();
  const [texte, setTexte] = useState(initialTexte);
  const [le, setLe] = useState(initialLe);
  return (
    <form
      className="kc-form"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => definirProchaineActionAction({ reference, texte, le }), () => onFini?.());
      }}
    >
      <label className="k-field">
        <span className="k-lbl">{t("champ_prochaine_action")}</span>
        <input className="k-input" required maxLength={300} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder={t("action_placeholder")} />
      </label>
      <label className="k-field">
        <span className="k-lbl">{t("champ_prochaine_action_le")}</span>
        <input className="k-input" type="datetime-local" value={le} onChange={(e) => setLe(e.target.value)} />
      </label>
      <BoutonFerme enCours={enCours}><button type="submit" className="k-btn kc-btn-plat" disabled={enCours}>{t("action_enregistrer")}</button></BoutonFerme>
      {message ? <p className="k-error" role="status">{message}<ErreurExpliquee cle="commun.enregistrement" suite /></p> : null}
    </form>
  );
}

/** Bouton noir texte orange « Marquer comme fait » et lien « Changer ». */
export function ActionFaite({ reference, texte, leLocal }: { reference: string; texte: string; leLocal: string }) {
  const { t, enCours, message, envoyer } = useEnvoi();
  const [changer, setChanger] = useState(false);
  return (
    <>
      <div className="k-wrap">
        <BoutonFerme enCours={enCours}>
        <button type="button" className="k-btn k-btn-noir-orange" disabled={enCours} onClick={() => envoyer(() => marquerFaitAction({ reference }))}>
          {t("marquer_fait")}
        </button>
        </BoutonFerme>
        <button type="button" className="k-btn k-btn-ghost k-btn-sm" aria-expanded={changer} onClick={() => setChanger((v) => !v)}>
          {t("action_changer")}
        </button>
      </div>
      {message ? <p className="k-error" role="status">{message}<ErreurExpliquee cle="commun.enregistrement" suite /></p> : null}
      {changer ? <FormAction reference={reference} initialTexte={texte} initialLe={leLocal} onFini={() => setChanger(false)} /> : null}
    </>
  );
}

/** Petit formulaire « Ajouter un échange » (type en liste fermee, texte chiffre). */
export function FormEchange({ reference, types }: { reference: string; types: { code: string; libelle: string }[] }) {
  const { t, enCours, message, envoyer } = useEnvoi();
  const [type, setType] = useState(types[0]?.code ?? "note");
  const [texte, setTexte] = useState("");
  return (
    <form
      className="kc-form"
      style={{ paddingTop: 16, borderTop: "1px solid var(--k-filet)" }}
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => ajouterEchangeAction({ reference, type, texte }), () => setTexte(""));
      }}
    >
      <p className="k-lbl">{t("echange_ajouter")}</p>
      <div className="k-wrap" role="radiogroup" aria-label={t("echange_type")}>
        {types.map((x) => (
          <label key={x.code} className="k-chip">
            <input type="radio" name="type_echange" value={x.code} checked={type === x.code} onChange={() => setType(x.code)} />
            {x.libelle}
          </label>
        ))}
      </div>
      <label className="k-field">
        <span className="kc-sr">{t("echange_texte")}</span>
        <textarea className="k-ta" rows={3} maxLength={2000} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder={t("echange_placeholder")} />
      </label>
      <BoutonFerme enCours={enCours}><button type="submit" className="k-btn kc-btn-plat" disabled={enCours}>{t("echange_enregistrer")}</button></BoutonFerme>
      {message ? <p className="k-error" role="status">{message}<ErreurExpliquee cle="commun.enregistrement" suite /></p> : null}
    </form>
  );
}

/** Lien « Proposer » : le serveur verifie l'accord, note l'historique et rend l'e-mail prepare (si l'adresse est connue). */
export function Proposer({ reference, bien }: { reference: string; bien: string }) {
  const { t, enCours, message, envoyer } = useEnvoi();
  return (
    <span className="k-stack" style={{ gap: 4, alignItems: "flex-end" }}>
      <BoutonFerme enCours={enCours}>
      <button
        type="button"
        className="k-a"
        style={{ background: "none", border: 0, padding: 0, font: "inherit", fontSize: 14, cursor: "pointer" }}
        disabled={enCours}
        onClick={() =>
          envoyer(
            () => proposerBienAction({ reference, bien }),
            (r) => {
              if (r.ok && r.mailto) window.location.href = r.mailto;
            },
          )
        }
      >
        {t("proposer")}
      </button>
      </BoutonFerme>
      {message ? <span className="k-error" role="status">{message}<ErreurExpliquee cle="commun.enregistrement" suite /></span> : null}
    </span>
  );
}

/** « Défaire la fusion » (30 jours). */
export function DefaireFusion({ fusionId }: { fusionId: string }) {
  const { t, enCours, message, envoyer } = useEnvoi();
  // Fiche modifiee depuis la fusion : seconde question, les valeurs remplacees vont dans l'historique.
  const defaire = async () => {
    const r = await annulerFusionAction({ fusionId });
    return !r.ok && r.erreur === "fusion_modifiee" && window.confirm(t("defaire_confirmer_modifiee")) ? annulerFusionAction({ fusionId, confirmee: true }) : r;
  };
  return (
    <span className="k-stack" style={{ gap: 4 }}>
      <BoutonFerme enCours={enCours}>
      <button
        type="button"
        className="k-btn k-btn-ghost k-btn-sm kc-btn-plat"
        disabled={enCours}
        onClick={() => {
          if (window.confirm(t("defaire_confirmer"))) envoyer(defaire);
        }}
      >
        {t("defaire_fusion")}
      </button>
      </BoutonFerme>
      {message ? <span className="k-error" role="status">{message}<ErreurExpliquee cle="contacts.fusion" suite /></span> : null}
    </span>
  );
}
