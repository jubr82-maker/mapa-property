"use client";

// Refonte KYC, etape 2 (23 dec. 2026) : une question par ecran. Grande
// question en titre, aide courte dessous, choix en grandes pastilles. Un
// choix fait passe tout seul a la question suivante. Toujours visibles :
// « Retour », « Je n'ai pas encore l'info » et le recapitulatif.
import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { formatPrice } from "@/lib/format/numbers";
import { fichierTropGros } from "@/lib/conformite/ecrans/signatures";
import { REPONSES_PPE,RESULTATS_FILTRAGE, SIGNAUX, type ColonneSignal } from "@/lib/conformite/listes";
import { ANCRE_CHAMP, PERSONNES_MAPA, type ChampManquant } from "@/lib/crm/fiche";
import { MOTIFS_REFUS } from "@/lib/crm/kyc4-listes";
import { DateField } from "@/components/ui/DateField";
import { TexteEntier } from "@/components/ui/NomPropre";
import { paysTries } from "@/lib/geo/pays";
import {
  attentePossible, CODES_QUESTIONS, choixDe, niveauApres, pieceDe, piecesJustif, precedente, QUESTIONS, reponse, type ChoixVr, type CodeQuestion, type Instantane,
} from "@/lib/conformite/parcours/questions";
import type { VueParcours } from "@/lib/conformite/parcours/serveur";
import {
  deposerDocumentAction, enregistrerDecisionAction, enregistrerPpeAction, enregistrerPrixAction, enregistrerRisqueManuelAction, enregistrerSignauxAction,
  enregistrerVigilanceAction, lancerFiltrageAction, mettreEnAttenteAction, repondreAction,
} from "../actions";
import { Barre, base, Fil, MessageRetour, partieDe, useEnvoi, useLibelleReponse } from "./commun";

type P = { vue: VueParcours; code: CodeQuestion };

export function QuestionView({ vue, code }: P) {
  const t = useTranslations("admin_parcours");
  const libelle = useLibelleReponse(vue);
  const partie = partieDe(code);
  const etat = vue.etats[code];
  const rep = reponse(code, vue.instant);
  const visibles = CODES_QUESTIONS.filter((q) => vue.etats[q] !== "sans_objet" && partieDe(q) === partie);
  const prec = precedente(code, vue.instant);
  const { enCours, message, envoyer } = useEnvoi(vue.reference, code);
  const distance = code === "original" && vue.instant.dossier.mode_rencontre === "a_distance";
  const titre = code === "recoit" && vue.instant.role === "bailleur" ? t("q.recoit.titre_bailleur") : distance ? t("q.original.titre_distance") : t(`q.${code}.titre`);
  const aide = code === "pouvoirs" ? t(vue.instant.societe ? "q.pouvoirs.aide_societe" : "q.pouvoirs.aide_personne") : distance ? t("q.original.aide_distance") : t(`q.${code}.aide`);
  const depuis = vue.attentesDepuis[code as keyof typeof vue.attentesDepuis];

  return (
    <div className="pq" data-question={code}>
      <Fil vue={vue} />
      <Barre vue={vue} actuelle={partie} />
      <div className="pq-col">
        <p className="pq-etape">
          {t("etape", { lettre: partie, libelle: t(`segments.${partie}`) })} · {t("position", { n: Math.max(1, visibles.indexOf(code) + 1), total: Math.max(1, visibles.length) })}
        </p>
        <h1 className="pq-titre">{titre}</h1>
        <p className="pq-aide">{aide}</p>
        {etat === "sans_objet" ? (
          <p className="pq-etat">{t("etat.sans_objet")} <StatutExplique statut="conf_question.sans_objet" compact /></p>
        ) : (
          <p className="pq-etat" data-etat={etat}>
            {etat === "faite" ? t("etat.faite", { reponse: libelle(code, rep) }) : etat === "en_attente" ? (depuis ? t("etat.en_attente", { date: depuis }) : t("etat.en_attente_sans_date")) : t("etat.a_faire")}{" "}
            <StatutExplique statut={`conf_question.${etat}`} compact />
          </p>
        )}
        <Corps vue={vue} code={code} />
      </div>
      <div className="pq-actions">
        <a className="pq-bouton pq-bouton-clair" href={prec ? `${base(vue.reference)}/${prec}` : `${base(vue.reference)}/recap`}>
          {t("nav.retour")}
        </a>
        {code !== "decision" && attentePossible(code) ? (
          <BoutonFerme enCours={enCours}>
            <button type="button" className="pq-bouton pq-bouton-cuivre" disabled={enCours} onClick={() => envoyer(() => mettreEnAttenteAction({ dossierId: vue.dossierId, question: code }))}>
              {t("nav.pas_encore")}
            </button>
          </BoutonFerme>
        ) : null}
        <a className="pq-bouton pq-bouton-clair" href={`${base(vue.reference)}/recap`}>
          {t("nav.recap")}
        </a>
        {etat === "faite" ? (
          <a className="pq-bouton" href={`${base(vue.reference)}/${code}?apres=1`}>
            {t("nav.continuer")}
          </a>
        ) : null}
        <MessageRetour message={message} />
      </div>
    </div>
  );
}

