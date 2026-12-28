"use client";

// Avis de valeur ligne par ligne (A5, 27 dec. 2026) : tout se change ici, le
// resultat se recalcule tout de suite dans le navigateur, avec le meme calcul
// que le serveur et le PDF (lib/estimation/avis-calcul.ts).
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { BrouillonOutlook } from "@/components/admin/BrouillonOutlook";
import { CompteARebours } from "@/components/admin/CompteARebours";
import { calculerAvis, coherenceAchat, montantDe, type Avis } from "@/lib/estimation/avis-calcul";
import { formatDecimal, formatPrice } from "@/lib/format/numbers";
import { TexteEntier } from "@/components/ui/NomPropre";
import type { Quand, VueEnvoi } from "@/lib/estimation/envoi-unique";
import { EnvoiNonConfirme, JournalEnvois } from "./EnvoiNonConfirme";
import { abandonnerBrouillonAction, brouillonAvisAction, emailAvisAction, enregistrerAvisAction, envoyerAvisAction, marquerEnvoyeAction, type ReponseAvis } from "../avis-actions";

const LANGUES = ["fr", "en", "de", "lb"] as const;

export interface AvisDeValeurProps {
  id: string;
  avis: Avis;
  /** Textes prepares par le serveur : fiche du bien, criteres, montants. */
  fiche: [string, string][];
  libellesLignes: string[];
  libellesMontants: string[];
  source: string;
  lieu: string;
  notes: string[];
  langue: string;
  statut: "a_faire" | "brouillon_outlook" | "envoye";
  echeance: string;
  maintenant: string;
  achat: { prixAchat?: number; anneeAchat?: number };
  divers: Record<string, number>;
  disponible: boolean;
  /** Etat de l'envoi unique ; null : SQL 74 pas encore lance, rien ne peut partir. */
  envoi: VueEnvoi;
  copieActive: boolean;
  /** Choix deja faits sur un envoi non confirme, dates. */
  journal: string[];
  /** Demande sans raison (« A qualifier ») : rien ne peut partir. */
  aQualifier: boolean;
  /** Tarifs illisibles et e-mail qui contient un prix : l'envoi attend. */
  attendTarifs: boolean;
  outlook: boolean;
  aEmail: boolean;
}

const sansDate: Quand = { date: "?", heure: "?" };
const eur = (n: number) => formatPrice(n, "fr");
const versNombre = (v: string): number => {
  const x = Number(v.replace(/[\s\u00a0\u202f]/g, "").replace(",", "."));
  return v.trim() === "" || !Number.isFinite(x) ? 0 : x;
};

