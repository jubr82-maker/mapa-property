"use client";

// Saisie d'un quiz (D1, 27 dec. 2026) : trois langues, 2 a 4 reponses, bonne
// reponse commune, source. Seul « Valider » le rend public.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LANGUES_QUIZ, LETTRES, LIMITES, type ContenuQuiz, type LangueQuiz, type Quiz, type SaisieQuiz } from "@/lib/quiz/quiz";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { enregistrerQuizAction, statutQuizAction } from "../actions";

const VIDE: ContenuQuiz = { question: "", reponses: ["", ""], explication: "" };
const depart = (q: Quiz | null): SaisieQuiz => ({
  bonne: q?.bonne ?? 0,
  source: q?.source ?? "",
  contenu: Object.fromEntries(LANGUES_QUIZ.map((l) => {
    const c = q?.contenu[l];
    return [l, c?.question ? c : { ...VIDE, reponses: q ? q.contenu.fr.reponses.map(() => "") : VIDE.reponses }];
  })) as Record<LangueQuiz, ContenuQuiz>,
});

export function Editeur({ quiz }: { quiz: Quiz | null }) {
  const t = useTranslations("admin_quiz");
  const router = useRouter();
  const [s, setS] = useState(() => depart(quiz));
  const [langue, setLangue] = useState<LangueQuiz>("fr");
  const [modifie, setModifie] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  const exemple = quiz?.exemple ?? false;
  const c = s.contenu[langue];
  const nombre = s.contenu.fr.reponses.length;

  const changer = (x: Partial<SaisieQuiz>) => {
    setS((v) => ({ ...v, ...x }));
    setModifie(true);
    setMessage(null);
  };
  const changerTexte = (x: Partial<ContenuQuiz>) => changer({ contenu: { ...s.contenu, [langue]: { ...c, ...x } } });
  // Le nombre de reponses est le meme dans les trois langues.
  const changerNombre = (n: number) =>
    changer({
      bonne: Math.min(s.bonne, n - 1),
      contenu: Object.fromEntries(LANGUES_QUIZ.map((l) => [l, { ...s.contenu[l], reponses: Array.from({ length: n }, (_, i) => s.contenu[l].reponses[i] ?? "") }])) as Record<LangueQuiz, ContenuQuiz>,
    });

  const enregistrer = () =>
    demarrer(async () => {
      const r = await enregistrerQuizAction(quiz?.id ?? null, s).catch(() => ({ ok: false as const, erreur: "enregistrement" as const }));
      if (!r.ok) return setMessage({ ok: false, texte: t(`erreur_${r.erreur}`) });
      setModifie(false);
      setMessage({ ok: true, texte: t("enregistre") });
      if (!quiz) router.replace(`/admin/reseaux/quiz/${r.id}`);
      else router.refresh();
    });
  const statut = (valide: boolean) =>
    demarrer(async () => {
      if (!quiz) return;
      const r = await statutQuizAction(quiz.id, valide).catch(() => ({ ok: false as const, erreur: "enregistrement" as const }));
      if (!r.ok) return setMessage({ ok: false, texte: t(`erreur_${r.erreur}`) });
      router.refresh();
    });

  return (
    <section className="kn-bloc">
      <div className="kn-entete">
        <h2 className="kn-h2">{t("saisie")}</h2>
        {quiz ? <StatutExplique statut={`reseaux_quiz.${exemple ? "exemple" : quiz.statut}`}><span className={`kn-etiquette${quiz.statut === "valide" ? "" : " kn-etiquette-vive"}`}>{t(exemple ? "statut_exemple" : `statut_${quiz.statut}`)}</span></StatutExplique> : null}
      </div>
      <p className="kn-note">{t("saisie_aide")}</p>
      <div className="kn-rang" role="group" aria-label={t("langue")}>
        {LANGUES_QUIZ.map((l) => (
          <button key={l} type="button" className={`kn-btn${l === langue ? "" : " kn-btn-2"}`} aria-pressed={l === langue} onClick={() => setLangue(l)}>
            {t(`langue_${l}`)}
          </button>
        ))}
      </div>
      <BoutonFerme className="ka-ferme-large" ferme={exemple} cle="reseaux.quiz_exemple">
      <fieldset className="kn-pile" disabled={exemple || enCours} style={{ border: 0, margin: 0, padding: 0 }}>
        <label className="kn-champ">
          {t("question")}
          <textarea className="kn-saisie" lang={langue} maxLength={LIMITES.question} value={c.question} onChange={(e) => changerTexte({ question: e.target.value })} />
        </label>
        <label className="kn-champ">
          {t("nombre")}
          <select className="kn-saisie" value={nombre} onChange={(e) => changerNombre(Number(e.target.value))}>
            {[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <div className="kn-champs">
          {c.reponses.map((r, i) => (
            <div key={i}>
              <label className="kn-champ">
                {t("reponse", { lettre: LETTRES[i] })}
                <input className="kn-saisie" lang={langue} maxLength={LIMITES.reponse} value={r} onChange={(e) => changerTexte({ reponses: c.reponses.map((x, j) => (j === i ? e.target.value : x)) })} />
              </label>
              <label className="kn-case">
                <input type="radio" name="bonne" checked={s.bonne === i} onChange={() => changer({ bonne: i })} />
                <span>{t("bonne")}</span>
              </label>
            </div>
          ))}
        </div>
        <label className="kn-champ">
          {t("explication")}
          <textarea className="kn-saisie" lang={langue} maxLength={LIMITES.explication} value={c.explication} onChange={(e) => changerTexte({ explication: e.target.value })} />
        </label>
        <label className="kn-champ">
          {t("source")}
          <input className="kn-saisie" maxLength={LIMITES.source} value={s.source} onChange={(e) => changer({ source: e.target.value })} />
        </label>
        <p className="kn-note">{t("source_aide")}</p>
      </fieldset>
      </BoutonFerme>
      {!exemple ? (
        <BoutonFerme className="ka-ferme-large" ferme={!!quiz && (!modifie || quiz.statut === "brouillon")} cle={modifie ? "reseaux.quiz_a_enregistrer" : "reseaux.quiz_rien_change"} enCours={enCours}>
        <span className="kn-rang">
          <button type="button" className="kn-btn" disabled={enCours || (!modifie && !!quiz)} onClick={enregistrer}>{t("enregistrer")}</button>
          {quiz?.statut === "brouillon" ? <button type="button" className="kn-btn kn-btn-3" disabled={enCours || modifie} onClick={() => statut(true)}>{t("valider")}</button> : null}
          {quiz?.statut === "valide" ? <button type="button" className="kn-btn kn-btn-2" disabled={enCours} onClick={() => statut(false)}>{t("devalider")}</button> : null}
        </span>
        </BoutonFerme>
      ) : null}
      {modifie && quiz?.statut === "valide" ?<p className="kn-note">{t("modifie")}</p> : null}
      {message ? <p className={message.ok ? "kn-fort" : "kn-bandeau kn-bandeau-alerte"} role={message.ok ? "status" : "alert"}>{message.texte}</p> : null}
    </section>
  );
}