function Corps({ vue, code }: P) {
  const q = QUESTIONS.find((x) => x.code === code)!;
  if (code === "role" || code === "forme") return <Lecture vue={vue} code={code} />;
  if (code === "fiche") return <Fiche vue={vue} />;
  if (code === "prix") return <Prix vue={vue} />;
  if (code === "expiration") return <Expiration vue={vue} />;
  if (code === "piece") return <Piece vue={vue} />;
  if (code === "pays_piece") return <PaysPiece vue={vue} />;
  if (code === "compte" || code === "recoit") return <Compte vue={vue} code={code} />;
  if (code === "justif") return <Justif vue={vue} />;
  if (code === "filtrage") return <Filtrage vue={vue} />;
  if (code === "signaux") return <Signaux vue={vue} />;
  if (code === "vr") return <Vigilance vue={vue} />;
  if (code === "decision") return <Decision vue={vue} />;
  if (code === "original" && vue.instant.dossier.mode_rencontre === "a_distance") return <Document vue={vue} code={code} />;
  if (q.genre === "document") return <Document vue={vue} code={code} />;
  return <Choix vue={vue} code={code} />;
}

/** Choix simple : un clic enregistre et passe a la suite (« Pas encore » : en attente). */
function Choix({ vue, code }: P) {
  const t = useTranslations("admin_parcours");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, code);
  const rep = reponse(code, vue.instant);
  return (
    <div className="pq-form">
      {code === "ube" ? <Beneficiaires vue={vue} /> : null}
      <BoutonFerme enCours={enCours} className="ka-ferme-large">
        <span className="pq-choix" role="group" aria-label={t("choix_aria")}>
          {choixDe(code).map((c) => (
            <button
              key={c}
              type="button"
              className="pq-pastille"
              aria-pressed={rep === c}
              disabled={enCours}
              onClick={() =>
                envoyer(() =>
                  c === "pas_encore" ? mettreEnAttenteAction({ dossierId: vue.dossierId, question: code }) : repondreAction({ dossierId: vue.dossierId, question: code, valeur: c }),
                )
              }
            >
              {t(`q.${code}.choix.${c}`)}
            </button>
          ))}
        </span>
      </BoutonFerme>
      <MessageRetour message={message} />
    </div>
  );
}

/** Role et forme : repris de l'affaire et de la fiche contact, corriges a leur source. */
function Lecture({ vue, code }: { vue: VueParcours; code: "role" | "forme" }) {
  const t = useTranslations("admin_parcours");
  const tl = useTranslations("admin_listes");
  const { aller } = useEnvoi(vue.reference, code);
  const [autre, setAutre] = useState(false);
  const rep = reponse(code, vue.instant);
  const choix = [...choixDe(code), ...(code === "role" && rep && !choixDe(code).includes(rep) ? [rep] : [])];
  const source = code === "role" ? (vue.affaire ? `/admin/affaires/${vue.affaire.reference}` : null) : `/admin/contacts/${vue.contact.reference}/modifier`;
  return (
    <div className="pq-form">
      <div className="pq-choix" role="group" aria-label={t("choix_aria")}>
        {choix.map((c) => (
          <button
            key={c}
            type="button"
            className="pq-pastille"
            aria-pressed={rep === c}
            onClick={() => (rep === c ? aller(`${base(vue.reference)}/${code}?apres=1`) : setAutre(true))}
          >
            {code === "role" ? tl(`roles.${c}`) : t(`q.forme.choix.${c}`)}
          </button>
        ))}
      </div>
      {autre ? (
        <p className="pq-note" role="status">
          {t(`q.${code}.changer`)}{" "}
          {source ? <a className="pq-lien" href={source}>{t(`q.${code}.ouvrir`)}</a> : null}
        </p>
      ) : null}
    </div>
  );
}

function Fiche({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const i = vue.details.identite;
  const lignes: [string, string][] = [
    ["nom", i.nom],
    ["naissance", i.naissance],
    ["nationalites", i.nationalites],
    ["adresse", i.adresse],
  ];
  return (
    <div className="pq-form">
      <dl className="pq-lignes">
        {lignes.map(([k, v]) => (
          <div className="pq-ligne" key={k}>
            <dt>{t(`q.fiche.${k}`)}</dt>
            <dd>{v || <span className="pq-attention">{t("q.fiche.manque")}</span>}</dd>
          </div>
        ))}
      </dl>
      {i.manquants.length ? <p className="pq-note">{t("q.fiche.a_completer", { n: i.manquants.length })}</p> : null}
      <a className="pq-lien" href={`/admin/contacts/${vue.contact.reference}/modifier#${ANCRE_CHAMP[(i.manquants[0] ?? "nom_naissance") as ChampManquant]}`}>
        {t("q.fiche.corriger")}
      </a>
    </div>
  );
}

function Prix({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, "prix");
  const [v, setV] = useState(vue.details.prix !== null ? String(vue.details.prix) : "");
  if (!vue.affaire) return <p className="pq-note">{t("q.prix.sans_affaire")}</p>;
  return (
    <form
      className="pq-form"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => enregistrerPrixAction({ dossierId: vue.dossierId, prix: v }));
      }}
    >
      {vue.details.prix !== null ? <p className="pq-note">{t("q.prix.actuel", { prix: formatPrice(vue.details.prix, "fr") })}</p> : null}
      <label className="pq-champ">
        <span>{t(vue.affaire.type === "vente" ? "q.prix.label_vente" : "q.prix.label_loyer")}</span>
        <input className="pq-input" inputMode="decimal" autoComplete="off" required value={v} onChange={(e) => setV(e.target.value)} />
      </label>
      <div className="pq-rangee">
        <BoutonFerme enCours={enCours}>
          <button type="submit" className="pq-bouton" disabled={enCours}>{t("nav.enregistrer")}</button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
    </form>
  );
}

