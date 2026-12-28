"use client";

// Import Apimo (15 dec. 2026, corrige le meme jour) : ecran en 4 etapes.
//   1. le fichier (.csv ou .xlsx, 10 Mo au plus), lu dans le navigateur ;
//   2. les colonnes : genre du fichier (demandes ou contacts, reconnu seul,
//      modifiable), destination de CHAQUE colonne (champ, note de la fiche
//      ou « Ne pas importer » choisi par Julien ; sans destination, l'import
//      reste bloque), lecture de la premiere date de chaque colonne de date,
//      langues et valeurs des listes inconnues avec leur nombre, pays par
//      defaut des telephones, types inconnus ;
//   3. l'apercu : des nombres (nouveaux, doublons, deja importes, vides,
//      demandes, numeros lus, corriges et a verifier, erreurs avec numero de
//      ligne et nom de colonne) ; la liste des numeros a verifier vient du
//      fichier garde en memoire sur cet ordinateur ;
//   4. l'import par lots avec une barre d'avancement, puis le bilan.
// Le fichier reste en memoire de cette page et n'est jamais envoye : seules
// les lignes decoupees partent au serveur, par petits lots. Il est oublie
// des qu'un autre fichier est choisi ou que la page est quittee.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { TexteEntier } from "@/components/ui/NomPropre";
import {
  associerEntetes, CHAMP_DE_LISTE, CHAMPS_DATE_HEURE, cellulesRemplies, champsDuGenre, CHOIX_TYPE, colonnesSansDestination, genreDepuisEntetes, GENRES_FICHIER, LANGUES_IMPORT, lignesBrutes, LISTES_DEMANDE,
  lireClasseur, lireCsv, NOUVELLE_VALEUR, premiereDate, TAILLE_LOT_APERCU, TAILLE_LOT_IMPORT, TAILLE_MAX_IMPORT, typeFichier, valeursDeLangue, valeursDeListe, valeursDeType,
  type ChoixColonne, type ChoixDoublon, type ChoixListes, type ChoixType, type ErreurLecture, type Feuille, type GenreFichier, type LangueImport, type ListeDemande, type ModuleExcel, type Tableau, type TypeFichier,
} from "@/lib/crm/import-apimo";
import { dateCourte, heureDe } from "@/lib/crm/contacts-outils";
import type { BilanLot, Lot, ResultatApercu } from "@/lib/crm/import-apimo-serveur";
import { analyserImportAction, annulerLotAction, creerLotAction, importerLotAction, terminerLotAction } from "./actions";

type Props = { sql57: boolean; sql59: boolean; cle: boolean; lots: Lot[]; pays: { code: string; nom: string }[]; listes: Record<ListeDemande, string[]> };
type Etape = 1 | 2 | 3 | 4;
type Probleme = { n: number; colonne: string; code: string };

const ESTDATE = new Set<string>(CHAMPS_DATE_HEURE);

