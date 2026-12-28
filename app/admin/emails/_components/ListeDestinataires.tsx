"use client";

// E-mails clients (24 dec. 2026) : liste des destinataires d'un envoi.
// Vrais noms et e-mails (ecran de l'administrateur connecte), statut,
// raison en clair, comment il nous a connus, lien vers la fiche ;
// recherche et filtres ; selection des ecartes « pas d'accord et pas
// client » pour les marquer clients (confirmation, trace au journal par le
// serveur) ; version de l'e-mail modifiable contact par contact. Un refus
// des envois n'est jamais selectionnable.
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { correspond, filtrer, FILTRES_DESTINATAIRES, type FiltreDestinataires, type LigneDestinataire } from "@/lib/email/destinataires-vue";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { TexteEntier } from "@/components/ui/NomPropre";
import { FERMES } from "@/lib/admin/aide/fermes";
import { AIDE } from "@/lib/admin/aide/libelles";
import { choisirVersionAction, marquerClientsAction, trancherAction } from "../actions";

type Props = {
  envoiId: string;
  lignes: LigneDestinataire[];
  /** Brouillon ou en cours : marquage et choix de version possibles. */
  modifiable: boolean;
  sql61: boolean;
  /** Dates courtes preparees par le serveur. */
  dates: Record<string, string>;
};

const MAX_AFFICHES = 500;