function Expiration({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, "expiration");
  const [v, setV] = useState(vue.details.piece.expiration ?? "");
  const etat = vue.details.piece.etat;
  return (
    <form
      className="pq-form"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => repondreAction({ dossierId: vue.dossierId, question: "expiration", valeur: v }));
      }}
    >
      {etat ? <p className={etat === "valide" ? "pq-ok" : etat === "expiree" ? "pq-alerte" : "pq-attention"}>{t(`q.expiration.etats.${etat}`, { date: vue.details.piece.expiration_courte })}</p> : null}
      <label className="pq-champ">
        <span>{t("q.expiration.label")}</span>
        <DateField inputClassName="pq-input" required ariaLabel={t("q.expiration.label")} value={v} onChange={setV} />
      </label>
      <div className="pq-rangee">
        <BoutonFerme enCours={enCours}>
          <button type="submit" className="pq-bouton" disabled={enCours}>{t("nav.enregistrer")}</button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
    </form>
  );
}

/** Pays qui a delivre la piece : liste fermee des pays de la fiche contact (Luxembourg en tete). */
function PaysPiece({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, "pays_piece");
  const [v, setV] = useState(vue.instant.fiche.piece_pays ?? "");
  const pays = paysTries("fr");
  return (
    <form
      className="pq-form"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => repondreAction({ dossierId: vue.dossierId, question: "pays_piece", valeur: v }));
      }}
    >
      <label className="pq-champ">
        <span>{t("q.pays_piece.label")}</span>
        <select className="pq-input" required value={v} onChange={(e) => setV(e.target.value)}>
          <option value="">{t("q.pays_piece.choisir")}</option>
          {pays.map((p) => <option key={p.code} value={p.code}>{p.nom}</option>)}
        </select>
      </label>
      <div className="pq-rangee">
        <BoutonFerme ferme={!v} enCours={enCours} cle="conformite.parcours_pays">
          <button type="submit" className="pq-bouton" disabled={enCours || !v}>{t("nav.enregistrer")}</button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
    </form>
  );
}

/** Piece d'identite : le numero (fiche contact), puis le type en pastille. */
function Piece({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, "piece");
  const [numero, setNumero] = useState(vue.details.piece.numero ?? "");
  return (
    <div className="pq-form">
      <label className="pq-champ">
        <span>{t("q.piece.numero")}</span>
        <input className="pq-input" autoComplete="off" maxLength={40} value={numero} onChange={(e) => setNumero(e.target.value)} />
      </label>
      <BoutonFerme enCours={enCours} className="ka-ferme-large">
        <span className="pq-choix" role="group" aria-label={t("choix_aria")}>
          {choixDe("piece").map((c) => (
            <button
              key={c}
              type="button"
              className="pq-pastille"
              aria-pressed={vue.details.piece.type === c}
              disabled={enCours}
              onClick={() => envoyer(() => repondreAction({ dossierId: vue.dossierId, question: "piece", valeur: c, numero }))}
            >
              {t(`q.piece.choix.${c}`)}
            </button>
          ))}
        </span>
      </BoutonFerme>
      <MessageRetour message={message} />
    </div>
  );
}

