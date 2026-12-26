"use client";

// Menu de l'admin en six espaces (27 dec. 2026), meme contenu dans la barre
// laterale (ordinateur) et dans le tiroir du telephone :
//   1. « Rechercher partout » (raccourci Cmd+K sur Mac, Ctrl+K ailleurs) :
//      cherche dans les noms des pages (noms d'origine et noms choisis) et y
//      mene directement. Aucune donnee de client n'est cherchee ;
//   2. les espaces : seul celui de la page en cours est ouvert ; espace et
//      page en cours en cuivre sur sapin ; pastilles « en attente » sur la
//      page et leur somme sur l'espace ;
//   3. « Personnaliser le menu » (MenuPersonnalisation) ;
//   4. bloc fixe, jamais deplacable ni masquable, dans son propre repere
//      de navigation : voyant de securite et connexion precedente du compte
//      connecte (lien vers /admin/alertes-securite), puis le bouton au nom
//      de l'administrateur connecte, « Compte et securite », et ses sept pages.
// Couleurs et tailles : app/admin/admin-menu.css (palette fixe, AA).
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight, Search, SlidersHorizontal, UserRound } from "lucide-react";
import { MENU_COMPTE, PAGE_ALERTES_SECURITE, pageCourante, type MenuPage } from "@/components/admin/admin-menu";
import { chercherPages, type EntreeRecherche } from "@/lib/admin/menu-disposition";
import { useNomsMenu } from "@/components/admin/menu/noms";
import { useAdminNav } from "@/components/admin/AdminNavProvider";
import { NavBadge } from "@/components/admin/NavBadge";
import { MenuPersonnalisation } from "@/components/admin/menu/MenuPersonnalisation";
import { formatDateTime } from "@/lib/datetime";

const somme = (counts: Record<string, number>, pages: readonly Pick<MenuPage, "pastille">[]) =>
  pages.reduce((n, p) => n + (p.pastille ? Math.max(0, counts[p.pastille] ?? 0) : 0), 0);

const pasDeMac = () => false;
const estMac = () => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
const rien = () => () => undefined;

// ------------------------------------------------------------- recherche

