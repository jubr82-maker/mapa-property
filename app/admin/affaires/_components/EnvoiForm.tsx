"use client";

// Chantier 2B (dec. 2026) : envoi des documents d'une partie (maquette 8).
// Le mail part UNIQUEMENT vers l'adresse de Julien (fixee cote serveur dans
// lib/conformite/mail.ts) ; Julien le transfere lui-meme au client.
// Anglais et allemand grises tant que leur traduction n'est pas validee.
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { envoyerDocumentsClientAction } from "@/app/admin/conformite/actions";
import type { CodeDoc, DocPrevu } from "@/lib/crm/affaires-calculs";
import { envoyerDocumentsChoisisAction } from "../actions";
import { reponse } from "./commun";
import { TexteEntier } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";

export type LangueEnvoi = "fr" | "en" | "de";

export type EnvoiFormProps = {
  affaireId: string;
  partieId: string;
  roleLibelle: string;
  docs: DocPrevu[];
  langues: { code: LangueEnvoi; autorisee: boolean }[];
  langueDefaut: LangueEnvoi;
  destinataire: string;
  sujet: string;
  /** Corps exact du mail pour chaque combinaison de documents coches (cle : codes joints par « + »). */
  corps: Record<string, string>;
  emailClient: string | null;
};

const ORDRE: CodeDoc[] = ["questionnaire", "pieces", "notice"];