/** Compte au nom du client : Oui enregistre ; Non demande le titulaire et la raison. */
function Compte({ vue, code }: { vue: VueParcours; code: "compte" | "recoit" }) {
  const t = useTranslations("admin_parcours");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, code);
  const rep = reponse(code, vue.instant);
  const [non, setNon] = useState(rep === "non");
  const [v, setV] = useState({ titulaire: vue.details.compte.titulaire ?? "", raison: vue.details.compte.raison ?? "" });
  return (
    <div className="pq-form">
      <BoutonFerme enCours={enCours} className="ka-ferme-large">
        <span className="pq-choix" role="group" aria-label={t("choix_aria")}>
          <button type="button" className="pq-pastille" aria-pressed={rep === "oui" && !non} disabled={enCours} onClick={() => envoyer(() => repondreAction({ dossierId: vue.dossierId, question: code, valeur: "oui" }))}>
            {t(`q.${code}.choix.oui`)}
          </button>
          <button type="button" className="pq-pastille" aria-pressed={non} disabled={enCours} onClick={() => setNon(true)}>
            {t(`q.${code}.choix.non`)}
          </button>
        </span>
      </BoutonFerme>
      {non ? (
        <form
          className="pq-form"
          onSubmit={(e) => {
            e.preventDefault();
            envoyer(() => repondreAction({ dossierId: vue.dossierId, question: code, valeur: "non", ...v }));
          }}
        >
          <label className="pq-champ">
            <span>{t("q.compte.titulaire")}</span>
            <input className="pq-input" required minLength={2} maxLength={200} autoComplete="off" value={v.titulaire} onChange={(e) => setV((x) => ({ ...x, titulaire: e.target.value }))} />
          </label>
          <label className="pq-champ">
            <span>{t("q.compte.raison")}</span>
            <input className="pq-input" required minLength={3} maxLength={500} autoComplete="off" value={v.raison} onChange={(e) => setV((x) => ({ ...x, raison: e.target.value }))} />
          </label>
          <div className="pq-rangee">
            <BoutonFerme enCours={enCours}>
              <button type="submit" className="pq-bouton" disabled={enCours}>{t("nav.enregistrer")}</button>
            </BoutonFerme>
          </div>
        </form>
      ) : null}
      <MessageRetour message={message} />
    </div>
  );
}

/** Etat d'une piece du dossier : deposee le, ouverture du fichier (route journalisee existante). */
function EtatPiece({ vue, type }: { vue: VueParcours; type: string }) {
  const t = useTranslations("admin_parcours");
  const p = vue.details.pieces[type as keyof typeof vue.details.pieces];
  if (!p) return <span>{t("doc.aucune")}</span>;
  if (p.statut === "recue") {
    return (
      <span>
        {p.a_fichier ? t("doc.depose_le", { date: p.date_courte }) : t("doc.reponses.recue")}
        {p.a_fichier ? (
          <>
            {" · "}
            <a className="pq-lien" href={`/api/admin/conformite/pieces/${p.id}`}>{t("doc.ouvrir")}</a>
          </>
        ) : null}
      </span>
    );
  }
  return <span>{t(`doc.reponses.${p.statut === "sans_objet" ? "sans_objet" : "non"}`)}</span>;
}

/** Depot d'un fichier par le circuit existant ; la reponse ne compte qu'une fois le fichier enregistre. */
function Depot({ vue, code, type, apres }: { vue: VueParcours; code: CodeQuestion; type: string; apres: "suivante" | "rester" }) {
  const t = useTranslations("admin_parcours");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, code);
  return (
    <form
      className="pq-form"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        form.set("dossierId", vue.dossierId);
        form.set("question", code);
        form.set("typePiece", type);
        // Trop gros : dit avant l'envoi, l'hebergeur coupe la requete sans message clair (IA21).
        envoyer(async () => (fichierTropGros(form.get("fichier")) ? { ok: false, erreur: "fichier_trop_gros" } : deposerDocumentAction(form)), apres);
      }}
    >
      <label className="pq-champ">
        <span>{t("doc.fichier_label")}</span>
        <input className="pq-input" type="file" name="fichier" accept="application/pdf,image/jpeg,image/png" required />
      </label>
      <div className="pq-rangee">
        <BoutonFerme enCours={enCours}>
          <button type="submit" className="pq-bouton" disabled={enCours}>{enCours ? t("nav.en_cours") : t("doc.envoyer")}</button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
    </form>
  );
}

/** Question « document » : Oui, depose (depot) ou Non (piece manquante). */
function Document({ vue, code }: P) {
  const t = useTranslations("admin_parcours");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, code);
  const rep = reponse(code, vue.instant);
  const [depot, setDepot] = useState(false);
  const type = pieceDe(code, vue.instant);
  const rbeFiche = code === "rbe" && vue.instant.rbe_fiche;
  const choix = code === "original" ? ["oui", "pas_encore"] : choixDe(code);
  return (
    <div className="pq-form">
      <p className="pq-note">
        {rbeFiche ? t("q.rbe.sur_fiche", { date: vue.details.rbe_fiche_le }) : type ? <EtatPiece vue={vue} type={type} /> : null}
      </p>
      <BoutonFerme enCours={enCours} className="ka-ferme-large">
        <span className="pq-choix" role="group" aria-label={t("choix_aria")}>
          {choix.map((c) => (
            <button
              key={c}
              type="button"
              className="pq-pastille"
              aria-pressed={c === "oui" || c === "oui_depose" ? rep === "oui" || rep === "oui_depose" || depot : rep === c}
              disabled={enCours}
              onClick={() => {
                if (c === "oui_depose" || c === "oui") return setDepot(true);
                setDepot(false);
                envoyer(() => (c === "pas_encore" ? mettreEnAttenteAction({ dossierId: vue.dossierId, question: code }) : repondreAction({ dossierId: vue.dossierId, question: code, valeur: c })));
              }}
            >
              {code === "original" && c === "oui" ? t("q.original.oui_distance") : t(`q.${code}.choix.${c}`)}
            </button>
          ))}
        </span>
      </BoutonFerme>
      {depot && type ? <Depot vue={vue} code={code} type={type} apres="suivante" /> : null}
      <MessageRetour message={message} />
    </div>
  );
}

