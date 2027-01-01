"use client";

// Ajout et modification d'un rendez-vous (janv. 2027). Listes fermees pour la
// sorte, l'etat et la duree ; liens cherches par nom ou reference. Rien n'est
// envoye a personne ; le serveur revalide tout.
import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { chercherLiensAction, enregistrerRendezVousAction, type RetourRdv } from "@/app/admin/agenda/actions";
import { DateField } from "@/components/ui/DateField";
import { TexteEntier } from "@/components/ui/NomPropre";
import { useRechercheDifferee } from "@/components/admin/useRechercheDifferee";
import { DUREES_RDV, ETATS_RDV, estSignatureRdv, LIEU_MAX, NOTE_MAX, TYPES_RDV, type EtatRdv, type GenreLien, type LienChoisi, type TypeRdv } from "@/lib/crm/rendez-vous";
import { nomsEtats, nomsTypes } from "./noms-rdv";

export type DepartRdv = { id: string | null; type: TypeRdv; etat: EtatRdv; jour: string; heure: string; duree: number; lieu: string; note: string; liens: LienChoisi[] };
type T = ReturnType<typeof useTranslations>;
type Recherche = { q: string; liens: LienChoisi[]; panne: boolean };

/** Une erreur du serveur, en une phrase. */
export const erreurRdv = (t: T, erreur: Exclude<RetourRdv, { ok: true }>["erreur"]): string =>
  ({
    session: t("remise_session"), type: t("rdv_erreur_type"), etat: t("rdv_erreur_etat"), jour: t("rdv_erreur_jour"), heure: t("rdv_erreur_heure"), duree: t("rdv_erreur_duree"),
    lieu: t("rdv_erreur_lieu", { max: LIEU_MAX }), note: t("rdv_erreur_note", { max: NOTE_MAX }), sql94: t("agenda_sql"), lien: t("rdv_erreur_lien"), cle: t("rdv_erreur_cle"), introuvable: t("rdv_introuvable"), ecriture: t("rdv_erreur_ecriture"),
  })[erreur];

const nomGenre = (t: T): Record<GenreLien, string> => ({ contact: t("lien_contact"), bien: t("lien_bien"), affaire: t("lien_affaire"), estimation: t("lien_estimation") });
export const texteLien = (t: T, l: LienChoisi): string => {
  const genre = nomGenre(t)[l.genre];
  const quoi = [l.nom, l.reference].filter(Boolean).join(", ");
  return quoi ? t("lien_texte", { genre, quoi }) : genre;
};

