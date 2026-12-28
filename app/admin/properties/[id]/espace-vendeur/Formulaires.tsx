"use client";

// Espace vendeur : petits formulaires de l'admin (25 dec. 2026).
import { DateField } from "@/components/ui/DateField";
import { TexteEntier } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { Choix, ChoixAffaire, Destinataire, LigneVisite } from "@/lib/vendeur/gestion";
import { alerteVueAction, avisAction, choixAction, creerAccesAction, envoyerLienAction, etapeAction, immotopAction, revoquerAction, statutVisiteAction, traiterAction, visiteAction } from "./actions";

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
  const message = etat ? <><p className={etat.ok ? "k-success" : "k-error"} role="status">{etat.texte}</p>{etat.ok ? null : <ErreurExpliquee cle="vendeur.enregistrement" suite />}</> : null;
  return { t, enCours, faire, message };
}

/**
 * Lien vendeur (B du 26 dec. 2026) : 1. liste des vendeurs parties d'une
 * affaire en cours du bien, aucun choix par defaut ; 2. recapitulatif (bien,
 * mandat, nom, e-mail) puis creation ; 3. envoi a cette personne. Le serveur
 * reverifie tout a chaque etape.
 */
export function CreerLien({ bien, bienNom }: { bien: string; bienNom: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  const [choix, setChoix] = useState<Choix | null>(null);
  const [vu, setVu] = useState<{ affaire: ChoixAffaire; personne: Destinataire } | null>(null);
  const [cree, setCree] = useState<{ lien: string; jeton: string; nom: string; email: string; affaire: string; mandat: string; affaireId: string; contactId: string } | null>(null);
  const [envoye, setEnvoye] = useState(false);
  const [copie, setCopie] = useState<"faite" | "echec" | null>(null);
  const copierLien = (lien: string) => Promise.resolve().then(() => navigator.clipboard.writeText(lien)).then(() => setCopie("faite"), () => setCopie("echec"));
  const recommencer = () => { setChoix(null); setVu(null); setCree(null); setEnvoye(false); setCopie(null); };
  const libMandat = (m: string) => (t.has(`mandat_${m}` as never) ? t(`mandat_${m}` as never) : m);
  return (
    <div className="ks-form">
      {!choix && !cree ? (
        <BoutonFerme enCours={enCours}>
          <button type="button" className="k-btn" disabled={enCours} onClick={() => faire(async () => { const r = await choixAction(bien); setChoix(r); return { ok: true }; }, undefined, true)}>{t("preparer_lien")}</button>
        </BoutonFerme>
      ) : null}
      {choix?.ok && !vu && !cree ? (
        <fieldset className="k-box" style={{ alignSelf: "stretch" }} data-choix-vendeur>
          <legend className="k-lbl">{t("choisir_destinataire")}</legend>
          {choix.affaires.map((a) => (
            <div key={a.id} style={{ marginBottom: 12 }}>
              <p className="k-note" style={{ marginTop: 0 }}>{t("affaire_ligne", { reference: a.reference, mandat: libMandat(choix.mandat), statut: t(`affaire_${a.statut}`) })}</p>
              {a.vendeurs.length ? (
                <ul className="ks-liste">
                  {a.vendeurs.map((v) => (
                    <li key={v.contactId}>
                      <span style={{ overflowWrap: "anywhere" }}>{v.utilisable ? <><strong>{v.nom}</strong> <span className="k-note">{v.email}</span></> : <span className="k-note">{t(`vendeur_${v.raison ?? "contact"}`, { reference: v.reference })}</span>}</span>
                      {v.utilisable ? <button type="button" className="k-btn k-btn-ghost" onClick={() => setVu({ affaire: a, personne: v })}>{t("choisir")}</button> : null}
                    </li>
                  ))}
                </ul>
              ) : <p className="k-note">{t("affaire_sans_vendeur")}</p>}
            </div>
          ))}
          <button type="button" className="k-btn k-btn-ghost" onClick={recommencer}>{t("annuler")}</button>
        </fieldset>
      ) : null}
      {choix && !choix.ok ? <p className="k-band k-band-jaune" role="alert">{t(`choix_${choix.erreur}`)}</p> : null}
      {vu && !cree ? (
        <div className="k-box" style={{ alignSelf: "stretch" }} data-recap-vendeur>
          <p style={{ marginTop: 0 }}>{t("recap_titre")}</p>
          <dl style={{ margin: 0, overflowWrap: "anywhere" }}>
            <dt className="k-lbl">{t("recap_bien")}</dt><dd>{bienNom}</dd>
            <dt className="k-lbl">{t("recap_mandat")}</dt><dd>{t("affaire_ligne", { reference: vu.affaire.reference, mandat: libMandat(choix?.ok ? choix.mandat : ""), statut: t(`affaire_${vu.affaire.statut}`) })}</dd>
            <dt className="k-lbl">{t("recap_nom")}</dt><dd><strong>{vu.personne.nom}</strong></dd>
            <dt className="k-lbl"><TexteEntier texte={t("recap_email")} /></dt><dd>{vu.personne.email}</dd>
          </dl>
          <BoutonFerme enCours={enCours}>
          <span className="ks-actions">
            <button type="button" className="k-btn" disabled={enCours} onClick={() => faire(async () => { const r = await creerAccesAction(bien, vu.affaire.id, vu.personne.contactId); setEnvoye(false); setCopie(null); setCree(r.ok ? { ...r, affaireId: vu.affaire.id, contactId: vu.personne.contactId } : null); return r; })}>{t("confirmer_creer")}</button>
            <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => setVu(null)}>{t("pas_lui")}</button>
          </span>
          </BoutonFerme>
        </div>
      ) : null}
      {cree ? (
        <div className="k-box" style={{ alignSelf: "stretch" }}>
          <p style={{ marginTop: 0 }}>{t("lien_une_fois")}</p>
          <p style={{ overflowWrap: "anywhere" }}><strong>{cree.lien}</strong></p>
          <p className="k-note" style={{ overflowWrap: "anywhere" }}>{t("recap_envoi", { bien: bienNom, affaire: cree.affaire, nom: cree.nom, email: cree.email })}</p>
          <div className="ks-actions">
            <BoutonFerme enCours={enCours} ferme={envoye} cle="vendeur.lien_envoye">
              <button type="button" className="k-btn" disabled={enCours || envoye} onClick={() => faire(() => envoyerLienAction(bien, cree.jeton, cree.affaireId, cree.contactId, cree.email), () => setEnvoye(true))}>{envoye ? t("envoye") : t("envoyer_a", { nom: cree.nom, email: cree.email })}</button>
            </BoutonFerme>
            <button type="button" className="k-btn k-btn-ghost" onClick={() => void copierLien(cree.lien)}>{t("copier")}</button>
            <button type="button" className="k-btn k-btn-ghost" onClick={recommencer}>{t("termine")}</button>
          </div>
          {copie ? <p className={copie === "faite" ? "k-success" : "k-error"} role="status">{t(`copie_${copie}`)}</p> : null}
        </div>
      ) : null}
      {message}
    </div>
  );
}