/** Justificatif de l'origine des fonds : les pieces demandees pour le financement choisi. */
function Justif({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, "justif");
  const [depot, setDepot] = useState(false);
  const pieces = piecesJustif(vue.instant.dossier.financement);
  const rep = reponse("justif", vue.instant);
  if (!pieces.length) {
    return (
      <p className="pq-note">
        {t("q.justif.sans_financement")} <a className="pq-lien" href={`${base(vue.reference)}/financement`}>{t("q.justif.vers_financement")}</a>
      </p>
    );
  }
  return (
    <div className="pq-form">
      <ul className="pq-lignes">
        {pieces.map((p) => (
          <li className="pq-ligne" key={p}>
            <span className="pq-lib">{tl(`types_piece.${p}`)}</span>
            <EtatPiece vue={vue} type={p} />
          </li>
        ))}
      </ul>
      <BoutonFerme enCours={enCours} className="ka-ferme-large">
        <span className="pq-choix" role="group" aria-label={t("choix_aria")}>
          <button type="button" className="pq-pastille" aria-pressed={rep === "oui_depose" || depot} disabled={enCours} onClick={() => setDepot(true)}>
            {t("q.justif.choix.oui_depose")}
          </button>
          <button type="button" className="pq-pastille" aria-pressed={rep === "non"} disabled={enCours} onClick={() => envoyer(() => repondreAction({ dossierId: vue.dossierId, question: "justif", valeur: "non" }))}>
            {t("q.justif.choix.non")}
          </button>
        </span>
      </BoutonFerme>
      {depot
        ? pieces.map((p) => (
            <div key={p} className="pq-form">
              <p className="pq-sous-titre">{tl(`types_piece.${p}`)}</p>
              <Depot vue={vue} code="justif" type={p} apres={pieces.length > 1 ? "rester" : "suivante"} />
            </div>
          ))
        : null}
      <MessageRetour message={message} />
    </div>
  );
}

function Beneficiaires({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const b = vue.details.beneficiaires;
  if (!b.length) return <p className="pq-note"><TexteEntier texte={t("q.ube.aucun")} /></p>;
  return (
    <ul className="pq-lignes">
      {b.map((x) => (
        <li className="pq-ligne" key={x.id}>
          <span className="pq-lib">{x.personne_nom || x.personne_reference}</span>
          <span className={x.identite_verifiee ? "pq-ok" : "pq-attention"}>{t(x.identite_verifiee ? "q.ube.verifiee" : "q.ube.a_verifier")}</span>
        </li>
      ))}
    </ul>
  );
}

/** Filtrage : le bouton lance le filtrage sanctions existant ; le controle PPE reste manuel, avec sa preuve PDF. */
function Filtrage({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const tl = useTranslations("admin_listes");
  const lancer = useEnvoi(vue.reference, "filtrage");
  const ppe = useEnvoi(vue.reference, "filtrage");
  const s = vue.instant.sanctions;
  const lignes = vue.details.filtrages.filter((f) => f.source === "sanctions_ue" || f.source === "sanctions_onu");
  return (
    <div className="pq-form">
      <p className="pq-sous-titre">{t("q.filtrage.sanctions")}</p>
      <ul className="pq-lignes">
        {(["sanctions_ue", "sanctions_onu"] as const).map((src) => (
          <li className="pq-ligne" key={src}>
            <span className="pq-lib">{tl(`sources_filtrage.${src}`)}</span>
            <span className={(src === "sanctions_ue" ? s.ue : s.onu) ? "pq-ok" : "pq-attention"}>{t((src === "sanctions_ue" ? s.ue : s.onu) ? "q.filtrage.liste_faite" : "q.filtrage.liste_a_faire")}</span>
          </li>
        ))}
        {lignes.map((f) => (
          <li className="pq-ligne" key={f.id}>
            <span className="pq-ref">{f.contact_reference}</span>
            <span>
              {t("q.filtrage.ligne", { source: tl(`sources_filtrage.${f.source}`), date: f.fait_le })}{" "}
              <span className={f.resultat === "aucune_correspondance" ? "pq-ok" : "pq-alerte"}>{tl(`resultats_filtrage.${f.resultat}`)}</span>
            </span>
          </li>
        ))}
      </ul>
      {s.a_examiner > 0 ? (
        <p className="pq-attention">
          {t("q.filtrage.a_examiner", { n: s.a_examiner })}{" "}
          <a className="pq-lien" href={`/admin/contacts/${vue.contact.reference}/kyc/controles#section-filtrage`}>{t("q.filtrage.examiner")}</a>
        </p>
      ) : null}
      <div className="pq-rangee">
        <BoutonFerme enCours={lancer.enCours}>
          <button type="button" className="pq-bouton" disabled={lancer.enCours} onClick={() => lancer.envoyer(() => lancerFiltrageAction({ dossierId: vue.dossierId }), "rester")}>
            {lancer.enCours ? t("nav.en_cours") : t("q.filtrage.lancer")}
          </button>
        </BoutonFerme>
        <MessageRetour message={lancer.message} />
      </div>
      <p className="pq-sous-titre">{t("q.filtrage.ppe")}</p>
      {vue.details.ppe.controle_fait ? (
        <p className="pq-ok">{t("q.filtrage.ppe_fait", { reponse: tl(`reponses_ppe.${vue.details.ppe.reponse}`) })}</p>
      ) : (
        <form
          className="pq-form"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            form.set("dossierId", vue.dossierId);
            form.set("contactId", vue.contact.id);
            ppe.envoyer(async () => (fichierTropGros(form.get("preuve")) ? { ok: false, erreur: "preuve_trop_grosse" } : enregistrerPpeAction(form)), "rester");
          }}
        >
          <p className="pq-note">{t("q.filtrage.ppe_aide")}</p>
          <label className="pq-champ">
            <span>{t("q.filtrage.ppe_reponse")}</span>
            <select className="pq-input" name="reponse" defaultValue={vue.details.ppe.reponse}>
              {REPONSES_PPE.map((r) => <option key={r.code} value={r.code}>{tl(`reponses_ppe.${r.code}`)}</option>)}
            </select>
          </label>
          <label className="pq-champ">
            <span>{t("q.filtrage.ppe_resultat")}</span>
            <select className="pq-input" name="resultat" defaultValue="aucune_correspondance">
              {RESULTATS_FILTRAGE.map((r) => <option key={r.code} value={r.code}>{tl(`resultats_filtrage.${r.code}`)}</option>)}
            </select>
          </label>
          <label className="pq-champ">
            <span>{t("q.filtrage.ppe_preuve")}</span>
            <input className="pq-input" type="file" name="preuve" accept="application/pdf" required />
          </label>
          <div className="pq-rangee">
            <BoutonFerme enCours={ppe.enCours}>
              <button type="submit" className="pq-bouton" disabled={ppe.enCours}>{t("q.filtrage.ppe_enregistrer")}</button>
            </BoutonFerme>
            <MessageRetour message={ppe.message} />
          </div>
        </form>
      )}
    </div>
  );
}

