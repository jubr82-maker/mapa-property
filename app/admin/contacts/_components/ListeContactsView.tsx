"use client";

// Liste des contacts enrichie (16 dec. 2026, maquette
// docs/emails/maquette-liste-contacts.html). Vue cliente : la page serveur
// a deja lu, dechiffre, filtre et trie ; ici seulement l'affichage, le
// choix d'une ligne et l'apercu lateral (charge a la demande, journalise
// comme une ouverture). Sous 1300 px, chaque contact devient une carte ;
// sous 1700 px l'apercu passe au-dessus de la liste, et monte depuis le bas
// sur telephone.
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { dateCourte, heureDe, montant } from "@/lib/crm/contacts-outils";
import { ACCORDS_LISTE, ETAPES_LISTE, LANGUES_LISTE, PROJETS_LISTE, VUES_LISTE, filtresSansVue, versQuery, type ColonneTri, type EtapeListe, type FiltresListe, type KycListe, type ProjetListe, type VueListe } from "@/lib/crm/liste-filtres";
import type { EtatAccord } from "@/lib/email/regles-envoi";
import { formatDecimal } from "@/lib/format/numbers";
import { AdminTable } from "@/components/admin/AdminTable";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { DateField } from "@/components/ui/DateField";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AIDE } from "@/lib/admin/aide/libelles";
import { anonymiserAction, apercuContactAction, enregistrerVueAction, supprimerVueAction, type Apercu } from "../actions";
import { ExportContacts } from "./ExportContacts";
import { budget, lib, nomAffiche, quand } from "./format";

export type LigneVue = {
  reference: string;
  nom: string | null;
  prenom: string | null;
  type_contact: string;
  langue: string;
  roles: string[];
  projet: ProjetListe | null;
  projet_deduit: boolean;
  recherche: { types: string[]; communes: string[]; chambres_min: number | null; budget_min: number | null; budget_max: number | null };
  vend: { types: string[]; commune: string | null; prix: number | null };
  demande: { le: string | null; origine: string | null; bien: string | null } | null;
  etape: EtapeListe;
  accord: EtatAccord;
  kyc: KycListe;
  compatibles: number;
  prochaine_action: string | null;
  prochaine_action_le: string | null;
  retard: boolean;
  a_anonymiser: boolean;
  anonymise: boolean;
  telephone: string | null;
  email: string | null;
};

export type ListeContactsProps = {
  lignes: LigneVue[];
  total: number;
  n: number;
  filtres: FiltresListe;
  query: string;
  compteurs: Record<VueListe, number>;
  vues: { id: string; nom: string; query: string; n: number }[];
  communes: string[];
  origines: string[];
  maintenantIso: string;
  etat: { sql50: boolean; sql59: boolean; sql60: boolean; cle: boolean; erreur: boolean };
  doublons: number;
  /** Modeles d'e-mails (liste fermee) pour « Ecrire un e-mail ». */
  modeles: { id: string; nom: string; groupe: string }[];
  /** Ouverte depuis le nouvel admin (liste=complete) : ses liens y restent. */
  complete?: boolean;
};

const COLONNES: ColonneTri[] = ["contact", "projet", "recherche", "demande", "etape", "accord", "kyc", "compatibles", "action"];

