"use client";

// Ordre d'affichage des biens (21 dec. 2026) : lignes a glisser (souris,
// appui long au doigt, clavier) ou a deplacer avec les boutons. Chaque
// deplacement est enregistre tout de suite. Aucun texte en dur (admin_ordre).
import { Fragment, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent, type Modifier } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Fenetre } from "@/app/admin/_k/Fenetre";
import { TexteEntier } from "@/components/ui/NomPropre";
import { LIMITE_ACCUEIL, LISTES_ORDRE, fermesALaFin, type LigneOrdre, type ListeOrdre, type SourceOrdre } from "@/lib/ordre-affichage";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { FERMES } from "@/lib/admin/aide/fermes";
import { AIDE } from "@/lib/admin/aide/libelles";
import { STATUS_BANNERS, type StatusBannerKind } from "@/lib/property-banner";
import type { ActionResult } from "@/lib/admin/action-result";
import { enregistrerOrdre, reinitialiserOrdre } from "../actions";

/** Duree du bouton « Annuler ». */
const DELAI_ANNULER_MS = 10_000;

/** Bandeaux expliques une fois au-dessus de la liste. */
const BANDEAUX = ["available", ...STATUS_BANNERS] as const;
const classeBandeau = (k: (typeof BANDEAUX)[number]) => (k === "available" ? "k-ok" : k === "under_compromise" ? "k-warn" : "k-na");

export type LigneVue = {
  cle: string;
  source: SourceOrdre;
  item_id: string;
  titre: string;
  ville: string;
  transaction: string | null;
  prix: string;
  banner: { kind: StatusBannerKind } | null;
  badge: string | null;
  photo: string | null;
};

type Props = { liste: ListeOrdre } & (
  | { etat: "inactif" }
  | { etat: "erreur"; motif: string }
  | { etat: "pret"; lignes: LigneVue[]; automatique: string[]; positions: LigneOrdre[] }
);

export function OrdreView(props: Props) {
  const t = useTranslations("admin_ordre");
  const { liste } = props;
  return (
    <div className="k-page">
      <Link href="/admin/properties" className="k-retour">
        <span className="k-retour-fleche" aria-hidden>←</span> {t("retour")}
      </Link>
      <header className="k-stack">
        <h1 className="k-h1"><TexteEntier texte={t("titre")} /></h1>
        <p className="k-sub"><TexteEntier texte={t("intro")} /></p>
      </header>
      <nav className="k-wrap" aria-label={t("titre")}>
        {LISTES_ORDRE.map((l) => (
          <Link key={l} href={`/admin/properties/ordre?liste=${l}`} className={`k-chip ko-onglet${l === liste ? " k-chip-on" : ""}`} aria-current={l === liste ? "page" : undefined}>
            <TexteEntier texte={t(`onglet_${l}`)} />
          </Link>
        ))}
      </nav>
      {props.etat === "inactif" ? (
        <p className="k-band k-band-jaune" role="status">{t("inactif")}</p>
      ) : props.etat === "erreur" ? (
        <>
          <p className="k-band k-band-orange" role="alert">{t("err_lecture", { motif: props.motif })}</p>
          <ErreurExpliquee cle="commun.lecture" suite />
        </>
      ) : (
        <ListeOrdonnee {...props} />
      )}
    </div>
  );
}

type Etat = { cles: string[]; positions: LigneOrdre[] };

const verticalSeulement: Modifier = ({ transform }) => ({ ...transform, x: 0 });