/** Les 8 signaux sur un seul ecran ; le niveau calcule s'affiche en direct. */
function Signaux({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, "signaux");
  const [s, setS] = useState<Instantane["dossier"]["signaux"]>(vue.instant.dossier.signaux);
  const actuel = { niveau: vue.details.risque.niveau, mode: vue.details.risque.mode, justification: vue.details.risque.justification };
  const niveau = niveauApres(s, actuel);
  const manuel = vue.details.risque.mode !== "auto" && vue.details.risque.niveau !== null;
  const repondre = (col: ColonneSignal, v: boolean) => {
    setS((x) => ({ ...x, [col]: v }));
    // L'ecran reste affiche : le niveau calcule se lit en direct ; « Continuer » apparait quand les 8 ont une reponse.
    envoyer(() => enregistrerSignauxAction({ dossierId: vue.dossierId, signaux: { [col]: v } }), "rester");
  };
  return (
    <div className="pq-form">
      <div className="pq-niveau" data-niveau={niveau ?? "aucun"} role="status" aria-live="polite">
        <span>{t("q.signaux.niveau")}</span>
        <strong>{niveau ? tl(`niveaux_risque.${niveau}`) : t("q.signaux.pas_encore")}</strong>
        <span className="pq-note">{niveau ? t(manuel && niveau === vue.details.risque.niveau ? "q.signaux.manuel" : "q.signaux.auto") : t("q.signaux.repondre_tous")}</span>
      </div>
      {/* Une seule raison pour les 16 choix : ils se ferment ensemble. */}
      <BoutonFerme enCours={enCours} className="ka-ferme-large">
        <span>
          {SIGNAUX.map((x) => (
            <span className="pq-signal" key={x.colonne}>
              <span>{tl(`signaux.${x.colonne}`)}</span>
              <span className="pq-choix" role="group" aria-label={tl(`signaux.${x.colonne}`)}>
                {([true, false] as const).map((v) => (
                  <button key={String(v)} type="button" className="pq-pastille pq-pastille-petite" aria-pressed={s[x.colonne] === v} disabled={enCours} onClick={() => repondre(x.colonne, v)}>
                    {t(v ? "q.signaux.choix.oui" : "q.signaux.choix.non")}
                  </button>
                ))}
              </span>
            </span>
          ))}
        </span>
      </BoutonFerme>
      <div className="pq-rangee">
        <BoutonFerme enCours={enCours}>
          <button
            type="button"
            className="pq-bouton"
            disabled={enCours}
            onClick={() => {
              const tous = Object.fromEntries(SIGNAUX.map((x) => [x.colonne, false])) as Record<ColonneSignal, boolean>;
              setS(tous);
              envoyer(() => enregistrerSignauxAction({ dossierId: vue.dossierId, signaux: tous }));
            }}
          >
            {t("q.signaux.aucun")}
          </button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
      <RisqueManuel vue={vue} />
    </div>
  );
}

