// Pilotage > Reglages des prix (A4 et A6, 27 dec. 2026) : ajustement par
// commune, ponderations par defaut, import des prix officiels, historique.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { CLE_RELANCE } from "@/lib/admin2027/briefing";
import { ADMIN_LOCALE, formatDateTime } from "@/lib/datetime";
import { ajustementCommune, CRITERES, DIVERS, MONTANTS, ponderationParDefaut, propositionsApprentissage } from "@/lib/estimation/avis";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { chargerHistorique, chargerReglages, derniersAvisValides, lirePrixImportes, listerImports } from "@/lib/estimation/avis-donnees";
import { libelleLigne, libelleOption, tEstimation } from "@/lib/estimation/avis-textes";
import { getLuxembourgPlaces } from "@/lib/estimation/coverage";
import { reperePrix } from "@/lib/estimation/prix-reference";
import { CLE_TARIF_TVA, CLES_TARIFS_HT, prixHt, tarifDe, tarifsDepuis } from "@/lib/estimation/tarifs-visite";
import { formatDecimal, formatPrice } from "@/lib/format/numbers";
import { supabaseService } from "@/lib/supabase-service";
import { ImportOfficiel } from "./_components/ImportOfficiel";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { Communes, Propositions, Valeurs, type GroupeReglages } from "./_components/Reglages";

export const dynamic = "force-dynamic";

const PARTIES = ["communes", "criteres", "visite", "import", "historique"] as const;