function ListeOrdonnee({ liste, lignes, automatique, positions }: Extract<Props, { etat: "pret" }>) {
  const t = useTranslations("admin_ordre");
  const tn = useTranslations("admin_notices");
  const parCle = new Map(lignes.map((l) => [l.cle, l]));
  const [etat, setEtat] = useState<Etat>({ cles: lignes.map((l) => l.cle), positions });
  const [annulable, setAnnulable] = useState<Etat | null>(null);
  const [message, setMessage] = useState<"enregistrement" | "enregistre" | "annule" | "automatique" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  // Enregistrements l'un apres l'autre : seul le dernier etat demande part.
  const file = useRef<Promise<void>>(Promise.resolve());
  const version = useRef(0);
  const confirme = useRef<Etat>(etat);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (minuterie.current) clearTimeout(minuterie.current); }, []);

  const places = new Set(etat.positions.map((p) => `${p.source}:${p.item_id}`));

  const appliquer = (suivant: Etat, fini: "enregistre" | "annule" | "automatique", retour: Etat | null) => {
    const n = ++version.current;
    if (minuterie.current) clearTimeout(minuterie.current);
    setEtat(suivant);
    setAnnulable(null);
    setErreur(null);
    setMessage("enregistrement");
    file.current = file.current.then(async () => {
      if (n !== version.current) return;
      let r: ActionResult;
      try {
        r = suivant.positions.length ? await enregistrerOrdre(liste, suivant.positions) : await reinitialiserOrdre(liste);
      } catch {
        r = { ok: false, error: tn("err_network") };
      }
      if (r.ok) confirme.current = suivant;
      if (n !== version.current) return;
      if (!r.ok) {
        // Refus : l'ecran revient au dernier ordre reellement enregistre.
        setEtat(confirme.current);
        setMessage(null);
        setErreur(r.error);
        return;
      }
      setMessage(fini);
      setAnnulable(retour);
      minuterie.current = setTimeout(() => {
        setMessage(null);
        setAnnulable(null);
      }, DELAI_ANNULER_MS);
    });
  };

  const deplacer = (de: number, vers: number) => {
    if (de < 0 || vers < 0 || vers >= etat.cles.length || de === vers) return;
    // Vendu et Loue repassent a la fin, comme sur le site.
    const cles = fermesALaFin(arrayMove(etat.cles, de, vers).map((c) => parCle.get(c)!)).map((l) => l.cle);
    if (cles.every((c, i) => c === etat.cles[i])) return;
    const nouvelles = cles.map((c, i) => ({ source: parCle.get(c)!.source, item_id: parCle.get(c)!.item_id, position: i + 1 }));
    appliquer({ cles, positions: nouvelles }, "enregistre", etat);
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const fin = ({ active, over }: DragEndEvent) => {
    if (over) deplacer(etat.cles.indexOf(String(active.id)), etat.cles.indexOf(String(over.id)));
  };
  const nomDe = (id: string | number) => parCle.get(String(id))?.titre ?? "";
  const rangDe = (id: string | number) => etat.cles.indexOf(String(id)) + 1;

  if (lignes.length === 0) return <ListeVide cle={`ordre.${liste}`} />;
  const bandeaux = BANDEAUX.filter((k) => lignes.some((l) => (l.banner?.kind ?? "available") === k));

  return (
    <section className="k-section">
      <div className="ko-tete">
        <div className="k-stack">
          <p className="k-sub"><strong>{t(`mode_${etat.positions.length ? "manuel" : "auto"}_${liste}`)}</strong></p>
          <p className="k-sub">{t("note_vendus")}</p>
          <p className="k-sub">{t("aide")}</p>
        </div>
        <BoutonFerme ferme={etat.positions.length === 0} cle="ordre.deja_automatique">
          <button type="button" className="k-btn k-btn-ghost" disabled={etat.positions.length === 0} onClick={() => setConfirmer(true)}>
            {t("reinitialiser")}
          </button>
        </BoutonFerme>
      </div>
      <p className="k-wrap">
        {bandeaux.map((k) => (
          <StatutExplique key={k} statut={`bien_bandeau.${k}`}><span className={classeBandeau(k)}>{t(`statut_${k}`)}</span></StatutExplique>
        ))}
      </p>

      <div className="ko-etat" role="status" aria-live="polite">
        {message ? <span className={message === "enregistrement" ? "k-sub" : "k-success"}>{t(`msg_${message}`)}</span> : null}
        {annulable ? (
          <button type="button" className="k-btn k-btn-sm" onClick={() => appliquer(annulable, "annule", null)}>{t("annuler")}</button>
        ) : null}
      </div>
      {erreur ? <p className="k-error" role="alert">{t("err_enregistrement", { motif: erreur })}</p> : null}
      {erreur ? <ErreurExpliquee cle="ordre.enregistrement" suite /> : null}

      <DndContext
        id={`ordre-${liste}`}
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[verticalSeulement]}
        onDragEnd={fin}
        accessibility={{
          screenReaderInstructions: { draggable: t("sr_aide") },
          announcements: {
            onDragStart: ({ active }) => t("sr_debut", { titre: nomDe(active.id), rang: rangDe(active.id) }),
            onDragOver: ({ active, over }) => (over ? t("sr_survol", { titre: nomDe(active.id), rang: rangDe(over.id) }) : undefined),
            onDragEnd: ({ active, over }) => t("sr_fin", { titre: nomDe(active.id), rang: rangDe((over ?? active).id) }),
            onDragCancel: ({ active }) => t("sr_annule", { titre: nomDe(active.id) }),
          },
        }}
      >
        <SortableContext items={etat.cles} strategy={verticalListSortingStrategy}>
          <ol className="ko-liste">
            {etat.cles.map((c, i) => (
              <Fragment key={c}>
                <Ligne ligne={parCle.get(c)!} rang={i + 1} total={etat.cles.length} nouveau={!places.has(c)} monter={() => deplacer(i, i - 1)} descendre={() => deplacer(i, i + 1)} />
                {liste === "accueil" && i + 1 === LIMITE_ACCUEIL ? (
                  <li className="ko-limite" data-limite-accueil><TexteEntier texte={t("limite_accueil")} /></li>
                ) : null}
              </Fragment>
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      <Fenetre ouverte={confirmer} titre={t("confirmer_titre")} onFermer={() => setConfirmer(false)}>
        <p className="k-sub">{t("confirmer_texte")}</p>
        <div className="k-wrap">
          <button
            type="button"
            className="k-btn"
            onClick={() => {
              setConfirmer(false);
              appliquer({ cles: automatique.filter((c) => parCle.has(c)), positions: [] }, "automatique", etat);
            }}
          >
            {t("confirmer_oui")}
          </button>
        </div>
      </Fenetre>
    </section>
  );
}

function Ligne({ ligne, rang, total, nouveau, monter, descendre }: { ligne: LigneVue; rang: number; total: number; nouveau: boolean; monter: () => void; descendre: () => void }) {
  const t = useTranslations("admin_ordre");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: ligne.cle });
  const statut = ligne.banner?.kind ?? "available";
  // La colonne des fleches est trop etroite pour une phrase : la raison est ecrite sous le titre du bien.
  const idRaison = useId();
  const ferme = total === 1 ? FERMES["ordre.seul"] : rang === 1 ? FERMES["ordre.premier"] : rang === total ? FERMES["ordre.dernier"] : null;
  return (
    <li
      ref={setNodeRef}
      className={`ko-ligne${isDragging ? " ko-ligne-prise" : ""}`}
      style={{ transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined, transition }}
      {...listeners}
    >
      <span className="ko-rang" aria-hidden>{rang}</span>
      <button type="button" ref={setActivatorNodeRef} className="ko-poignee" {...attributes} aria-label={t("poignee", { titre: ligne.titre })}>
        <GripVertical size={20} aria-hidden />
      </button>
      <span className="ko-photo">
        {ligne.photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- hote non garanti, comme AdminListCard
          <img src={ligne.photo} alt="" loading="lazy" decoding="async" draggable={false} />
        ) : (
          <span className="ko-sans-photo">{t("sans_photo")}</span>
        )}
      </span>
      <div className="ko-texte">
        <p className="ko-titre"><TexteEntier texte={ligne.titre} /></p>
        <p className="ko-ville"><TexteEntier texte={ligne.ville} />{ligne.transaction ? ` · ${ligne.transaction}` : ""}</p>
      </div>
      <p className="ko-prix valeur">{ligne.prix}</p>
      <div className="ko-marques">
        {nouveau ? <span className="k-todo">{t("nouveau")}</span> : null}
        <span className={classeBandeau(statut)}>{t(`statut_${statut}`)}</span>
        {ligne.source === "offmarket" ? <span className="k-fmt"><TexteEntier texte={t("badge_offmarket")} /></span> : null}
        {ligne.badge ? <span className="k-fmt">{t("badge", { badge: ligne.badge })}</span> : null}
        {ferme ? <span id={idRaison} role="note" className="ka-ferme-note"><strong>{AIDE.ferme}</strong> {ferme.raison} {ferme.ouvrir}</span> : null}
      </div>
      <div className="ko-boutons">
        <button type="button" className="ko-fleche" onClick={monter} disabled={rang === 1} aria-describedby={idRaison} data-raison-ecrite aria-label={t("monter", { titre: ligne.titre })}>
          <ArrowUp size={20} aria-hidden />
        </button>
        <button type="button" className="ko-fleche" onClick={descendre} disabled={rang === total} aria-describedby={idRaison} data-raison-ecrite aria-label={t("descendre", { titre: ligne.titre })}>
          <ArrowDown size={20} aria-hidden />
        </button>
      </div>
    </li>
  );
}