/** Niveau choisi a la main (« Moyen » seulement ainsi), avec une justification ecrite. */
export function RisqueManuel({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, null);
  const unOui = Object.values(vue.instant.dossier.signaux).some((x) => x === true);
  const [v, setV] = useState({ niveau: "", justification: "" });
  // Raison deja ecrite au-dessus des pastilles : reliee a celles qui sont fermees.
  const idNote = useId();
  return (
    <details>
      <summary className="pq-lien">{t("risque_manuel.ouvrir")}</summary>
      <form
        className="pq-form"
        onSubmit={(e) => {
          e.preventDefault();
          envoyer(() => enregistrerRisqueManuelAction({ dossierId: vue.dossierId, ...v }), "rester");
        }}
      >
        <p id={idNote} className="pq-note">{t(unOui ? "risque_manuel.seul_eleve" : "risque_manuel.aide")}</p>
        <p className="pq-rangee">
          {(["faible", "moyen", "eleve"] as const).map((n) => (
            <StatutExplique key={n} statut={`conf_risque.${n}`} compact>
              <span className="pq-note">{tl(`niveaux_risque.${n}`)}</span>
            </StatutExplique>
          ))}
        </p>
        <div className="pq-choix" role="group" aria-label={t("risque_manuel.niveau")}>
          {(["faible", "moyen", "eleve"] as const).map((n) => (
            <button key={n} type="button" className="pq-pastille pq-pastille-petite" aria-pressed={v.niveau === n} disabled={unOui && n !== "eleve"} aria-describedby={idNote} data-raison-ecrite onClick={() => setV((x) => ({ ...x, niveau: n }))}>
              {tl(`niveaux_risque.${n}`)}
            </button>
          ))}
        </div>
        <label className="pq-champ">
          <span>{t("risque_manuel.justification")}</span>
          <textarea className="pq-input" required minLength={10} maxLength={2000} value={v.justification} onChange={(e) => setV((x) => ({ ...x, justification: e.target.value }))} />
        </label>
        <div className="pq-rangee">
          <BoutonFerme ferme={!v.niveau} enCours={enCours} cle="conformite.parcours_niveau">
            <button type="submit" className="pq-bouton" disabled={enCours || !v.niveau}>{t("nav.enregistrer")}</button>
          </BoutonFerme>
          <MessageRetour message={message} />
        </div>
      </form>
    </details>
  );
}

/** G : plusieurs choix ; les choix demandes dependent du pret et de la forme. */
function Vigilance({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, "vr");
  const d = vue.details.vr;
  const [choix, setChoix] = useState<Set<ChoixVr>>(new Set((["origine", "pret", "comptes_societe", "accord"] as const).filter((c) => d[c])));
  const basculer = (c: ChoixVr) => setChoix((x) => { const n = new Set(x); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  return (
    <form
      className="pq-form"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => enregistrerVigilanceAction({ dossierId: vue.dossierId, choix: [...choix] }));
      }}
    >
      <div className="pq-choix" role="group" aria-label={t("choix_aria")}>
        {vue.details.vrRequis.map((c) => (
          <button key={c} type="button" className="pq-pastille" aria-pressed={choix.has(c)} onClick={() => basculer(c)}>
            {t(`q.vr.choix.${c}`)}
          </button>
        ))}
      </div>
      {d.accord && d.accord_le ? <p className="pq-note">{t("q.vr.accord_le", { date: d.accord_le })}</p> : null}
      <div className="pq-rangee">
        <BoutonFerme enCours={enCours}>
          <button type="submit" className="pq-bouton" disabled={enCours}>{t("nav.enregistrer")}</button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
    </form>
  );
}

