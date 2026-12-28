"use client";

// « Personnaliser le menu » (27 dec. 2026). Glisser-deposer avec @dnd-kit :
//   - souris : le deplacement commence apres 5 px ;
//   - doigt : court delai d'activation (200 ms) sur la poignee, pour ne pas
//     gener le defilement ;
//   - clavier : Espace ou Entree sur la poignee, fleches, Espace ou Entree
//     pour poser, Echap pour annuler, Tab bloque pendant le glisser ;
//     annonces en francais pour les lecteurs d'ecran.
// Au lacher, decisionLacher (lib/admin/menu-disposition.ts) decide seule :
// pointeur hors du rectangle de la liste ou aucune cible, la copie prise au
// debut du glisser revient ; sinon le deplacement est applique.
// On peut : reordonner les pages, deplacer une page dans un autre espace,
// reordonner les espaces, renommer un espace ou une page (clic sur le nom,
// 1 a 40 caracteres, texte brut, Entree valide, Echap annule), creer un
// groupe, supprimer un groupe cree (ses pages retournent dans leur espace
// d'origine), retablir le menu d'origine (avec confirmation). « Terminer »
// enregistre par l'action serveur (validation cote serveur, session admin).
// Le bloc fixe (securite, compte) n'est jamais ici. Renommer ou deplacer ne
// change jamais l'adresse d'une page.
import { useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  closestCenter,
  closestCorners,
  DndContext,
  KeyboardCode,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { GripVertical, Plus, RotateCcw, Trash2 } from "lucide-react";
import { PAGE_PAR_ID } from "@/components/admin/admin-menu";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import {
  annulerGlisser,
  completer,
  decisionLacher,
  deplacerPage,
  espaceDans,
  espaceVise,
  GROUPE_PERSO,
  lacherVise,
  nettoyerNom,
  NOM_MAX,
  nouveauGroupe,
  renommerEspace,
  renommerPage,
  rubriquesOrigine,
  sansMasquees,
  supprimerGroupe,
  versRubriques,
  type Disposition,
  type EspaceDispo,
  type Pointeur,
} from "@/lib/admin/menu-disposition";
import { useAdminNav } from "@/components/admin/AdminNavProvider";
import { useNomsMenu } from "@/components/admin/menu/noms";
import { enregistrerMenuAction } from "@/app/admin/menu-actions";

/** Transformation CSS d'un element en cours de deplacement (sans echelle). */
const deplacement = (t: { x: number; y: number } | null) => (t ? `translate3d(${Math.round(t.x)}px, ${Math.round(t.y)}px, 0)` : undefined);
const sorte = (id: UniqueIdentifier) => String(id).slice(0, 2);
const cle = (id: UniqueIdentifier) => String(id).slice(2);

/** Position a l'ecran d'un evenement souris ou doigt ; null pour le clavier. */
function coordonnees(e: Event | null): Pointeur {
  if (!e) return null;
  const doigts = (e as TouchEvent).touches?.length ? (e as TouchEvent).touches : (e as TouchEvent).changedTouches;
  if (doigts && doigts.length) return { x: doigts[0].clientX, y: doigts[0].clientY };
  const souris = e as MouseEvent;
  return typeof souris.clientX === "number" && typeof souris.clientY === "number" ? { x: souris.clientX, y: souris.clientY } : null;
}

/** Pages : la cible sous le pointeur, sinon la plus proche. Espaces : entre eux seulement. */
const collision: CollisionDetection = (args) => {
  if (sorte(args.active.id) === "e:") return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => sorte(c.id) === "e:") });
  const cibles = args.droppableContainers.filter((c) => sorte(c.id) !== "e:");
  const sous = pointerWithin({ ...args, droppableContainers: cibles });
  if (sous.length) {
    const pages = sous.filter((c) => sorte(c.id) === "p:");
    return pages.length ? pages : sous;
  }
  return closestCorners({ ...args, droppableContainers: cibles });
};

