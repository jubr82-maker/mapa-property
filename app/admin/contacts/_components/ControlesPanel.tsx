"use client";

// Contact complet (dec. 2026) : sur la fiche d'un contact, tout ce qui sert
// a valider le client, en un seul endroit :
//   - « Lancer les controles » (tout se fait sur le serveur) ;
//   - une ligne par controle : vert « OK », orange « A faire par toi »,
//     rouge « Bloquant », chacune avec son lien direct ou son bouton ;
//   - correspondance de sanctions affichee a cote de la fiche du client,
//     « Ce n'est pas lui » (motif en liste) ou « C'est lui » (e-mail au
//     ministere des Finances, objet avec la reference C-... seulement) ;
//   - presse : l'adresse de recherche est construite DANS LE NAVIGATEUR au
//     clic (le serveur n'envoie jamais un nom a un service exterieur) ;
//   - extrait RBE (societe), representants et beneficiaires ;
//   - « Client valide » (actif seulement si tout est vert) ;
//   - « Creer le pack » (des la creation du contact).
import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ANCRE_CHAMP, PERSONNES_MAPA, type ChampManquant } from "@/lib/crm/fiche";
import { LIEN_GOAML, lienArticleValide, lienPresse, lienRecherchePpe, mailtoSanctions, notePresse, MOTIFS_PAS_LUI, validationPossible, type EtatLigne, type LigneControle } from "@/lib/crm/controles-regles";
import { creerPackAction, deposerRbeAction, enregistrerManuelAction, lancerControlesAction, lierPersonneAction, revoirSanctionAction, validerClientAction } from "../controles-actions";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { TexteEntier, TexteSaisi } from "@/components/ui/NomPropre";
import { Fenetre } from "@/app/admin/_k/Fenetre";
import { BienForm, type ListesAdresse, type ValeursBien } from "@/app/admin/affaires/_components/BienForm";

export type EntreeAffichee = {
  liste: "ue" | "onu";
  identifiant: string;
  nom_principal: string;
  noms: string[];
  dates_naissance: string[];
  lieux_naissance: string[];
  nationalites: string[];
  pieces: string[];
  programme: string | null;
  motifs: string | null;
};

export type ControlesProps = {
  reference: string;
  societe: boolean;
  langue: string;
  sql54: boolean;
  cle: boolean;
  /** Prenom et nom pour la recherche de presse (construite au clic, dans le navigateur). */
  presse: { prenom: string; nom: string };
  controle: { fait_le: string; etat: EtatLigne; lignes: LigneControle[] } | null;
  /** Fiche du client, affichee a cote d'une entree a examiner. */
  client: { noms: string[]; date_naissance: string | null; lieu_naissance: string | null; nationalites: string[]; piece: string | null };
  entrees: EntreeAffichee[];
  presseNote: { resultat: string; note: string | null; le: string } | null;
  validation: { valide_le: string | null; valide_par: string | null; retiree_le: string | null; retiree_motif: string | null };
  rbe_depose_le: string | null;
  liens: { representants: { reference: string; nom: string }[]; beneficiaires: { reference: string; nom: string; pourcentage: number | null }[] };
  /** Noms des pays cites dans les lignes (code ISO -> nom). */
  nomsPays: Record<string, string>;
  lienLbr: string;
  /**
   * Contact sans affaire liee (15 dec. 2026) : « Creer le pack » ouvre la
   * fenetre des champs manquants avec les champs du bien ; null sinon.
   */
  packSansAffaire: { vente: boolean; listes: ListesAdresse } | null;
};

const BIEN_VIDE: ValeursBien = { rue: "", code_postal: "", ville: "", pays: "", compromisEtat: "", dateCompromis: "", actePrecision: "", dateActe: "", prix: "", notaire: "", inconnus: [] };

const CLASSE: Record<EtatLigne, string> = { ok: "k-ok", a_faire: "k-todo", bloquant: "kc-bloquant" };
const jour = (iso: string | null | undefined) => {
  if (!iso) return "";
  const d = iso.slice(0, 10).split("-");
  return d.length === 3 ? `${d[2]}/${d[1]}/${d[0]}` : iso;
};

