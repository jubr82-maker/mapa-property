"use client";

// E-mails clients (16 dec. 2026) : editeur d'un modele (objet, paragraphes)
// et apercu exact. Les passages entre crochets sont remplis par le code :
// ils doivent rester tels quels (sinon refus, avec la raison).
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { apercuAction, enregistrerTexteAction, revenirAuValideAction } from "../actions";

type Texte = { objet: string; paragraphes: string[] };

export function EditeurModele({ id, langue, initial, modifie, desactive, apercu }: { id: string; langue: string; initial: Texte; modifie: boolean; desactive: boolean; apercu: { objet: string; html: string } | null }) {
  const t = useTranslations("admin_emails");
  const router = useRouter();
  const [texte, setTexte] = useState<Texte>(initial);
  const [vue, setVue] = useState(apercu);
  const [enCours, demarrer] = useTransition();
  const [confirmer, setConfirmer] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const erreur = (c: string) => (t.has(`erreur.${c}`) ? t(`erreur.${c}`) : t("erreur.inconnue"));
  const maj = (i: number, v: string) => setTexte((x) => ({ ...x, paragraphes: x.paragraphes.map((p, j) => (j === i ? v : p)) }));
  const action = (fn: () => Promise<void>) => demarrer(async () => { setMessage(null); await fn(); });

  return (
    <div className="ke-editeur" style={{ marginTop: 20 }}>
      <div className="k-stack">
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
        <p className="k-note">{t("crochets_aide")}</p>
        <div className="ke-actions">
          <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => action(async () => {
            const r = await apercuAction({ id, langue, ...texte }).catch(() => ({ ok: false as const, erreur: "inconnue" }));
            if (r.ok) setVue({ objet: r.objet, html: r.html });
            else setMessage({ ok: false, texte: erreur(r.erreur) });
          })}>{t("voir_apercu")}</button>
          <button type="button" className="k-btn" disabled={enCours || desactive} onClick={() => action(async () => {
            const r = await enregistrerTexteAction({ id, langue, ...texte }).catch(() => ({ ok: false as const, erreur: "inconnue" }));
            if (!r.ok) return setMessage({ ok: false, texte: erreur(r.erreur) });
            const a = await apercuAction({ id, langue, ...texte }).catch(() => null);
            if (a?.ok) setVue({ objet: a.objet, html: a.html });
            setMessage({ ok: true, texte: t("texte_enregistre") });
            router.refresh();
          })}>{t("enregistrer")}</button>
        </div>
        {modifie ? (
          <div className="k-box" style={{ marginTop: 8 }}>
            <p className="k-note" style={{ marginTop: 0 }}>{t("version_modifiee")}</p>
            {!confirmer ? (
              <button type="button" className="k-btn k-btn-ghost" disabled={enCours || desactive} onClick={() => setConfirmer(true)}>{t("revenir_valide")}</button>
            ) : (
              <div className="ke-actions">
                <button type="button" className="k-btn k-btn-alerte" disabled={enCours} onClick={() => action(async () => {
                  const r = await revenirAuValideAction({ id, langue }).catch(() => ({ ok: false as const, erreur: "inconnue" }));
                  if (!r.ok) return setMessage({ ok: false, texte: erreur(r.erreur) });
                  setConfirmer(false);
                  setMessage({ ok: true, texte: t("valide_retabli") });
                  router.refresh();
                  window.location.reload();
                })}>{t("revenir_valide_confirmer")}</button>
                <button type="button" className="k-btn k-btn-ghost" onClick={() => setConfirmer(false)}>{t("annuler")}</button>
              </div>
            )}
          </div>
        ) : null}
        {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}</p> : null}
      </div>
      <div>
        <p className="k-lbl">{t("apercu")}</p>
        {vue ? (
          <>
            <p className="ke-objet">{vue.objet}</p>
            <iframe className="ke-apercu" title={t("apercu")} srcDoc={vue.html} sandbox="" />
          </>
        ) : (
          <p className="k-error">{t("apercu_impossible")}</p>
        )}
        <p className="k-note">{t("apercu_note")}</p>
      </div>
    </div>
  );
}