function ChampNom({
  valeur,
  etiquette,
  videPermis,
  onValider,
  onAnnuler,
}: {
  valeur: string;
  etiquette: string;
  videPermis: boolean;
  onValider: (nom: string) => void;
  onAnnuler: () => void;
}) {
  const t = useTranslations("admin_menu");
  const [texte, setTexte] = useState(valeur);
  const [erreur, setErreur] = useState(false);
  const aide = useId();
  const valable = (s: string) => (videPermis && !s.trim()) || nettoyerNom(s) !== null;
  return (
    <div className="km-edition">
      <input
        className="km-champ"
        value={texte}
        autoFocus
        maxLength={NOM_MAX}
        aria-label={etiquette}
        aria-describedby={aide}
        aria-invalid={erreur || undefined}
        onChange={(e) => {
          setTexte(e.target.value);
          setErreur(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            if (valable(texte)) onValider(texte);
            else setErreur(true);
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onAnnuler();
          }
        }}
        onBlur={() => (valable(texte) ? onValider(texte) : onAnnuler())}
      />
      <p id={aide} className="km-aide">
        {t("nom_aide")}
        {videPermis ? ` ${t("nom_aide_origine")}` : ""}
      </p>
      {erreur ? (
        <p className="km-erreur" role="alert">
          {t("nom_invalide")}
        </p>
      ) : null}
    </div>
  );
}

function LignePage({ id, nom, origine, enEdition, onEditer, onRenommer, onFin }: { id: string; nom: string; origine: string; enEdition: boolean; onEditer: () => void; onRenommer: (n: string) => void; onFin: () => void }) {
  const t = useTranslations("admin_menu");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: `p:${id}` });
  return (
    <li ref={setNodeRef} style={{ transform: deplacement(transform), transition }} className="km-perso-ligne" data-glisse={isDragging ? "" : undefined} data-menu-page={id}>
      <button ref={setActivatorNodeRef} type="button" className="km-icone-bouton km-poignee" {...attributes} {...listeners} aria-label={t("deplacer", { nom })}>
        <GripVertical className="km-icone" aria-hidden />
      </button>
      {enEdition ? (
        <ChampNom valeur={nom === origine ? "" : nom} etiquette={t("nom_champ", { nom })} videPermis onValider={(n) => { onRenommer(n); onFin(); }} onAnnuler={onFin} />
      ) : (
        <button type="button" className="km-nom-bouton" onClick={onEditer} aria-label={t("renommer", { nom })}>
          {nom}
          {nom !== origine ? <span className="km-sous-nom">{t("nom_origine", { nom: origine })}</span> : null}
        </button>
      )}
    </li>
  );
}