export function ListeContactsView({ lignes, total, n, filtres, query, compteurs, vues, communes, origines, maintenantIso, etat, doublons, modeles, complete = false }: ListeContactsProps) {
  const t = useTranslations("admin_liste");
  const tc = useTranslations("admin_contacts");
  const tl = useTranslations("admin_listes");
  const router = useRouter();
  const [choisi, setChoisi] = useState<string | null>(null);
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [erreurApercu, setErreurApercu] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const [nomVue, setNomVue] = useState("");
  const [messageVue, setMessageVue] = useState<string | null>(null);
  // Une vue ne se supprime jamais au premier appui (IA32).
  const [vueASupprimer, setVueASupprimer] = useState<string | null>(null);
  const vueRetiree = vues.find((v) => v.id === vueASupprimer) ?? null;

  const lien = (change: Partial<FiltresListe>, extra: Record<string, string> = {}) => {
    const q = versQuery(filtres, change);
    const p = new URLSearchParams(q);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    if (complete) p.set("liste", "complete");
    const s = p.toString();
    return s ? `/admin/contacts?${s}` : "/admin/contacts";
  };
  const lienTri = (c: ColonneTri) => lien({ tri: c, sens: filtres.tri === c && filtres.sens === "asc" ? "desc" : "asc" });

  const ouvrir = (ref: string) => {
    setChoisi(ref);
    setApercu(null);
    setErreurApercu(null);
    demarrer(async () => {
      const r = await apercuContactAction(ref).catch(() => ({ ok: false as const, erreur: "inconnue" }));
      if (r.ok) setApercu(r.apercu);
      else setErreurApercu(t.has(`erreur.${r.erreur}`) ? t(`erreur.${r.erreur}`) : t("erreur.inconnue"));
    });
  };
  useEffect(() => {
    if (!choisi) return;
    const echap = (e: KeyboardEvent) => e.key === "Escape" && setChoisi(null);
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [choisi]);

  const ligneChoisie = lignes.find((l) => l.reference === choisi) ?? null;
  const rechercheDe = (l: LigneVue) => {
    if (l.projet === "vente") {
      return {
        haut: [...l.vend.types.map((x) => lib(tl, "types_bien_recherche", x)), l.vend.commune ?? ""].filter(Boolean).join(" · ") || t("recherche_vide"),
        bas: l.vend.prix ? t("prix_vente", { prix: montant(l.vend.prix) }) : t("estimation_a_faire"),
      };
    }
    const r = l.recherche;
    return {
      haut: [...r.types.map((x) => lib(tl, "types_bien_recherche", x)), ...r.communes.slice(0, 3), r.chambres_min ? t("chambres_court", { n: r.chambres_min }) : ""].filter(Boolean).join(" · ") || t("recherche_vide"),
      bas: budget(tc, r.budget_min, r.budget_max),
    };
  };
  const dateHeure = (iso: string | null) => {
    if (!iso) return "";
    const h = heureDe(iso);
    return h ? `${dateCourte(iso)} ${h.h}:${h.mi}` : dateCourte(iso);
  };
  const pastilleProjet = (p: ProjetListe | null, deduit: boolean) =>
    p ? <span className={`kl-pill kl-${p}`} title={deduit ? t("projet_deduit") : undefined}>{t(`projet.${p}`)}{deduit ? " *" : ""}</span> : <span className="kl-sub">{t("projet_aucun")}</span>;
  const pastilleAccord = (a: EtatAccord) => <span className={`kl-pill kl-accord-${a}`}>{t(`accord.${a}`)}</span>;
  // Liste vide : un filtre actif et « aucun contact » n'appellent pas la meme explication.
  const filtre = filtres.vue !== "tous" || [filtres.q, filtres.projet, filtres.etape, filtres.accord, filtres.langue, filtres.commune, filtres.origine, filtres.compatibles, filtres.du, filtres.au, filtres.bien].some(Boolean);
  const ecrire = `/admin/emails/envoi/nouveau${query ? `?${query}` : ""}`;

  return (
    <div className="k-page kl-page">
      <header className="k-head">
        <div>
          <p className="k-lbl" style={{ marginBottom: 10 }}>{tc("fil_gestion")}</p>
          <h1 className="k-h1 k-h1-xl">{tc("titre")}</h1>
        </div>
        <div className="k-wrap-lg" style={{ alignItems: "flex-start" }}>
          <Link href="/admin/contacts/importer" className="k-btn k-btn-ghost" style={{ fontWeight: 500 }}>{tc("importer_contacts")}</Link>
          <ExportContacts />
          <Link href="/admin/contacts/nouveau" className="k-btn" style={{ fontWeight: 500 }}>{tc("nouveau_contact")}</Link>
        </div>
      </header>

      {!etat.sql50 ? <p className="k-band k-band-jaune">{tc("etat_sql50")}</p> : null}
      {etat.sql50 && !etat.sql60 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("etat_sql60")} /></p> : null}
      {!etat.cle ? <p className="k-band k-band-orange">{tc("etat_cle")}</p> : null}
      {etat.erreur ? <p className="k-band k-band-orange">{tc("etat_lecture")}<ErreurExpliquee cle="commun.lecture" suite /></p> : null}
      {doublons > 0 ? <p className="k-note"><Link href="/admin/contacts/doublons" className="k-a">{t("doublons", { n: doublons })}</Link></p> : null}

      <nav className="kl-vues" aria-label={t("vues")}>
        {VUES_LISTE.map((v) => (
          <Link key={v} href={lien({ vue: v })} className="kl-vue" aria-current={filtres.vue === v ? "page" : undefined}>
            {t(`vue.${v}`)}<b>{compteurs[v] ?? 0}</b>
          </Link>
        ))}
        {vues.map((v) => (
          <span key={v.id} className="kl-vue-perso">
            <Link href={`/admin/contacts?${v.query}${complete ? "&liste=complete" : ""}`} className="kl-vue" aria-current={query === v.query ? "page" : undefined}>{v.nom}<b>{v.n}</b></Link>
            <button type="button" className="kl-vue-x" aria-label={t("vue_supprimer", { nom: v.nom })} onClick={() => { setMessageVue(null); setVueASupprimer(v.id); }}>×</button>
          </span>
        ))}
      </nav>
      {vueRetiree ? (
        <div className="k-band k-band-gris" role="group" aria-label={t("vue_supprimer", { nom: vueRetiree.nom })}>
          <p style={{ margin: 0 }}>{t("vue_supprimer_confirmer", { nom: vueRetiree.nom })}</p>
          <div className="kl-ac">
            <BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-alerte" disabled={enCours} onClick={() => demarrer(async () => {
              const r = await supprimerVueAction(vueRetiree.id).catch(() => ({ ok: false as const, erreur: "inconnue" }));
              setVueASupprimer(null);
              if (!r.ok) return setMessageVue(t.has(`erreur.${r.erreur}`) ? t(`erreur.${r.erreur}`) : t("erreur.inconnue"));
              router.refresh();
            })}>{t("vue_supprimer", { nom: vueRetiree.nom })}</button></BoutonFerme>
            <button type="button" className="k-btn k-btn-ghost" onClick={() => setVueASupprimer(null)}>{t("annuler")}</button>
          </div>
        </div>
      ) : null}

      {/* key : « Effacer » change l'adresse sans recharger la page, tous les choix suivent. */}
      <form key={versQuery(filtresSansVue(filtres))} method="get" action="/admin/contacts" className="kl-filtres" role="search">
        <label className="kl-q">
          <span className="kc-sr">{t("rechercher")}</span>
          <input type="search" name="q" defaultValue={filtres.q} placeholder={t("recherche_placeholder")} maxLength={120} />
        </label>
        <select name="projet" defaultValue={filtres.projet ?? ""} aria-label={t("filtre.projet")}>
          <option value="">{t("filtre.projet_tous")}</option>
          {PROJETS_LISTE.map((p) => <option key={p} value={p}>{t(`projet.${p}`)}</option>)}
        </select>
        <select name="etape" defaultValue={filtres.etape ?? ""} aria-label={t("filtre.etape")}>
          <option value="">{t("filtre.etape_toutes")}</option>
          {ETAPES_LISTE.map((e) => <option key={e} value={e}>{t(`etape.${e}`)}</option>)}
        </select>
        <select name="accord" defaultValue={filtres.accord ?? ""} aria-label={t("filtre.accord")}>
          <option value="">{t("filtre.accord_tous")}</option>
          {ACCORDS_LISTE.map((a) => <option key={a} value={a}>{t(`accord.${a}`)}</option>)}
        </select>
        <select name="langue" defaultValue={filtres.langue ?? ""} aria-label={t("filtre.langue")}>
          <option value="">{t("filtre.langue_toutes")}</option>
          {LANGUES_LISTE.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
        </select>
        <select name="commune" defaultValue={filtres.commune ?? ""} aria-label={t("filtre.commune")}>
          <option value="">{t("filtre.commune_toutes")}</option>
          {communes.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select name="origine" defaultValue={filtres.origine ?? ""} aria-label={t("filtre.origine")}>
          <option value="">{t("filtre.origine_toutes")}</option>
          {origines.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        <select name="compatibles" defaultValue={filtres.compatibles ?? ""} aria-label={t("filtre.compatibles")}>
          <option value="">{t("filtre.compatibles_tous")}</option>
          <option value="oui">{t("filtre.compatibles_oui")}</option>
          <option value="non">{t("filtre.compatibles_non")}</option>
        </select>
        <div className="kl-date">
          <span aria-hidden="true">{t("filtre.du")}</span>
          <DateField key={`du-${filtres.du ?? ""}`} name="du" defaultValue={filtres.du} ariaLabel={t("filtre.du")} />
        </div>
        <div className="kl-date">
          <span aria-hidden="true">{t("filtre.au")}</span>
          <DateField key={`au-${filtres.au ?? ""}`} name="au" defaultValue={filtres.au} ariaLabel={t("filtre.au")} />
        </div>
        {filtres.vue !== "tous" ? <input type="hidden" name="vue" value={filtres.vue} /> : null}
        {filtres.bien ? <input type="hidden" name="bien" value={filtres.bien} /> : null}
        {complete ? <input type="hidden" name="liste" value="complete" /> : null}
        <input type="hidden" name="tri" value={filtres.tri} />
        <input type="hidden" name="sens" value={filtres.sens} />
        <button type="submit" className="k-btn">{t("filtrer")}</button>
        <Link href={complete ? `/admin/contacts?${filtres.vue === "tous" ? "" : `vue=${filtres.vue}&`}liste=complete` : filtres.vue === "tous" ? "/admin/contacts" : `/admin/contacts?vue=${filtres.vue}`} className="k-btn k-btn-ghost">{t("effacer")}</Link>
      </form>

      {filtres.bien ? (
        <p className="k-band k-band-gris">{t("filtre_bien")} <Link href={`/admin/properties/${filtres.bien}`} className="k-a">{t("voir_bien")}</Link></p>
      ) : null}

      <div className="kl-outils">
        <p className="k-sub" style={{ margin: 0 }}>{t("resultat", { n: total })}</p>
        {etat.sql60 && total > 0 ? <Link href={ecrire} className="k-btn k-btn-ghost"><span><TexteEntier texte={t("ecrire_liste", { n: total })} /></span></Link> : null}
        {etat.sql60 ? (
          <form className="kl-vue-form" onSubmit={(e) => { e.preventDefault(); demarrer(async () => {
            setMessageVue(null);
            const r = await enregistrerVueAction(nomVue, query).catch(() => ({ ok: false as const, erreur: "inconnue" }));
            if (!r.ok) return setMessageVue(t.has(`erreur.${r.erreur}`) ? t(`erreur.${r.erreur}`) : t("erreur.inconnue"));
            setNomVue("");
            router.refresh();
          }); }}>
            <label>
              <span className="kc-sr">{t("vue_nom")}</span>
              <input type="text" value={nomVue} maxLength={60} placeholder={t("vue_nom")} onChange={(e) => setNomVue(e.target.value)} />
            </label>
            <BoutonFerme ferme={!nomVue.trim()} cle="contacts.vue_sans_nom" enCours={enCours}><button type="submit" className="k-btn k-btn-ghost" disabled={!nomVue.trim() || enCours}>{t("vue_enregistrer")}</button></BoutonFerme>
          </form>
        ) : null}
        {messageVue ? <p className="k-error" role="status">{messageVue}<ErreurExpliquee cle="commun.enregistrement" suite /></p> : null}
      </div>

      {/* Les lignes sont cliquables : les statuts presents sont expliques ici, une fois chacun. */}
      {lignes.length ? (
        <details className="kl-legende" data-legende-statuts>
          <summary>{AIDE.statut}</summary>
          <div className="kl-legende-ligne">
            <strong>{t("col.etape")}</strong>
            {[...new Set(lignes.map((l) => l.etape))].map((e) => <StatutExplique key={e} statut={`contacts_etape.${e}`} compact>{t(`etape.${e}`)}</StatutExplique>)}
          </div>
          <div className="kl-legende-ligne">
            <strong><TexteEntier texte={t("col.accord")} /></strong>
            {[...new Set(lignes.map((l) => l.accord))].map((a) => <StatutExplique key={a} statut={`contacts_accord.${a}`} compact>{pastilleAccord(a)}</StatutExplique>)}
          </div>
          <div className="kl-legende-ligne">
            <strong>{t("col.kyc")}</strong>
            {[...new Set(lignes.map((l) => l.kyc))].map((k) => <StatutExplique key={k} statut={`contacts_kyc.${k}`} compact>{t(`kyc.${k}`)}</StatutExplique>)}
          </div>
        </details>
      ) : null}

      <div className="kl-grille">
        <div className="kl-liste">
          {/* Modele commun des tableaux ; cartes sous 1300 px dans contacts.css, fiches communes sur telephone. */}
          <AdminTable cadre="kl-table">
            <thead>
              <tr>
                {COLONNES.map((c) => (
                  <th key={c} aria-sort={filtres.tri === c ? (filtres.sens === "asc" ? "ascending" : "descending") : undefined}>
                    <Link href={lienTri(c)} scroll={false} className="kl-tri">
                      {t(`col.${c}`)}
                      {filtres.tri === c ? <span aria-hidden="true">{filtres.sens === "asc" ? " ↑" : " ↓"}</span> : null}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lignes.length === 0 ? (
                <tr><td colSpan={COLONNES.length} className="kl-vide">{etat.erreur || !etat.sql50 || !etat.cle ? <ErreurExpliquee cle="commun.lecture" /> : <ListeVide cle={filtre ? "contacts.filtre" : "contacts.liste"} />}</td></tr>
              ) : null}
              {lignes.map((l) => {
                const r = rechercheDe(l);
                return (
                  <tr key={l.reference} className="kl-r" aria-selected={l.reference === choisi} onClick={() => ouvrir(l.reference)}>
                    <td className="kl-c1">
                      <button type="button" className="kl-nom" onClick={(e) => { e.stopPropagation(); ouvrir(l.reference); }}>
                        <TexteEntier texte={nomAffiche(tc, l)} />
                      </button>
                      <span className="kl-lang">{l.langue.toUpperCase()}</span>
                      <div className="kl-sub">{l.reference}{l.roles.length ? ` · ${l.roles.map((x) => lib(tl, "roles_contact", x)).join(", ")}` : ""}</div>
                    </td>
                    <td className="kl-c2">{pastilleProjet(l.projet, l.projet_deduit)}</td>
                    <td className="kl-c3">{r.haut}{r.bas ? <div className="kl-sub">{r.bas}</div> : null}</td>
                    <td className="kl-c4">
                      {l.demande ? (
                        <>
                          {dateHeure(l.demande.le)}
                          <div className="kl-sub">{[l.demande.origine, l.demande.bien].filter(Boolean).join(" · ")}</div>
                        </>
                      ) : <span className="kl-sub">{t("demande_aucune")}</span>}
                    </td>
                    <td className="kl-c5"><span className="kl-pill kl-gris">{t(`etape.${l.etape}`)}</span> <span className="kl-mob">{pastilleAccord(l.accord)}</span></td>
                    <td className="kl-c6">{pastilleAccord(l.accord)}</td>
                    <td className="kl-c7">{t(`kyc.${l.kyc}`)}</td>
                    <td className="kl-c9">{l.compatibles ? <span className="kl-pill kl-bc">{t("biens_n", { n: l.compatibles })}</span> : <span className="kl-sub">{t("biens_aucun")}</span>}</td>
                    <td className={`kl-c8 ${l.retard ? "kl-retard" : "kl-nx"}`}>
                      {l.a_anonymiser ? t("a_anonymiser") : l.prochaine_action ? (l.prochaine_action_le ? `${l.prochaine_action}, ${quand(tc, l.prochaine_action_le, maintenantIso)}` : l.prochaine_action) : <span className="kl-sub">{t("action_aucune")}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </AdminTable>
          {total > n ? (
            <p className="kl-plus"><Link href={lien({}, { n: String(n + 100) })} scroll={false} className="k-btn k-btn-ghost">{t("afficher_plus", { n: Math.min(100, total - n), reste: total - n })}</Link></p>
          ) : null}
        </div>

        <aside className="kl-apercu" hidden={!choisi} aria-live="polite" aria-label={t("apercu")}>
          {choisi ? (
            // Une fiche, un apercu : confirmation, modele et message ne passent jamais a un autre contact (IA30).
            <ApercuContact
              key={choisi}
              ligne={ligneChoisie}
              apercu={apercu?.reference === choisi ? apercu : null}
              erreur={erreurApercu}
              chargement={enCours && !apercu}
              fermer={() => setChoisi(null)}
              dateHeure={dateHeure}
              pastilleProjet={pastilleProjet}
              pastilleAccord={pastilleAccord}
              rechercheDe={rechercheDe}
              apresAnonymisation={() => { setChoisi(null); router.refresh(); }}
              modeles={modeles}
            />
          ) : null}
        </aside>
      </div>
      <p className="k-note">{t("note_compatibles")}</p>
    </div>
  );
}

function ApercuContact({ ligne, apercu, erreur, chargement, fermer, dateHeure, pastilleProjet, pastilleAccord, rechercheDe, apresAnonymisation, modeles }: {
  ligne: LigneVue | null;
  apercu: Apercu | null;
  erreur: string | null;
  chargement: boolean;
  fermer: () => void;
  dateHeure: (iso: string | null) => string;
  pastilleProjet: (p: ProjetListe | null, deduit: boolean) => React.ReactNode;
  pastilleAccord: (a: EtatAccord) => React.ReactNode;
  rechercheDe: (l: LigneVue) => { haut: string; bas: string };
  apresAnonymisation: () => void;
  modeles: { id: string; nom: string; groupe: string }[];
}) {
  const t = useTranslations("admin_liste");
  const tc = useTranslations("admin_contacts");
  const tl = useTranslations("admin_listes");
  const [modele, setModele] = useState("");
  const tp = useTranslations("admin_protection");
  const te = useTranslations("admin_effacement");
  // Reference affichee quand la confirmation est demandee : c'est elle que le serveur verifie.
  const [confirmer, setConfirmer] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  if (!ligne) return null;
  const refus = (code: string) =>
    code === "confirmation" ? tp("confirmation_changed") : code === "lecture_incomplete" ? tp("read_incomplete") : ["sql78b", "ecriture", "cle", "demande_recente", "stockage", "conformite"].includes(code) ? te(`erreurs.${code}`) : t.has(`erreur.${code}`) ? t(`erreur.${code}`) : t("erreur.inconnue");
  const r = rechercheDe(ligne);
  const tel = (apercu?.telephone ?? ligne.telephone ?? "").replace(/[^\d+]/g, "");
  const groupes = [...new Set(modeles.map((m) => m.groupe))];
  return (
    <div className="kl-apercu-corps">
      <div className="kl-apercu-tete">
        <div style={{ minWidth: 0 }}>
          <h2><TexteEntier texte={nomAffiche(tc, ligne)} /></h2>
          <div className="kl-sub">{ligne.reference}{ligne.roles.length ? ` · ${ligne.roles.map((x) => lib(tl, "roles_contact", x)).join(", ")}` : ""} · {t("langue", { langue: ligne.langue.toUpperCase() })}</div>
        </div>
        <button type="button" className="k-btn k-btn-ghost kl-fermer" onClick={fermer}>{t("fermer")}</button>
      </div>
      <div className="kl-ligne-pills">
        {pastilleProjet(ligne.projet, ligne.projet_deduit)}
        <StatutExplique statut={`contacts_etape.${ligne.etape}`} compact><span className="kl-pill kl-gris">{t(`etape.${ligne.etape}`)}</span></StatutExplique>
        <StatutExplique statut={`contacts_accord.${ligne.accord}`} compact>{pastilleAccord(ligne.accord)}</StatutExplique>
        <StatutExplique statut={`contacts_kyc.${ligne.kyc}`} compact><span className="kl-pill kl-gris">{t("kyc_pastille", { etat: t(`kyc.${ligne.kyc}`) })}</span></StatutExplique>
      </div>
      {chargement ? <p className="k-note">{t("chargement")}</p> : null}
      {erreur ? <p className="k-error" role="status">{erreur}<ErreurExpliquee cle="contacts.fiche" suite /></p> : null}
      <dl>
        <dt>{t("telephone")}</dt><dd>{apercu?.telephone ?? ligne.telephone ?? t("non_renseigne")}</dd>
        <dt><TexteEntier texte={t("email")} /></dt><dd>{apercu?.email ?? ligne.email ?? t("non_renseigne")}</dd>
        <dt>{t("recherche")}</dt><dd>{[r.haut, r.bas].filter(Boolean).join(", ")}</dd>
        <dt>{t("bien")}</dt><dd>{apercu?.derniere?.bien ? (apercu.derniere.lien ? <Link href={apercu.derniere.lien} className="k-a">{apercu.derniere.bien}</Link> : apercu.derniere.bien) : (ligne.demande?.bien ?? t("non_renseigne"))}</dd>
        <dt>{t("recue_le")}</dt><dd>{ligne.demande ? [dateHeure(ligne.demande.le), ligne.demande.origine].filter(Boolean).join(" · ") : t("demande_aucune")}</dd>
      </dl>
      {apercu?.derniere?.message ? <div className="kl-msg"><TexteEntier texte={`« ${apercu.derniere.message} »`} /></div> : null}
      <h3>{t("biens_compatibles")}</h3>
      {apercu ? (
        apercu.biens.length ? (
          <ul className="kl-bl">
            {apercu.biens.map((b, i) => (
              <li key={`${b.reference}-${i}`}>
                <span>{[b.titre ?? b.reference, b.commune, b.distance_km !== null ? t("km", { km: formatDecimal(b.distance_km, "fr", { maxDecimals: 1 }) }) : ""].filter(Boolean).join(", ")}</span>
                <b>{t("score", { n: b.score })}</b>
              </li>
            ))}
          </ul>
        ) : <p className="kl-sub">{t("biens_aucun_long")}</p>
      ) : null}
      {apercu?.demandes.length ? (
        <>
          <h3>{t("historique_demandes")}</h3>
          <ul className="kl-hist">
            {apercu.demandes.map((d, i) => <li key={i}>{[dateCourte(d.le), d.origine, d.bien].filter(Boolean).join(" · ")}</li>)}
          </ul>
        </>
      ) : null}
      <div className="kl-ac">
        <Link href={`/admin/contacts/${ligne.reference}`} className="k-btn">{t("ouvrir_fiche")}</Link>
        {tel ? <a href={`tel:${tel}`} className="k-btn k-btn-ghost">{t("appeler")}</a> : null}
      </div>
      {ligne.email && ligne.accord !== "non" && !ligne.anonymise ? (
        <div className="kl-ecrire">
          <label>
            <span className="k-lbl"><TexteEntier texte={t("ecrire_email")} /></span>
            <select value={modele} onChange={(e) => setModele(e.target.value)}>
              <option value="">{t("choisir_modele")}</option>
              {groupes.map((g) => (
                <optgroup key={g} label={g}>
                  {modeles.filter((m) => m.groupe === g).map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          {modele ? <Link href={`/admin/emails/envoi/nouveau?modele=${modele}&q=${encodeURIComponent(ligne.reference)}`} className="k-btn k-btn-ghost"><span><TexteEntier texte={t("ecrire_email")} /></span></Link> : null}
        </div>
      ) : null}
      {ligne.a_anonymiser ? (
        <div className="k-box" style={{ marginTop: 14 }}>
          <p style={{ marginTop: 0 }}><TexteEntier texte={t("anonymiser_aide")} /></p>
          {/* A34 : le site n'efface rien dans Apimo, c'est a faire a la main. */}
          <p className="k-note"><strong><TexteEntier texte={te("ailleurs_titre")} /></strong> <TexteEntier texte={te("ailleurs.apimo")} /></p>
          {confirmer !== ligne.reference ? (
            <button type="button" className="k-btn k-btn-ghost" onClick={() => setConfirmer(ligne.reference)}>{t("anonymiser")}</button>
          ) : (
            <div className="kl-ac">
              <BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-alerte" disabled={enCours} onClick={() => demarrer(async () => {
                const x = await anonymiserAction(ligne.reference, confirmer).catch(() => ({ ok: false as const, erreur: "inconnue" }));
                if (!x.ok) return setMessage(refus(x.erreur));
                apresAnonymisation();
              })}>{t("anonymiser_confirmer")}</button></BoutonFerme>
              <button type="button" className="k-btn k-btn-ghost" onClick={() => setConfirmer(null)}>{t("annuler")}</button>
            </div>
          )}
          {message ? <p className="k-error" role="status">{message}<ErreurExpliquee cle="commun.enregistrement" suite /></p> : null}
        </div>
      ) : null}
    </div>
  );
}