/** Alerte : lien coupe parce que le mandat a change ou s'est termine. */
export function AlerteVue({ bien, id }: { bien: string; id: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  return <span><BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => faire(() => alerteVueAction(bien, id))}>{t("alerte_vue")}</button></BoutonFerme>{message}</span>;
}

export function Revoquer({ bien, id }: { bien: string; id: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  // Un lien coupe ne se rouvre pas : une question avant.
  const [question, setQuestion] = useState(false);
  if (!question) return <span><BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => setQuestion(true)}>{t("couper")}</button></BoutonFerme>{message}</span>;
  return (
    <span role="group" aria-label={t("couper")} data-confirmer-coupure>
      <span className="k-note">{t("couper_question")}</span>
      <BoutonFerme enCours={enCours}>
        <span className="ks-actions">
          <button type="button" className="k-btn" disabled={enCours} onClick={() => faire(() => revoquerAction(bien, id), () => setQuestion(false))}>{t("couper_oui")}</button>
          <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => setQuestion(false)}>{t("annuler")}</button>
        </span>
      </BoutonFerme>
      {message}
    </span>
  );
}

export function Traiter({ bien, id }: { bien: string; id: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  return <span><BoutonFerme enCours={enCours}><button type="button" className="k-btn" disabled={enCours} onClick={() => faire(() => traiterAction(bien, id))}>{t("traitee")}</button></BoutonFerme>{message}</span>;
}

export function Etape({ bien, texte, le }: { bien: string; texte: string; le: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  const [x, setX] = useState(texte);
  const [d, setD] = useState(le);
  return (
    <div className="ks-form">
      <label className="k-field"><span className="k-lbl">{t("etape_texte")}</span><textarea className="k-ta" rows={3} maxLength={300} value={x} onChange={(e) => setX(e.target.value)} /></label>
      <div className="k-field"><span className="k-lbl">{t("etape_date")}</span><DateField value={d} onChange={setD} ariaLabel={t("etape_date")} /></div>
      <BoutonFerme enCours={enCours}><button type="button" className="k-btn" disabled={enCours} onClick={() => faire(() => etapeAction(bien, x, d))}>{t("enregistrer")}</button></BoutonFerme>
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
      <BoutonFerme enCours={enCours} ferme={!n} cle="vendeur.vues"><button type="button" className="k-btn" disabled={enCours || !n} onClick={() => faire(() => immotopAction(bien, d, Number(n)), () => setN(""))}>{t("enregistrer")}</button></BoutonFerme>
      {message}
    </div>
  );
}

export function AjoutVisite({ bien }: { bien: string }) {
  const { t, enCours, faire, message } = useEnvoi();
  const [d, setD] = useState("");
  const [h, setH] = useState("");
  const pret = !!d && !!h;
  return (
    <div className="ks-form">
      <div className="k-field"><span className="k-lbl">{t("visite_jour")}</span><DateField value={d} onChange={setD} ariaLabel={t("visite_jour")} /></div>
      <label className="k-field"><span className="k-lbl">{t("visite_heure")}</span><input type="time" className="k-input" value={h} onChange={(e) => setH(e.target.value)} /></label>
      <BoutonFerme enCours={enCours} ferme={!pret} cle="vendeur.date_visite"><button type="button" className="k-btn" disabled={enCours || !pret} onClick={() => faire(() => visiteAction(bien, `${d}T${h}`), () => { setD(""); setH(""); })}>{t("visite_ajouter")}</button></BoutonFerme>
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
      <StatutExplique statut={`visite_vendeur.${v.statut}`} />
      {v.statut === "faite" ? (
        <>
          <label className="k-field"><span className="k-lbl">{t("avis")}</span><textarea className="k-ta" rows={4} maxLength={1000} value={avis} onChange={(e) => setAvis(e.target.value)} /></label>
          <p className="k-note">{t(v.avis_montre_le ? "avis_montre" : "avis_cache")}</p>
          <div className="ks-actions">
            <BoutonFerme enCours={enCours} ferme={avis.trim().length < 3} cle="vendeur.avis_vide"><button type="button" className="k-btn" disabled={enCours || avis.trim().length < 3} onClick={() => faire(() => avisAction(bien, v.id, avis, true))}>{t("avis_montrer")}</button></BoutonFerme>
            <BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => faire(() => avisAction(bien, v.id, avis, false))}>{t("avis_garder")}</button></BoutonFerme>
          </div>
        </>
      ) : null}
      {message}
    </div>
  );
}
