"use client";

// Liste « A faire aujourd'hui » (Phase B, 27 dec. 2026) : cases, progression,
// ajout rapide. La coche s'affiche tout de suite et revient si l'ecriture
// echoue. Les libelles arrivent deja traduits de la page.
import { useOptimistic, useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CompteARebours } from "@/components/admin/CompteARebours";
import { TexteEntier } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { ajouterTacheAction, cocherTacheAction, retirerTacheAction } from "../journee-actions";

export interface VueTache {
  cle: string;
  titre: string;
  note: string | null;
  href: string | null;
  /** Compte a rebours affiche (avis de valeur, resultat de story). */
  rebours: string | null;
  faite: boolean;
  fermee: boolean;
  /** Tache ajoutee a la main : elle peut etre retiree. */
  manuelle: string | null;
  plus: ReactNode;
}

export function Taches({ taches, maintenant, coches }: { taches: VueTache[]; maintenant: string; coches: boolean }) {
  const t = useTranslations("admin_journee");
  const router = useRouter();
  const [vues, cocherVite] = useOptimistic(taches, (l: VueTache[], x: { cle: string; faite: boolean }) => l.map((v) => (v.cle === x.cle ? { ...v, faite: x.faite } : v)));
  const [texte, setTexte] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const faites = vues.filter((v) => v.faite).length;
  const total = vues.length;
  const agir = (f: () => Promise<{ ok: true } | { ok: false; erreur: string }>, avant?: () => void, apres?: () => void) =>
    demarrer(async () => {
      avant?.();
      const r = await f().catch(() => ({ ok: false as const, erreur: "enregistrement" }));
      setErreur(r.ok ? null : r.erreur);
      if (r.ok) {
        apres?.();
        router.refresh();
      }
    });
  return (
    <section className="kn-bloc" aria-labelledby="a-faire">
      <div className="kn-entete">
        <h2 className="kn-h2" id="a-faire">{t("a_faire")}</h2>
        {total ? <p className="kn-fort" role="status">{t("progression", { x: faites, y: total })}</p> : null}
      </div>
      {total ? (
        <div className="kn-barre" role="progressbar" aria-label={t("a_faire")} aria-valuemin={0} aria-valuemax={total} aria-valuenow={faites}>
          <span style={{ width: `${(faites / total) * 100}%` }} />
        </div>
      ) : <ListeVide cle="journee.taches" />}
      {total > 0 && faites === total ? <p className="kn-bandeau kn-fort kn-apparait" role="status">{t("fin")}</p> : null}
      {!coches ? <p className="kn-note"><TexteEntier texte={t("erreur_sql71")} /></p> : null}
      {erreur ? <p className="kn-bandeau kn-bandeau-alerte" role="alert">{t(`erreur_${erreur}`)}</p> : null}
      <ul>
        {vues.map((v) => (
          <li key={v.cle} className={`kn-tache${v.faite ? " kn-faite" : ""}`}>
            <label className="kn-coche">
              <input type="checkbox" checked={v.faite} disabled={v.fermee || /^(avis|devis|visite|raison):/.test(v.cle) || (!coches && !v.cle.startsWith("publi:"))} aria-label={v.titre} onChange={(e) => { const faite = e.target.checked; agir(() => cocherTacheAction(v.cle, faite), () => cocherVite({ cle: v.cle, faite })); }} />
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10.5" /><path d="M7 12.4l3.4 3.4L17 9" /></svg>
            </label>
            <div className="kn-pile" style={{ gap: 4 }}>
              <p className="kn-tache-titre kn-fort">{v.titre}</p>
              {v.note ? <p className="kn-note">{v.note}</p> : null}
              {v.rebours && !v.faite ? <p><CompteARebours echeance={v.rebours} maintenant={maintenant} /></p> : null}
              {!v.faite ? v.plus : null}
            </div>
            {v.href ? <Link className="kn-btn kn-btn-2 kn-tache-lien" href={v.href} aria-label={t("ouvrir_quoi", { titre: v.titre })}>{t("ouvrir")}</Link> : null}
            {v.manuelle ? (
              <BoutonFerme enCours={enCours} className="kn-tache-lien">
                <button type="button" className="kn-btn kn-btn-2" disabled={enCours} aria-label={t("retirer_quoi", { titre: v.titre })} onClick={() => agir(() => retirerTacheAction(v.manuelle!))}>{t("retirer")}</button>
              </BoutonFerme>
            ) : null}
          </li>
        ))}
      </ul>
      <form className="kn-rang" onSubmit={(e) => { e.preventDefault(); agir(() => ajouterTacheAction(texte), undefined, () => setTexte("")); }}>
        <label className="kn-champ" style={{ flex: "1 1 260px" }}>
          {t("ajouter")}
          <input className="kn-saisie" value={texte} minLength={2} maxLength={200} required disabled={!coches} onChange={(e) => setTexte(e.target.value)} />
        </label>
        <BoutonFerme ferme={!coches} cle="journee.base" enCours={enCours} className="self-end">
          <button type="submit" className="kn-btn" disabled={enCours || !coches}>{t("ajouter_bouton")}</button>
        </BoutonFerme>
      </form>
    </section>
  );
}
