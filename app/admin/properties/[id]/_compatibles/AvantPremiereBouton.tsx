"use client";

// Croisements (16 dec. 2026) : proposer l'avant-premiere de 24 h. Le clic
// prepare l'e-mail « selection » pour les contacts compatibles qui ont
// donne leur accord et note la publication prevue apres 24 h. Rien ne part
// et rien n'est publie sans un autre clic de Julien.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { annulerAvantPremiereAction, avantPremiereAction } from "@/app/admin/emails/actions";
import { publierQuandMeme } from "@/app/admin/properties/actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { TexteEntier } from "@/components/ui/NomPropre";

export function AvantPremiereBouton({ bienId, n }: { bienId: string; n: number }) {
  const t = useTranslations("admin_emails");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <div className="k-box" style={{ marginTop: 16 }}>
      <p style={{ marginTop: 0 }}>{t("avant_premiere_proposition", { n })}</p>
      <BoutonFerme enCours={enCours}>
        <button
          type="button"
          className="k-btn"
          disabled={enCours}
          onClick={() =>
            demarrer(async () => {
              setErreur(null);
              const r = await avantPremiereAction(bienId).catch(() => ({ ok: false as const, erreur: "inconnue" }));
              if (!r.ok) return setErreur(t.has(`erreur.${r.erreur}`) ? t(`erreur.${r.erreur}`) : t("erreur.inconnue"));
              router.push(`/admin/emails/envoi/${r.id}`);
            })
          }
        >
          {t("avant_premiere_preparer")}
        </button>
      </BoutonFerme>
      {erreur ? <p className="k-error" role="status">{erreur}</p> : null}
      {erreur ? <ErreurExpliquee cle="biens.avant_premiere" suite /> : null}
    </div>
  );
}

/** Annuler l'avant-premiere : le bien peut alors etre publie sans attendre (25 dec. 2026). */
export function AnnulerAvantPremiere({ bienId }: { bienId: string }) {
  const t = useTranslations("admin_avant_premiere");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState(false);
  return (
    <>
      <BoutonFerme enCours={enCours}>
        <button
          type="button"
          className="k-btn k-btn-ghost"
          disabled={enCours}
          onClick={() => {
            if (!window.confirm(t("annuler_confirmer"))) return;
            demarrer(async () => {
              const r = await annulerAvantPremiereAction(bienId).catch(() => ({ ok: false }));
              setErreur(!r.ok);
              if (r.ok) router.refresh();
            });
          }}
        >
          <span><TexteEntier texte={t("annuler")} /></span>
        </button>
      </BoutonFerme>
      {erreur ? <p className="k-error" role="status"><TexteEntier texte={t("erreur_echec")} /></p> : null}
      {erreur ? <ErreurExpliquee cle="biens.avant_premiere" suite /> : null}
    </>
  );
}

/**
 * « Publier quand meme » pendant l'avant-premiere (C2, 26 dec. 2026) :
 * Julien ecrit le mot demande ; le serveur le verifie et inscrit la
 * publication au journal.
 */
export function PublierQuandMeme({ bienId }: { bienId: string }) {
  const t = useTranslations("admin_avant_premiere");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [mot, setMot] = useState("");
  const [etat, setEtat] = useState<{ ok: boolean; texte: string } | null>(null);
  return (
    <div className="k-box" style={{ marginTop: 12 }} data-publier-quand-meme>
      <p style={{ marginTop: 0 }}><strong>{t("forcer_titre")}</strong></p>
      <p className="k-note"><TexteEntier texte={t("forcer_aide", { mot: "PUBLIER" })} /></p>
      <label className="k-field"><span className="k-lbl">{t("forcer_champ")}</span><input className="k-input" value={mot} maxLength={20} autoComplete="off" onChange={(e) => setMot(e.target.value)} /></label>
      <BoutonFerme enCours={enCours} ferme={!mot.trim()} cle="biens.publier_mot">
        <button
          type="button"
          className="k-btn"
          disabled={enCours || !mot.trim()}
          onClick={() =>
            demarrer(async () => {
              const r = await publierQuandMeme(bienId, mot).catch(() => ({ ok: false as const, error: t("erreur_echec") }));
              setEtat(r.ok ? { ok: true, texte: t("forcer_ok") } : { ok: false, texte: r.error });
              if (r.ok) router.refresh();
            })
          }
        >
          {t("forcer_bouton")}
        </button>
      </BoutonFerme>
      {etat ? <p className={etat.ok ? "k-success" : "k-error"} role="status">{etat.texte}</p> : null}
    </div>
  );
}
