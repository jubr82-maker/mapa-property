"use client";

// Chantier 2B (dec. 2026) : « Verifier un nom » (maquette 7). Le nom part
// seulement vers l'action serveur, qui le cherche dans la copie locale des
// listes de sanctions : aucun service exterieur, aucune trace du nom.
// Espace conformite (dec. 2026) : liste jamais telechargee, message en
// couleur vive au lieu d'un resultat vide ; controles a cocher dans chaque
// dossier KYC avec un lien vers les dossiers ou ils manquent.
import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { verifierNomAction, type ResultatListe, type ResultatVerification } from "../espace-actions";
import { dateHeure, nombre } from "./format";
import { Pastille } from "./ui";
import { TexteEntier } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { LIEN_CONTROLE_MANQUANT, type ControleACocher } from "@/lib/conformite/ecrans/signatures";

type ListeActive = { liste: "ue" | "onu"; telechargeLe: string | null };
type Controles = Record<ControleACocher, number> | null;

export function VerifierNom({ listes, jamais = [], controles = null }: { listes: ListeActive[]; jamais?: ("ue" | "onu")[]; controles?: Controles }) {
  const t = useTranslations("admin_conformite");
  const locale = useLocale();
  const [nom, setNom] = useState("");
  const [resultat, setResultat] = useState<ResultatVerification | null>(null);
  const [enCours, demarrer] = useTransition();

  const verifier = (e: FormEvent) => {
    e.preventDefault();
    demarrer(async () => {
      try {
        setResultat(await verifierNomAction(nom));
      } catch {
        setResultat({ ok: false, raison: "indisponible" });
      }
    });
  };

  const ligneListe = (liste: "ue" | "onu") => {
    const r: ResultatListe | undefined = resultat?.ok ? resultat.listes.find((x) => x.liste === liste) : undefined;
    const date = r?.telechargeLe ?? listes.find((l) => l.liste === liste)?.telechargeLe ?? null;
    const note = date ? t("verifier.auto_le", { date: dateHeure(date, locale) }) : t("verifier.auto_absente");
    let pastille = <Pastille etat="na">{t("verifier.pas_encore")}</Pastille>;
    let etat = "pas_encore";
    if (r?.illisible) {
      pastille = <Pastille etat="warn">{t("illisible.etat")}</Pastille>;
      etat = "illisible";
    } else if (jamais.includes(liste) || (r && !r.disponible)) {
      pastille = <Pastille etat="todo">{t("verifier.liste_absente")}</Pastille>;
      etat = "liste_absente";
    } else if (r?.resultat === "aucune_correspondance") {
      pastille = <Pastille etat="ok">{t("verifier.aucune")}</Pastille>;
      etat = "aucune";
    } else if (r?.resultat === "a_examiner") {
      pastille = <Pastille etat="warn">{t("verifier.a_examiner")}</Pastille>;
      etat = "a_examiner";
    }
    return (
      <div key={liste} className="k-r k-r2">
        <span>
          <strong>{t(`verifier.${liste}`)}</strong>
          <br />
          <span className="k-note">{note}</span>
          {r?.resultat === "a_examiner" && (
            <>
              <br />
              <span className="k-note">
                {r.raison === "nom_non_lisible" ? <TexteEntier texte={t("verifier.nom_non_lisible")} /> : t("verifier.proches", { noms: r.correspondances.map((c) => `${c.nom} (${nombre(c.score, locale, 2)})`).join(", ") })}
              </span>
            </>
          )}
        </span>
        <StatutExplique statut={`conf_verifier.${etat}`} compact>{pastille}</StatutExplique>
      </div>
    );
  };

  /** Controle a cocher dans chaque dossier KYC : explication et lien vers les dossiers ou il manque. */
  const ligneControle = (controle: ControleACocher, cle: "ppe" | "be" | "presse") => {
    const n = controles ? controles[controle] : null;
    return (
      <div className="k-r k-r2">
        <span>
          <strong>{t(`verifier.${cle}`)}</strong>
          <br />
          <span className="k-note"><TexteEntier texte={t(`verifier.${cle}_note`)} /></span>
        </span>
        <StatutExplique statut={n === 0 ? "conf_verifier.tout_coche" : "conf_verifier.a_cocher"} compact>
          {n === 0 ? <Pastille etat="ok">{t("verifier_action.manquants", { n: 0 })}</Pastille> : <Pastille etat="warn"><TexteEntier texte={t("verifier_action.a_cocher")} /></Pastille>}
        </StatutExplique>
        {n !== 0 && (
          <div className="k-r-suite">
            <Link className="k-btn k-btn-orange k-btn-sm" href={LIEN_CONTROLE_MANQUANT[controle]}>
              {n === null ? t("verifier_action.inconnu") : t("verifier_action.manquants", { n })}
            </Link>
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="k-section k-stack">
      <h2 className="k-h2">{t("verifier.titre")}</h2>
      <p className="k-sub">{t("verifier.sous")}</p>
      {jamais.length > 0 && (
        <div className="k-band k-band-orange" role="alert" data-listes-absentes>
          <strong><TexteEntier texte={t("verifier_action.pas_telechargees")} /></strong>
          <a className="k-btn k-btn-noir-orange k-btn-sm" href="#listes-sanctions">
            {t("listes_action.bouton")}
          </a>
        </div>
      )}
      <form className="k-wrap-lg" onSubmit={verifier}>
        <label className="k-search">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input aria-label={t("verifier.champ")} value={nom} onChange={(e) => setNom(e.target.value)} maxLength={200} autoComplete="off" spellCheck={false} />
        </label>
        <BoutonFerme ferme={nom.trim().length < 2} enCours={enCours} cle="conformite.verifier_nom">
          <button type="submit" className="k-btn k-btn-lg" disabled={enCours || nom.trim().length < 2}>
            {enCours ? t("verifier.en_cours") : t("verifier.bouton")}
          </button>
        </BoutonFerme>
      </form>
      {resultat && !resultat.ok && resultat.raison !== "indisponible" && (
        <p className="k-error" role="alert">
          {t(`verifier.erreurs.${resultat.raison}`)}
        </p>
      )}
      {/* Listes deja telechargees mais illisibles : cause differente, message different
          (si elles n'ont jamais ete telechargees, le bandeau du haut le dit deja). */}
      {resultat && !resultat.ok && resultat.raison === "indisponible" && jamais.length === 0 && (
        <p className="k-error" role="alert">
          <TexteEntier texte={t("verifier_action.illisibles")} />
        </p>
      )}
      <div>
        {ligneListe("ue")}
        {ligneListe("onu")}
        {ligneControle("ppe", "ppe")}
        {ligneControle("beneficiaires", "be")}
        {ligneControle("presse", "presse")}
      </div>
    </section>
  );
}
