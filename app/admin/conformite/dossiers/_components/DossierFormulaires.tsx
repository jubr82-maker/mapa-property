"use client";

// Chantier 2B (dec. 2026) : formulaires du dossier de conformite (maquette 4).
// Chaque formulaire appelle une action serveur gardee (actions.ts), affiche
// le code d'erreur traduit (admin_dossier.erreurs) et recharge l'ecran.
// Aucune donnee lue ici : seulement ce que l'ecran affiche deja.
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { enregistrerControlePpeAction } from "@/app/admin/conformite/actions";
import {
  changerChoixAction, changerEtatPartieAction, changerOuiNonAction, changerStatutPieceAction, deposerPieceAction, effacerDossierEchuAction, enregistrerBeneficiaireAction,
  enregistrerCompteAction, enregistrerDecisionAction, enregistrerFiltrageManuelAction, enregistrerPieceIdentiteAction, enregistrerPieceVueOriginalAction, enregistrerRisqueAction,
  enregistrerVigilanceAction, lancerFiltrageAction, revoirFiltrageAction,
} from "../actions";
import {
  DECISIONS, ETATS_PARTIE, NIVEAUX_RISQUE, REPONSES_PPE, RESULTATS_FILTRAGE, STATUTS_PIECE, TYPES_CONTROLE, TYPES_PIECE_IDENTITE, VALIDATEURS,
} from "@/lib/conformite/listes";
import { fichierTropGros } from "@/lib/conformite/ecrans/signatures";
import { NomPropre, TexteEntier } from "@/components/ui/NomPropre";
import { DateField } from "@/components/ui/DateField";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";

type Retour = { ok: true; info?: Record<string, number> } | { ok: false; erreur: string };
type Message = { ok: boolean; texte: string } | null;

const ERREURS_CONNUES = new Set([
  "interdit", "saisie", "introuvable", "journal", "cle_absente", "justification", "niveau_interdit", "niveau_absent", "validation", "conditions", "depot",
  "fichier", "fichier_trop_gros", "ecriture", "sql50", "signal_niveau", "deja_revu", "pas_a_examiner", "listes_absentes", "contrainte", "contact_inconnu",
  "date", "pas_societe", "preuve_pas_pdf", "preuve_trop_grosse", "reponse", "resultat", "dossier", "filtrage",
  "sql54", "sql55", "role", "compte_incomplet", "date_impossible",
  "lecture", "contact", "confirmation", "pas_echu", "effacement_reserve", "effacement",
]);

/** Rechargement de l'ecran apres un enregistrement (rendu statique des captures : sans routeur). */
function useRafraichir(): () => void {
  let routeur: { refresh: () => void } | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    routeur = useRouter();
  } catch {
    routeur = null;
  }
  return () => (routeur ? routeur.refresh() : window.location.reload());
}

function useEnvoi() {
  const t = useTranslations("admin_dossier");
  const rafraichir = useRafraichir();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<Message>(null);
  const traduire = (code: string) => {
    const c = code.split(":")[0];
    return t(`erreurs.${ERREURS_CONNUES.has(c) ? c : "inconnu"}`);
  };
  const envoyer = (fn: () => Promise<Retour>, succes?: (r: Extract<Retour, { ok: true }>) => string) =>
    demarrer(async () => {
      try {
        const r = await fn();
        if (r.ok) {
          setMessage({ ok: true, texte: succes ? succes(r) : t("enregistre") });
          rafraichir();
        } else setMessage({ ok: false, texte: traduire(r.erreur) });
      } catch {
        setMessage({ ok: false, texte: t("erreurs.inconnu") });
      }
    });
  return { enCours, message, envoyer };
}

function MessageRetour({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p className={message.ok ? "k-success" : "k-error"} role={message.ok ? "status" : "alert"}>
      {message.texte}
      {message.ok ? null : <ErreurExpliquee cle="conformite.dossier" suite />}
    </p>
  );
}

// ---------------------------------------------------------------------------
// Puces : etat d'une partie, choix d'une liste, oui ou non
// ---------------------------------------------------------------------------

