"use client";

// E-mails clients (16 dec. 2026) : editeur d'un modele (objet, paragraphes)
// et apercu exact. Les passages entre crochets sont remplis par le code :
// ils doivent rester tels quels (sinon refus, avec la raison).
// 24 dec. 2026 : une instance par version (« Personnel », « General »),
// cote a cote ; « Personnel » vide : le texte « General » part a sa place.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { TexteEntier } from "@/components/ui/NomPropre";
import { apercuAction, enregistrerTexteAction, revenirAuValideAction } from "../actions";

type Texte = { objet: string; paragraphes: string[] };

type Props = {
  id: string;
  langue: string;
  version: "personnel" | "general";
  /** null : « Personnel » pas encore ecrit. */
  initial: Texte | null;
  /** Texte « General » (pour partir de lui quand « Personnel » est vide). */
  general: Texte;
  modifie: boolean;
  /** Une version validee existe (JSON) : « Revenir a la version validee » la retablit. */
  valideExiste: boolean;
  desactive: boolean;
  apercu: { objet: string; html: string } | null;
};

export function EditeurModele({ id, langue, version, initial, general, modifie, valideExiste, desactive, apercu }: Props) {
  const t = useTranslations("admin_emails");
  const router = useRouter();
  const [texte, setTexte] = useState<Texte>(initial ?? { objet: "", paragraphes: [] });
  const vide = !texte.objet.trim() && !texte.paragraphes.some((p) => p.trim());
  const [vue, setVue] = useState(apercu);
  const [enCours, demarrer] = useTransition();
  const [confirmer, setConfirmer] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const erreur = (c: string) => (t.has(`erreur.${c}`) ? t(`erreur.${c}`) : t("erreur.inconnue"));
  const maj = (i: number, v: string) => setTexte((x) => ({ ...x, paragraphes: x.paragraphes.map((p, j) => (j === i ? v : p)) }));
  const action = (fn: () => Promise<void>) => demarrer(async () => { setMessage(null); await fn(); });

  return (
    <section className="ke-version-bloc" aria-labelledby={`ke-version-${version}`}>
      <h2 className="k-h2" id={`ke-version-${version}`}>{t(`version.${version}`)}</h2>
      <p className="k-note">{t(`version_aide.${version}`)}</p>
      <div className="k-stack">
        {vide ? (
          <div className="ke-encart">
            <p className="k-note" style={{ marginTop: 0 }}>{t("personnel_vide")}</p>
            <button type="button" className="k-btn k-btn-ghost" onClick={() => setTexte({ objet: general.objet, paragraphes: [...general.paragraphes] })}>{t("partir_du_general")}</button>
          </div>
        ) : null}
        <label className="k-field">
          <span className="k-lbl">{t("objet")}</span>
          <input type="text" className="k-input" value={texte.objet} maxLength={300} onChange={(e) => setTexte((x) => ({ ...x, objet: e.target.value }))} />
        </label>
        {texte.paragraphes.map((p, i) => (
          <label key={i} className="k-field">
            <span className="k-lbl">{t("paragraphe", { n: i + 1 })}</span>
            <textarea value={p} maxLength={3000} onChange={(e) => maj(i, e.target.value)} />
            <span className="ke-actions">
              {texte.paragraphes.length > 1 ? (
                <button type="button" className="k-btn k-btn-ghost k-btn-sm" onClick={() => setTexte((x) => ({ ...x, paragraphes: x.paragraphes.filter((_, j) => j !== i) }))}>{t("retirer_paragraphe")}</button>
              ) : null}
            </span>
          </label>
        ))}
        {texte.paragraphes.length < 12 ? (
          <button type="button" className="k-btn k-btn-ghost" onClick={() => setTexte((x) => ({ ...x, paragraphes: [...x.paragraphes, ""] }))}>{t("ajouter_paragraphe")}</button>
        ) : null}
        <p className="k-note"><TexteEntier texte={t("crochets_aide")} /></p>
        <div className="ke-actions">
          <BoutonFerme ferme={vide} cle="emails.texte_vide" enCours={enCours}><button type="button" className="k-btn k-btn-ghost" disabled={enCours || vide} onClick={() => action(async () => {
            const r = await apercuAction({ id, langue, version, ...texte }).catch(() => ({ ok: false as const, erreur: "inconnue" }));
            if (r.ok) setVue({ objet: r.objet, html: r.html });
            else setMessage({ ok: false, texte: erreur(r.erreur) });
          })}>{t("voir_apercu")}</button></BoutonFerme>
          <BoutonFerme ferme={desactive || vide} cle={desactive ? "emails.base" : "emails.texte_vide"} enCours={enCours}><button type="button" className="k-btn" disabled={enCours || desactive || vide} onClick={() => action(async () => {
            const r = await enregistrerTexteAction({ id, langue, version, ...texte }).catch(() => ({ ok: false as const, erreur: "inconnue" }));
            if (!r.ok) return setMessage({ ok: false, texte: erreur(r.erreur) });
            const a = await apercuAction({ id, langue, version, ...texte }).catch(() => null);
            if (a?.ok) setVue({ objet: a.objet, html: a.html });
            setMessage({ ok: true, texte: t("texte_enregistre") });
            router.refresh();
          })}>{t("enregistrer")}</button></BoutonFerme>
        </div>
        {modifie ? (
          <div className="ke-encart">
            <p className="k-note" style={{ marginTop: 0 }}>{t(valideExiste ? "version_modifiee" : "version_modifiee_sans_valide")}</p>
            {!confirmer ? (
              <BoutonFerme ferme={desactive} cle="emails.base" enCours={enCours}><button type="button" className="k-btn k-btn-ghost" disabled={enCours || desactive} onClick={() => setConfirmer(true)}>{t("revenir_valide")}</button></BoutonFerme>
            ) : (
              <div className="ke-actions">
                <BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-alerte" disabled={enCours} onClick={() => action(async () => {
                  const r = await revenirAuValideAction({ id, langue, version }).catch(() => ({ ok: false as const, erreur: "inconnue" }));
                  if (!r.ok) return setMessage({ ok: false, texte: erreur(r.erreur) });
                  setConfirmer(false);
                  setMessage({ ok: true, texte: t("valide_retabli") });
                  router.refresh();
                  window.location.reload();
                })}>{t("revenir_valide_confirmer")}</button></BoutonFerme>
                <button type="button" className="k-btn k-btn-ghost" onClick={() => setConfirmer(false)}>{t("annuler")}</button>
              </div>
            )}
          </div>
        ) : null}
        {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}{message.ok ? null : <ErreurExpliquee cle="commun.enregistrement" suite />}</p> : null}
      </div>
      <div className="ke-version-apercu">
        <p className="k-lbl">{t("apercu")}</p>
        {vide ? <p className="k-note">{t("apercu_personnel_vide")}</p> : vue ? (
          <>
            <p className="ke-objet">{vue.objet}</p>
            <iframe className="ke-apercu" title={t("apercu")} srcDoc={vue.html} sandbox="" />
          </>
        ) : (
          <p className="k-error">{t("apercu_impossible")}<ErreurExpliquee cle="emails.apercu" suite /></p>
        )}
        <p className="k-note">{t("apercu_note")}</p>
      </div>
    </section>
  );
}