export function FormulaireRdv({ depart, vue }: { depart: DepartRdv; vue: "jour" | "semaine" }) {
  const t = useTranslations("admin_2027");
  const router = useRouter();
  const id = useId();
  const [type, setType] = useState<TypeRdv>(depart.type);
  const [liens, setLiens] = useState(depart.liens);
  const [q, setQ] = useState("");
  const [trouves, setTrouves] = useState<Recherche>({ q: "", liens: [], panne: false });
  const [message, setMessage] = useState<string | null>(null);
  const enCours = useRef(false);
  const demande = useRef("");

  const chercher = useRechercheDifferee((valeur) => {
    const v = valeur.trim();
    demande.current = v;
    if (v.length < 2) return;
    chercherLiensAction(v)
      .then((r): Recherche => (r.ok ? { q: v, liens: r.liens, panne: r.incomplet } : { q: v, liens: [], panne: true }))
      .catch((): Recherche => ({ q: v, liens: [], panne: true }))
      .then((r) => (demande.current === v ? setTrouves(r) : undefined));
  });
  // Un seul lien de chaque sorte, comme en base.
  const relier = (l: LienChoisi) => {
    setLiens((avant) => [...avant.filter((x) => x.genre !== l.genre), l]);
    setQ("");
    demande.current = "";
  };
  const valeur = (genre: GenreLien) => liens.find((l) => l.genre === genre)?.valeur ?? null;

  const enregistrer = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    // Un second clic pendant l'enregistrement ne cree pas un second rendez-vous.
    if (enCours.current) return;
    enCours.current = true;
    const f = new FormData(e.currentTarget);
    const champ = (nom: string) => String(f.get(nom) ?? "");
    setMessage(null);
    const r = await enregistrerRendezVousAction(
      depart.id,
      { type: champ("type"), etat: depart.id ? champ("etat") : "prevu", jour: champ("jour"), heure: champ("heure").slice(0, 5), duree: Number(champ("duree")), lieu: champ("lieu"), note: champ("note") },
      { contact: valeur("contact"), bien: valeur("bien"), affaire: valeur("affaire"), estimation: valeur("estimation") },
    ).catch((): RetourRdv => ({ ok: false, erreur: "ecriture" }));
    enCours.current = false;
    if (!r.ok) return setMessage(erreurRdv(t, r.erreur));
    router.push(`/admin/agenda?vue=${vue}&date=${r.jour ?? depart.jour}`);
    router.refresh();
  };

  const v = q.trim();
  const resultats = v.length >= 2 && trouves.q === v ? trouves.liens : [];
  return (
    <form className="a27-formulaire" onSubmit={(e) => void enregistrer(e)}>
      <div className="a27-champs">
        <label htmlFor={`${id}-type`}>{t("rdv_type")}
          <select id={`${id}-type`} name="type" className="a27-saisie" value={type} onChange={(e) => setType(e.target.value as TypeRdv)}>
            {TYPES_RDV.map((x) => <option key={x} value={x}>{nomsTypes(t)[x]}</option>)}
          </select>
        </label>
        <div className="a27-champ-date"><label htmlFor={`${id}-jour`}>{t("rdv_jour")}</label><DateField id={`${id}-jour`} name="jour" required inputClassName="a27-saisie" ariaLabel={t("rdv_jour")} defaultValue={depart.jour} /></div>
        <label htmlFor={`${id}-heure`}>{t("rdv_heure")}<input id={`${id}-heure`} name="heure" type="time" className="a27-saisie" required defaultValue={depart.heure} /></label>
        <label htmlFor={`${id}-duree`}>{t("rdv_duree")}
          <select id={`${id}-duree`} name="duree" className="a27-saisie" defaultValue={depart.duree}>
            {DUREES_RDV.map((n) => <option key={n} value={n}>{dureeTexte(t, n)}</option>)}
          </select>
        </label>
        {depart.id ? (
          <label htmlFor={`${id}-etat`}>{t("rdv_etat")}
            <select id={`${id}-etat`} name="etat" className="a27-saisie" defaultValue={depart.etat}>
              {ETATS_RDV.map((x) => <option key={x} value={x}>{nomsEtats(t)[x]}</option>)}
            </select>
          </label>
        ) : null}
      </div>
      <label htmlFor={`${id}-lieu`}>{t("rdv_lieu")}<input id={`${id}-lieu`} name="lieu" type="text" autoComplete="off" className="a27-saisie" maxLength={LIEU_MAX} defaultValue={depart.lieu} /></label>
      <div className="a27-relier">
        <label htmlFor={`${id}-lien`}>{t("rdv_relier")}
          <input
            id={`${id}-lien`}
            type="text"
            inputMode="search"
            autoComplete="off"
            className="a27-saisie"
            maxLength={80}
            placeholder={t("rdv_relier_exemple")}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              chercher(e.target.value);
            }}
            // Entree dans la recherche ne doit pas enregistrer le rendez-vous.
            onKeyDown={(e) => (e.key === "Enter" ? e.preventDefault() : undefined)}
          />
        </label>
        {resultats.length ? (
          <ul className="a27-choix">
            {resultats.map((l) => <li key={`${l.genre}-${l.valeur}`}><button type="button" className="a27-btn a27-btn-doux" onClick={() => relier(l)}><TexteEntier texte={texteLien(t, l)} /></button></li>)}
          </ul>
        ) : null}
        {v.length >= 2 ? <p className="a27-note" role="status">{trouves.q !== v ? t("chercher_en_cours") : trouves.panne ? t("chercher_panne") : resultats.length ? null : t("chercher_rien")}</p> : null}
        {liens.length ? (
          <ul className="a27-relies" aria-label={t("rdv_relies")}>
            {liens.map((l) => (
              <li key={l.genre}>
                <span><TexteEntier texte={texteLien(t, l)} /></span>
                <button type="button" className="a27-lien" aria-label={t("rdv_delier_nom", { lien: texteLien(t, l) })} onClick={() => setLiens((avant) => avant.filter((x) => x.genre !== l.genre))}>{t("rdv_delier")}</button>
              </li>
            ))}
          </ul>
        ) : null}
        {estSignatureRdv(type) && !valeur("affaire") ? <p className="a27-note"><TexteEntier texte={t("rdv_sans_affaire")} /></p> : null}
      </div>
      <label htmlFor={`${id}-note`}>{t("rdv_note")}<textarea id={`${id}-note`} name="note" rows={3} className="a27-saisie" maxLength={NOTE_MAX} defaultValue={depart.note} /></label>
      <div className="a27-actions">
        <button type="submit" className="a27-btn">{t("enregistrer")}</button>
        <button type="button" className="a27-btn a27-btn-doux" onClick={() => router.push(`/admin/agenda?vue=${vue}&date=${depart.jour}`)}>{t("fermer")}</button>
      </div>
      <p role="status">{message ? <strong><TexteEntier texte={message} /></strong> : null}</p>
    </form>
  );
}

export const dureeTexte = (t: T, minutes: number): string =>
  minutes < 60 ? t("duree_min", { n: minutes }) : minutes % 60 ? t("duree_h_min", { h: Math.floor(minutes / 60), n: minutes % 60 }) : t("duree_h", { h: minutes / 60 });