function RechercheMenu({ entrees, focus }: { entrees: EntreeRecherche[]; focus?: boolean }) {
  const t = useTranslations("admin_menu");
  const router = useRouter();
  const id = useId();
  const champ = useRef<HTMLInputElement | null>(null);
  const [q, setQ] = useState("");
  const [actif, setActif] = useState(0);
  const mac = useSyncExternalStore(rien, estMac, pasDeMac);
  const touches = mac ? t("raccourci_mac") : t("raccourci_autre");
  const resultats = useMemo(() => chercherPages(entrees, q).slice(0, 8), [entrees, q]);
  const ouvert = q.trim().length > 0;

  // Cmd+K ou Ctrl+K : place le curseur dans ce champ s'il est visible
  // (barre laterale sur ordinateur, tiroir ouvert sur telephone).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "k" || e.altKey || e.shiftKey) return;
      const el = champ.current;
      if (!el || el.offsetParent === null) return;
      e.preventDefault();
      el.focus();
      el.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (focus) champ.current?.focus();
  }, [focus]);

  const aller = (href: string) => {
    setQ("");
    router.push(href);
  };

  return (
    <div className="km-recherche" data-menu-recherche>
      <label htmlFor={`${id}-champ`} className="km-recherche-etiquette">
        <span>{t("recherche")}</span>
        <kbd className="km-kbd" aria-hidden>{touches}</kbd>
        <span className="km-sr">{t("recherche_raccourci", { touches })}</span>
      </label>
      <div className="km-recherche-boite">
        <Search className="km-recherche-icone" aria-hidden />
        <input
          ref={champ}
          id={`${id}-champ`}
          type="search"
          className="km-champ km-champ-cherche"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={ouvert && resultats.length > 0}
          aria-controls={`${id}-liste`}
          aria-describedby={`${id}-aide`}
          aria-activedescendant={ouvert && resultats[actif] ? `${id}-r${actif}` : undefined}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActif(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && resultats.length) {
              e.preventDefault();
              setActif((a) => (a + 1) % resultats.length);
            } else if (e.key === "ArrowUp" && resultats.length) {
              e.preventDefault();
              setActif((a) => (a - 1 + resultats.length) % resultats.length);
            } else if (e.key === "Enter" && resultats[actif]) {
              e.preventDefault();
              aller(resultats[actif].href);
            } else if (e.key === "Escape" && q) {
              e.preventDefault();
              e.stopPropagation();
              setQ("");
            }
          }}
        />
      </div>
      <p id={`${id}-aide`} className="km-sr">{t("recherche_aide")}</p>
      <ul id={`${id}-liste`} role="listbox" aria-label={t("recherche")} className="km-resultats" hidden={!ouvert || resultats.length === 0}>
        {resultats.map((r, i) => (
          <li key={r.id} role="presentation">
            <Link
              id={`${id}-r${i}`}
              role="option"
              aria-selected={i === actif}
              href={r.href}
              className="km-resultat"
              onClick={() => setQ("")}
              onMouseEnter={() => setActif(i)}
            >
              <span>{r.noms[0]}</span>
              {r.noms[1] && r.noms[1] !== r.noms[0] ? <span className="km-resultat-detail">{t("nom_origine", { nom: r.noms[1] })}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
      <p role="status" className={ouvert && resultats.length === 0 ? "km-aide" : "km-sr"}>
        {ouvert ? (resultats.length ? t("recherche_resultats", { count: resultats.length }) : t("recherche_aucun")) : ""}
      </p>
    </div>
  );
}

// --------------------------------------------------------------- espaces

function LienPage({ page, nom, actif, count }: { page: MenuPage; nom: string; actif: boolean; count: number | undefined }) {
  const Icon = page.icon;
  return (
    <li data-menu-page={page.id}>
      <Link href={page.href} aria-current={actif ? "page" : undefined} className="km-lien">
        <Icon className="km-icone" aria-hidden />
        <span className="km-nom">{nom}</span>
        <NavBadge count={count} />
      </Link>
    </li>
  );
}

function EspacesMenu({ courante }: { courante: MenuPage | null }) {
  const { espaces, counts } = useAdminNav();
  const { nomEspace, nomOrigine } = useNomsMenu();
  const pathname = usePathname();
  const id = useId();
  const espaceCourant = espaces.find((e) => e.pages.some((p) => p.page.id === courante?.id))?.id ?? null;
  const [ouverts, setOuverts] = useState<ReadonlySet<string>>(() => new Set(espaceCourant ? [espaceCourant] : []));
  // A chaque changement de page : seul l'espace de la page en cours reste ouvert.
  const [vuPour, setVuPour] = useState(pathname);
  if (vuPour !== pathname) {
    setVuPour(pathname);
    setOuverts(new Set(espaceCourant ? [espaceCourant] : []));
  }
  const basculer = (e: string) =>
    setOuverts((o) => {
      const n = new Set(o);
      if (n.has(e)) n.delete(e);
      else n.add(e);
      return n;
    });

  return (
    <ul className="km-espaces">
      {espaces.map((e) => {
        const ouvert = ouverts.has(e.id);
        return (
          <li key={e.id} data-menu-espace={e.id}>
            <button
              type="button"
              className="km-espace-titre"
              aria-expanded={ouvert}
              aria-controls={`${id}-${e.id}`}
              data-courant={e.id === espaceCourant ? "" : undefined}
              onClick={() => basculer(e.id)}
            >
              <ChevronRight className="km-chevron" aria-hidden />
              <span className="km-nom">{nomEspace(e)}</span>
              <NavBadge count={somme(counts, e.pages.map((p) => p.page))} />
            </button>
            <ul id={`${id}-${e.id}`} className="km-pages" hidden={!ouvert}>
              {e.pages.map((p) => (
                <LienPage key={p.page.id} page={p.page} nom={p.nom ?? nomOrigine(p.page.id)} actif={p.page.id === courante?.id} count={p.page.pastille ? counts[p.page.pastille] : undefined} />
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

// ------------------------------------------------------------- bloc fixe

function BlocFixe({ courante }: { courante: MenuPage | null }) {
  const t = useTranslations("admin_menu");
  const { securite, counts, compte } = useAdminNav();
  const { nomOrigine } = useNomsMenu();
  const pathname = usePathname();
  const id = useId();
  const compteCourant = MENU_COMPTE.some((p) => p.id === courante?.id);
  const [ouvert, setOuvert] = useState(compteCourant);
  const [vuPour, setVuPour] = useState(pathname);
  if (vuPour !== pathname) {
    setVuPour(pathname);
    setOuvert(compteCourant);
  }
  const titre = securite.etat === "ok" ? t("securite_ok") : securite.etat === "alerte" ? t("securite_alerte") : t("securite_inconnu");
  const precedente = securite.precedente
    ? t("precedente_connexion", { appareil: securite.precedente.appareil ?? t("appareil_inconnu"), heure: formatDateTime(securite.precedente.le) })
    : t("precedente_aucune");

  // Liens du bloc fixe dans leur propre repere de navigation.
  return (
    <nav className="km-fixe" aria-label={t("navigation_compte")} data-menu-fixe>
      <Link href={PAGE_ALERTES_SECURITE} className="km-voyant" data-etat={securite.etat} data-menu-voyant>
        <span className="km-point" data-etat={securite.etat} aria-hidden />
        <span>
          <span className="km-voyant-titre">{titre}</span>
          {securite.etat === "alerte" ? <span className="km-voyant-detail">{t("securite_alertes", { count: securite.alertes })}</span> : null}
          <span className="km-voyant-detail">{precedente}</span>
        </span>
      </Link>
      <button
        type="button"
        className="km-bouton km-bouton-large km-compte"
        aria-expanded={ouvert}
        aria-controls={`${id}-compte`}
        data-menu-compte
        onClick={() => setOuvert((o) => !o)}
      >
        <UserRound className="km-icone" aria-hidden />
        <span className="km-nom">{compte ? t("compte_bouton", { nom: compte }) : t("compte_bouton_seul")}</span>
        <NavBadge count={somme(counts, MENU_COMPTE)} />
        <ChevronRight className="km-chevron" aria-hidden />
      </button>
      <ul id={`${id}-compte`} className="km-pages" hidden={!ouvert}>
        {MENU_COMPTE.map((p) => (
          <LienPage key={p.id} page={p} nom={nomOrigine(p.id)} actif={p.id === courante?.id} count={p.pastille ? counts[p.pastille] : undefined} />
        ))}
      </ul>
    </nav>
  );
}

// ------------------------------------------------------------------ menu

export function AdminMenu({ focusRecherche = false }: { focusRecherche?: boolean }) {
  const t = useTranslations("admin_menu");
  const pathname = usePathname();
  const { espaces, personnalisation, setPersonnalisation } = useAdminNav();
  const { nomOrigine } = useNomsMenu();
  const courante = pageCourante(pathname);
  const entrees = useMemo<EntreeRecherche[]>(
    () => [
      ...espaces.flatMap((e) => e.pages.map((p) => ({ id: p.page.id, href: p.page.href, noms: [p.nom ?? nomOrigine(p.page.id), nomOrigine(p.page.id)] }))),
      ...MENU_COMPTE.map((p) => ({ id: p.id, href: p.href, noms: [nomOrigine(p.id)] })),
    ],
    [espaces, nomOrigine],
  );

  return (
    <div className="km-corps">
      <RechercheMenu entrees={entrees} focus={focusRecherche} />
      <nav aria-label={t("navigation")}>{personnalisation ? <MenuPersonnalisation /> : <EspacesMenu courante={courante} />}</nav>
      <div className="km-bas">
        {personnalisation ? null : (
          <button type="button" className="km-bouton km-bouton-large" onClick={() => setPersonnalisation(true)} data-menu-personnaliser>
            <SlidersHorizontal className="km-icone" aria-hidden />
            <span className="km-nom">{t("personnaliser")}</span>
          </button>
        )}
        <BlocFixe courante={courante} />
        <p className="km-version">{t("version", { year: new Date().getFullYear() })}</p>
      </div>
    </div>
  );
}