function BlocEspace({
  espace,
  nom,
  origine,
  noms,
  edition,
  setEdition,
  onChange,
}: {
  espace: EspaceDispo;
  nom: string;
  origine: string | null;
  noms: Record<string, string>;
  edition: string | null;
  setEdition: (v: string | null) => void;
  onChange: (f: (d: Disposition) => Disposition) => void;
}) {
  const t = useTranslations("admin_menu");
  const { nomOrigine } = useNomsMenu();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: `e:${espace.id}` });
  const { setNodeRef: setZone } = useDroppable({ id: `c:${espace.id}` });
  const perso = GROUPE_PERSO.test(espace.id);
  const fin = () => setEdition(null);
  return (
    <li ref={setNodeRef} style={{ transform: deplacement(transform), transition }} className="km-perso-espace" data-glisse={isDragging ? "" : undefined} data-menu-espace={espace.id}>
      <div className="km-perso-ligne">
        <button ref={setActivatorNodeRef} type="button" className="km-icone-bouton km-poignee" {...attributes} {...listeners} aria-label={t("deplacer_espace", { nom })}>
          <GripVertical className="km-icone" aria-hidden />
        </button>
        {edition === `e:${espace.id}` ? (
          <ChampNom
            valeur={origine !== null && nom === origine ? "" : nom}
            etiquette={t("nom_champ", { nom })}
            videPermis={!perso}
            onValider={(n) => {
              onChange((d) => renommerEspace(d, espace.id, n));
              fin();
            }}
            onAnnuler={fin}
          />
        ) : (
          <button type="button" className="km-nom-bouton km-nom-espace" onClick={() => setEdition(`e:${espace.id}`)} aria-label={t("renommer", { nom })}>
            {nom}
            {origine !== null && nom !== origine ? <span className="km-sous-nom">{t("nom_origine", { nom: origine })}</span> : null}
          </button>
        )}
        {perso ? (
          <button type="button" className="km-icone-bouton" onClick={() => onChange((d) => supprimerGroupe(d, espace.id))} aria-label={t("supprimer_groupe", { nom })}>
            <Trash2 className="km-icone" aria-hidden />
          </button>
        ) : null}
      </div>
      <SortableContext items={espace.pages.map((p) => `p:${p}`)} strategy={verticalListSortingStrategy}>
        <ul ref={setZone} className="km-perso-pages">
          {espace.pages.length === 0 ? <li className="km-vide">{t("groupe_vide")}</li> : null}
          {espace.pages.map((p) => (
            <LignePage
              key={p}
              id={p}
              nom={noms[p] ?? nomOrigine(p)}
              origine={nomOrigine(p)}
              enEdition={edition === `p:${p}`}
              onEditer={() => setEdition(`p:${p}`)}
              onRenommer={(n) => onChange((d) => renommerPage(d, p, n))}
              onFin={fin}
            />
          ))}
        </ul>
      </SortableContext>
    </li>
  );
}

