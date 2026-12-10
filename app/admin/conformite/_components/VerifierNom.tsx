"use client";

// Chantier 2B (dec. 2026) : « Verifier un nom » (maquette 7). Le nom part
// seulement vers l'action serveur, qui le cherche dans la copie locale des
// listes de sanctions : aucun service exterieur, aucune trace du nom.
import { useState, useTransition, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { verifierNomAction, type ResultatListe, type ResultatVerification } from "../espace-actions";
import { dateHeure, nombre } from "./format";
import { Pastille } from "./ui";
import { TexteEntier } from "@/components/ui/NomPropre";

type ListeActive = { liste: "ue" | "onu"; telechargeLe: string | null };

export function VerifierNom({ listes }: { listes: ListeActive[] }) {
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
    if (r && !r.disponible) pastille = <Pastille etat="todo">{t("verifier.liste_absente")}</Pastille>;
    else if (r?.resultat === "aucune_correspondance") pastille = <Pastille etat="ok">{t("verifier.aucune")}</Pastille>;
    else if (r?.resultat === "a_examiner") pastille = <Pastille etat="warn">{t("verifier.a_examiner")}</Pastille>;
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
                {t("verifier.proches", { noms: r.correspondances.map((c) => `${c.nom} (${nombre(c.score, locale, 2)})`).join(", ") })}
              </span>
            </>
          )}
        </span>
        {pastille}
      </div>
    );
  };

  return (
    <section className="k-section k-stack">
      <h2 className="k-h2">{t("verifier.titre")}</h2>
      <p className="k-sub">{t("verifier.sous")}</p>
      <form className="k-wrap-lg" onSubmit={verifier}>
        <label className="k-search">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input aria-label={t("verifier.champ")} value={nom} onChange={(e) => setNom(e.target.value)} maxLength={200} autoComplete="off" spellCheck={false} />
        </label>
        <button type="submit" className="k-btn k-btn-lg" disabled={enCours || nom.trim().length < 2}>
          {enCours ? t("verifier.en_cours") : t("verifier.bouton")}
        </button>
      </form>
      {resultat && !resultat.ok && (
        <p className="k-error" role="alert">
          {t(`verifier.erreurs.${resultat.raison}`)}
        </p>
      )}
      <div>
        {ligneListe("ue")}
        {ligneListe("onu")}
        <div className="k-r k-r2">
          <span>
            <strong>{t("verifier.ppe")}</strong>
            <br />
            <span className="k-note"><TexteEntier texte={t("verifier.ppe_note")} /></span>
          </span>
          <Pastille etat="warn">{t("verifier.a_cocher")}</Pastille>
        </div>
        <div className="k-r k-r2">
          <span>
            <strong>{t("verifier.be")}</strong>
            <br />
            <span className="k-note"><TexteEntier texte={t("verifier.be_note")} /></span>
          </span>
          <Pastille etat="na">{t("verifier.sans_objet")}</Pastille>
        </div>
        <div className="k-r k-r2">
          <span>
            <strong>{t("verifier.presse")}</strong>
            <br />
            <span className="k-note"><TexteEntier texte={t("verifier.presse_note")} /></span>
          </span>
          <Pastille etat="warn">{t("verifier.a_cocher")}</Pastille>
        </div>
      </div>
    </section>
  );
}