export function EtatPartiePuces({ dossierId, lettre, etat }: { dossierId: string; lettre: string; etat: string }) {
  const t = useTranslations("admin_dossier");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi();
  return (
    <div className="k-kyc-mini">
      <BoutonFerme enCours={enCours}>
        <span className="k-wrap" role="group" aria-label={t("etat_aria", { lettre })}>
          {ETATS_PARTIE.map((e) => (
            <button
              key={e.code}
              type="button"
              className="k-chip"
              aria-pressed={etat === e.code}
              disabled={enCours}
              onClick={() => envoyer(() => changerEtatPartieAction({ dossierId, lettre, etat: e.code }))}
            >
              {tl(`etats_partie.${e.code}`)}
            </button>
          ))}
        </span>
      </BoutonFerme>
      {message && !message.ok ? <MessageRetour message={message} /> : null}
    </div>
  );
}

const LISTES_CHOIX = { mode_rencontre: "modes_rencontre", objet: "objets_operation" } as const;
const CODES_CHOIX = { mode_rencontre: ["en_personne", "a_distance"], objet: ["residence", "investissement", "autre"] } as const;

export function ChoixPuces({ dossierId, champ, valeur }: { dossierId: string; champ: keyof typeof LISTES_CHOIX; valeur: string | null }) {
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi();
  return (
    <span className="k-stack">
      <BoutonFerme enCours={enCours}>
        <span className="k-wrap">
          {CODES_CHOIX[champ].map((c) => (
            <button key={c} type="button" className="k-chip" aria-pressed={valeur === c} disabled={enCours} onClick={() => envoyer(() => changerChoixAction({ dossierId, champ, valeur: c }))}>
              {tl(`${LISTES_CHOIX[champ]}.${c}`)}
            </button>
          ))}
        </span>
      </BoutonFerme>
      {message && !message.ok ? <MessageRetour message={message} /> : null}
    </span>
  );
}

/**
 * Documents exacts : compte au nom du client ? Oui (enregistre tout de suite)
 * ou Non (titulaire du compte et raison, puis Enregistrer).
 */
export function CompteForm({ dossierId, champ, valeur, titulaire, raison }: { dossierId: string; champ: "compte_recoit_au_nom" | "e_compte_payeur_au_nom"; valeur: boolean | null; titulaire: string | null; raison: string | null }) {
  const t = useTranslations("admin_dossier");
  const { enCours, message, envoyer } = useEnvoi();
  const [non, setNon] = useState(valeur === false);
  const [v, setV] = useState({ titulaire: titulaire ?? "", raison: raison ?? "" });
  return (
    <span className="k-stack">
      <BoutonFerme enCours={enCours}>
        <span className="k-wrap">
          <button
            type="button"
            className="k-chip"
            aria-pressed={valeur === true && !non}
            disabled={enCours}
            onClick={() => {
              setNon(false);
              envoyer(() => enregistrerCompteAction({ dossierId, champ, valeur: true, titulaire: "", raison: "" }));
            }}
          >
            {t("oui")}
          </button>
          <button type="button" className="k-chip" aria-pressed={non} disabled={enCours} onClick={() => setNon(true)}>
            {t("non")}
          </button>
        </span>
      </BoutonFerme>
      {non ? (
        <form
          className="k-stack"
          onSubmit={(e) => {
            e.preventDefault();
            envoyer(() => enregistrerCompteAction({ dossierId, champ, valeur: false, ...v }));
          }}
        >
          <label className="k-field">
            <span className="k-lbl">{t("compte.titulaire")}</span>
            <input className="k-input" required maxLength={200} value={v.titulaire} onChange={(e) => setV((x) => ({ ...x, titulaire: e.target.value }))} autoComplete="off" />
          </label>
          <label className="k-field">
            <span className="k-lbl">{t("compte.raison")}</span>
            <input className="k-input" required maxLength={500} value={v.raison} onChange={(e) => setV((x) => ({ ...x, raison: e.target.value }))} autoComplete="off" />
          </label>
          <BoutonFerme enCours={enCours}>
            <button type="submit" className="k-btn k-btn-sm" style={{ alignSelf: "flex-start" }} disabled={enCours}>
              {t("enregistrer")}
            </button>
          </BoutonFerme>
        </form>
      ) : null}
      <MessageRetour message={message} />
    </span>
  );
}