export function MenuPersonnalisation() {
  const t = useTranslations("admin_menu");
  const tc = useTranslations("admin_complements");
  const { disposition, setDisposition, disponible, illisible, masquees, setPersonnalisation, brouillon: enCours, setBrouillon } = useAdminNav();
  const { nomOrigine } = useNomsMenu();
  // Le brouillon vit dans AdminNavProvider : fermer puis rouvrir le tiroir
  // du telephone le garde, jusqu'a Terminer ou Retablir.
  // Une disposition de l'ancien menu en six espaces est reprise en dix rubriques.
  const depart = () => sansMasquees(versRubriques(disposition), masquees);
  const brouillon = enCours ?? depart();
  const [edition, setEdition] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [etat, setEtat] = useState<"repos" | "envoi" | "echec" | "session">("repos");
  // Copie de la disposition prise au debut du glisser, rendue s'il est annule
  // ou lache hors du menu.
  const avantGlisser = useRef<Disposition | null>(null);
  // Disposition du moment pendant le glisser, tenue a jour sans attendre le
  // rendu de React : le lacher part toujours de la plus recente.
  const pendantGlisser = useRef<Disposition | null>(null);
  // Derniere position du pointeur (null : glisser au clavier).
  const pointeur = useRef<Pointeur>(null);
  // Liste du menu en personnalisation : son rectangle delimite « dans le menu ».
  const liste = useRef<HTMLUListElement | null>(null);
  // Ecouteurs poses le temps d'un glisser (pointeur ou touche Tab), retires
  // aussi si le menu disparait pendant un glisser.
  const finEcoute = useRef<(() => void) | null>(null);
  useEffect(() => () => finEcoute.current?.(), []);
  // Toute modification garde les pages reservees hors de la vue de qui n'a pas le role.
  const changer = (f: (d: Disposition) => Disposition) => setBrouillon((d) => sansMasquees(f(d ?? depart()), masquees));
  const remplacer = (d: Disposition) => setBrouillon(sansMasquees(d, masquees));

  const nomEspace = (e: EspaceDispo) => e.nom ?? (GROUPE_PERSO.test(e.id) ? "" : nomOrigine(e.id));
  const nomDe = (id: UniqueIdentifier): string => {
    const s = sorte(id);
    if (s === "p:") return brouillon.noms[cle(id)] ?? (PAGE_PAR_ID.has(cle(id)) ? nomOrigine(cle(id)) : "");
    const e = brouillon.espaces.find((x) => x.id === cle(id));
    return e ? nomEspace(e) : "";
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    // Au clavier, seuls Echap (annule) et Espace ou Entree (pose) terminent le
    // glisser ; Tab ne pose plus rien et reste bloque pendant le glisser.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: [KeyboardCode.Space, KeyboardCode.Enter], cancel: [KeyboardCode.Esc], end: [KeyboardCode.Space, KeyboardCode.Enter] },
    }),
  );

  const annonces: Announcements = {
    onDragStart: ({ active }) => t("dnd_pris", { nom: nomDe(active.id) }),
    onDragOver: ({ active, over }) => (over ? t("dnd_dessus", { nom: nomDe(active.id), cible: nomDe(over.id) }) : t("dnd_hors", { nom: nomDe(active.id) })),
    onDragEnd: ({ active }) => t("dnd_pose", { nom: nomDe(active.id) }),
    onDragCancel: ({ active }) => t("dnd_annule", { nom: nomDe(active.id) }),
  };

  /** Fin d'un glisser : retire les ecouteurs et oublie la copie. */
  const finir = () => {
    finEcoute.current?.();
    finEcoute.current = null;
    avantGlisser.current = null;
    pendantGlisser.current = null;
    pointeur.current = null;
  };

  const auDebut = ({ activatorEvent }: DragStartEvent) => {
    avantGlisser.current = brouillon;
    pendantGlisser.current = brouillon;
    setEdition(null);
    finEcoute.current?.();
    const depart = coordonnees(activatorEvent);
    pointeur.current = depart;
    if (depart) {
      // Souris ou doigt : derniere position du pointeur, a chaque mouvement.
      const suivre = (e: MouseEvent | TouchEvent) => {
        const p = coordonnees(e);
        if (p) pointeur.current = p;
      };
      document.addEventListener("mousemove", suivre, { capture: true, passive: true });
      document.addEventListener("touchmove", suivre, { capture: true, passive: true });
      finEcoute.current = () => {
        document.removeEventListener("mousemove", suivre, { capture: true });
        document.removeEventListener("touchmove", suivre, { capture: true });
      };
    } else {
      // Clavier : Tab bloque jusqu'a la pose (Espace, Entree) ou l'annulation (Echap).
      const bloquerTab = (e: KeyboardEvent) => {
        if (e.key !== "Tab") return;
        e.preventDefault();
        e.stopPropagation();
      };
      document.addEventListener("keydown", bloquerTab, { capture: true });
      finEcoute.current = () => document.removeEventListener("keydown", bloquerTab, { capture: true });
    }
  };

  // Page passee dans un autre espace pendant le survol (disposition tenue a
  // jour dans pendantGlisser, puis montree).
  const surDessus = ({ active, over }: DragOverEvent) => {
    const d = pendantGlisser.current;
    if (!d || !over || sorte(active.id) !== "p:") return;
    const page = cle(active.id);
    const de = espaceDans(d, page)?.id;
    const vers = espaceVise(d, over.id);
    if (!de || !vers || de === vers.id) return;
    const index = sorte(over.id) === "p:" ? vers.pages.indexOf(cle(over.id)) : vers.pages.length;
    const suivante = sansMasquees(deplacerPage(d, page, vers.id, index), masquees);
    pendantGlisser.current = suivante;
    setBrouillon(suivante);
  };

  // Lacher : la cible finale de l'evenement, la disposition la plus recente et
  // la derniere position du pointeur vont a decisionLacher, seule regle.
  const aLaFin = ({ active, over }: DragEndEvent) => {
    const copie = avantGlisser.current ?? brouillon;
    const courante = pendantGlisser.current ?? brouillon;
    const p = pointeur.current;
    const rect = liste.current?.getBoundingClientRect() ?? null;
    finir();
    remplacer(decisionLacher(copie, courante, p, rect, lacherVise(courante, active.id, over?.id ?? null)));
  };

  const aLAnnulation = () => {
    const copie = avantGlisser.current;
    finir();
    remplacer(annulerGlisser(copie, brouillon));
  };

  const terminer = async () => {
    if (!disponible) {
      setBrouillon(null);
      setPersonnalisation(false);
      return;
    }
    setEtat("envoi");
    try {
      const r = await enregistrerMenuAction(brouillon);
      if (r.ok) {
        setDisposition(completer(brouillon));
        setBrouillon(null);
        setPersonnalisation(false);
        return;
      }
      setEtat(r.raison === "session" ? "session" : "echec");
    } catch {
      setEtat("echec");
    }
  };

  const creerGroupe = () => {
    const id = `perso-${(Math.random().toString(36).slice(2) + "00000000").slice(0, 8)}`;
    changer((d) => nouveauGroupe(d, id, t("nouveau_groupe_nom")));
    setEdition(`e:${id}`);
  };

  return (
    <div className="km-corps" style={{ padding: 0 }} data-menu-personnalisation>
      {illisible ? (
        <p className="km-note km-note-forte" role="alert">
          {tc("menu_non_lu")}
        </p>
      ) : !disponible ? (
        <p className="km-note km-note-forte" role="status">
          {t("indisponible")}
          <span className="km-sous-nom">{t("indisponible_detail")}</span>
        </p>
      ) : null}
      <p className="km-note">{t("aide_perso")}</p>
      <DndContext
        sensors={sensors}
        collisionDetection={collision}
        accessibility={{ announcements: annonces, screenReaderInstructions: { draggable: t("dnd_consigne") } }}
        onDragStart={auDebut}
        onDragOver={surDessus}
        onDragEnd={aLaFin}
        onDragCancel={aLAnnulation}
      >
        <SortableContext items={brouillon.espaces.map((e) => `e:${e.id}`)} strategy={verticalListSortingStrategy}>
          <ul ref={liste} className="km-perso-liste">
            {brouillon.espaces.map((e) => (
              <BlocEspace
                key={e.id}
                espace={e}
                nom={nomEspace(e)}
                origine={GROUPE_PERSO.test(e.id) ? null : nomOrigine(e.id)}
                noms={brouillon.noms}
                edition={edition}
                setEdition={setEdition}
                onChange={changer}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <div className="km-boutons">
        <button type="button" className="km-bouton" onClick={creerGroupe}>
          <Plus className="km-icone" aria-hidden />
          {t("nouveau_groupe")}
        </button>
        <button type="button" className="km-bouton" onClick={() => setConfirmer(true)} aria-expanded={confirmer}>
          <RotateCcw className="km-icone" aria-hidden />
          {t("retablir")}
        </button>
      </div>
      {confirmer ? (
        <div className="km-note km-note-forte" role="alertdialog" aria-label={t("retablir")}>
          <p style={{ margin: "0 0 8px" }}>{t("retablir_question")}</p>
          <div className="km-boutons">
            <button
              type="button"
              className="km-bouton km-bouton-plein"
              autoFocus
              onClick={() => {
                remplacer(rubriquesOrigine());
                setEdition(null);
                setConfirmer(false);
              }}
            >
              {t("retablir_oui")}
            </button>
            <button type="button" className="km-bouton" onClick={() => setConfirmer(false)}>
              {t("retablir_non")}
            </button>
          </div>
        </div>
      ) : null}
      {etat === "echec" || etat === "session" ? (
        <p className="km-erreur" role="alert">
          {t(etat === "session" ? "echec_session" : "echec")}
        </p>
      ) : null}
      <BoutonFerme enCours={etat === "envoi"} className="ka-ferme-large">
        <button type="button" className="km-bouton km-bouton-plein km-bouton-large" onClick={terminer} disabled={etat === "envoi"} aria-busy={etat === "envoi"} data-menu-terminer>
          {etat === "envoi" ? t("enregistrement") : t("terminer")}
        </button>
      </BoutonFerme>
    </div>
  );
}