export function ImportView({ sql57, sql59, cle, lots, pays, listes }: Props) {
  const t = useTranslations("admin_import");
  const te = useTranslations("admin_effacement");
  const router = useRouter();
  const entree = useRef<HTMLInputElement>(null);
  const [etape, setEtape] = useState<Etape>(1);
  const [fichier, setFichier] = useState<{ nom: string; type: TypeFichier; taille: number } | null>(null);
  const [feuilles, setFeuilles] = useState<Feuille[]>([]);
  const [feuille, setFeuille] = useState(0);
  const [tableau, setTableau] = useState<Tableau | null>(null);
  const [choix, setChoix] = useState<ChoixColonne[]>([]);
  const [genre, setGenre] = useState<GenreFichier>("contacts");
  const [genreLu, setGenreLu] = useState<GenreFichier>("contacts");
  const [paysDefaut, setPaysDefaut] = useState("LU");
  const [types, setTypes] = useState<Record<string, ChoixType>>({});
  const [langues, setLangues] = useState<Record<string, LangueImport>>({});
  const [langueDefaut, setLangueDefaut] = useState<LangueImport | "">("");
  const [choixListes, setChoixListes] = useState<ChoixListes>({});
  const [doublons, setDoublons] = useState<ChoixDoublon>("completer");
  const [apercu, setApercu] = useState<(ResultatApercu & { interne: boolean })[] | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [avance, setAvance] = useState<{ fait: number; total: number } | null>(null);
  /** reprise : premiere ligne pas encore importee d'un import coupe ; cloture : le lot est bien ferme. */
  const [bilan, setBilan] = useState<{ numero: string; lot: string; crees: number; completes: number; ignores: number; vides: number; effaces: number; demandes: number; demandes_deja: number; telephones: BilanLot["telephones"]; erreurs: Probleme[]; interrompu: boolean; reprise: number; cloture: boolean } | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [annulation, setAnnulation] = useState<string | null>(null);

  const erreurTexte = (code: string) => (code === "sql78b" ? te("sql78b") : t.has(`erreurs.${code}`) ? t(`erreurs.${code}`) : code.startsWith("controle_") ? t("erreurs.controle") : t("erreurs.inconnue"));
  const champTexte = (c: string) => (t.has(`champs.${c}`) ? t(`champs.${c}`) : c);

  function oublier() {
    setFichier(null);
    setFeuilles([]);
    setFeuille(0);
    setTableau(null);
    setChoix([]);
    setTypes({});
    setLangues({});
    setLangueDefaut("");
    setChoixListes({});
    setApercu(null);
    setBilan(null);
    setAvance(null);
    setMessage(null);
    setEtape(1);
    if (entree.current) entree.current.value = "";
  }

  function choisirTableau(tab: Tableau) {
    const g = genreDepuisEntetes(tab.entetes);
    setTableau(tab);
    setGenre(g);
    setGenreLu(g);
    setChoix(associerEntetes(tab.entetes, g));
    setApercu(null);
  }

  function changerGenre(g: GenreFichier) {
    setGenre(g);
    if (tableau) setChoix(associerEntetes(tableau.entetes, g));
    setApercu(null);
  }

  async function lireFichier(f: File | undefined) {
    oublier();
    if (!f) return;
    const type = typeFichier(f.name);
    if (!type) return setMessage({ ok: false, texte: t("lecture.format") });
    if (f.size > TAILLE_MAX_IMPORT) return setMessage({ ok: false, texte: t("lecture.trop_grand") });
    setEnCours(true);
    try {
      const octets = new Uint8Array(await f.arrayBuffer());
      let resultat: Feuille[] | ErreurLecture;
      if (type === "csv") {
        const r = lireCsv(octets);
        resultat = typeof r === "string" ? r : [{ ...r, nom: "" }];
      } else {
        const mod = (await import("exceljs")) as unknown as { default?: ModuleExcel } & ModuleExcel;
        resultat = await lireClasseur(octets, mod.default ?? mod);
      }
      if (typeof resultat === "string") return setMessage({ ok: false, texte: t(`lecture.${resultat}`) });
      setFichier({ nom: f.name, type, taille: f.size });
      setFeuilles(resultat);
      setFeuille(0);
      choisirTableau(resultat[0]);
    } catch {
      setMessage({ ok: false, texte: t("lecture.format") });
    } finally {
      setEnCours(false);
    }
  }

  const brutes = useMemo(() => (tableau ? lignesBrutes(tableau, choix) : []), [tableau, choix]);
  const remplies = useMemo(() => (tableau ? cellulesRemplies(tableau) : []), [tableau]);
  const valeursType = useMemo(() => valeursDeType(brutes), [brutes]);
  const typesChoisis = useMemo(() => {
    const out: Record<string, ChoixType> = {};
    for (const v of valeursType) out[v.cle] = types[v.cle] ?? v.propose;
    return out;
  }, [valeursType, types]);
  const sansDestination = useMemo(() => (tableau ? colonnesSansDestination(tableau, choix) : []), [tableau, choix]);
  const valeursLangue = useMemo(() => valeursDeLangue(brutes), [brutes]);
  const languesManquantes = valeursLangue.filter((v) => !v.connue && !langues[v.cle]);
  const listesDuFichier = useMemo(
    () => (genre === "demandes" ? LISTES_DEMANDE.filter((l) => choix.includes(CHAMP_DE_LISTE[l])).map((l) => ({ liste: l, valeurs: valeursDeListe(brutes, l, listes[l] ?? []).filter((v) => !v.connue) })) : []),
    [genre, choix, brutes, listes],
  );
  const options = { genre, paysDefaut, types: typesChoisis, langues, langueDefaut: langueDefaut || "fr", listes: choixListes };
  const pretApercu = !!tableau && !sansDestination.length && !languesManquantes.length && !!langueDefaut && choix.some((c) => c && c !== "ignorer");

  /** Nom de la colonne du fichier pour un champ (erreurs : numero de ligne et colonne, jamais la valeur). */
  function colonneDe(champ: string): string {
    if (!tableau) return champTexte(champ);
    const essais = champ === "nom" ? ["nom", "nom_complet", "societe"] : [champ];
    for (const c of essais) {
      const i = choix.indexOf(c as ChoixColonne);
      if (i >= 0) return tableau.entetes[i] || champTexte(c);
    }
    return champTexte(champ);
  }

  async function lancerApercu() {
    if (!tableau) return;
    setEnCours(true);
    setMessage(null);
    try {
      const tous: ResultatApercu[] = [];
      for (let i = 0; i < brutes.length; i += TAILLE_LOT_APERCU) {
        const r = await analyserImportAction({ lignes: brutes.slice(i, i + TAILLE_LOT_APERCU), options });
        if (!r.ok) return setMessage({ ok: false, texte: erreurTexte(r.erreur) });
        tous.push(...r.resultats);
      }
      // Doublons a l'interieur du fichier : memes empreintes qu'une ligne plus haut.
      const vues = new Set<string>();
      const marque = tous.map((r) => {
        const interne = r.etat === "nouveau" && r.cles.slice(1).some((k) => vues.has(k));
        for (const k of r.cles) vues.add(k);
        return { ...r, interne };
      });
      setApercu(marque);
      setEtape(3);
    } catch {
      setMessage({ ok: false, texte: t("erreurs.inconnue") });
    } finally {
      setEnCours(false);
    }
  }

  const compte = useMemo(() => {
    const a = apercu ?? [];
    return {
      nouveaux: a.filter((r) => r.etat === "nouveau" && !r.interne).length,
      doublons: a.filter((r) => r.etat === "doublon").length,
      internes: a.filter((r) => r.interne).length,
      deja: a.filter((r) => r.etat === "deja").length,
      vides: a.filter((r) => r.etat === "vide").length,
      effaces: a.filter((r) => r.etat === "efface").length,
      erreurs: a.filter((r) => r.etat === "erreur"),
      avertissements: a.filter((r) => r.avertissements.length),
      a_qualifier: a.filter((r) => r.a_qualifier && (r.etat === "nouveau" || r.etat === "doublon")).length,
      demandes: a.filter((r) => r.demande === "nouvelle" && r.etat !== "erreur").length,
      demandes_deja: a.filter((r) => r.demande === "deja").length,
      tel_lus: a.reduce((n, r) => n + r.telephones.filter((x) => x.etat === "lu").length, 0),
      tel_corriges: a.reduce((n, r) => n + r.telephones.filter((x) => x.etat === "corrige").length, 0),
      tel_a_verifier: a.flatMap((r) => r.telephones.filter((x) => x.etat === "a_verifier").map((x) => ({ n: r.n, champ: x.champ }))),
    };
  }, [apercu]);

  /** Numeros a verifier : ligne, nom et numero tels qu'ecrits dans le fichier (en memoire sur cet ordinateur). */
  const aVerifier = useMemo(() => {
    const parN = new Map(brutes.map((b) => [b.n, b]));
    return compte.tel_a_verifier.map(({ n, champ }) => {
      const b = parN.get(n);
      const v = b?.v ?? {};
      const nom = [v.prenom, v.nom].filter(Boolean).join(" ") || v.nom_complet || v.societe || "";
      return { n, nom, numero: String(v[champ] ?? "") };
    });
  }, [compte.tel_a_verifier, brutes]);

  /**
   * Import, ou suite d'un import coupe (reseau, session expiree). Coupe : le
   * lot reste ouvert, le bilan de ce qui est fait s'affiche avec « Reprendre »
   * (IA34). Une ligne deja importee ne cree rien une deuxieme fois.
   */
  async function importer(reprendre = false) {
    if (!tableau || !fichier || !apercu) return;
    const coupure = () => ({ ok: false as const, erreur: "inconnue" });
    setEnCours(true);
    setMessage(null);
    setEtape(4);
    try {
      const lot = reprendre && bilan ? { ok: true as const, id: bilan.lot, numero: bilan.numero } : await creerLotAction({ fichier_nom: fichier.nom, fichier_type: fichier.type, lignes_total: brutes.length, genre }).catch(coupure);
      if (!lot.ok) {
        setEtape(3);
        return setMessage({ ok: false, texte: erreurTexte(lot.erreur) });
      }
      const debut = { crees: 0, completes: 0, ignores: 0, vides: 0, effaces: 0, demandes: 0, demandes_deja: 0, telephones: { lus: 0, corriges: 0, a_verifier: 0 }, erreurs: [] as Probleme[], interrompu: false, reprise: 0, cloture: true };
      const cumul = reprendre && bilan ? { ...bilan, telephones: { ...bilan.telephones }, erreurs: [...bilan.erreurs], interrompu: false } : debut;
      setAvance({ fait: cumul.reprise, total: brutes.length });
      for (let i = cumul.reprise; i < brutes.length; i += TAILLE_LOT_IMPORT) {
        const morceau = brutes.slice(i, i + TAILLE_LOT_IMPORT);
        const r = await importerLotAction({ lot: lot.id, lignes: morceau, options, doublons }).catch(coupure);
        if (!r.ok) {
          setMessage({ ok: false, texte: erreurTexte(r.erreur) });
          cumul.interrompu = true;
          cumul.reprise = i;
          break;
        }
        const b: BilanLot = r.bilan;
        cumul.crees += b.crees;
        cumul.completes += b.completes;
        cumul.ignores += b.ignores;
        cumul.vides += b.vides;
        cumul.effaces += b.effaces;
        cumul.demandes += b.demandes;
        cumul.demandes_deja += b.demandes_deja;
        cumul.telephones.lus += b.telephones.lus;
        cumul.telephones.corriges += b.telephones.corriges;
        cumul.telephones.a_verifier += b.telephones.a_verifier;
        cumul.erreurs.push(...b.erreurs.map((e) => ({ n: e.n, colonne: colonneDe(e.champ), code: e.code })));
        cumul.reprise = Math.min(brutes.length, i + morceau.length);
        setAvance({ fait: cumul.reprise, total: brutes.length });
      }
      // Un lot ferme ne se reprend plus : il n'est ferme qu'une fois tout importe.
      if (!cumul.interrompu) cumul.cloture = (await terminerLotAction(lot.id).catch(coupure)).ok;
      setBilan({ ...cumul, numero: lot.numero, lot: lot.id });
      router.refresh();
    } catch {
      setMessage({ ok: false, texte: t("erreurs.inconnue") });
    } finally {
      setEnCours(false);
    }
  }

  async function annuler(id: string) {
    setEnCours(true);
    setMessage(null);
    try {
      const r = await annulerLotAction(id);
      setAnnulation(null);
      if (!r.ok) return setMessage({ ok: false, texte: erreurTexte(r.erreur) });
      setMessage({ ok: true, texte: t("historique.annule_ok", { supprimes: r.supprimes, gardes: r.gardes, retires: r.retires, demandes: r.demandes }) });
      router.refresh();
    } catch {
      setMessage({ ok: false, texte: t("erreurs.inconnue") });
    } finally {
      setEnCours(false);
    }
  }

  const ETAPES: Etape[] = [1, 2, 3, 4];
  const bloque = !sql57 || !sql59 || !cle;

  return (
    <div className="k-page">
      <header className="k-head">
        <div>
          <p className="k-lbl" style={{ marginBottom: 10 }}>
            <Link href="/admin/contacts" className="k-a">{t("fil")}</Link>
          </p>
          <h1 className="k-h1 k-h1-xl">{t("titre")}</h1>
          <p className="k-sub"><TexteEntier texte={t("intro")} /></p>
        </div>
      </header>

      {!sql57 ? <p className="k-band k-band-jaune" role="status"><TexteEntier texte={t("etat_sql57")} /></p> : null}
      {sql57 && !sql59 ? <p className="k-band k-band-jaune" role="status"><TexteEntier texte={t("etat_sql59")} /></p> : null}
      {sql57 && sql59 && !cle ? <p className="k-band k-band-orange" role="status">{t("etat_cle")}</p> : null}

      {!bloque ? (
        <>
          <ol className="ki-etapes" aria-label={t("etapes_titre")}>
            {ETAPES.map((e) => (
              <li key={e} className={`ki-etape${etape === e ? " ki-etape-on" : ""}${etape > e ? " ki-etape-faite" : ""}`} aria-current={etape === e ? "step" : undefined}>
                <span className="ki-etape-num">{t("etape_n", { n: e })}</span>
                <span>{t(`etape_${e}`)}</span>
              </li>
            ))}
          </ol>

          {message ? (
            <p className={`k-band ${message.ok ? "k-band-vert" : "k-band-orange"}`} role={message.ok ? "status" : "alert"}>{message.texte}{message.ok || bilan?.interrompu ? null : <ErreurExpliquee cle="contacts.import_refus" suite />}</p>
          ) : null}

          {etape === 1 || etape === 2 ? (
            <section className="k-section ki-bloc" aria-labelledby="ki-fichier">
              <h2 id="ki-fichier" className="k-h2">{t("etape_1_titre")}</h2>
              <p className="k-note">{t("fichier_aide")}</p>
              <label className="ki-fichier">
                <span className="k-btn">{fichier ? t("fichier_autre") : t("fichier_choisir")}</span>
                <input
                  ref={entree}
                  type="file"
                  accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="kc-sr"
                  onChange={(e) => void lireFichier(e.target.files?.[0])}
                  disabled={enCours}
                />
              </label>
              {enCours && !fichier ? <p className="k-note" role="status">{t("lecture.en_cours")}</p> : null}
              {fichier && tableau ? (
                <p className="ki-resume">
                  <TexteEntier texte={fichier.nom} /> · {t("fichier_resume", { lignes: tableau.lignes.length, colonnes: tableau.entetes.length })}
                </p>
              ) : null}
              {feuilles.length > 1 ? (
                <label className="k-field ki-champ">
                  <span className="k-lbl">{t("feuille")}</span>
                  <select
                    className="k-input"
                    value={feuille}
                    onChange={(e) => {
                      const i = Number(e.target.value);
                      setFeuille(i);
                      choisirTableau(feuilles[i]);
                    }}
                  >
                    {feuilles.map((f, i) => (
                      <option key={i} value={i}>{t("feuille_option", { nom: f.nom, lignes: f.lignes.length })}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              {fichier && tableau && etape === 1 ? (
                <div className="k-wrap">
                  <button type="button" className="k-btn ki-principal" onClick={() => setEtape(2)}>{t("continuer_colonnes")}</button>
                  <button type="button" className="k-btn k-btn-ghost" onClick={oublier}>{t("oublier")}</button>
                </div>
              ) : null}
            </section>
          ) : null}

          {etape === 2 && tableau ? (
            <section className="k-section ki-bloc" aria-labelledby="ki-colonnes">
              <h2 id="ki-colonnes" className="k-h2">{t("etape_2_titre")}</h2>
              <label className="k-field ki-champ">
                <span className="k-lbl">{t("genre")}</span>
                <select className="k-input" value={genre} onChange={(e) => changerGenre(e.target.value === "demandes" ? "demandes" : "contacts")}>
                  {GENRES_FICHIER.map((g) => (
                    <option key={g} value={g}>{t(`genres.${g}`)}</option>
                  ))}
                </select>
                <span className="k-note">{t("genre_lu", { genre: t(`genres.${genreLu}`) })} {t(`genres_aide.${genre}`)}</span>
              </label>

              <p className="k-note"><TexteEntier texte={t("colonnes_aide")} /></p>
              {sansDestination.length ? (
                <div className="k-band k-band-orange" role="alert">
                  <p style={{ margin: 0 }}>{t("sans_destination", { n: sansDestination.length })}</p>
                  <ul className="ki-liste">
                    {sansDestination.map((i) => (
                      <li key={i}><a className="k-a" href={`#ki-col-${i}`}><TexteEntier texte={tableau.entetes[i] || t("colonne_sans_titre", { n: i + 1 })} /></a></li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <ul className="ki-colonnes">
                {tableau.entetes.map((e, i) => {
                  const c = choix[i] ?? "";
                  const date = ESTDATE.has(c) ? premiereDate(tableau, i) : null;
                  return (
                    <li key={i} id={`ki-col-${i}`} className={`ki-colonne${!c && (remplies[i] ?? 0) > 0 ? " ki-colonne-manque" : ""}`}>
                      <div className="ki-colonne-tete">
                        <span className="ki-entete"><TexteEntier texte={e || t("colonne_sans_titre", { n: i + 1 })} /></span>
                        <span className="k-note">{t("remplies", { n: remplies[i] ?? 0, total: tableau.lignes.length })}</span>
                      </div>
                      <label className="k-field ki-champ">
                        <span className="kc-sr"><TexteEntier texte={t("champ_pour", { colonne: e || String(i + 1) })} /></span>
                        <select
                          className="k-input"
                          value={c}
                          onChange={(ev) => {
                            const v = ev.target.value as ChoixColonne;
                            // Un champ va a une seule colonne : l'autre colonne repasse « sans destination ».
                            setChoix((avant) => avant.map((x, j) => (j === i ? v : v && v !== "ignorer" && v !== "note" && x === v ? "" : x)));
                          }}
                        >
                          <option value="">{t("choisir_destination")}</option>
                          {champsDuGenre(genre).map((ch) => (
                            <option key={ch} value={ch}>{champTexte(ch)}</option>
                          ))}
                          <option value="note">{t("vers_note")}</option>
                          <option value="ignorer">{t("ne_pas_importer")}</option>
                        </select>
                      </label>
                      {date ? (
                        <p className={`k-note${date.lu ? "" : " k-orange-texte"}`}>
                          {date.lu
                            ? date.lu.heure
                              ? t("date_lue", { brut: date.brut, date: date.lu.jour, heure: date.lu.heure })
                              : t("date_lue_sans_heure", { brut: date.brut, date: date.lu.jour })
                            : t("date_illisible", { brut: date.brut })}
                        </p>
                      ) : null}
                      <ol className="ki-exemples" aria-label={t("exemples")}>
                        {tableau.lignes.slice(0, 3).map((l, j) => (
                          <li key={j}>{String(l[i] ?? "").trim() ? <TexteEntier texte={String(l[i]).trim().slice(0, 120)} /> : <span className="k-note">{t("vide")}</span>}</li>
                        ))}
                      </ol>
                    </li>
                  );
                })}
              </ul>

              <label className="k-field ki-champ">
                <span className="k-lbl">{t("pays_defaut")}</span>
                <select className="k-input" value={paysDefaut} onChange={(e) => setPaysDefaut(e.target.value)}>
                  {pays.map((p) => (
                    <option key={p.code} value={p.code}>{p.nom}</option>
                  ))}
                </select>
                <span className="k-note">{t("pays_defaut_aide")}</span>
              </label>

              <div className="ki-types">
                <h3 className="k-h3">{t("langues_titre")}</h3>
                <label className="k-field ki-champ">
                  <span className="k-lbl">{t("langue_defaut")}</span>
                  <select className="k-input" value={langueDefaut} onChange={(e) => setLangueDefaut(e.target.value as LangueImport | "")}>
                    <option value="">{t("choisir")}</option>
                    {LANGUES_IMPORT.map((l) => (
                      <option key={l} value={l}>{t(`langues.${l}`)}</option>
                    ))}
                  </select>
                  <span className="k-note">{choix.includes("langue") ? t("langue_defaut_aide_colonne") : t("langue_defaut_aide_sans_colonne")}</span>
                </label>
                {choix.includes("langue") ? (
                  valeursLangue.length ? (
                    <ul className="ki-liste">
                      {valeursLangue.map((v) => (
                        <li key={v.cle} className="ki-type">
                          <span className="ki-type-nom">
                            <TexteEntier texte={v.exemple} />
                            <span className="k-note"> · {t("type_nombre", { n: v.nombre })}</span>
                            {!v.connue ? <span className="ki-puce-orange">{t("langue_inconnue")}</span> : null}
                          </span>
                          {v.connue ? (
                            <span>{t(`langues.${v.connue}`)}</span>
                          ) : (
                            <label className="k-field ki-champ">
                              <span className="kc-sr"><TexteEntier texte={t("langue_pour", { valeur: v.exemple })} /></span>
                              <select className="k-input" value={langues[v.cle] ?? ""} onChange={(e) => setLangues((p) => ({ ...p, [v.cle]: e.target.value as LangueImport }))}>
                                <option value="">{t("choisir")}</option>
                                {LANGUES_IMPORT.map((l) => (
                                  <option key={l} value={l}>{t(`langues.${l}`)}</option>
                                ))}
                              </select>
                            </label>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="k-note">{t("langues_aucune")}</p>
                  )
                ) : null}
              </div>

              {choix.includes("type") ? (
                <div className="ki-types">
                  <h3 className="k-h3">{t("types_titre")}</h3>
                  <p className="k-note"><TexteEntier texte={t("types_aide")} /></p>
                  {valeursType.length ? (
                    <ul className="ki-liste">
                      {valeursType.map((v) => (
                        <li key={v.cle} className="ki-type">
                          <span className="ki-type-nom">
                            <TexteEntier texte={v.exemple} />
                            <span className="k-note"> · {t("type_nombre", { n: v.nombre })}</span>
                            {!v.connu ? <span className="ki-puce-orange">{t("type_inconnu")}</span> : null}
                          </span>
                          <label className="k-field ki-champ">
                            <span className="kc-sr">{t("type_pour", { valeur: v.exemple })}</span>
                            <select className="k-input" value={typesChoisis[v.cle]} onChange={(e) => setTypes((p) => ({ ...p, [v.cle]: e.target.value as ChoixType }))}>
                              {CHOIX_TYPE.map((c) => (
                                <option key={c} value={c}>{t(`types.${c}`)}</option>
                              ))}
                            </select>
                          </label>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="k-note">{t("types_aucun")}</p>
                  )}
                </div>
              ) : null}

              {listesDuFichier.map(({ liste, valeurs }) => (
                <div key={liste} className="ki-types">
                  <h3 className="k-h3">{t(`listes.${liste}`)}</h3>
                  {valeurs.length ? (
                    <>
                      <p className="k-note"><TexteEntier texte={t("listes_aide")} /></p>
                      <ul className="ki-liste">
                        {valeurs.map((v) => (
                          <li key={v.cle} className="ki-type">
                            <span className="ki-type-nom">
                              <TexteEntier texte={v.exemple} />
                              <span className="k-note"> · {t("type_nombre", { n: v.nombre })}</span>
                              <span className="ki-puce-orange">{t("valeur_nouvelle")}</span>
                            </span>
                            <label className="k-field ki-champ">
                              <span className="kc-sr"><TexteEntier texte={t("valeur_pour", { valeur: v.exemple })} /></span>
                              <select
                                className="k-input"
                                value={choixListes[liste]?.[v.cle] ?? NOUVELLE_VALEUR}
                                onChange={(e) => setChoixListes((p) => ({ ...p, [liste]: { ...(p[liste] ?? {}), [v.cle]: e.target.value } }))}
                              >
                                <option value={NOUVELLE_VALEUR}>{t("garder_nouvelle_valeur")}</option>
                                {(listes[liste] ?? []).map((x) => (
                                  <option key={x} value={x}>{t("associer_a", { valeur: x })}</option>
                                ))}
                              </select>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="k-note"><TexteEntier texte={t("listes_toutes_connues")} /></p>
                  )}
                </div>
              ))}

              {!pretApercu && !sansDestination.length ? (
                <p id="ki-apercu-ferme" className="k-note" role="status">
                  {languesManquantes.length ? t("bloque_langues", { n: languesManquantes.length }) : !langueDefaut ? t("bloque_langue_defaut") : t("bloque_aucune_colonne")}
                </p>
              ) : null}

              <div className="k-wrap">
                <BoutonFerme ferme={sansDestination.length > 0} cle="contacts.import_colonnes" enCours={enCours}>
                <button type="button" className="k-btn ki-principal" onClick={() => void lancerApercu()} disabled={enCours || !pretApercu} aria-describedby={!pretApercu && !sansDestination.length ? "ki-apercu-ferme" : undefined}>
                  {enCours ? t("apercu_en_cours") : t("voir_apercu")}
                </button>
                </BoutonFerme>
                <button type="button" className="k-btn k-btn-ghost" onClick={() => setEtape(1)}>{t("retour_fichier")}</button>
              </div>
            </section>
          ) : null}

          {etape === 3 && apercu ? (
            <section className="k-section ki-bloc" aria-labelledby="ki-apercu">
              <h2 id="ki-apercu" className="k-h2">{t("etape_3_titre")}</h2>
              <dl className="ki-nombres">
                <div><dt>{t("apercu.nouveaux")}</dt><dd>{compte.nouveaux}</dd></div>
                <div><dt>{t("apercu.doublons")}</dt><dd>{compte.doublons}</dd></div>
                <div><dt>{t("apercu.internes")}</dt><dd>{compte.internes}</dd></div>
                <div><dt>{t("apercu.deja")}</dt><dd>{compte.deja}</dd></div>
                <div><dt><TexteEntier texte={t("apercu.vides")} /></dt><dd>{compte.vides}</dd></div>
                {compte.effaces ? <div><dt>{te("import_effaces")}</dt><dd>{compte.effaces}</dd></div> : null}
                <div><dt>{t("apercu.erreurs")}</dt><dd>{compte.erreurs.length}</dd></div>
                {genre === "demandes" ? <div><dt>{t("apercu.demandes")}</dt><dd>{compte.demandes}</dd></div> : null}
                {genre === "demandes" ? <div><dt>{t("apercu.demandes_deja")}</dt><dd>{compte.demandes_deja}</dd></div> : null}
              </dl>
              <h3 className="k-h3">{t("telephones_titre")}</h3>
              <dl className="ki-nombres">
                <div><dt>{t("telephones.lus")}</dt><dd>{compte.tel_lus}</dd></div>
                <div><dt>{t("telephones.corriges")}</dt><dd>{compte.tel_corriges}</dd></div>
                <div><dt>{t("telephones.a_verifier")}</dt><dd>{compte.tel_a_verifier.length}</dd></div>
              </dl>
              <p className="k-note">{t("telephones_aide")}</p>
              {aVerifier.length ? (
                <details className="kc-details">
                  <summary className="kc-summary k-h3">{t("telephones.liste", { n: aVerifier.length })}</summary>
                  <ul className="ki-liste">
                    {aVerifier.slice(0, 500).map((x, j) => (
                      <li key={`${x.n}-${j}`}><TexteEntier texte={t("telephones.ligne", { n: x.n, nom: x.nom || t("sans_nom"), numero: x.numero })} /></li>
                    ))}
                  </ul>
                </details>
              ) : null}
              {compte.a_qualifier ? <p className="k-note">{t("apercu.a_qualifier", { n: compte.a_qualifier })}</p> : null}
              <p className="k-note">{t("apercu.consentement")}</p>

              {compte.doublons + compte.internes > 0 ? (
                <label className="k-field ki-champ">
                  <span className="k-lbl">{t("doublons_choix")}</span>
                  <select className="k-input" value={doublons} onChange={(e) => setDoublons(e.target.value === "ignorer" ? "ignorer" : "completer")}>
                    <option value="completer">{t("doublons.completer")}</option>
                    <option value="ignorer">{t("doublons.ignorer")}</option>
                  </select>
                  <span className="k-note">{t("doublons_aide")}</span>
                </label>
              ) : null}

              {compte.erreurs.length ? (
                <details className="kc-details">
                  <summary className="kc-summary k-h3">{t("apercu.erreurs_liste", { n: compte.erreurs.length })}</summary>
                  <ul className="ki-liste">
                    {compte.erreurs.slice(0, 300).map((r) =>
                      r.erreurs.map((e, j) => (
                        <li key={`${r.n}-${j}`}>{t("probleme", { n: r.n, colonne: colonneDe(e.champ), code: erreurTexte(e.code) })}</li>
                      )),
                    )}
                  </ul>
                </details>
              ) : null}
              {compte.avertissements.length ? (
                <details className="kc-details">
                  <summary className="kc-summary k-h3">{t("apercu.avertissements_liste", { n: compte.avertissements.length })}</summary>
                  <ul className="ki-liste">
                    {compte.avertissements.slice(0, 300).map((r) =>
                      r.avertissements.map((e, j) => (
                        <li key={`${r.n}-${j}`}>{t("probleme", { n: r.n, colonne: colonneDe(e.champ), code: erreurTexte(e.code) })}</li>
                      )),
                    )}
                  </ul>
                </details>
              ) : null}

              <div className="k-wrap">
                <BoutonFerme ferme={compte.nouveaux + compte.demandes + (doublons === "completer" ? compte.doublons + compte.internes + compte.deja : 0) === 0} cle="contacts.import_rien" enCours={enCours}>
                <button type="button" className="k-btn ki-principal" onClick={() => void importer()} disabled={enCours || compte.nouveaux + compte.demandes + (doublons === "completer" ? compte.doublons + compte.internes + compte.deja : 0) === 0}>
                  {genre === "demandes" ? t("importer_demandes", { n: compte.nouveaux, d: compte.demandes }) : t("importer_n", { n: compte.nouveaux })}
                </button>
                </BoutonFerme>
                <button type="button" className="k-btn k-btn-ghost" onClick={() => setEtape(2)}>{t("retour_colonnes")}</button>
              </div>
            </section>
          ) : null}

          {etape === 4 ? (
            <section className="k-section ki-bloc" aria-labelledby="ki-import">
              <h2 id="ki-import" className="k-h2">{t("etape_4_titre")}</h2>
              {avance ? (
                <div className="ki-avance">
                  <div className="k-progress" role="progressbar" aria-valuemin={0} aria-valuemax={avance.total} aria-valuenow={avance.fait} aria-label={t("avance_label")}>
                    <span style={{ width: `${avance.total ? Math.round((avance.fait / avance.total) * 100) : 100}%` }} />
                  </div>
                  <p className="k-note" role="status">{t("avance", { fait: avance.fait, total: avance.total })}</p>
                </div>
              ) : null}
              {bilan ? (
                <>
                  <p className="ki-resume">{bilan.interrompu || !bilan.cloture ? `${bilan.numero} · ${t("historique.statut.en_cours")}` : t("bilan_lot", { numero: bilan.numero })}</p>
                  <dl className="ki-nombres">
                    <div><dt>{t("bilan.crees")}</dt><dd>{bilan.crees}</dd></div>
                    <div><dt>{t("bilan.completes")}</dt><dd>{bilan.completes}</dd></div>
                    <div><dt>{t("bilan.ignores")}</dt><dd>{bilan.ignores}</dd></div>
                    {bilan.effaces ? <div><dt>{te("import_effaces")}</dt><dd>{bilan.effaces}</dd></div> : null}
                    <div><dt>{t("bilan.erreurs")}</dt><dd>{bilan.erreurs.length}</dd></div>
                    {genre === "demandes" ? <div><dt>{t("bilan.demandes")}</dt><dd>{bilan.demandes}</dd></div> : null}
                    {genre === "demandes" ? <div><dt>{t("bilan.demandes_deja")}</dt><dd>{bilan.demandes_deja}</dd></div> : null}
                    <div><dt>{t("telephones.corriges")}</dt><dd>{bilan.telephones.corriges}</dd></div>
                    <div><dt>{t("telephones.a_verifier")}</dt><dd>{bilan.telephones.a_verifier}</dd></div>
                  </dl>
                  {bilan.interrompu ? <p className="k-band k-band-orange" role="alert">{t("bilan_interrompu")}<ErreurExpliquee cle="contacts.import" suite /></p> : null}
                  {!bilan.interrompu && !bilan.cloture ? <p className="k-band k-band-jaune" role="alert">{t("cloture_ratee")}</p> : null}
                  {bilan.interrompu || !bilan.cloture ? (
                    <BoutonFerme enCours={enCours}><button type="button" className="k-btn ki-principal" style={{ alignSelf: "flex-start" }} disabled={enCours} onClick={() => void importer(true)}>{t("reprendre")}</button></BoutonFerme>
                  ) : null}
                  {bilan.erreurs.length ? (
                    <details className="kc-details">
                      <summary className="kc-summary k-h3">{t("apercu.erreurs_liste", { n: bilan.erreurs.length })}</summary>
                      <ul className="ki-liste">
                        {bilan.erreurs.slice(0, 300).map((e, j) => (
                          <li key={j}>{t("probleme", { n: e.n, colonne: e.colonne, code: erreurTexte(e.code) })}</li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                  <div className="k-wrap">
                    <Link href="/admin/contacts" className="k-btn ki-principal">{t("voir_contacts")}</Link>
                    <button type="button" className="k-btn k-btn-ghost" onClick={oublier}>{t("autre_fichier")}</button>
                    <a href={`#ki-lot-${bilan.lot}`} className="k-btn k-btn-ghost" onClick={() => setAnnulation(bilan.lot)}>{t("annuler_cet_import")}</a>
                  </div>
                </>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}

      <section className="k-section ki-bloc" id="ki-historique" aria-labelledby="ki-historique-titre">
        <h2 id="ki-historique-titre" className="k-h2">{t("historique.titre")}</h2>
        {lots.length ? (
          <ul className="ki-lots">
            {lots.map((l) => {
              const h = heureDe(l.cree_le);
              return (
                <li key={l.id} id={`ki-lot-${l.id}`} className="ki-lot">
                  <div className="ki-lot-tete">
                    <span className="kc-ref">{l.numero}</span>
                    <span className="k-note">{t("historique.le", { date: dateCourte(l.cree_le), heure: h ? `${h.h}:${h.mi}` : "" })}</span>
                    <StatutExplique statut={`contacts_import.${l.statut}`} compact><span className={`ki-statut ki-statut-${l.statut}`}>{t(`historique.statut.${l.statut}`)}</span></StatutExplique>
                  </div>
                  <p className="ki-lot-fichier">{l.fichier_nom ? <TexteEntier texte={l.fichier_nom} /> : t("historique.fichier_illisible")}</p>
                  <p className="k-note">
                    {t("historique.nombres", { lignes: l.lignes_total, crees: l.crees, completes: l.completes, ignores: l.ignores, erreurs: l.erreurs })}
                    {l.genre === "demandes" ? ` · ${t("historique.demandes", { n: l.demandes_creees })}` : ""}
                    {l.statut === "annule" ? ` · ${t("historique.annule", { supprimes: l.supprimes, gardes: l.gardes, date: dateCourte(l.annule_le) })}` : ""}
                  </p>
                  {l.statut !== "annule" && sql57 && sql59 && cle ? (
                    annulation === l.id ? (
                      <div className="ki-confirmer" role="group" aria-label={t("historique.confirmer_titre")}>
                        <p className="k-note">{t("historique.confirmer")}</p>
                        <div className="k-wrap">
                          <BoutonFerme enCours={enCours}><button type="button" className="k-btn kc-btn-rouge" onClick={() => void annuler(l.id)} disabled={enCours}>{t("historique.oui_annuler")}</button></BoutonFerme>
                          <button type="button" className="k-btn k-btn-ghost" onClick={() => setAnnulation(null)}>{t("historique.non")}</button>
                        </div>
                      </div>
                    ) : (
                      <BoutonFerme enCours={enCours}><button type="button" className="k-btn k-btn-ghost" onClick={() => setAnnulation(l.id)} disabled={enCours}>{t("annuler_cet_import")}</button></BoutonFerme>
                    )
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <ListeVide cle="contacts.imports" />
        )}
      </section>
    </div>
  );
}
