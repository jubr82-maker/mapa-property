"use client";

// Espace vendeur : petits formulaires de l'admin (25 dec. 2026).
import { DateField } from "@/components/ui/DateField";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { LigneVisite } from "@/lib/vendeur/gestion";
import { avisAction, creerAccesAction, envoyerLienAction, etapeAction, immotopAction, revoquerAction, statutVisiteAction, traiterAction, verifierContactAction, visiteAction } from "./actions";

type R = { ok: boolean; erreur?: string };

function useEnvoi() {
  const t = useTranslations("admin_espace_vendeur");
  const [etat, setEtat] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  // `silencieux` : une verification reussie n'affiche pas « C'est enregistre ».
  const faire = (fn: () => Promise<R>, apres?: () => void, silencieux = false) =>
    demarrer(async () => {
      const r = await fn().catch((): R => ({ ok: false }));
      setEtat(r.ok && silencieux ? null : { ok: r.ok, texte: r.ok ? t("enregistre") : t(`erreur_${r.erreur ?? "echec"}`) });
      if (r.ok) apres?.();
    });
  const message = etat ? <p className={etat.ok ? "k-success" : "k-error"} role="status">{etat.texte}</p> : null;
  return { t, enCours, faire, message };
}

export function CreerLien({ bien }: { bien: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  const [ref, setRef] = useState("");
  // Etape 1 : la personne trouvee, montree avant toute creation.
  const [vue, setVue] = useState<{ id: string; reference: string; nom: string; email: string } | null>(null);
  const [cree, setCree] = useState<{ lien: string; jeton: string; nom: string; email: string; reference: string } | null>(null);
  const [envoye, setEnvoye] = useState(false);
  const recommencer = () => { setVue(null); setCree(null); setEnvoye(false); };
  return (
    <div className="ks-form">
      <label className="k-field"><span className="k-lbl">{t("contact")}</span><input className="k-input" value={ref} maxLength={20} placeholder={t("contact_exemple")} onChange={(e) => { setRef(e.target.value); recommencer(); }} /></label>
      {!vue && !cree ? (
        <button type="button" className="k-btn" disabled={enCours || !ref.trim()} onClick={() => faire(async () => { const r = await verifierContactAction(bien, ref); setVue(r.ok ? r : null); return r.ok ? { ok: true, erreur: undefined } : r; }, undefined, true)}>{t("verifier")}</button>
      ) : null}
      {vue && !cree ? (
        <div className="k-box" style={{ alignSelf: "stretch" }}>
          <p style={{ marginTop: 0 }}>{t("verif_titre")}</p>
          <p><strong>{vue.nom}</strong> <span className="k-note">{vue.reference}</span></p>
          <p className="k-note">{t("verif_email", { email: vue.email })}</p>
          <div className="ks-actions">
            <button type="button" className="k-btn" disabled={enCours} onClick={() => faire(async () => { const r = await creerAccesAction(bien, vue.reference, vue.id); setEnvoye(false); setCree(r.ok ? r : null); return r; })}>{t("confirmer_creer")}</button>
            <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => { setRef(""); recommencer(); }}>{t("pas_lui")}</button>
          </div>
        </div>
      ) : null}
      {cree ? (
        <div className="k-box" style={{ alignSelf: "stretch" }}>
          <p style={{ marginTop: 0 }}>{t("lien_une_fois")}</p>
          <p style={{ overflowWrap: "anywhere" }}><strong>{cree.lien}</strong></p>
          <div className="ks-actions">
            <button type="button" className="k-btn" disabled={enCours || envoye} onClick={() => faire(() => envoyerLienAction(bien, cree.jeton, cree.reference), () => setEnvoye(true))}>{envoye ? t("envoye") : t("envoyer_a", { nom: cree.nom, email: cree.email })}</button>
            <button type="button" className="k-btn k-btn-ghost" onClick={() => void navigator.clipboard?.writeText(cree.lien)}>{t("copier")}</button>
          </div>
        </div>
      ) : null}
      {message}
    </div>
  );
}