export default async function ReglagesPrixPage({ searchParams }: { searchParams: Promise<{ partie?: string }> }) {
  await requireAdminPage();
  const { partie: demandee } = await searchParams;
  const partie = PARTIES.find((p) => p === demandee) ?? "communes";
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_prix" });
  const ta = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_2027" });
  const te = tEstimation("fr");
  const sb = supabaseService();
  const [{ reglages, disponible, panne }, avis] = await Promise.all([chargerReglages(sb), derniersAvisValides(sb)]);
  // Reglages illisibles : jamais les valeurs d'origine a leur place (I91).
  if (panne) return <><AidePage route="/admin/reglages-prix" /><LectureImpossible /></>;
  const propositions = propositionsApprentissage(avis ?? [], reglages).map((p) => ({ ...p, libelle: libelleLigne(te, p) }));

  const signe = (n: number, unite: string) => `${n > 0 && unite === "%" ? "+" : ""}${unite === "€" ? formatPrice(n, ADMIN_LOCALE) : `${formatDecimal(n, ADMIN_LOCALE)}\u00a0%`}`;
  const nomReglage = (genre: string, cle: string) => {
    if (genre === "commune") return cle;
    if (genre === "ponderation") return libelleLigne(te, { critere: cle.slice(0, cle.indexOf(".")), option: cle.slice(cle.indexOf(".") + 1) });
    return t.has(`${genre}_${cle}`) ? t(`${genre}_${cle}`) : cle;
  };

  let contenu: React.ReactNode;
  if (partie === "communes") {
    const imports = await lirePrixImportes(sb);
    const noms = [...new Set(getLuxembourgPlaces().map((p) => p.commune))].sort((a, b) => a.localeCompare(b, "fr"));
    const communes = !imports ? null : noms.map((commune) => {
      const a = reperePrix("appartement", commune, undefined, { imports }).principal;
      const m = reperePrix("maison", commune, undefined, { imports }).principal;
      return { commune, ajustement: ajustementCommune(commune, reglages), appartement: a.nature === "national" ? null : a.prixCalcul, maison: m.genre === "maison" ? m.prixCalcul : null };
    });
    contenu = communes ? <Communes communes={communes} disponible={disponible} /> : <LectureImpossible />;
  } else if (partie === "criteres") {
    const groupes: GroupeReglages[] = [
      { titre: t("general"), lignes: Object.keys(DIVERS).map((cle) => ({ genre: "divers" as const, cle, libelle: t(`divers_${cle}`), unite: "%", valeur: reglages.divers[cle] ?? DIVERS[cle as keyof typeof DIVERS] })) },
      { titre: t("montants"), lignes: Object.keys(MONTANTS).map((cle) => ({ genre: "montant" as const, cle, libelle: t(`montant_${cle}`), unite: "€", valeur: reglages.montants[cle] ?? MONTANTS[cle] })) },
      ...Object.entries(CRITERES).map(([critere, options]) => ({
        titre: te(`critere.${critere}`),
        lignes: Object.keys(options).map((option) => ({ genre: "ponderation" as const, cle: `${critere}.${option}`, libelle: libelleOption(te, critere, option), unite: "%", valeur: ponderationParDefaut(critere, option, reglages) })),
      })),
    ];
    contenu = <Valeurs groupes={groupes} disponible={disponible} titre={t("criteres_titre")} aide={t("criteres_aide")} />;
  } else if (partie === "visite") {
    // Une valeur absente reste vide : le site n'a aucun tarif de secours.
    const tva = reglages.divers[CLE_TARIF_TVA] ?? null;
    const lisibles = tarifsDepuis(reglages) !== null;
    const ht = CLES_TARIFS_HT.map((cle) => [cle, reglages.montants[cle] ?? null] as const);
    contenu = (
      <>
        {!lisibles ? <p className="kn-bandeau kn-bandeau-alerte" role="alert" data-tarifs-illisibles><TexteEntier texte={t("visite_illisible")} /></p> : null}
        <div className="kn-bloc">
          <h2 className="kn-h2">{t("visite_montres")}</h2>
          <ul className="kn-lignes">
            {ht.map(([cle, montant]) => (
              <li key={cle} className="kn-longue"><p>{t(`montant_${cle}`)}</p><p className="kn-valeur kn-fort">{lisibles ? prixHt(tarifDe(montant!, tva!), ADMIN_LOCALE) : t("visite_sur_demande")}</p></li>
            ))}
            <li className="kn-longue"><p>{t("visite_autres")}</p><p className="kn-valeur kn-fort">{t("visite_devis")}</p></li>
          </ul>
        </div>
        <Valeurs
          titre={t("visite_titre")}
          aide={t("visite_aide")}
          disponible={disponible}
          groupes={[
            { titre: t("visite_groupe_ht"), lignes: ht.map(([cle, valeur]) => ({ genre: "montant" as const, cle, libelle: t(`montant_${cle}`), unite: "€", valeur, pas: 10 })) },
            { titre: t("visite_groupe_tva"), lignes: [{ genre: "divers" as const, cle: CLE_TARIF_TVA, libelle: t("divers_visite_tva"), unite: "%", valeur: tva }] },
          ]}
        />
      </>
    );
  } else if (partie === "import") {
    const imports = await listerImports(sb);
    contenu = (
      <>
        <ImportOfficiel disponible={disponible} />
        <div className="kn-bloc">
          <h2 className="kn-h2">{t("imports_titre")}</h2>
          {!imports ? <LectureImpossible /> : imports.length ? (
            <ul className="kn-lignes">
              {imports.map((i) => (
                <li key={i.id}>
                  <div><p className="kn-fort">{t(`genre_${i.genre}`)}, {i.periode}</p><p className="kn-note">{t("import_ligne", { source: i.source, fichier: i.fichier ?? "" })}</p></div>
                  <p className="kn-valeur">{t("import_nombre", { n: i.nombre, date: formatDateTime(i.importe_le, ADMIN_LOCALE) })}</p>
                </li>
              ))}
            </ul>
          ) : <ListeVide cle="prix.imports" />}
          <p className="kn-note">{t("licence")}</p>
          <p><Link className="kn-a" href="/admin/estimations/prix-annonces">{t("lien_annonces")}</Link></p>
        </div>
      </>
    );
  } else {
    const historique = await chargerHistorique(sb);
    contenu = (
      <div className="kn-bloc">
        <h2 className="kn-h2">{t("historique_titre")}</h2>
        {!historique ? <LectureImpossible /> : historique.length ? (
          <ul className="kn-lignes">
            {historique.map((h) => {
              // Nombre de jours avant une relance (Reglages du nouvel admin) : pas un pourcentage.
              const relance = h.genre === "divers" && h.cle === CLE_RELANCE;
              const ecrire = (n: number) => (relance ? ta("jours", { n }) : signe(n, h.genre === "montant" ? "€" : "%"));
              return (
                <li key={h.id} className="kn-longue">
                  <div><p className="kn-fort">{relance ? ta("seuil_titre") : nomReglage(h.genre, h.cle)}</p><p className="kn-note">{formatDateTime(h.change_le, ADMIN_LOCALE)}{h.motif ? `. ${h.motif}` : ""}</p></div>
                  <p className="kn-valeur">{t("historique_ligne", { avant: h.ancienne === null ? t("historique_vierge") : ecrire(h.ancienne), apres: ecrire(h.nouvelle) })}</p>
                </li>
              );
            })}
          </ul>
        ) : <ListeVide cle="prix.historique" />}
      </div>
    );
  }

  return (
    <>
    <AidePage route="/admin/reglages-prix" />
    <div className="kn-page">
      <header className="kn-pile">
        <h1 className="kn-h1">{t("titre")}</h1>
        <p>{t("intro")}</p>
      </header>
      {!disponible ? <p className="kn-bandeau"><TexteEntier texte={t("erreur_sql70")} /></p> : null}
      {avis ? <Propositions propositions={propositions} /> : <LectureImpossible />}
      <nav className="kn-rang" aria-label={t("parties")}>
        {PARTIES.map((p) => (
          <Link key={p} href={`/admin/reglages-prix?partie=${p}`} className={`kn-btn${p === partie ? "" : " kn-btn-2"}`} aria-current={p === partie ? "page" : undefined}>{t(`partie_${p}`)}</Link>
        ))}
      </nav>
      {contenu}
    </div>
    </>
  );
}