export function ListeDestinataires({ envoiId, lignes, modifiable, sql61, dates }: Props) {
  const t = useTranslations("admin_emails");
  const tl = useTranslations("admin_listes");
  const router = useRouter();
  const [q, setQ] = useState("");
  const [filtre, setFiltre] = useState<FiltreDestinataires>("tous");
  const [choisis, setChoisis] = useState<Set<string>>(new Set());
  const [confirmer, setConfirmer] = useState(false);
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const erreur = (c: string) => (t.has(`erreur.${c}`) ? t(`erreur.${c}`) : t("erreur.inconnue"));
  const lib = (cle: string, code: string) => (tl.has(`${cle}.${code}`) ? tl(`${cle}.${code}`) : code);

  const comptes = useMemo(() => Object.fromEntries(FILTRES_DESTINATAIRES.map((f) => [f, lignes.filter((l) => filtrer(l, f)).length])) as Record<FiltreDestinataires, number>, [lignes]);
  const visibles = useMemo(() => lignes.filter((l) => filtrer(l, filtre) && correspond(l, q)), [lignes, filtre, q]);
  const marquablesVisibles = visibles.filter((l) => l.marquable);
  const peutMarquer = modifiable && sql61;
  const affiches = visibles.slice(0, MAX_AFFICHES);
  const etats = [...new Set(affiches.map((l) => l.etat))];
  const versionOuverte = (l: LigneDestinataire) => modifiable && sql61 && (l.etat === "a_envoyer" || l.etat === "ecarte");
  const raisonVersion = FERMES[modifiable && !sql61 ? "emails.base" : "emails.version"];
  const idVersion = "ke-version-raison";

  const basculer = (id: string) => setChoisis((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const toutChoisir = () => setChoisis(new Set(marquablesVisibles.map((l) => l.contact_id)));

  const marquer = () => demarrer(async () => {
    setMessage(null);
    const r = await marquerClientsAction(envoiId, [...choisis]).catch(() => ({ ok: false as const, erreur: "inconnue" }));
    setConfirmer(false);
    if (!r.ok) return setMessage({ ok: false, texte: erreur(r.erreur) });
    setChoisis(new Set());
    setMessage({ ok: true, texte: t("marques_ok", { n: r.marques, a: r.a_envoyer }) });
    router.refresh();
  });

  const changerVersion = (l: LigneDestinataire) => demarrer(async () => {
    setMessage(null);
    // Bascule la version demandee (un « Personnel » pas encore ecrit part en « General »).
    const demandee = l.version_choisie ?? (l.connu ? "personnel" : "general");
    const r = await choisirVersionAction(envoiId, l.id, demandee === "personnel" ? "general" : "personnel").catch(() => ({ ok: false as const, erreur: "inconnue" }));
    if (!r.ok) return setMessage({ ok: false, texte: erreur(r.erreur) });
    router.refresh();
  });

  const trancher = (l: LigneDestinataire, choix: "parti" | "renvoyer") => demarrer(async () => {
    setMessage(null);
    const r = await trancherAction(envoiId, l.id, choix).catch(() => ({ ok: false as const, erreur: "inconnue" }));
    if (!r.ok) return setMessage({ ok: false, texte: erreur(r.erreur) });
    router.refresh();
  });

  return (
    <section className="k-section" aria-labelledby="ke-dest-titre">
      <h2 className="k-h2" id="ke-dest-titre">{t("destinataires")}</h2>
      <div className="ke-outils">
        <label className="k-field ke-recherche">
          <span className="k-lbl">{t("dest_recherche")}</span>
          <input type="search" className="k-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("dest_recherche_aide")} />
        </label>
        <div className="ke-filtres" role="group" aria-label={t("dest_filtres")}>
          {FILTRES_DESTINATAIRES.map((f) => (
            <button key={f} type="button" className="k-chip ke-filtre" aria-pressed={filtre === f} onClick={() => setFiltre(f)}>
              {t(`dest_filtre.${f}`, { n: comptes[f] })}
            </button>
          ))}
        </div>
      </div>

      {peutMarquer && comptes.pas_client > 0 ? (
        <div className="ke-encart ke-marquer">
          <p className="k-note" style={{ margin: 0 }}><TexteEntier texte={t("marquer_aide")} /></p>
          <div className="ke-actions">
            <BoutonFerme ferme={!marquablesVisibles.length} cle="emails.rien_a_cocher" enCours={enCours}><button type="button" className="k-btn k-btn-ghost" disabled={enCours || !marquablesVisibles.length} onClick={toutChoisir}>{t("tout_choisir", { n: marquablesVisibles.length })}</button></BoutonFerme>
            {choisis.size ? <BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => setChoisis(new Set())}>{t("rien_choisir")}</button></BoutonFerme> : null}
            {!confirmer ? (
              <BoutonFerme ferme={!choisis.size} cle="emails.rien_coche" enCours={enCours}><button type="button" className="k-btn" disabled={enCours || !choisis.size} onClick={() => setConfirmer(true)}>{t("marquer_clients", { n: choisis.size })}</button></BoutonFerme>
            ) : null}
          </div>
          {confirmer ? (
            <div className="ke-confirmer" role="alertdialog" aria-labelledby="ke-confirmer-texte">
              <p id="ke-confirmer-texte" className="ke-confirmer-texte">{t("marquer_confirmer_texte", { n: choisis.size })}</p>
              <BoutonFerme enCours={enCours} className="ka-ferme-large">
              <div className="ke-actions">
                <button type="button" className="k-btn k-btn-alerte" disabled={enCours} onClick={marquer}>{t("marquer_confirmer", { n: choisis.size })}</button>
                <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => setConfirmer(false)}>{t("annuler")}</button>
              </div>
              </BoutonFerme>
            </div>
          ) : null}
        </div>
      ) : null}
      {modifiable && !sql61 ? <p className="k-band k-band-jaune">{t("etat_sql61")}</p> : null}
      {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}{message.ok ? null : <ErreurExpliquee cle="commun.enregistrement" suite />}</p> : null}

      <p className="k-note">{t("dest_affiches", { n: Math.min(visibles.length, MAX_AFFICHES), total: lignes.length })}</p>
      {etats.length ? (
        <div className="k-wrap" data-legende-statuts>
          {etats.map((x) => <StatutExplique key={x} statut={`emails_destinataire.${x}`} compact><span className="k-note">{t(`etat.${x}`)}</span></StatutExplique>)}
        </div>
      ) : null}
      {/* Une seule raison pour toutes les lignes : elle n'est pas repetee sous chaque version fermee. */}
      {affiches.some((l) => !versionOuverte(l)) ? (
        <p id={idVersion} className="ka-ferme-note"><TexteEntier texte={t("version_colonne")} />. <strong>{AIDE.ferme}</strong> <TexteEntier texte={`${raisonVersion.raison} ${raisonVersion.ouvrir}`} /></p>
      ) : null}
      <ul className="ke-dest">
        {affiches.map((l) => {
          const versionModifiable = versionOuverte(l);
          return (
            <li key={l.id} className="ke-dest-ligne" data-etat={l.etat}>
              <div className="ke-dest-choix">
                {peutMarquer && l.marquable ? (
                  <label className="ke-case" title={t("choisir_contact")}>
                    <input type="checkbox" checked={choisis.has(l.contact_id)} onChange={() => basculer(l.contact_id)} aria-label={t("choisir_nom", { nom: l.nom })} />
                  </label>
                ) : null}
              </div>
              <div className="ke-dest-qui">
                {l.reference ? (
                  <Link href={`/admin/contacts/${l.reference}`} className="ke-dest-nom">{l.nom}</Link>
                ) : (
                  <span className="ke-dest-nom">{t("contact_retire")}</span>
                )}
                <span className="ke-dest-email">{l.email ?? t("sans_email")}</span>
                <span className="ke-dest-ref">{l.reference}</span>
              </div>
              <div className="ke-dest-etat">
                <span className={`ke-pastille ${l.etat === "envoye" || l.etat === "a_envoyer" ? "ke-oui" : l.etat === "ecarte" ? "ke-orange" : l.etat === "echec" ? "ke-non" : ""}`}>{t(`etat.${l.etat}`)}</span>
                {l.raison ? <span className="ke-dest-raison">{t.has(`raison.${l.raison}`) ? t(`raison.${l.raison}`) : l.raison}</span> : null}
                {l.a_trancher ? (
                  <>
                    <span className="ke-dest-detail"><TexteEntier texte={t("trancher_aide")} /></span>
                    <BoutonFerme enCours={enCours}>
                      <div className="ke-actions">
                        <button type="button" className="k-btn k-btn-ghost k-btn-sm" disabled={enCours} aria-label={`${t("trancher_parti")}, ${l.nom}`} onClick={() => trancher(l, "parti")}>{t("trancher_parti")}</button>
                        <button type="button" className="k-btn k-btn-ghost k-btn-sm" disabled={enCours} aria-label={`${t("trancher_renvoyer")}, ${l.nom}`} onClick={() => trancher(l, "renvoyer")}>{t("trancher_renvoyer")}</button>
                      </div>
                    </BoutonFerme>
                  </>
                ) : null}
                {l.envoye_le && dates[l.envoye_le] ? <span className="ke-dest-detail">{t("envoye_le", { date: dates[l.envoye_le] })}</span> : null}
                {l.client ? <span className="ke-dest-detail">{t("est_client")}</span> : null}
              </div>
              <div className="ke-dest-connu">
                <span className="k-lbl">{t("connu_par")}</span>
                <span>{[l.source ? lib("sources_contact", l.source) : null, l.origine].filter(Boolean).join(" · ") || t("non_renseigne")}</span>
                {l.bien ? <span>{t("connu_bien", { bien: l.bien })}</span> : null}
                {l.recherche.types.length || l.recherche.communes.length ? (
                  <span>{t("connu_recherche", { recherche: [...l.recherche.types.map((x) => lib("types_bien_recherche", x)), ...l.recherche.communes].join(", ") })}</span>
                ) : null}
                {l.premier_contact_le && dates[l.premier_contact_le] ? <span>{t("connu_le", { date: dates[l.premier_contact_le] })}</span> : null}
              </div>
              <div className="ke-dest-version">
                <span className="k-lbl"><TexteEntier texte={t("version_colonne")} /></span>
                <button
                  type="button"
                  className="k-chip ke-version"
                  aria-pressed={(l.version_choisie ?? (l.connu ? "personnel" : "general")) === "personnel"}
                  disabled={enCours || !versionModifiable}
                  aria-describedby={idVersion}
                  data-raison-ecrite
                  onClick={() => changerVersion(l)}
                  title={versionModifiable ? t("version_basculer") : undefined}
                >
                  {t(`version.${l.version}`)}
                </button>
                {l.repli ? <span className="ke-dest-detail">{t("version_repli")}</span> : null}
              </div>
            </li>
          );
        })}
      </ul>
      {visibles.length > MAX_AFFICHES ? <p className="k-note">{t("destinataires_plus", { n: visibles.length - MAX_AFFICHES })}</p> : null}
      {!visibles.length ? <ListeVide cle="emails.destinataires" /> : null}
    </section>
  );
}
