"use client";

// « Personnaliser le menu » (27 dec. 2026). Glisser-deposer avec @dnd-kit :
//   - souris : le deplacement commence apres 5 px ;
//   - doigt : court delai d'activation (200 ms) sur la poignee, pour ne pas
//     gener le defilement ;
//   - clavier : Espace ou Entree sur la poignee, fleches, Espace pour poser,
//     Echap pour annuler ; annonces en francais pour les lecteurs d'ecran.
// On peut : reordonner les pages, deplacer une page dans un autre espace,
// reordonner les espaces, renommer un espace ou une page (clic sur le nom,
// 1 a 40 caracteres, texte brut, Entree valide, Echap annule), creer un
// groupe, supprimer un groupe cree (ses pages retournent dans leur espace
// d'origine), retablir le menu d'origine (avec confirmation). « Terminer »
// enregistre par l'action serveur (validation cote serveur, session admin).
// Le bloc fixe (securite, compte) n'est jamais ici. Renommer ou deplacer ne
// change jamais l'adresse d'une page.
import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  closestCenter,
  closestCorners,
  DndContext,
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
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { GripVertical, Plus, RotateCcw, Trash2 } from "lucide-react";
import { PAGE_PAR_ID } from "@/components/admin/admin-menu";
import {
  completer,
  deplacerEspace,
  deplacerPage,
  dispositionOrigine,
  finGlisserPage,
  GROUPE_PERSO,
  nettoyerNom,
  NOM_MAX,
  nouveauGroupe,
  renommerEspace,
  renommerPage,
  sansMasquees,
  supprimerGroupe,
  type CibleGlisser,
  type Disposition,
  type EspaceDispo,
} from "@/lib/admin/menu-disposition";
import { useAdminNav } from "@/components/admin/AdminNavProvider";
import { useNomsMenu } from "@/components/admin/menu/noms";
import { enregistrerMenuAction } from "@/app/admin/menu-actions";

/** Transformation CSS d'un element en cours de deplacement (sans echelle). */
const deplacement = (t: { x: number; y: number } | null) => (t ? `translate3d(${Math.round(t.x)}px, ${Math.round(t.y)}px, 0)` : undefined);
const sorte = (id: UniqueIdentifier) => String(id).slice(0, 2);
const cle = (id: UniqueIdentifier) => String(id).slice(2);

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
  const { disposition, setDisposition, disponible, masquees, setPersonnalisation, brouillon: enCours, setBrouillon } = useAdminNav();
  const { nomOrigine } = useNomsMenu();
  // Le brouillon vit dans AdminNavProvider : fermer puis rouvrir le tiroir
  // du telephone le garde, jusqu'a Terminer ou Retablir.
  const depart = () => sansMasquees(disposition ?? dispositionOrigine(), masquees);
  const brouillon = enCours ?? depart();
  const [edition, setEdition] = useState<string | null>(null);
  const [confirmer, setConfirmer] = useState(false);
  const [etat, setEtat] = useState<"repos" | "envoi" | "echec" | "session">("repos");
  // Photo de la disposition prise au debut du glisser, rendue s'il est annule
  // ou lache hors du menu.
  const avantGlisser = useRef<Disposition | null>(null);
  // Toute modification garde les pages reservees hors de la vue de qui n'a pas le role.
  const changer = (f: (d: Disposition) => Disposition) => setBrouillon((d) => sansMasquees(f(d ?? depart()), masquees));
  const remplacer = (d: Disposition) => setBrouillon(sansMasquees(d, masquees));

  const nomEspace = (e: EspaceDispo) => e.nom ?? (GROUPE_PERSO.test(e.id) ? "" : nomOrigine(e.id));
  const espaceDe = (pageId: string) => brouillon.espaces.find((e) => e.pages.includes(pageId)) ?? null;
  /** Espace vise par une cible (page, zone d'un espace ou espace). */
  const espaceCible = (id: UniqueIdentifier): string | null => {
    const s = sorte(id);
    if (s === "p:") return espaceDe(cle(id))?.id ?? null;
    if (s === "c:" || s === "e:") return cle(id);
    return null;
  };
  const nomDe = (id: UniqueIdentifier): string => {
    const s = sorte(id);
    if (s === "p:") return brouillon.noms[cle(id)] ?? (PAGE_PAR_ID.has(cle(id)) ? nomOrigine(cle(id)) : "");
    const e = brouillon.espaces.find((x) => x.id === cle(id));
    return e ? nomEspace(e) : "";
  };

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const annonces: Announcements = {
    onDragStart: ({ active }) => t("dnd_pris", { nom: nomDe(active.id) }),
    onDragOver: ({ active, over }) => (over ? t("dnd_dessus", { nom: nomDe(active.id), cible: nomDe(over.id) }) : t("dnd_hors", { nom: nomDe(active.id) })),
    onDragEnd: ({ active }) => t("dnd_pose", { nom: nomDe(active.id) }),
    onDragCancel: ({ active }) => t("dnd_annule", { nom: nomDe(active.id) }),
  };

  // Page passee dans un autre espace pendant le glisser.
  const surDessus = ({ active, over }: DragOverEvent) => {
    if (!over || sorte(active.id) !== "p:") return;
    const page = cle(active.id);
    const de = espaceDe(page)?.id;
    const vers = espaceCible(over.id);
    if (!de || !vers || de === vers) return;
    const cible = brouillon.espaces.find((e) => e.id === vers);
    const index = sorte(over.id) === "p:" && cible ? cible.pages.indexOf(cle(over.id)) : (cible?.pages.length ?? 0);
    changer((d) => deplacerPage(d, page, vers, index));
  };
  const aLaFin = ({ active, over }: DragEndEvent) => {
    const avant = avantGlisser.current ?? brouillon;
    avantGlisser.current = null;
    if (sorte(active.id) === "e:") {
      // Espace lache hors du menu : rien ne bouge (photo d'avant le glisser).
      if (!over) return remplacer(avant);
      const vers = espaceCible(over.id);
      const index = brouillon.espaces.findIndex((e) => e.id === vers);
      if (vers && index >= 0) changer((d) => deplacerEspace(d, cle(active.id), index));
      return;
    }
    // Page : sans cible, la photo d'avant le glisser revient, meme si la page
    // a survole un autre espace ; sinon elle est posee a sa nouvelle place.
    const page = cle(active.id);
    const esp = espaceDe(page);
    let cible: CibleGlisser = null;
    if (over && esp) {
      const surPage = sorte(over.id) === "p:" && espaceDe(cle(over.id))?.id === esp.id;
      cible = { espace: esp.id, index: esp.pages.indexOf(surPage ? cle(over.id) : page) };
    }
    remplacer(finGlisserPage(avant, brouillon, page, cible));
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
      {!disponible ? (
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
        onDragStart={() => {
          avantGlisser.current = brouillon;
          setEdition(null);
        }}
        onDragOver={surDessus}
        onDragEnd={aLaFin}
        onDragCancel={() => {
          if (avantGlisser.current) remplacer(avantGlisser.current);
          avantGlisser.current = null;
        }}
      >
        <SortableContext items={brouillon.espaces.map((e) => `e:${e.id}`)} strategy={verticalListSortingStrategy}>
          <ul className="km-perso-liste">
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
                remplacer(dispositionOrigine());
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
      <button type="button" className="km-bouton km-bouton-plein km-bouton-large" onClick={terminer} disabled={etat === "envoi"} aria-busy={etat === "envoi"} data-menu-terminer>
        {etat === "envoi" ? t("enregistrement") : t("terminer")}
      </button>
    </div>
  );
}
