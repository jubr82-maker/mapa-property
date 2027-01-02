"use client";

// Entrees du nouvel admin, les memes dans la barre laterale et dans la
// feuille « Tout piloter ». Rangement par glisser avec @dnd-kit, deja utilise
// par l'ancien menu :
//   - souris : on glisse directement une entree (apres 5 px) ;
//   - clavier et doigt : « Ranger le menu » montre une poignee par entree
//     (Espace pour prendre, fleches, Espace pour poser, Echap pour annuler).
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState, type MouseEvent, type MouseEventHandler, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { closestCenter, DndContext, KeyboardSensor, MouseSensor, TouchSensor, useDroppable, useSensor, useSensors, type Announcements, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { BookOpen, CalendarDays, Check, ChevronRight, Footprints, GripVertical, LayoutGrid, ListRestart, Pin, ShieldCheck, Sun } from "lucide-react";
import { PAGE_ALERTES_SECURITE, PAGE_PAR_ID, type MenuIcone } from "@/components/admin/admin-menu";
import { useAdminNav } from "@/components/admin/AdminNavProvider";
import { AdminLogoutButton } from "@/components/admin/AdminLogoutButton";
import { useNomsMenu } from "@/components/admin/menu/noms";
import { actives, ADRESSE_JOURNEE, cibleGroupe, deplacerEntree, ENTREE_PAR_ID, ENTREES, estRangementOrigine, groupeDeCible, GROUPES, lireEpingles, lireRangement, pagesDuReste, pastilleDe, type GroupeA27, type PastilleA27 } from "@/lib/admin2027/menu";
import { useA27 } from "./contexte";
import { CLE_EPINGLES, CLE_RANGEMENT, ecrireStockage, useStockage } from "./stockage";

const ICONES: Record<string, MenuIcone> = { briefing: Sun, agenda: CalendarDays };
const ICONES_LIENS: Record<string, MenuIcone> = { [ADRESSE_JOURNEE]: Sun,"/admin/premiers-pas": Footprints, "/admin/lexique": BookOpen };

/** Nombre en attente, toujours apres le nom : au bout de la ligne, a droite. Rien a compter : rien. */
function Pastille({ valeur }: { valeur: PastilleA27 | null }) {
  if (!valeur) return null;
  return (
    <span className="a27-case" aria-hidden>
      <span className="a27-pastille" data-urgent={valeur.urgent ? "" : undefined}>{valeur.nombre > 99 ? "99+" : valeur.nombre}</span>
    </span>
  );
}

function Lien({ href, icone: Icone, nom, actif, pastille }: { href: string; icone: MenuIcone; nom: string; actif: boolean; pastille: PastilleA27 | null }) {
  const t = useTranslations("admin_2027");
  const complet = pastille ? t(pastille.urgent ? "pastille_urgente" : "pastille", { nom, n: pastille.nombre }) : nom;
  return (
    <Link href={href} className="a27-entree" aria-current={actif ? "page" : undefined} aria-label={complet} title={complet} draggable={false}>
      <Icone className="a27-icone" aria-hidden />
      <span className="a27-entree-nom">{nom}</span>
      <Pastille valeur={pastille} />
    </Link>
  );
}

function EntreeRangeable({ id, nom, ranger, children }: { id: string; nom: string; ranger: boolean; children: ReactNode }) {
  const t = useTranslations("admin_menu");
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      className="a27-rangee"
      data-entree={id}
      data-glisse={isDragging ? "" : undefined}
      style={{ transform: transform ? `translate3d(0, ${Math.round(transform.y)}px, 0)` : undefined, transition }}
      onMouseDown={listeners?.onMouseDown as MouseEventHandler | undefined}
    >
      {ranger ? (
        <button ref={setActivatorNodeRef} type="button" className="a27-poignee" {...attributes} {...listeners} aria-label={t("deplacer", { nom })}>
          <GripVertical className="a27-icone" aria-hidden />
        </button>
      ) : null}
      {children}
    </li>
  );
}

/** Groupe sans entree : il reste visible, et une entree peut y revenir. */
function GroupeVide({ g }: { g: GroupeA27 }) {
  const t = useTranslations("admin_2027");
  const { setNodeRef, isOver } = useDroppable({ id: cibleGroupe(g) });
  return <p ref={setNodeRef} className="a27-groupe-vide" data-dessus={isOver ? "" : undefined}>{t("groupe_vide")}</p>;
}

