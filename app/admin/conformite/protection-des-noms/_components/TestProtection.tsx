"use client";

// Ecran de test de la protection des noms (27 dec. 2026). 8 phrases d'essai
// aux donnees visiblement fausses, et un texte libre. Le texte part vers
// l'action serveur de ce dossier, qui ne l'enregistre pas, ne le note dans
// aucun journal et n'appelle aucune IA. Rien n'est garde dans le navigateur
// (ni stockage local, ni adresse de la page).
import { useId, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { testerProtectionAction, type ReponseTest } from "../actions";
import { TEXTE_MAX, type Raison, type ResultatTest } from "@/lib/ia/test-protection-types";

const EXEMPLES = [1, 2, 3, 4, 5, 6, 7, 8] as const;

function Resultat({ texte, resultat, contactsLus }: { texte: string; resultat: ResultatTest; contactsLus: boolean }) {
  const t = useTranslations("admin_protection_noms");
  const raison = (r: Raison) => t(`raison_${r}`);
  const masques = resultat.morceaux.filter((m) => m.raison);
  return (
    <section className="kp-carte" aria-live="polite" data-protection-resultat>
      <h2 className="kp-titre">{t("resultat_titre")}</h2>
      {resultat.bloque ? <p className="kp-bandeau">{t("bloque")}</p> : <p className="kp-note">{t("aucun")}</p>}
      {!contactsLus ? <p className="kp-erreur">{t("contacts_illisibles")}</p> : null}
      <div className="kp-colonnes">
        <div>
          <h3 className="kp-etiquette">{t("col_texte")}</h3>
          <p className="kp-texte">
            {resultat.morceaux.length
              ? resultat.morceaux.map((m, i) => (m.raison ? <mark key={i} className="kp-masque">{m.texte}</mark> : <span key={i}>{m.texte}</span>))
              : texte}
          </p>
        </div>
        <div>
          <h3 className="kp-etiquette">{t("col_ia")}</h3>
          <p className="kp-texte" data-protection-ia>
            {resultat.morceaux.map((m, i) =>
              m.raison ? (
                <mark key={i} className="kp-masque">
                  <span className="kp-masque-raison">{t("masque", { raison: raison(m.raison) })}</span>
                </mark>
              ) : (
                <span key={i}>{m.texte}</span>
              ),
            )}
          </p>
        </div>
      </div>
      {masques.length ? (
        <div>
          <h3 className="kp-etiquette">{t("liste_titre")}</h3>
          <ol className="kp-raisons">
            {masques.map((m, i) => (
              <li key={i}>{t("liste_ligne", { texte: m.texte, raison: raison(m.raison!) })}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}

export function TestProtection() {
  const t = useTranslations("admin_protection_noms");
  const id = useId();
  const [libre, setLibre] = useState("");
  const [teste, setTeste] = useState<{ texte: string; reponse: ReponseTest } | null>(null);
  const [enCours, demarrer] = useTransition();

  const tester = (texte: string) =>
    demarrer(async () => {
      try {
        setTeste({ texte, reponse: await testerProtectionAction(texte) });
      } catch {
        setTeste({ texte, reponse: { ok: false, raison: "echec" } });
      }
    });

  const erreur = teste && !teste.reponse.ok ? teste.reponse.raison : null;
  const messageErreur =
    erreur === "vide" ? t("libre_vide") : erreur === "long" ? t("libre_long") : erreur === "session" ? t("erreur_session") : erreur ? t("erreur") : null;

  return (
    <>
      <section className="kp-carte">
        <h2 className="kp-titre">{t("exemples_titre")}</h2>
        <p className="kp-aide">{t("exemples_intro")}</p>
        <BoutonFerme enCours={enCours} className="ka-ferme-large">
          <ul className="kp-liste">
            {EXEMPLES.map((n) => (
              <li key={n} className="kp-phrase" data-protection-exemple={n}>
                <span className="kp-phrase-texte">{t(`exemple_${n}`)}</span>
                <button type="button" className="kp-bouton" disabled={enCours} onClick={() => tester(t(`exemple_${n}`))} aria-label={t("tester_phrase", { n })}>
                  {t("tester")}
                </button>
              </li>
            ))}
          </ul>
        </BoutonFerme>
      </section>

      <section className="kp-carte">
        <label htmlFor={`${id}-libre`} className="kp-titre">
          {t("libre_titre")}
        </label>
        <p id={`${id}-aide`} className="kp-aide">
          {t("libre_aide")}
        </p>
        <textarea
          id={`${id}-libre`}
          className="kp-champ"
          value={libre}
          maxLength={TEXTE_MAX}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={`${id}-aide`}
          onChange={(e) => setLibre(e.target.value)}
        />
        <div>
          <BoutonFerme enCours={enCours}>
            <button type="button" className="kp-bouton" disabled={enCours} onClick={() => tester(libre)}>
              {enCours ? t("en_cours") : t("tester")}
            </button>
          </BoutonFerme>
        </div>
      </section>

      {messageErreur ? (
        <p className="kp-erreur" role="alert">
          {messageErreur}
          <ErreurExpliquee cle="conformite.protection" suite />
        </p>
      ) : null}
      {teste && teste.reponse.ok ? <Resultat texte={teste.texte} resultat={teste.reponse.resultat} contactsLus={teste.reponse.contactsLus} /> : null}

      <section className="kp-carte">
        <h2 className="kp-titre">{t("limites_titre")}</h2>
        <p className="kp-aide">{t("limites")}</p>
      </section>
    </>
  );
}