export function AvisDeValeur(p: AvisDeValeurProps) {
  const t = useTranslations("admin_avis");
  const router = useRouter();
  const [prix, setPrix] = useState(String(p.avis.prix));
  const [ajustement, setAjustement] = useState(String(p.avis.ajustement));
  const [surface, setSurface] = useState(String(p.avis.surface));
  const [fourchette, setFourchette] = useState(String(p.avis.fourchettePct));
  const [pcts, setPcts] = useState(() => p.avis.lignes.map((l) => String(l.pct)));
  // null : le montant suit le prix au m2.
  const [montants, setMontants] = useState<(string | null)[]>(() => p.avis.montants.map((m) => (m.m2 !== undefined && !m.manuel ? null : String(m.montant))));
  const [langue, setLangue] = useState(p.langue);
  const [enCours, demarrer] = useTransition();
  const [confirmer, setConfirmer] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);

  const courant = useMemo<Avis>(
    () => ({
      ...p.avis,
      prix: versNombre(prix),
      ajustement: versNombre(ajustement),
      surface: versNombre(surface),
      fourchettePct: versNombre(fourchette),
      lignes: p.avis.lignes.map((l, i) => ({ ...l, pct: versNombre(pcts[i]) })),
      montants: p.avis.montants.map((m, i) => (montants[i] === null ? { ...m, manuel: false } : { ...m, montant: versNombre(montants[i]!), ...(m.m2 !== undefined ? { manuel: true } : {}) })),
    }),
    [p.avis, prix, ajustement, surface, fourchette, pcts, montants],
  );
  const r = calculerAvis(courant);
  const coherence = coherenceAchat(p.achat, r.valeur, { divers: p.divers });
  const changements = () => ({
    prix: courant.prix,
    ajustement: courant.ajustement,
    surface: courant.surface,
    fourchettePct: courant.fourchettePct,
    pcts: courant.lignes.map((l) => l.pct),
    montants: courant.montants.map((m) => ({ montant: m.montant, manuel: m.manuel === true })),
    langue,
  });

  const agir = (action: (id: string, c: unknown) => Promise<ReponseAvis>, succes: string) =>
    demarrer(async () => {
      setMessage(null);
      // Reponse perdue en route : l'e-mail est peut-etre parti. La page rechargee dit l'etat exact.
      const x: ReponseAvis = await action(p.id, changements()).catch(() => ({ ok: false, erreur: "reponse" }));
      setConfirmer(false);
      setMessage(x.ok ? { ok: true, texte: t(succes) } : { ok: false, texte: t.has(`erreur_${x.erreur}`) ? t(`erreur_${x.erreur}`, { ...(x.quand ?? sansDate), texte: x.texte ?? "" }) : t("erreur_enregistrement") });
      router.refresh();
    });

  const saisie = (id: string, valeur: string, changer: (v: string) => void, unite: string, pas: string, libelle: string) => (
    <>
      <input id={id} className="kn-saisie kn-saisie-court" type="number" inputMode="decimal" step={pas} value={valeur} aria-label={`${libelle}, ${unite}`} onChange={(e) => changer(e.target.value)} />
      <span aria-hidden="true">{unite}</span>
    </>
  );
  const envoye = p.statut === "envoye" || p.envoi?.etat === "envoye";
  const aTrancher = p.envoi?.etat === "en_cours" || p.envoi?.etat === "non_confirme";
  const occupe = aTrancher || p.envoi?.etat === "brouillon";
  // Une seule raison a la fois, la plus utile, toujours ecrite sous les boutons.
  const raison = envoye ? "erreur_deja_envoye"
    : !p.disponible ? "erreur_sql70"
    : !p.envoi ? "erreur_sql74"
    : p.aQualifier ? "erreur_raison"
    : p.envoi.etat === "brouillon" ? "erreur_brouillon_existe"
    : p.envoi.etat === "non_confirme" ? "erreur_non_confirme"
    : p.envoi.etat === "en_cours" ? (p.envoi.interrompu ? "erreur_interrompu" : "erreur_envoi_en_cours")
    : !p.aEmail ? "erreur_sans_email"
    : p.attendTarifs ? "erreur_tarifs"
    : null;
  // Copie de l'e-mail pour l'envoyer soi-meme : apres un envoi non confirme ou un brouillon supprime, seulement si le site ne peut plus le rouvrir.
  const copiePermise = raison === null || raison === "erreur_interrompu" || ((raison === "erreur_non_confirme" || raison === "erreur_brouillon_existe") && p.envoi?.rouvert);

  return (
    <section className="kn-page" aria-labelledby="avis-titre" data-avis-de-valeur>
      <div className="kn-entete">
        <h2 className="kn-h2" id="avis-titre">{t("titre")}</h2>
        <div className="kn-rang">
          <StatutExplique statut={`estimations_avis.${p.statut}`}><span className="kn-etiquette">{t(`statut_${p.statut}`)}</span></StatutExplique>
          {!envoye ? <CompteARebours echeance={p.echeance} maintenant={p.maintenant} /> : null}
        </div>
      </div>
      {!p.disponible ? <p className="kn-bandeau"><TexteEntier texte={t("erreur_sql70")} /></p> : null}

      <div className="kn-bloc">
        <h3 className="kn-h3">{t("fiche")}</h3>
        <dl className="kn-fiche">
          {p.fiche.map(([l, v]) => (
            <div key={l}><dt>{l}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      </div>

      <div className="kn-deux">
        <div className="kn-bloc">
          <h3 className="kn-h3">{t("base")}</h3>
          <div className="kn-lignes">
            <div className="kn-longue">
              <div><p>{t("prix", { lieu: p.lieu })}</p><p className="kn-note">{p.source}</p></div>
              <div className="kn-valeur">{saisie("avis-prix", prix, setPrix, t("unite_prix"), "1", t("prix", { lieu: p.lieu }))}</div>
            </div>
            <div>
              <p>{t("ajustement", { commune: p.avis.commune })}</p>
              <div className="kn-valeur">{saisie("avis-ajustement", ajustement, setAjustement, "%", "1", t("ajustement", { commune: p.avis.commune }))}</div>
            </div>
            <div>
              <p>{t("surface")}</p>
              <div className="kn-valeur">{saisie("avis-surface", surface, setSurface, "m²", "1", t("surface"))}</div>
            </div>
            <div><p className="kn-fort">{t("valeur_base")}</p><p className="kn-valeur kn-fort">{eur(r.base)}</p></div>
          </div>
          {p.notes.map((n) => <p key={n} className="kn-note">{n}</p>)}

          <h3 className="kn-h3">{t("annexes")}</h3>
          <div className="kn-lignes">
            {p.avis.montants.map((m, i) => (
              <div key={m.cle}>
                <div>
                  <p>{p.libellesMontants[i]}</p>
                  {m.m2 !== undefined && montants[i] !== null ? (
                    <button type="button" className="kn-btn kn-btn-2" onClick={() => setMontants((x) => x.map((v, j) => (j === i ? null : v)))}>{t("montant_auto")}</button>
                  ) : null}
                </div>
                <div className="kn-valeur">
                  {saisie(`avis-montant-${i}`, montants[i] ?? String(montantDe(courant.montants[i], r.prixAjuste)), (v) => setMontants((x) => x.map((y, j) => (j === i ? v : y))), "€", "100", p.libellesMontants[i])}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="kn-bloc">
          <h3 className="kn-h3">{t("criteres")}</h3>
          <p className="kn-note">{t("criteres_aide")}</p>
          <div className="kn-lignes">
            {p.avis.lignes.map((l, i) => (
              <div key={`${l.critere}.${l.option}`}>
                <div>
                  <p>{p.libellesLignes[i]}</p>
                  {versNombre(pcts[i]) !== l.defaut ? <p className="kn-note">{t("defaut", { pct: formatDecimal(l.defaut, "fr") })}</p> : null}
                </div>
                <div className="kn-valeur">{saisie(`avis-critere-${i}`, pcts[i], (v) => setPcts((x) => x.map((y, j) => (j === i ? v : y))), "%", "1", p.libellesLignes[i])}</div>
              </div>
            ))}
            <div><p className="kn-fort">{t("total")}</p><p className="kn-valeur kn-fort">{formatDecimal(r.totalPct, "fr")}{"\u00a0"}%</p></div>
          </div>
        </div>
      </div>

      <div className="kn-bloc">
        <div className="kn-entete" aria-live="polite">
          <div>
            <h3 className="kn-h3">{t("resultat")}</h3>
            <p className="kn-total" data-avis-valeur>{eur(r.valeur)}</p>
            <p>{t("fourchette_client", { bas: eur(r.bas), haut: eur(r.haut) })}</p>
          </div>
          <label className="kn-champ">{t("fourchette")}
            <span className="kn-rang"><input className="kn-saisie kn-saisie-court" type="number" inputMode="decimal" min={0} max={30} step={1} value={fourchette} onChange={(e) => setFourchette(e.target.value)} /><span aria-hidden="true">%</span></span>
          </label>
        </div>
        {coherence.etat === "sans_achat" ? <p className="kn-note">{t("coherence_sans_achat")}</p> : null}
        {coherence.etat === "sans_indice" ? <p className="kn-note">{t("coherence_sans_indice", { prix: eur(coherence.prixAchat), annee: coherence.annee ? String(coherence.annee) : t("annee_inconnue") })}</p> : null}
        {coherence.etat === "ok" || coherence.etat === "alerte" ? (
          <p className={coherence.etat === "alerte" ? "kn-bandeau kn-bandeau-alerte" : "kn-note"} role={coherence.etat === "alerte" ? "alert" : undefined}>
            {t(coherence.etat === "alerte" ? "coherence_alerte" : "coherence_ok", { prix: eur(coherence.actualise), ecart: formatDecimal(coherence.ecartPct, "fr"), seuil: coherence.seuil })}
          </p>
        ) : null}

        <div className="kn-champs">
          <label className="kn-champ">{t("langue")}
            <select className="kn-saisie" value={langue} onChange={(e) => setLangue(e.target.value)}>
              {LANGUES.map((l) => <option key={l} value={l}>{t(`langue_${l}`)}</option>)}
            </select>
          </label>
        </div>
        {/* Raison du blocage : ecrite juste en dessous (avis-raison). Valeur a zero : dite ici. */}
        <BoutonFerme className="ka-ferme-large" ferme={raison === null && r.valeur <= 0} cle="estimations.avis_sans_valeur" enCours={enCours}>
        <div className="kn-rang">
          <button type="button" className="kn-btn kn-btn-2" disabled={enCours || envoye || occupe || !p.disponible} aria-describedby="avis-raison" data-raison-ecrite onClick={() => agir(enregistrerAvisAction, "enregistre")}>{t("enregistrer")}</button>
          <a className="kn-btn kn-btn-2" href={`/api/admin/exports/estimations/${p.id}/avis-indicatif`} download>{t("voir_pdf")}</a>
          {!confirmer || raison ? (
            <button type="button" className="kn-btn" disabled={enCours || raison !== null || r.valeur <= 0} aria-describedby="avis-raison" data-raison-ecrite data-envoyer-avis onClick={() => setConfirmer(true)}>{t("envoyer")}</button>
          ) : (
            <>
              <button type="button" className="kn-btn" disabled={enCours} onClick={() => agir(envoyerAvisAction, "envoye")}>{t("envoyer_oui", { valeur: eur(r.valeur) })}</button>
              <button type="button" className="kn-btn kn-btn-2" disabled={enCours} onClick={() => setConfirmer(false)}>{t("envoyer_non")}</button>
            </>
          )}
        </div>
        </BoutonFerme>
        <p className={raison ? "kn-fort" : "kn-note"} id="avis-raison" data-raison={raison ?? undefined}>{raison ? t(raison, p.envoi?.quand ?? sansDate) : t("pdf_aide")}</p>
        {raison === "erreur_non_confirme" || raison === "erreur_interrompu" ? <EnvoiNonConfirme id={p.id} genre="avis" rouvert={!!p.envoi?.rouvert} interrompu={!!p.envoi?.interrompu} copieActive={p.copieActive} /> : null}
        <JournalEnvois lignes={p.journal} />
        {message ? <p className={message.ok ? "kn-fort" : "kn-bandeau kn-bandeau-alerte"} role="status">{message.texte}</p> : null}

        <h3 className="kn-h3">{t("outlook")}</h3>
        <BrouillonOutlook
          actif={p.outlook}
          piece
          desactive={enCours || !copiePermise}
          preparer={() => emailAvisAction(p.id, changements())}
          deposer={() => brouillonAvisAction(p.id, changements())}
          onDepose={() => router.refresh()}
        />
        {!envoye ? (
          <BoutonFerme className="ka-ferme-large" enCours={enCours}>
          <div className="kn-rang">
            {!aTrancher ? <button type="button" className="kn-btn kn-btn-2" disabled={enCours || !p.disponible || !p.envoi || p.aQualifier} aria-describedby="avis-raison" data-raison-ecrite onClick={() => agir(marquerEnvoyeAction, "marque")}>{t("marquer")}</button> : null}
            {p.envoi?.etat === "brouillon" && !p.envoi.rouvert ? <button type="button" className="kn-btn kn-btn-2" disabled={enCours} onClick={() => agir(abandonnerBrouillonAction, "brouillon_abandonne")}>{t("brouillon_abandonner")}</button> : null}
          </div>
          </BoutonFerme>
        ) : null}
        {!envoye && p.envoi?.etat === "brouillon" ? <p className="kn-note" data-brouillon-rouvert={p.envoi.rouvert ? "oui" : "non"}>{t(p.envoi.rouvert ? "erreur_deja_rouvert" : "brouillon_aide")}</p> : null}
      </div>
    </section>
  );
}