/** Le clic qui suit un glisser ne doit pas ouvrir la page. Rend de quoi lever le blocage. */
function bloquerClic(): () => void {
  const stop = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", stop, { capture: true });
  return () => void setTimeout(() => window.removeEventListener("click", stop, { capture: true }), 60);
}

export function MenuA27({ surChoix }: { surChoix?: () => void }) {
  const t = useTranslations("admin_2027");
  const tm = useTranslations("admin_menu");
  const pathname = usePathname();
  const vueJournee = useSearchParams()?.get("vue") === "journee";
  const { counts, masquees, securite, compte } = useAdminNav();
  const { nomOrigine } = useNomsMenu();
  const coque = useA27()!;
  const brutRangement = useStockage(CLE_RANGEMENT);
  const brutEpingles = useStockage(CLE_EPINGLES);
  const rangement = useMemo(() => lireRangement(brutRangement), [brutRangement]);
  const epingles = useMemo(() => lireEpingles(brutEpingles), [brutEpingles]);
  const reste = useMemo(() => pagesDuReste(masquees), [masquees]);
  const [ranger, setRanger] = useState(false);
  const debloquer = useRef<(() => void) | null>(null);
  const { entree: active, page: pageActive } = actives(pathname, vueJournee);

  const capteurs = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const nomDe = (id: string | number) => {
    const g = groupeDeCible(String(id));
    return g ? t(`groupe_${g}`) : t(`entree_${String(id)}`);
  };
  const annonces: Announcements = {
    onDragStart: ({ active: a }) => tm("dnd_pris", { nom: nomDe(a.id) }),
    onDragOver: ({ active: a, over }) => (over ? tm("dnd_dessus", { nom: nomDe(a.id), cible: nomDe(over.id) }) : tm("dnd_hors", { nom: nomDe(a.id) })),
    onDragEnd: ({ active: a }) => tm("dnd_pose", { nom: nomDe(a.id) }),
    onDragCancel: ({ active: a }) => tm("dnd_annule", { nom: nomDe(a.id) }),
  };
  const commencer = () => {
    debloquer.current?.();
    debloquer.current = bloquerClic();
  };
  const finir = () => {
    debloquer.current?.();
    debloquer.current = null;
  };
  const poser = ({ active: a, over }: DragEndEvent) => {
    finir();
    if (over && over.id !== a.id) ecrireStockage(CLE_RANGEMENT, JSON.stringify(deplacerEntree(rangement, String(a.id), String(over.id))));
  };

  const groupe = (g: GroupeA27) =>
    !rangement[g].length ? (
      <div key={g} className="a27-groupe" data-groupe={g}>
        <p className="a27-groupe-nom">{t(`groupe_${g}`)}</p>
        <GroupeVide g={g} />
      </div>
    ) : (
      <div key={g} className="a27-groupe" data-groupe={g}>
        {g === "bas" ? null : <p className="a27-groupe-nom">{t(`groupe_${g}`)}</p>}
        <SortableContext items={rangement[g]} strategy={verticalListSortingStrategy}>
          <ul className="a27-entrees">
            {rangement[g].map((id) => {
              const x = ENTREE_PAR_ID.get(id)!;
              return (
                <EntreeRangeable key={id} id={id} nom={nomDe(id)} ranger={ranger}>
                  <Lien href={x.href} icone={ICONES[id] ?? PAGE_PAR_ID.get(x.page)!.icon} nom={nomDe(id)} actif={active === id} pastille={pastilleDe(x.pastilles, counts)} />
                </EntreeRangeable>
              );
            })}
          </ul>
        </SortableContext>
      </div>
    );

  const clesDuReste = reste.flatMap((r) => r.pages.flatMap((p) => p.pastille ?? [])).filter((k) => !ENTREES.some((x) => x.pastilles.includes(k)));
  const resteActif = pageActive !== null || reste.some((r) => r.liens.some((l) => l.href === pathname));
  const nomSecurite = tm(securite.etat === "ok" ? "securite_ok" : securite.etat === "alerte" ? "securite_alerte" : "securite_inconnu");

  return (
    <>
      <nav aria-label={t("navigation")} className="a27-menu" onClick={(e: MouseEvent) => ((e.target as Element).closest("a") ? surChoix?.() : undefined)}>
        <DndContext sensors={capteurs} collisionDetection={closestCenter} onDragStart={commencer} onDragCancel={finir} onDragEnd={poser} accessibility={{ announcements: annonces, screenReaderInstructions: { draggable: tm("dnd_consigne") } }}>
          {/* Un groupe vide par le rangement reste la, avec « vide ». */}
          {GROUPES.filter((g) => g !== "bas").map(groupe)}
          {epingles.length ? (
            <div className="a27-groupe" data-groupe="epingles">
              <p className="a27-groupe-nom">{t("groupe_epingles")}</p>
              <ul className="a27-entrees">
                {epingles.map((x) => (
                  <li key={x.href} className="a27-rangee">
                    <Lien href={x.href} icone={Pin} nom={t(x.href.startsWith("/admin/contacts/") ? "epingle_contact" : "epingle_bien", { reference: x.reference })} actif={pathname === x.href} pastille={null} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {/* Barre repliee seulement (icones seules) : les autres pages s'ouvrent
              dans la feuille « Tout piloter ». Ailleurs, « Le reste » suffit. */}
          <button type="button" className="a27-entree a27-ouvre-tout" onClick={coque.ouvrirTout} aria-haspopup="dialog" aria-label={t("tout_piloter")} title={t("tout_piloter")}>
            <LayoutGrid className="a27-icone" aria-hidden />
            <span className="a27-entree-nom">{t("tout_piloter")}</span>
            <Pastille valeur={pastilleDe(clesDuReste, counts)} />
          </button>
          <details className="a27-reste" key={resteActif ? pathname : "ferme"} open={resteActif}>
            <summary className="a27-entree" title={t("reste_aide")}>
              <ChevronRight className="a27-icone" aria-hidden />
              <span className="a27-entree-nom">{t("groupe_reste")}</span>
              <Pastille valeur={pastilleDe(clesDuReste, counts)} />
            </summary>
            <div className="a27-reste-corps">
              {reste.map((r) => (
                <div key={r.id} className="a27-groupe" data-reste={r.id}>
                  <p className="a27-groupe-nom">{r.nom}</p>
                  <ul className="a27-entrees">
                    {r.pages.map((p) => (
                      <li key={p.id} className="a27-rangee">
                        <Lien href={p.href} icone={p.icon} nom={nomOrigine(p.id)} actif={pageActive === p.id} pastille={p.pastille ? pastilleDe([p.pastille], counts) : null} />
                      </li>
                    ))}
                    {r.liens.map((l) => (
                      <li key={l.href} className="a27-rangee">
                        <Lien href={l.href} icone={ICONES_LIENS[l.href] ?? LayoutGrid} nom={l.nom} actif={l.href === ADRESSE_JOURNEE ? pathname === "/admin" && vueJournee : pathname === l.href} pastille={null} />
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </details>
          <div className="a27-bas">
            {groupe("bas")}
            <Lien href={PAGE_ALERTES_SECURITE} icone={ShieldCheck} nom={nomSecurite} actif={false} pastille={securite.alertes > 0 ? { nombre: securite.alertes, urgent: true } : null} />
            <button type="button" className="a27-entree a27-range" aria-pressed={ranger} onClick={() => setRanger((r) => !r)}>
              {ranger ? <Check className="a27-icone" aria-hidden /> : <GripVertical className="a27-icone" aria-hidden />}
              <span className="a27-entree-nom">{t(ranger ? "ranger_fini" : "ranger")}</span>
            </button>
            {ranger && !estRangementOrigine(rangement) ? (
              <button type="button" className="a27-entree a27-range" onClick={() => ecrireStockage(CLE_RANGEMENT, null)}>
                <ListRestart className="a27-icone" aria-hidden />
                <span className="a27-entree-nom">{t("ranger_origine")}</span>
              </button>
            ) : null}
          </div>
        </DndContext>
      </nav>
      <div className="a27-compte">
        <span>{compte}</span>
        <AdminLogoutButton />
      </div>
    </>
  );
}