export function EnvoiForm(p: EnvoiFormProps) {
  const t = useTranslations("admin_affaires");
  const [coches, setCoches] = useState<CodeDoc[]>(p.docs.map((d) => d.code));
  const [langue, setLangue] = useState<LangueEnvoi>(p.langueDefaut);
  const [resultat, setResultat] = useState<{ ok: boolean; texte: string } | null>(null);
  const [copie, setCopie] = useState(false);
  const [enCours, demarrer] = useTransition();

  const cle = ORDRE.filter((c) => coches.includes(c)).join("+");
  const fichiers = p.docs.filter((d) => coches.includes(d.code)).flatMap((d) => d.fichiers);
  const basculer = (c: CodeDoc) => setCoches((l) => (l.includes(c) ? l.filter((x) => x !== c) : [...l, c]));

  const envoyer = () => {
    setResultat(null);
    demarrer(async () => {
      const tous = coches.length === p.docs.length;
      const r = await reponse(
        tous
          ? envoyerDocumentsClientAction({ affaireId: p.affaireId, partieId: p.partieId, langue })
          : envoyerDocumentsChoisisAction({ affaireId: p.affaireId, partieId: p.partieId, langue, documents: coches }),
      );
      setResultat(r.ok ? { ok: true, texte: t("envoi.resultat_ok", { n: r.documents.length }) } : { ok: false, texte: t(`erreurs.${r.raison}`, { texte: "texte" in r ? (r.texte ?? "") : "" }) });
    });
  };

  const copier = async () => {
    if (!p.emailClient) return;
    try {
      await navigator.clipboard.writeText(p.emailClient);
      setCopie(true);
    } catch {
      setCopie(false);
    }
  };

  return (
    <div className="k-cols">
      <div className="k-main" style={{ gap: 36 }}>
        <section className="k-section">
          <h2 className="k-h2">{t("envoi.ce_qui_part")}</h2>
          <p className="k-sub">{t("envoi.ce_qui_part_aide")}</p>
          {p.docs.map((d) => (
            <label key={d.code} className="k-aff-check">
              <input type="checkbox" className="k-box" checked={coches.includes(d.code)} onChange={() => basculer(d.code)} />
              <span>
                <strong>{d.code === "pieces" ? t("envoi.doc.pieces", { role: p.roleLibelle.toLowerCase() }) : t(`envoi.doc.${d.code === "questionnaire" && d.societe ? "questionnaire_societe" : d.code}`)}</strong>
                <br />
                <span className="k-aff-note">{t(`envoi.doc_note.${d.code}`)}</span>
              </span>
              <span className="k-aff-fmts">
                {d.fichiers.map((f) => (
                  <span key={f.nom} className="k-fmt">
                    {t(`envoi.format.${f.format}`)}
                  </span>
                ))}
              </span>
            </label>
          ))}
          <div className="k-band k-band-gris" style={{ marginTop: 14, padding: "14px 18px", borderRadius: 14, fontSize: 14, display: "block" }}>
            <strong>{t("envoi.pourquoi_titre")}</strong> <TexteEntier texte={t("envoi.pourquoi_texte")} />
          </div>
        </section>

        <section className="k-section">
          <h2 className="k-h2"><TexteEntier texte={t("envoi.langue")} /></h2>
          <p className="k-sub">{t("envoi.langue_aide")}</p>
          <BoutonFerme className="ka-ferme-large" ferme={p.langues.some((l) => !l.autorisee)} cle="affaires.langue">
          <span className="k-wrap">
            {p.langues.map((l) => (
              <button
                key={l.code}
                type="button"
                className="k-chip"
                aria-pressed={langue === l.code}
                disabled={!l.autorisee}
                title={l.autorisee ? undefined : t("envoi.langue_non_validee")}
                onClick={() => l.autorisee && setLangue(l.code)}
              >
                {t(`envoi.langues.${l.code}`)}
              </button>
            ))}
          </span>
          </BoutonFerme>
        </section>

        <section className="k-stack">
          <h2 className="k-h2">{t("envoi.envoi")}</h2>
          {/* Audit IA12 : apres un envoi reussi, un second appui ne renvoie rien ; il faut d'abord demander un nouvel envoi. */}
          {resultat?.ok ? (
            <button type="button" className="k-btn k-btn-ghost" style={{ alignSelf: "flex-start" }} onClick={() => setResultat(null)}>
              {t("envoi.nouvel_envoi")}
            </button>
          ) : (
          <BoutonFerme className="self-start" ferme={coches.length === 0} cle="affaires.envoi_sans_document" enCours={enCours}>
          <button type="button" className="k-btn k-btn-orange k-btn-lg" style={{ alignSelf: "flex-start" }} onClick={envoyer} disabled={enCours || coches.length === 0}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 2 11 13" />
              <path d="M22 2 15 22l-4-9-9-4 20-7z" />
            </svg>
            {t(enCours ? "envoi.envoi_en_cours" : "envoi.bouton")}
          </button>
          </BoutonFerme>
          )}
          {resultat ? (
            <p className={resultat.ok ? "k-success" : "k-error"} role="status">
              {resultat.texte}
            </p>
          ) : null}
          <p style={{ margin: 0, fontSize: 15 }}>
            {t("envoi.part_vers_debut")} <strong className="k-aff-dest">{p.destinataire}</strong>
            {t("envoi.part_vers_fin")}
          </p>
          <div className="k-band k-band-jaune" style={{ padding: "14px 18px", borderRadius: 14, fontSize: 14 }}>
            <span>
              <strong>{t("envoi.ensuite_titre")}</strong> {t("envoi.ensuite_texte")}
            </span>
            <BoutonFerme ferme={!p.emailClient} cle="affaires.sans_adresse">
              <button type="button" className="k-chip k-chip-on" style={{ minHeight: 32 }} onClick={copier} disabled={!p.emailClient}>
                {t(copie ? "envoi.adresse_copiee" : "envoi.copier_adresse")}
              </button>
            </BoutonFerme>
          </div>
          <p className="k-sub" style={{ margin: 0 }}>{t("envoi.journal")}</p>
        </section>
      </div>

      <aside className="k-side" style={{ flex: "1 1 480px", gap: 12 }}>
        <p className="k-lbl"><TexteEntier texte={t("envoi.apercu")} /></p>
        <article className="k-mail">
          <div>
            <div className="k-mh">
              <span className="k-lbl">{t("envoi.a")}</span>
              <span>{p.destinataire}</span>
            </div>
            <div className="k-mh">
              <span className="k-lbl">{t("envoi.objet")}</span>
              <strong>{p.sujet}</strong>
            </div>
          </div>
          <div className="k-hr" />
          {/* Un seul element dans le cadre en colonne (flex) : sans ce span, chaque nom de fichier deviendrait un bloc. */}
          <div className="k-mail-body"><span><TexteEntier texte={p.corps[cle] ?? t("envoi.aucun_document")} /></span></div>
          <div className="k-hr" />
          <div className="k-stack" style={{ gap: 8 }}>
            <span className="k-lbl">{t("envoi.pieces_jointes", { n: fichiers.length })}</span>
            {fichiers.map((f) => (
              <div key={f.nom} className="k-aff-pj">
                <span className="k-fmt">{t(f.format === "word" ? "envoi.fmt.docx" : "envoi.fmt.pdf")}</span>
                <span><TexteEntier texte={f.nom} /></span>
              </div>
            ))}
          </div>
        </article>
      </aside>
    </div>
  );
}