/** Ce qui retient « Accepter » sur la fiche KYC, avec la question ou l'ecran qui le regle. */
function ManquesFicheKyc({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const tk = useTranslations("admin_kyc");
  const f = vue.ficheKyc!;
  return (
    <div className="pq-form" data-fiche-kyc>
      <p className="pq-attention" role="status">
        <TexteEntier texte={f.erreur ? t("q.decision.fiche_illisible") : t("q.decision.fiche_rouge", { n: f.manques.length })} />
      </p>
      {f.manques.length ? (
        <ul className="pq-lignes">
          {f.manques.map((m, i) => (
            <li className="pq-ligne" key={`${m.cle}-${m.ref ?? i}`}>
              <span className="pq-lib">
                {m.question ? `${partieDe(m.question)} · ${t(`q.${m.question}.court`)}` : tk(`etapes.${m.etape}`)} · {tk(`lignes.${m.cle}`)}{m.ref ? ` ${m.ref}` : ""}
              </span>
              <a className="pq-lien" href={m.question ? `${base(vue.reference)}/${m.question}` : m.href!}>{t("q.decision.regler")}</a>
            </li>
          ))}
        </ul>
      ) : (
        <a className="pq-lien" href={f.lien}>{t("q.decision.ouvrir_fiche")}</a>
      )}
    </div>
  );
}

/** H : bloquee tant qu'un point manque ; motif obligatoire pour un refus. */
function Decision({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  const tl = useTranslations("admin_listes");
  const tk = useTranslations("admin_kyc");
  const tp = useTranslations("admin_contact_complet.listes.personnes");
  const { enCours, message, envoyer } = useEnvoi(vue.reference, "decision");
  const d = vue.details.decision;
  const [v, setV] = useState({ decision: "", validePar: "", conditions: d.conditions ?? "", motif: "", par: "" });
  // Accepter (avec ou sans conditions) valide aussi la fiche du client, comme la fiche KYC.
  const accepte = v.decision === "accepter" || v.decision === "sous_conditions";
  // Fiche KYC pas entierement au vert : seul « Refuser » reste possible, comme sur la fiche KYC.
  const fiche = vue.ficheKyc;
  const ficheRouge = !!fiche && !fiche.verte;
  const choix = ficheRouge ? ["refuser"] : choixDe("decision");
  if (vue.manquesDecision.length) {
    return (
      <div className="pq-form" data-bloquee>
        <p className="pq-attention" role="status">{t("q.decision.bloquee", { n: vue.manquesDecision.length })}</p>
        <ul className="pq-lignes">
          {vue.manquesDecision.map((q) => (
            <li className="pq-ligne" key={q}>
              <span className="pq-lib">{partieDe(q)} · {t(`q.${q}.court`)}</span>
              <a className="pq-lien" href={`${base(vue.reference)}/${q}`}>{t("recap.completer")}</a>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <form
      className="pq-form"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => enregistrerDecisionAction({ reference: vue.reference, ...v }), { href: `${base(vue.reference)}/recap` });
      }}
    >
      {d.decision_brute ? <p className="pq-note">{t("q.decision.actuelle", { decision: tl(`decisions.${d.decision_brute}`), date: d.valide_le })}</p> : null}
      {ficheRouge ? <ManquesFicheKyc vue={vue} /> : null}
      <div className="pq-choix" role="group" aria-label={t("choix_aria")}>
        {choix.map((c) => (
          <button key={c} type="button" className="pq-pastille" aria-pressed={v.decision === c} onClick={() => setV((x) => ({ ...x, decision: c }))}>
            {t(`q.decision.choix.${c}`)}
          </button>
        ))}
      </div>
      <p className="pq-rangee">
        {choix.map((c) => (
          <StatutExplique key={c} statut={`conf_decision.${c}`} compact>
            <span className="pq-note">{t(`q.decision.choix.${c}`)}</span>
          </StatutExplique>
        ))}
      </p>
      {v.decision === "sous_conditions" ? (
        <label className="pq-champ">
          <span>{t("q.decision.conditions")}</span>
          <textarea className="pq-input" required minLength={3} maxLength={2000} value={v.conditions} onChange={(e) => setV((x) => ({ ...x, conditions: e.target.value }))} />
        </label>
      ) : null}
      {v.decision === "refuser" ? (
        <label className="pq-champ">
          <span>{t("q.decision.motif")}</span>
          <select className="pq-input" required value={v.motif} onChange={(e) => setV((x) => ({ ...x, motif: e.target.value }))}>
            <option value="">{t("q.decision.motif_choisir")}</option>
            {MOTIFS_REFUS.map((m) => <option key={m} value={m}>{tk(`motifs.${m}`)}</option>)}
          </select>
        </label>
      ) : null}
      <p className="pq-sous-titre">{t("q.decision.qui")}</p>
      <div className="pq-choix" role="group" aria-label={t("q.decision.qui")}>
        {(["responsable", "suppleant"] as const).map((c) => (
          <button key={c} type="button" className="pq-pastille pq-pastille-petite" aria-pressed={v.validePar === c} onClick={() => setV((x) => ({ ...x, validePar: c }))}>
            {tl(`validateurs.${c}`)}{vue.details.validateurs[c] ? ` · ${vue.details.validateurs[c]}` : ""}
          </button>
        ))}
      </div>
      {accepte ? (
        <>
          <p className="pq-sous-titre">{t("q.decision.par")}</p>
          <p className="pq-note"><TexteEntier texte={t("q.decision.par_aide")} /></p>
          <div className="pq-choix" role="group" aria-label={t("q.decision.par")}>
            {PERSONNES_MAPA.map((c) => (
              <button key={c} type="button" className="pq-pastille pq-pastille-petite" aria-pressed={v.par === c} onClick={() => setV((x) => ({ ...x, par: c }))}>
                {tp(c)}
              </button>
            ))}
          </div>
        </>
      ) : null}
      <div className="pq-rangee">
        <BoutonFerme
          ferme={!v.decision || !v.validePar || (v.decision === "refuser" && !v.motif) || (accepte && !v.par)}
          enCours={enCours}
          cle={
            !v.decision ? "conformite.parcours_decision"
              : v.decision === "refuser" && !v.motif ? "conformite.parcours_motif"
              : !v.validePar ? "conformite.parcours_validateur"
              : "conformite.parcours_personne"
          }
        >
          <button type="submit" className="pq-bouton" disabled={enCours || !v.decision || !v.validePar || (v.decision === "refuser" && !v.motif) || (accepte && !v.par)}>
            {t("q.decision.enregistrer")}
          </button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
    </form>
  );
}