export function OuiNonPuces({ dossierId, champ, valeur }: { dossierId: string; champ: string; valeur: boolean | null }) {
  const t = useTranslations("admin_dossier");
  const { enCours, message, envoyer } = useEnvoi();
  return (
    <span className="k-stack">
      <BoutonFerme enCours={enCours}>
        <span className="k-wrap">
          {([true, false] as const).map((v) => (
            <button key={String(v)} type="button" className="k-chip" aria-pressed={valeur === v} disabled={enCours} onClick={() => envoyer(() => changerOuiNonAction({ dossierId, champ, valeur: v }))}>
              {t(v ? "oui" : "non")}
            </button>
          ))}
        </span>
      </BoutonFerme>
      {message && !message.ok ? <MessageRetour message={message} /> : null}
    </span>
  );
}

// ---------------------------------------------------------------------------
// B. Identite
// ---------------------------------------------------------------------------

export function PieceVueOriginalForm({ dossierId, date }: { dossierId: string; date: string | null }) {
  const t = useTranslations("admin_dossier");
  const { enCours, message, envoyer } = useEnvoi();
  const [valeur, setValeur] = useState(date ?? "");
  return (
    <details className="k-kyc-details">
      <summary>{t(date ? "modifier" : "renseigner")}</summary>
    <form
      className="k-wrap"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => enregistrerPieceVueOriginalAction({ dossierId, date: valeur }));
      }}
    >
      <label className="k-field">
        <span className="k-lbl">{t("b.date_label")}</span>
        <DateField inputClassName="k-input" value={valeur} onChange={(v) => setValeur(v)} />
      </label>
      <BoutonFerme enCours={enCours} className="self-end">
        <button type="submit" className="k-btn k-btn-sm k-btn-ghost" disabled={enCours}>
          {t("enregistrer")}
        </button>
      </BoutonFerme>
      <MessageRetour message={message} />
    </form>
    </details>
  );
}