export function ControlesPanel(p: ControlesProps) {
  const tc = useTranslations("admin_contact_complet");
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  /** pack : le message vient de « Creer le pack », l'explication de l'erreur n'est pas la meme (IA37). */
  const [message, setMessage] = useState<{ ok: boolean; texte: string; pack?: boolean } | null>(null);
  const [par, setPar] = useState<string>("");
  const [motifs, setMotifs] = useState<Record<string, string>>({});
  const [confirme, setConfirme] = useState<string | null>(null);
  const [articleOuvert, setArticleOuvert] = useState(false);
  const [lienPresseSaisi, setLienPresseSaisi] = useState("");
  const [pack, setPack] = useState<{ documents: string[]; langueMail: string; langueDocuments: string } | null>(null);
  const [fenetreBien, setFenetreBien] = useState(false);
  const [bienModifie, setBienModifie] = useState(false);
  const ta = useTranslations("admin_affaires");
  const fichierRbe = useRef<HTMLInputElement>(null);
  const [lien, setLien] = useState<"representant" | "beneficiaire">("representant");
  const [modeLien, setModeLien] = useState<"existant" | "nouveau">("nouveau");
  const [lienRef, setLienRef] = useState("");
  const [nouvelle, setNouvelle] = useState({ nom: "", prenom: "", telephone: "", email: "" });
  const [pct, setPct] = useState("");

  const actif = p.sql54 && p.cle;
  const lignes = p.controle?.lignes ?? [];
  const peutValider = actif && validationPossible(lignes) && !!par;
  const err = (code: string, texte = "") => (tc.has(`erreurs.${code}`) ? tc(`erreurs.${code}`, { texte }) : tc("erreurs.inconnue"));

  const agir = (f: () => Promise<{ ok: boolean; erreur?: string }>, succes: string, apres?: () => void) =>
    demarrer(async () => {
      setMessage(null);
      const r = await f().catch(() => ({ ok: false, erreur: "inconnue" }));
      if (!r.ok) {
        setMessage({ ok: false, texte: err(r.erreur ?? "inconnue") });
        return;
      }
      apres?.();
      setMessage({ ok: true, texte: succes });
      router.refresh();
    });

  const lienChamp = (c: ChampManquant) =>
    c === "representants" || c === "beneficiaires" ? "#liens" : `/admin/contacts/${p.reference}/modifier#${ANCRE_CHAMP[c]}`;

  const raison = (l: LigneControle) => {
    const cle = `raisons.${l.code}.${l.raison}`;
    if (!tc.has(cle)) return l.raison;
    return tc(cle, {
      n: l.examiner?.length ?? l.references?.length ?? 0,
      auto: l.auto ?? 0,
      date: jour(l.date),
      pays: (l.pays ?? []).map((x) => p.nomsPays[x.code] ?? x.code).join(", "),
    });
  };

  const entree = (liste: string, id: string) => p.entrees.find((e) => e.liste === liste && e.identifiant === id) ?? null;

  // 15 dec. 2026 : ligne « Personnes exposees » : recherche Google construite
  // dans le navigateur, comme celle de la presse (le nom ne passe ni par le
  // serveur ni par une IA), au-dessus des actions inchangees de la ligne.
  const action = (l: LigneControle) => {
    if (l.code !== "ppe") return actionLigne(l);
    return (
      <div className="k-stack" style={{ gap: 10 }}>
        <p className="k-note" style={{ margin: 0 }}><TexteEntier texte={tc("ppe_consigne")} /></p>
        <button
          type="button"
          className="k-btn k-btn-sm k-btn-orange"
          style={{ alignSelf: "flex-start" }}
          onClick={() => window.open(lienRecherchePpe(p.presse.prenom, p.presse.nom), "_blank", "noopener,noreferrer")}
        >
          {tc("ppe_ouvrir_recherche")}
        </button>
        {l.etat !== "ok" ? actionLigne(l) : null}
      </div>
    );
  };

  const actionLigne = (l: LigneControle) => {
    const champs = (l.champs ?? []).filter((c) => !(l.code === "sanctions_ue" || l.code === "sanctions_onu") || c === "date_naissance");
    const liens = champs.length ? (
      <div className="k-wrap">
        {champs.map((c) =>
          c === "representants" || c === "beneficiaires" ? (
            <a key={c} className="k-btn k-btn-sm k-btn-ghost" href={lienChamp(c)}>{tc(`ajouter_${c}`)}</a>
          ) : (
            <Link key={c} className="k-btn k-btn-sm k-btn-ghost" href={lienChamp(c)}>{tc(`completer.${c}`)}</Link>
          ),
        )}
      </div>
    ) : null;

    if ((l.code === "sanctions_ue" || l.code === "sanctions_onu") && l.raison === "liste_absente") {
      return <Link className="k-btn k-btn-sm k-btn-ghost" href="/admin/conformite#listes-sanctions">{tc("telecharger_listes")}</Link>;
    }
    if ((l.code === "sanctions_ue" || l.code === "sanctions_onu") && l.examiner?.length) {
      return (
        <div className="k-stack" style={{ gap: 20 }}>
          {l.examiner.map((x) => {
            const e = entree(x.liste, x.identifiant);
            const cle = `${x.liste}:${x.identifiant}`;
            const estConfirme = l.raison === "confirmee";
            return (
              <div key={cle} className="k-stack" style={{ gap: 12 }}>
                <div className="kc-cote">
                  <div className="kc-cote-bloc">
                    <p className="k-lbl">{tc("cote.client")}</p>
                    <dl className="kc-dl">
                      <dt>{tc("cote.noms")}</dt><dd><TexteSaisi texte={p.client.noms.join(" / ") || "-"} /></dd>
                      <dt>{tc("cote.date")}</dt><dd>{p.client.date_naissance ? jour(p.client.date_naissance) : tc("inconnue")}</dd>
                      <dt>{tc("cote.lieu")}</dt><dd>{p.client.lieu_naissance ?? tc("inconnu")}</dd>
                      <dt>{tc("cote.nationalites")}</dt><dd>{p.client.nationalites.join(", ") || tc("inconnue")}</dd>
                      <dt>{tc("cote.piece")}</dt><dd>{p.client.piece ?? tc("inconnue")}</dd>
                    </dl>
                  </div>
                  <div className="kc-cote-bloc">
                    <p className="k-lbl">{tc("cote.entree", { liste: tc(`listes_sanctions.${x.liste}`), id: x.identifiant })}</p>
                    {e ? (
                      <dl className="kc-dl">
                        <dt>{tc("cote.noms")}</dt><dd>{[e.nom_principal, ...e.noms.filter((n) => n !== e.nom_principal)].join(" / ")}</dd>
                        <dt>{tc("cote.date")}</dt><dd>{e.dates_naissance.join(", ") || tc("inconnue")}</dd>
                        <dt>{tc("cote.lieu")}</dt><dd>{e.lieux_naissance.join(" / ") || tc("inconnu")}</dd>
                        <dt>{tc("cote.nationalites")}</dt><dd>{e.nationalites.join(", ") || tc("inconnue")}</dd>
                        <dt>{tc("cote.piece")}</dt><dd>{e.pieces.join(" / ") || tc("inconnue")}</dd>
                        {e.programme ? <><dt>{tc("cote.programme")}</dt><dd>{e.programme}</dd></> : null}
                        {e.motifs ? <><dt>{tc("cote.motifs")}</dt><dd style={{ whiteSpace: "pre-line" }}>{e.motifs}</dd></> : null}
                      </dl>
                    ) : (
                      <p className="k-note">{tc("cote.entree_absente")}</p>
                    )}
                  </div>
                </div>
                {estConfirme ? null : (
                  <div className="k-wrap">
                    <label className="k-field" style={{ flex: "1 1 260px" }}>
                      <span className="k-lbl">{tc("motif_pas_lui")}</span>
                      <select className="k-input" value={motifs[cle] ?? ""} onChange={(ev) => setMotifs((m) => ({ ...m, [cle]: ev.target.value }))}>
                        <option value="">{tc("choisir")}</option>
                        {MOTIFS_PAS_LUI.map((m) => <option key={m} value={m}>{tc(`motifs_pas_lui.${m}`)}</option>)}
                      </select>
                    </label>
                    <BoutonFerme ferme={!actif || !motifs[cle]} cle={actif ? "contacts.motif_absent" : "contacts.reglage_absent"} enCours={enCours} className="kc-ferme-bas">
                    <button
                      type="button"
                      className="k-btn k-btn-sm"
                      disabled={enCours || !actif || !motifs[cle]}
                      onClick={() => agir(() => revoirSanctionAction({ reference: p.reference, liste: x.liste, identifiant: x.identifiant, decision: "faux_positif", motif: motifs[cle] }), tc("ok.pas_lui"))}
                    >
                      {tc("pas_lui")}
                    </button>
                    </BoutonFerme>
                    <BoutonFerme ferme={!actif} cle="contacts.reglage_absent" enCours={enCours} className="kc-ferme-bas">
                    <button type="button" className="k-btn k-btn-sm kc-btn-rouge" disabled={enCours || !actif} onClick={() => setConfirme(confirme === cle ? null : cle)}>
                      {tc("cest_lui")}
                    </button>
                    </BoutonFerme>
                  </div>
                )}
                {confirme === cle && !estConfirme ? (
                  <Fenetre ouverte titre={tc("cest_lui_titre")} onFermer={() => setConfirme(null)}>
                  <div className="k-band kc-band-rouge" role="alert">
                    <span><TexteEntier texte={tc("cest_lui_texte")} /></span>
                    <BoutonFerme enCours={enCours}>
                    <button
                      type="button"
                      className="k-btn"
                      disabled={enCours}
                      onClick={() => agir(() => revoirSanctionAction({ reference: p.reference, liste: x.liste, identifiant: x.identifiant, decision: "confirme" }), tc("ok.cest_lui"), () => setConfirme(null))}
                    >
                      {tc("cest_lui_confirmer")}
                    </button>
                    </BoutonFerme>
                  </div>
                  </Fenetre>
                ) : null}
                {estConfirme ? (
                  <div className="k-band kc-band-rouge" role="alert">
                    <strong><TexteEntier texte={tc("confirme_titre")} /></strong>
                    <span><TexteEntier texte={tc("confirme_texte")} /></span>
                    <div className="k-wrap">
                      <a className="k-btn" href={mailtoSanctions(p.reference)}>{tc("ecrire_ministere")}</a>
                      <a className="k-btn k-btn-ghost" href={LIEN_GOAML} target="_blank" rel="noopener noreferrer">{tc("goaml")}</a>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      );
    }
    if (l.code === "pays_risque" && l.raison === "vigilance") {
      return (
        <div className="k-stack" style={{ gap: 8 }}>
          <p className="k-note"><TexteEntier texte={tc("vigilance_pays_aide")} /></p>
          <BoutonFerme ferme={!actif} cle="contacts.reglage_absent" enCours={enCours}>
          <button type="button" className="k-btn k-btn-sm k-btn-orange" style={{ alignSelf: "flex-start" }} disabled={enCours || !actif} onClick={() => agir(() => enregistrerManuelAction({ reference: p.reference, controle: "vigilance_pays", resultat: "fait" }), tc("ok.enregistre"))}>
            {tc("vigilance_faite")}
          </button>
          </BoutonFerme>
        </div>
      );
    }
    if (l.code === "ppe" && l.raison === "attente_questionnaire") {
      return (
        <div className="k-wrap">
          <a className="k-btn k-btn-sm k-btn-ghost" href="#pack">{tc("envoyer_questionnaire")}</a>
          <Link className="k-btn k-btn-sm k-btn-ghost" href={`/admin/contacts/${p.reference}/modifier#champ-ppe`}>{tc("saisir_reponse_ppe")}</Link>
        </div>
      );
    }
    if (l.code === "ppe" && l.raison === "vigilance") {
      return (
        <div className="k-stack" style={{ gap: 8 }}>
          <p className="k-note"><TexteEntier texte={tc("vigilance_ppe_aide")} /></p>
          <BoutonFerme ferme={!actif} cle="contacts.reglage_absent" enCours={enCours}>
          <button type="button" className="k-btn k-btn-sm k-btn-orange" style={{ alignSelf: "flex-start" }} disabled={enCours || !actif} onClick={() => agir(() => enregistrerManuelAction({ reference: p.reference, controle: "vigilance_ppe", resultat: "fait" }), tc("ok.enregistre"))}>
            {tc("vigilance_faite")}
          </button>
          </BoutonFerme>
        </div>
      );
    }
    if (l.code === "presse") {
      // 13 dec. 2026 : choix ferme en deux boutons. Recherche construite dans
      // le navigateur (le nom ne passe ni par le serveur ni par une IA).
      const note = notePresse(p.presseNote?.note);
      const lienOk = lienArticleValide(lienPresseSaisi);
      return (
        <div className="k-stack" style={{ gap: 10 }}>
          {note.lien ? (
            <a className="k-a" href={note.lien} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: "anywhere" }}>{tc("presse_ouvrir_article")}</a>
          ) : null}
          {note.ancienne ? (
            <p className="k-note"><span className="k-lbl">{tc("presse_ancienne_note")} </span><TexteSaisi texte={note.ancienne} /></p>
          ) : null}
          <p className="k-note" style={{ margin: 0 }}><TexteEntier texte={tc("presse_consigne")} /></p>
          <button
            type="button"
            className="k-btn k-btn-sm k-btn-orange"
            style={{ alignSelf: "flex-start" }}
            onClick={() => {
              const lg = p.langue === "en" || p.langue === "de" ? p.langue : "fr";
              window.open(lienPresse(p.presse.prenom, p.presse.nom, lg), "_blank", "noopener,noreferrer");
            }}
          >
            {tc("chercher_presse")}
          </button>
          <BoutonFerme ferme={!actif} cle="contacts.reglage_absent" enCours={enCours} className="ka-ferme-large">
          <div className="k-wrap" role="group" aria-label={tc("lignes.presse")}>
            <button type="button" className="k-btn k-btn-sm kc-btn-vert" disabled={enCours || !actif} onClick={() => agir(() => enregistrerManuelAction({ reference: p.reference, controle: "presse", resultat: "rien_trouve" }), tc("ok.enregistre"), () => setArticleOuvert(false))}>
              {tc("presse_rien_negatif")}
            </button>
            <button type="button" className="k-btn k-btn-sm kc-btn-rouge" aria-expanded={articleOuvert} disabled={enCours || !actif} onClick={() => setArticleOuvert(true)}>
              {tc("presse_article_negatif")}
            </button>
          </div>
          </BoutonFerme>
          {articleOuvert ? (
            <form
              className="k-stack"
              style={{ gap: 8 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (!lienOk) return;
                agir(() => enregistrerManuelAction({ reference: p.reference, controle: "presse", resultat: "a_signaler", note: lienOk }), tc("ok.enregistre"), () => {
                  setArticleOuvert(false);
                  setLienPresseSaisi("");
                });
              }}
            >
              <label className="k-field">
                <span className="k-lbl">{tc("presse_lien_article")}</span>
                <input className="k-input" type="url" inputMode="url" autoComplete="off" maxLength={2000} placeholder="https://" value={lienPresseSaisi} onChange={(e) => setLienPresseSaisi(e.target.value)} aria-invalid={!!lienPresseSaisi.trim() && !lienOk} />
              </label>
              {lienPresseSaisi.trim() && !lienOk ? <p className="k-note k-orange-texte" role="alert" style={{ margin: 0 }}>{tc("erreurs.lien")}</p> : null}
              <BoutonFerme ferme={!actif || !lienOk} cle={actif ? "contacts.lien_article" : "contacts.reglage_absent"} enCours={enCours}>
              <button type="submit" className="k-btn k-btn-sm kc-btn-rouge" style={{ alignSelf: "flex-start" }} disabled={enCours || !actif || !lienOk}>
                {tc("presse_enregistrer_article")}
              </button>
              </BoutonFerme>
            </form>
          ) : null}
        </div>
      );
    }
    if (l.code === "rbe" && l.raison === "a_deposer") {
      return (
        <form
          className="k-stack"
          style={{ gap: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            const f = fichierRbe.current?.files?.[0];
            if (!f) return;
            const fd = new FormData();
            fd.set("reference", p.reference);
            fd.set("fichier", f);
            agir(() => deposerRbeAction(fd), tc("ok.rbe"));
          }}
        >
          <a className="k-a" href={p.lienLbr} target="_blank" rel="noopener noreferrer"><TexteEntier texte={tc("ouvrir_lbr")} /></a>
          <div className="k-wrap">
            <input ref={fichierRbe} className="k-input" type="file" accept="application/pdf,image/jpeg,image/png" aria-label={tc("rbe_fichier")} />
            <BoutonFerme ferme={!actif} cle="contacts.reglage_absent" enCours={enCours}><button type="submit" className="k-btn k-btn-sm k-btn-orange" disabled={enCours || !actif}>{tc("deposer_rbe")}</button></BoutonFerme>
          </div>
        </form>
      );
    }
    if (l.code === "personnes_liees" && l.references?.length) {
      return (
        <div className="k-wrap">
          {l.references.map((r) => <Link key={r} className="k-btn k-btn-sm k-btn-ghost" href={`/admin/contacts/${r}#controles`}>{r}</Link>)}
        </div>
      );
    }
    return liens;
  };

  const v = p.validation;
  return (
    <section id="controles" className="k-stack" style={{ gap: 20 }}>
      <div className="k-head" style={{ alignItems: "baseline" }}>
        <h2 className="k-h2">{tc("controles_titre")}</h2>
        <Link className="k-btn k-btn-ghost" href={`/admin/contacts/${p.reference}/kyc/controles`}><span><TexteEntier texte={tc("fiche_kyc_controles")} /></span></Link>
        <BoutonFerme ferme={!actif} cle="contacts.reglage_absent" enCours={enCours}>
        <button type="button" className="k-btn k-btn-orange" disabled={enCours || !actif} onClick={() => agir(() => lancerControlesAction({ reference: p.reference }), tc("ok.controles"))}>
          {enCours ? tc("en_cours") : tc("lancer_controles")}
        </button>
        </BoutonFerme>
      </div>
      {!p.sql54 ? <p className="k-band k-band-jaune"><TexteEntier texte={tc("erreurs.sql54")} /></p> : null}
      {v.valide_le ? (
        <p className="k-band k-band-vert"><StatutExplique statut="contacts_validation.valide"><strong><TexteEntier texte={tc("valide_le", { date: jour(v.valide_le), par: v.valide_par && tc.has(`listes.personnes.${v.valide_par}`) ? tc(`listes.personnes.${v.valide_par}`) : "" })} /></strong></StatutExplique></p>
      ) : v.retiree_le ? (
        <p className="k-band kc-band-rouge" role="alert"><StatutExplique statut="contacts_validation.retiree"><strong><TexteEntier texte={tc("validation_retiree", { date: jour(v.retiree_le), motif: v.retiree_motif && tc.has(`retrait.${v.retiree_motif}`) ? tc(`retrait.${v.retiree_motif}`) : "" })} /></strong></StatutExplique></p>
      ) : null}
      {p.controle ? (
        <p className="k-note">{tc("dernier_controle", { date: jour(p.controle.fait_le) })}</p>
      ) : (
        <p className="k-note"><TexteEntier texte={tc("jamais_controle")} /></p>
      )}

      {lignes.length ? (
        <div className="k-wrap" data-legende-statuts>
          {[...new Set(lignes.map((l) => l.etat))].map((etat) => (
            <StatutExplique key={etat} statut={`contacts_controle.${etat}`} compact><span className={CLASSE[etat]}>{tc(`etats.${etat}`)}</span></StatutExplique>
          ))}
        </div>
      ) : null}
      {lignes.length ? (
        <div className="k-stack" style={{ gap: 0 }}>
          {lignes.map((l) => (
            <div key={l.code} className="kc-ligne">
              <div className="kc-ligne-tete">
                <strong>{tc(`lignes.${l.code}`)}</strong>
                <span className={CLASSE[l.etat]}>{l.code === "sanctions_lu" && l.etat === "ok" ? tc("etats.couvert") : tc(`etats.${l.etat}`)}</span>
              </div>
              <p className="k-note" style={{ margin: 0 }}><TexteEntier texte={raison(l)} /></p>
              {(l.etat !== "ok" || l.code === "presse" || l.code === "ppe") && l.code !== "sanctions_lu" ? action(l) : null}
            </div>
          ))}
        </div>
      ) : null}

      {p.societe ? (
        <div id="liens" className="k-stack" style={{ gap: 14, paddingTop: 12, borderTop: "1px solid var(--k-filet)" }}>
          <h3 className="k-h3">{tc("liens_titre")}</h3>
          <div className="k-stack" style={{ gap: 6 }}>
            <p className="k-lbl">{tc("representants")}</p>
            {p.liens.representants.length ? p.liens.representants.map((x) => (
              <Link key={x.reference} href={`/admin/contacts/${x.reference}`} className="k-a"><TexteSaisi texte={x.nom} /> <span className="k-ref">{x.reference}</span></Link>
            )) : <ListeVide cle="contacts.representants" />}
          </div>
          <div className="k-stack" style={{ gap: 6 }}>
            <p className="k-lbl">{tc("beneficiaires")}</p>
            {p.liens.beneficiaires.length ? p.liens.beneficiaires.map((x) => (
              <Link key={x.reference} href={`/admin/contacts/${x.reference}`} className="k-a">
                <TexteSaisi texte={x.nom} /> <span className="k-ref">{x.reference}</span>{x.pourcentage !== null ? ` · ${tc("pourcentage_n", { n: x.pourcentage })}` : ""}
              </Link>
            )) : <ListeVide cle="contacts.beneficiaires" />}
          </div>
          <form
            className="k-stack"
            style={{ gap: 10 }}
            onSubmit={(e) => {
              e.preventDefault();
              const n = pct.trim() === "" ? null : Number(pct.replace(",", "."));
              agir(
                () => lierPersonneAction({ societe: p.reference, lien, reference: modeLien === "existant" ? lienRef.trim().toUpperCase() : null, nouvelle: modeLien === "nouveau" ? nouvelle : null, pourcentage: lien === "beneficiaire" ? n : null }),
                tc("ok.lien"),
                () => { setLienRef(""); setNouvelle({ nom: "", prenom: "", telephone: "", email: "" }); setPct(""); },
              );
            }}
          >
            <div className="k-wrap">
              {(["representant", "beneficiaire"] as const).map((x) => (
                <label key={x} className="k-chip"><input type="radio" name="lien" checked={lien === x} onChange={() => setLien(x)} />{tc(`lien.${x}`)}</label>
              ))}
              {(["nouveau", "existant"] as const).map((x) => (
                <label key={x} className="k-chip"><input type="radio" name="mode-lien" checked={modeLien === x} onChange={() => setModeLien(x)} />{tc(`mode_lien.${x}`)}</label>
              ))}
            </div>
            {modeLien === "existant" ? (
              <label className="k-field">
                <span className="k-lbl"><TexteEntier texte={tc("reference_contact")} /></span>
                <input className="k-input" maxLength={20} placeholder="C-2026-0001" value={lienRef} onChange={(e) => setLienRef(e.target.value)} />
              </label>
            ) : (
              <div className="k-grid-fields">
                {(["nom", "prenom", "telephone", "email"] as const).map((k) => (
                  <label key={k} className="k-field">
                    <span className="k-lbl">{tc(`rapide.${k}`)}</span>
                    <input className="k-input" type={k === "email" ? "email" : k === "telephone" ? "tel" : "text"} maxLength={200} value={nouvelle[k]} onChange={(e) => setNouvelle((o) => ({ ...o, [k]: e.target.value }))} />
                  </label>
                ))}
              </div>
            )}
            {lien === "beneficiaire" ? (
              <label className="k-field" style={{ maxWidth: 220 }}>
                <span className="k-lbl">{tc("pourcentage")}</span>
                <input className="k-input" type="number" min={0} max={100} step="0.01" value={pct} onChange={(e) => setPct(e.target.value)} />
              </label>
            ) : null}
            <BoutonFerme ferme={!actif} cle="contacts.reglage_absent" enCours={enCours}><button type="submit" className="k-btn k-btn-sm" style={{ alignSelf: "flex-start" }} disabled={enCours || !actif}>{tc("ajouter_lien")}</button></BoutonFerme>
          </form>
        </div>
      ) : null}

      <div className="k-stack" style={{ gap: 10, paddingTop: 12, borderTop: "1px solid var(--k-filet)" }}>
        <h3 className="k-h3">{tc("valider_titre")}</h3>
        {!validationPossible(lignes) ? <p id="valider-impossible" className="k-note"><TexteEntier texte={tc("valider_impossible")} /></p> : null}
        <div className="k-wrap">
          <label className="k-field" style={{ flex: "1 1 220px" }}>
            <span className="k-lbl">{tc("valide_par")}</span>
            <select className="k-input" value={par} onChange={(e) => setPar(e.target.value)}>
              <option value="">{tc("choisir")}</option>
              {PERSONNES_MAPA.map((x) => <option key={x} value={x}>{tc(`listes.personnes.${x}`)}</option>)}
            </select>
          </label>
          {/* Controles pas tous bons : la raison est deja ecrite au-dessus (valider-impossible). */}
          <BoutonFerme ferme={!actif || !par} cle={actif ? "contacts.valider_qui" : "contacts.reglage_absent"} enCours={enCours} className="kc-ferme-bas">
          <button type="button" className="k-btn" disabled={enCours || !peutValider} aria-describedby={validationPossible(lignes) ? undefined : "valider-impossible"} onClick={() => agir(() => validerClientAction({ reference: p.reference, par }), tc("ok.valide"))}>
            {tc("client_valide")}
          </button>
          </BoutonFerme>
        </div>
      </div>

      <div id="pack" className="k-stack" style={{ gap: 10, paddingTop: 12, borderTop: "1px solid var(--k-filet)" }}>
        <h3 className="k-h3">{tc("pack_titre")}</h3>
        <p className="k-note"><TexteEntier texte={tc("pack_aide")} /></p>
        <BoutonFerme ferme={!p.cle} cle="contacts.reglage_absent" enCours={enCours}>
        <button
          type="button"
          className="k-btn k-btn-orange"
          style={{ alignSelf: "flex-start" }}
          disabled={enCours || !p.cle}
          onClick={() => {
            if (p.packSansAffaire) {
              setMessage(null);
              setFenetreBien(true);
              return;
            }
            demarrer(async () => {
              setMessage(null);
              const r = await creerPackAction({ reference: p.reference }).catch(() => ({ ok: false as const, erreur: "inconnue", texte: undefined }));
              if (!r.ok) {
                setMessage({ ok: false, texte: err(r.erreur, r.texte), pack: true });
                return;
              }
              setPack({ documents: r.documents, langueMail: r.langueMail, langueDocuments: r.langueDocuments });
              router.refresh();
            });
          }}
        >
          {tc("creer_pack")}
        </button>
        </BoutonFerme>
        {p.packSansAffaire ? (
          <Fenetre ouverte={fenetreBien} titre={ta("bien.manquants_titre")} modifie={bienModifie} onFermer={() => { setFenetreBien(false); setBienModifie(false); }}>
            <p className="k-sub" style={{ margin: 0 }}><TexteEntier texte={ta("bien.manquants_intro")} /></p>
            <BienForm
              affaireId={`pack-${p.reference}`}
              type={p.packSansAffaire.vente ? "vente" : "location_inferieure"}
              initial={BIEN_VIDE}
              listes={p.packSansAffaire.listes}
              seulement={["adresse", "date_compromis", "date_acte", "prix"]}
              onModifie={setBienModifie}
              onEnregistre={() => {
                setFenetreBien(false);
                setBienModifie(false);
                router.refresh();
              }}
              surValider={async (v) => {
                setMessage(null);
                const sauf = (c: string) => v.inconnus.includes(c as never);
                const bien = {
                  adresse: sauf("adresse") ? null : { rue: v.rue, code_postal: v.code_postal, ville: v.ville, pays: v.pays },
                  compromisEtat: sauf("date_compromis") ? null : v.compromisEtat || null,
                  dateCompromis: sauf("date_compromis") ? null : v.dateCompromis || null,
                  actePrecision: sauf("date_acte") ? null : v.actePrecision || null,
                  dateActe: sauf("date_acte") ? null : v.dateActe || null,
                  prix: sauf("prix") ? null : v.prix || null,
                };
                const r = await creerPackAction({ reference: p.reference, bien }).catch(() => ({ ok: false as const, erreur: "inconnue", texte: undefined }));
                if (!r.ok) return err(r.erreur, r.texte);
                setPack({ documents: r.documents, langueMail: r.langueMail, langueDocuments: r.langueDocuments });
                return null;
              }}
            />
          </Fenetre>
        ) : null}
        {pack ? (
          <div className="k-band k-band-vert" role="status">
            <strong><TexteEntier texte={tc("pack_envoye", { n: pack.documents.length })} /></strong>
            <span><TexteEntier texte={tc("pack_langues", { mail: tc(`langues.${pack.langueMail}`), documents: tc(`langues.${pack.langueDocuments}`) })} /></span>
          </div>
        ) : null}
      </div>

      {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}{message.ok ? null : <ErreurExpliquee cle={message.pack ? "contacts.pack" : "commun.enregistrement"} suite />}</p> : null}
    </section>
  );
}