export function Revoquer({ bien, id }: { bien: string; id: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  return <span><button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => faire(() => revoquerAction(bien, id))}>{t("couper")}</button>{message}</span>;
}

export function Traiter({ bien, id }: { bien: string; id: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  return <span><button type="button" className="k-btn" disabled={enCours} onClick={() => faire(() => traiterAction(bien, id))}>{t("traitee")}</button>{message}</span>;
}

export function Etape({ bien, texte, le }: { bien: string; texte: string; le: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  const [x, setX] = useState(texte);
  const [d, setD] = useState(le);
  return (
    <div className="ks-form">
      <label className="k-field"><span className="k-lbl">{t("etape_texte")}</span><textarea className="k-ta" rows={3} maxLength={300} value={x} onChange={(e) => setX(e.target.value)} /></label>
      <div className="k-field"><span className="k-lbl">{t("etape_date")}</span><DateField value={d} onChange={setD} ariaLabel={t("etape_date")} /></div>
      <button type="button" className="k-btn" disabled={enCours} onClick={() => faire(() => etapeAction(bien, x, d))}>{t("enregistrer")}</button>
      {message}
    </div>
  );
}

export function Immotop({ bien, aujourdhui }: { bien: string; aujourdhui: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  const [n, setN] = useState("");
  const [d, setD] = useState(aujourdhui);
  return (
    <div className="ks-form">
      <label className="k-field"><span className="k-lbl">{t("immotop_vues")}</span><input className="k-input" inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} /></label>
      <div className="k-field"><span className="k-lbl">{t("immotop_date")}</span><DateField value={d} max={aujourdhui} onChange={setD} ariaLabel={t("immotop_date")} /></div>
      <button type="button" className="k-btn" disabled={enCours || !n} onClick={() => faire(() => immotopAction(bien, d, Number(n)), () => setN(""))}>{t("enregistrer")}</button>
      {message}
    </div>
  );
}

export function AjoutVisite({ bien }: { bien: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  const [d, setD] = useState("");
  return (
    <div className="ks-form">
      <label className="k-field"><span className="k-lbl">{t("visite_date")}</span><input type="datetime-local" className="k-input" value={d} onChange={(e) => setD(e.target.value)} /></label>
      <button type="button" className="k-btn" disabled={enCours || !d} onClick={() => faire(() => visiteAction(bien, d), () => setD(""))}>{t("visite_ajouter")}</button>
      {message}
    </div>
  );
}

export function Visite({ bien, v }: { bien: string; v: LigneVisite }) {
  const { t, enCours, faire, message } = useEnvoi();
  const [avis, setAvis] = useState(v.avis ?? "");
  return (
    <div className="ks-form" style={{ flex: "1 1 320px" }}>
      <label className="k-field"><span className="k-lbl">{t("visite_statut")}</span>
        <select className="k-select" value={v.statut} disabled={enCours} onChange={(e) => { const s = e.target.value; faire(() => statutVisiteAction(bien, v.id, s)); }}>
          {(["prevue", "faite", "annulee"] as const).map((s) => <option key={s} value={s}>{t(`statut_${s}`)}</option>)}
        </select>
      </label>
      {v.statut === "faite" ? (
        <>
          <label className="k-field"><span className="k-lbl">{t("avis")}</span><textarea className="k-ta" rows={4} maxLength={1000} value={avis} onChange={(e) => setAvis(e.target.value)} /></label>
          <p className="k-note">{t(v.avis_montre_le ? "avis_montre" : "avis_cache")}</p>
          <div className="ks-actions">
            <button type="button" className="k-btn" disabled={enCours || avis.trim().length < 3} onClick={() => faire(() => avisAction(bien, v.id, avis, true))}>{t("avis_montrer")}</button>
            <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => faire(() => avisAction(bien, v.id, avis, false))}>{t("avis_garder")}</button>
          </div>
        </>
      ) : null}
      {message}
    </div>
  );
}