export function PieceIdentiteForm({ dossierId, type, numero, expiration }: { dossierId: string; type: string | null; numero: string | null; expiration: string | null }) {
  const t = useTranslations("admin_dossier");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi();
  const [v, setV] = useState({ type: type ?? "", numero: numero ?? "", expiration: expiration ?? "" });
  return (
    <details className="k-kyc-details">
      <summary>{t(type || numero || expiration ? "modifier" : "renseigner")}</summary>
    <form
      className="k-stack"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => enregistrerPieceIdentiteAction({ dossierId, ...v }));
      }}
    >
      <div className="k-grid-fields">
        <label className="k-field">
          <span className="k-lbl">{t("b.type_label")}</span>
          <select className="k-select" value={v.type} onChange={(e) => setV({ ...v, type: e.target.value })}>
            <option value="">{t("non_renseigne")}</option>
            {TYPES_PIECE_IDENTITE.map((p) => (
              <option key={p.code} value={p.code}>
                {tl(`types_piece_identite.${p.code}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="k-field">
          <span className="k-lbl">{t("b.numero_label")}</span>
          <input className="k-input" value={v.numero} maxLength={60} autoComplete="off" onChange={(e) => setV({ ...v, numero: e.target.value })} />
        </label>
        <label className="k-field">
          <span className="k-lbl">{t("b.expiration_label")}</span>
          <DateField inputClassName="k-input" value={v.expiration} onChange={(iso) => setV({ ...v, expiration: iso })} />
        </label>
      </div>
      <div className="k-wrap">
        <BoutonFerme enCours={enCours}>
          <button type="submit" className="k-btn k-btn-sm" disabled={enCours}>
            {t("enregistrer")}
          </button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
    </form>
    </details>
  );
}

/** Statut d'une piece (Recue, Manque, Sans objet) et depot du fichier chiffre. */
export function PieceStatutDepot({ dossierId, typePiece, statut }: { dossierId: string; typePiece: string; statut: string | null }) {
  const t = useTranslations("admin_dossier");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi();
  const deposer = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set("dossierId", dossierId);
    form.set("typePiece", typePiece);
    envoyer(async () => (fichierTropGros(form.get("fichier")) ? { ok: false, erreur: "fichier_trop_gros" } : deposerPieceAction(form)));
  };
  return (
    <details className="k-kyc-details">
      <summary>{t(statut ? "modifier" : "renseigner")}</summary>
    <span className="k-stack k-kyc-mini">
      <BoutonFerme enCours={enCours}>
        <span className="k-wrap" role="group" aria-label={t("b.statut_aria")}>
          {STATUTS_PIECE.map((s) => (
            <button key={s.code} type="button" className="k-chip" aria-pressed={statut === s.code} disabled={enCours} onClick={() => envoyer(() => changerStatutPieceAction({ dossierId, typePiece, statut: s.code }))}>
              {tl(`statuts_piece.${s.code}`)}
            </button>
          ))}
        </span>
      </BoutonFerme>
      <form className="k-wrap" onSubmit={deposer}>
        <label className="k-field">
          <span className="k-lbl">{t("b.deposer")}</span>
          <input type="file" name="fichier" accept="application/pdf,image/jpeg,image/png" required className="k-input" />
        </label>
        <BoutonFerme enCours={enCours} className="self-end">
          <button type="submit" className="k-btn k-btn-sm" disabled={enCours}>
            {t("b.envoyer")}
          </button>
        </BoutonFerme>
      </form>
      <MessageRetour message={message} />
    </span>
    </details>
  );
}

// ---------------------------------------------------------------------------
// C. Beneficiaires effectifs
// ---------------------------------------------------------------------------

export function BeneficiaireForm({ dossierId }: { dossierId: string }) {
  const t = useTranslations("admin_dossier");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi();
  const [v, setV] = useState({ ref: "", pourcentage: "", controle: "capital", identite: false, conforme: "", depose: false, date: "" });
  return (
    <details className="k-kyc-details">
      <summary>{t("c.ajouter_titre")}</summary>
      <form
        className="k-stack"
        onSubmit={(e) => {
          e.preventDefault();
          envoyer(() =>
            enregistrerBeneficiaireAction({
              dossierId,
              personneReference: v.ref,
              pourcentage: v.pourcentage,
              typeControle: v.controle,
              identiteVerifiee: v.identite,
              conformeRbe: v.conforme === "" ? null : v.conforme === "oui",
              rbeDepose: v.depose,
              rbeDate: v.date,
            }),
          );
        }}
      >
        <div className="k-grid-fields">
          <label className="k-field">
            <span className="k-lbl"><NomPropre texte={t("c.reference_label")} /></span>
            <input className="k-input" value={v.ref} required pattern="[Cc]-[0-9]{4}-[0-9]{4,}" autoComplete="off" onChange={(e) => setV({ ...v, ref: e.target.value })} />
          </label>
          <label className="k-field">
            <span className="k-lbl">{t("c.pourcentage_label")}</span>
            <input className="k-input" type="number" min={0} max={100} step="0.01" value={v.pourcentage} onChange={(e) => setV({ ...v, pourcentage: e.target.value })} />
          </label>
          <label className="k-field">
            <span className="k-lbl">{t("c.controle_label")}</span>
            <select className="k-select" value={v.controle} onChange={(e) => setV({ ...v, controle: e.target.value })}>
              {TYPES_CONTROLE.map((c) => (
                <option key={c.code} value={c.code}>
                  {tl(`types_controle.${c.code}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="k-field">
            <span className="k-lbl">{t("c.conforme_label")}</span>
            <select className="k-select" value={v.conforme} onChange={(e) => setV({ ...v, conforme: e.target.value })}>
              <option value="">{t("c.inconnu")}</option>
              <option value="oui">{t("oui")}</option>
              <option value="non">{t("non")}</option>
            </select>
          </label>
          <label className="k-field">
            <span className="k-lbl"><TexteEntier texte={t("c.rbe_date_label")} /></span>
            <DateField inputClassName="k-input" value={v.date} onChange={(iso) => setV({ ...v, date: iso })} />
          </label>
        </div>
        <div className="k-wrap-lg">
          <label className="k-wrap">
            <input type="checkbox" className="k-box" checked={v.identite} onChange={(e) => setV({ ...v, identite: e.target.checked })} />
            <span>{t("c.identite_label")}</span>
          </label>
          <label className="k-wrap">
            <input type="checkbox" className="k-box" checked={v.depose} onChange={(e) => setV({ ...v, depose: e.target.checked })} />
            <span><TexteEntier texte={t("c.rbe_depose_label")} /></span>
          </label>
        </div>
        <div className="k-wrap">
          <BoutonFerme enCours={enCours}>
            <button type="submit" className="k-btn k-btn-sm" disabled={enCours}>
              {t("c.ajouter")}
            </button>
          </BoutonFerme>
          <MessageRetour message={message} />
        </div>
      </form>
    </details>
  );
}

// ---------------------------------------------------------------------------
// D. Filtrage
// ---------------------------------------------------------------------------

export function LancerFiltrage({ dossierId }: { dossierId: string }) {
  const t = useTranslations("admin_dossier");
  const { enCours, message, envoyer } = useEnvoi();
  return (
    <div className="k-stack">
      <div className="k-wrap-lg">
        <BoutonFerme enCours={enCours}>
          <button
            type="button"
            className="k-btn"
            disabled={enCours}
            onClick={() => envoyer(() => lancerFiltrageAction({ dossierId }), (r) => `${t("d.lance", { personnes: r.info?.personnes ?? 0, a_examiner: r.info?.a_examiner ?? 0 })}${r.info?.listes_absentes ? ` ${t("d.lance_incomplet")}` : ""}`)}
          >
            {t("d.lancer")}
          </button>
        </BoutonFerme>
        <span className="k-note">{t("d.lancer_aide")}</span>
      </div>
      <MessageRetour message={message} />
    </div>
  );
}

export function RevueFiltrage({ filtrageId }: { filtrageId: string }) {
  const t = useTranslations("admin_dossier");
  const { enCours, message, envoyer } = useEnvoi();
  return (
    <span className="k-stack">
      <BoutonFerme enCours={enCours}>
        <span className="k-wrap k-kyc-mini">
          <button type="button" className="k-chip" disabled={enCours} onClick={() => envoyer(() => revoirFiltrageAction({ filtrageId, revue: "faux_positif" }))}>
            {t("d.faux_positif")}
          </button>
          <button type="button" className="k-chip k-chip-orange" disabled={enCours} onClick={() => envoyer(() => revoirFiltrageAction({ filtrageId, revue: "confirme" }))}>
            {t("d.confirmer")}
          </button>
        </span>
      </BoutonFerme>
      <MessageRetour message={message} />
    </span>
  );
}

export function FiltrageManuelForm({ dossierId, source, aujourdhui }: { dossierId: string; source: "pays_haut_risque" | "presse_defavorable" | "rbe"; aujourdhui: string }) {
  const t = useTranslations("admin_dossier");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi();
  const [v, setV] = useState({ resultat: "aucune_correspondance", date: aujourdhui });
  return (
    <details className="k-kyc-details">
      <summary>{t("d.saisir")}</summary>
      <form
        className="k-wrap"
        onSubmit={(e) => {
          e.preventDefault();
          envoyer(() => enregistrerFiltrageManuelAction({ dossierId, source, ...v }));
        }}
      >
        <label className="k-field">
          <span className="k-lbl">{t("d.resultat_label")}</span>
          <select className="k-select" value={v.resultat} onChange={(e) => setV({ ...v, resultat: e.target.value })}>
            {RESULTATS_FILTRAGE.map((r) => (
              <option key={r.code} value={r.code}>
                {tl(`resultats_filtrage.${r.code}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="k-field">
          <span className="k-lbl">{t("d.date_label")}</span>
          <DateField inputClassName="k-input" value={v.date} required onChange={(iso) => setV({ ...v, date: iso })} />
        </label>
        <BoutonFerme enCours={enCours} className="self-end">
          <button type="submit" className="k-btn k-btn-sm" disabled={enCours}>
            {t("enregistrer")}
          </button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </form>
    </details>
  );
}

/** Personne exposee : reponse du client et preuve PDF (action 2A enregistrerControlePpeAction). */
export function PpeForm({ dossierId, contactId, reponse }: { dossierId: string; contactId: string; reponse: string }) {
  const t = useTranslations("admin_dossier");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi();
  return (
    <details className="k-kyc-details">
      <summary>{t("d.ppe_saisir")}</summary>
      <form
        className="k-stack"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          form.set("dossierId", dossierId);
          form.set("contactId", contactId);
          envoyer(async () => {
            if (fichierTropGros(form.get("preuve"))) return { ok: false, erreur: "preuve_trop_grosse" };
            const r = await enregistrerControlePpeAction(form);
            return r.ok ? { ok: true } : { ok: false, erreur: r.raison };
          });
        }}
      >
        <div className="k-grid-fields">
          <label className="k-field">
            <span className="k-lbl">{t("d.ppe_reponse_label")}</span>
            <select className="k-select" name="reponse" defaultValue={reponse}>
              {REPONSES_PPE.map((r) => (
                <option key={r.code} value={r.code}>
                  {tl(`reponses_ppe.${r.code}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="k-field">
            <span className="k-lbl">{t("d.resultat_label")}</span>
            <select className="k-select" name="resultat" defaultValue="aucune_correspondance">
              {RESULTATS_FILTRAGE.map((r) => (
                <option key={r.code} value={r.code}>
                  {tl(`resultats_filtrage.${r.code}`)}
                </option>
              ))}
            </select>
          </label>
          <label className="k-field">
            <span className="k-lbl">{t("d.preuve_label")}</span>
            <input type="file" name="preuve" accept="application/pdf" required className="k-input" />
          </label>
        </div>
        <div className="k-wrap">
          <BoutonFerme enCours={enCours}>
            <button type="submit" className="k-btn k-btn-sm" disabled={enCours}>
              {t("d.ppe_enregistrer")}
            </button>
          </BoutonFerme>
          <MessageRetour message={message} />
        </div>
      </form>
    </details>
  );
}

/** Fin des 5 ans : effacement definitif, seulement apres la reference du dossier tapee. */
export function EffacerEchuForm({ dossierId, reference }: { dossierId: string; reference: string }) {
  const t = useTranslations("admin_dossier");
  const { enCours, message, envoyer } = useEnvoi();
  const [confirmation, setConfirmation] = useState("");
  return (
    <details className="k-kyc-details">
      <summary>{t("liste.effacer_titre", { ref: reference })}</summary>
      <form
        className="k-stack"
        onSubmit={(e) => {
          e.preventDefault();
          envoyer(() => effacerDossierEchuAction({ dossierId, confirmation }), () => t("liste.efface", { ref: reference }));
        }}
      >
        <p className="k-note">{t("liste.effacer_attention")}</p>
        <label className="k-field">
          <span className="k-lbl">{t("liste.effacer_label", { ref: reference })}</span>
          <input className="k-input" required maxLength={40} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} autoComplete="off" />
        </label>
        <div className="k-wrap">
          <BoutonFerme enCours={enCours}>
            <button type="submit" className="k-btn k-btn-sm" disabled={enCours}>
              {t("liste.effacer")}
            </button>
          </BoutonFerme>
          <MessageRetour message={message} />
        </div>
      </form>
    </details>
  );
}

// ---------------------------------------------------------------------------
// F. Risque, G. Vigilance renforcee, H. Decision
// ---------------------------------------------------------------------------

export function RisqueForm({ dossierId, niveau, justification, permis }: { dossierId: string; niveau: string | null; justification: string | null; permis: string[] }) {
  const t = useTranslations("admin_dossier");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi();
  const [v, setV] = useState({ niveau: niveau ?? "", justification: justification ?? "" });
  // Raison deja ecrite sous les puces : reliee aux puces fermees.
  const idUnique = useId();
  const idSeulEleve = permis.length < NIVEAUX_RISQUE.length ? idUnique : undefined;
  return (
    <form
      className="k-stack"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => enregistrerRisqueAction({ dossierId, ...v }));
      }}
    >
      <div className="k-wrap" role="group" aria-label={t("f.retenu")}>
        {NIVEAUX_RISQUE.map((n) => (
          <button key={n.code} type="button" className="k-chip" aria-pressed={v.niveau === n.code} disabled={!permis.includes(n.code)} aria-describedby={idSeulEleve} data-raison-ecrite onClick={() => setV({ ...v, niveau: n.code })}>
            {tl(`niveaux_risque.${n.code}`)}
          </button>
        ))}
      </div>
      {permis.length < NIVEAUX_RISQUE.length ? <p id={idSeulEleve} className="k-note">{t("f.seul_eleve")}</p> : null}
      <label className="k-field">
        <span className="k-lbl">{t("f.justification_label")}</span>
        <textarea className="k-ta" rows={2} required minLength={10} maxLength={2000} value={v.justification} onChange={(e) => setV({ ...v, justification: e.target.value })} />
      </label>
      <div className="k-wrap">
        <BoutonFerme ferme={!v.niveau} enCours={enCours} cle="conformite.dossier_niveau">
          <button type="submit" className="k-btn k-btn-sm" disabled={enCours || !v.niveau}>
            {t("enregistrer")}
          </button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
    </form>
  );
}

type Vr = { origine: boolean; justificatifs: boolean; raison: boolean; accord: boolean; accord_le: string | null; suivi: boolean };

export function VigilanceForm({ dossierId, vr }: { dossierId: string; vr: Vr }) {
  const t = useTranslations("admin_dossier");
  const { enCours, message, envoyer } = useEnvoi();
  const [v, setV] = useState({ ...vr, accord_le: vr.accord_le ?? "" });
  const cases = ["origine", "justificatifs", "raison", "accord", "suivi"] as const;
  return (
    <form
      className="k-stack"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => enregistrerVigilanceAction({ dossierId, origine: v.origine, justificatifs: v.justificatifs, raison: v.raison, accord: v.accord, accordLe: v.accord_le, suivi: v.suivi }));
      }}
    >
      {cases.map((k) => (
        <div key={k} className="k-r k-r2">
          <label className="k-wrap">
            <input type="checkbox" className="k-box" checked={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} />
            <span>{t(`g.${k}`)}</span>
          </label>
          {k === "accord" && v.accord ? (
            <label className="k-field">
              <span className="k-lbl">{t("g.accord_le")}</span>
              <DateField inputClassName="k-input" required value={v.accord_le} onChange={(iso) => setV({ ...v, accord_le: iso })} />
            </label>
          ) : (
            <span />
          )}
        </div>
      ))}
      <div className="k-wrap">
        <BoutonFerme enCours={enCours}>
          <button type="submit" className="k-btn k-btn-sm" disabled={enCours}>
            {t("enregistrer")}
          </button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
    </form>
  );
}

export function DecisionForm({
  dossierId, decision, conditions, validePar, noms, niveauRetenu,
}: { dossierId: string; decision: string | null; conditions: string | null; validePar: string | null; noms: Record<string, string>; niveauRetenu: boolean }) {
  const t = useTranslations("admin_dossier");
  const tl = useTranslations("admin_listes");
  const { enCours, message, envoyer } = useEnvoi();
  const [v, setV] = useState({ decision: decision ?? "", conditions: conditions ?? "", validePar: validePar ?? "" });
  return (
    <form
      className="k-stack"
      onSubmit={(e) => {
        e.preventDefault();
        envoyer(() => enregistrerDecisionAction({ dossierId, ...v }));
      }}
    >
      <span className="k-wrap">
        {DECISIONS.map((d) => (
          <button key={d.code} type="button" className="k-chip" aria-pressed={v.decision === d.code} onClick={() => setV({ ...v, decision: d.code })}>
            {tl(`decisions.${d.code}`)}
          </button>
        ))}
      </span>
      {v.decision === "sous_conditions" ? (
        <label className="k-field">
          <span className="k-lbl">{t("h.conditions_label")}</span>
          <textarea className="k-ta" rows={2} required maxLength={2000} value={v.conditions} onChange={(e) => setV({ ...v, conditions: e.target.value })} />
        </label>
      ) : null}
      <label className="k-field">
        <span className="k-lbl">{t("h.valide_par_label")}</span>
        <select className="k-select" required value={v.validePar} onChange={(e) => setV({ ...v, validePar: e.target.value })}>
          <option value="">{t("h.choisir")}</option>
          {VALIDATEURS.map((x) => (
            <option key={x.code} value={x.code}>
              {noms[x.code] ? `${tl(`validateurs.${x.code}`)} : ${noms[x.code]}` : tl(`validateurs.${x.code}`)}
            </option>
          ))}
        </select>
      </label>
      {!niveauRetenu ? <p className="k-note">{t("h.niveau_d_abord")}</p> : null}
      <div className="k-wrap">
        <BoutonFerme
          ferme={!v.decision || !v.validePar || !niveauRetenu}
          enCours={enCours}
          cle={!niveauRetenu ? "conformite.dossier_decision_niveau" : !v.decision ? "conformite.dossier_decision" : "conformite.dossier_validateur"}
        >
          <button type="submit" className="k-btn k-btn-sm" disabled={enCours || !v.decision || !v.validePar || !niveauRetenu}>
            {t("h.enregistrer")}
          </button>
        </BoutonFerme>
        <MessageRetour message={message} />
      </div>
    </form>
  );
}
