"use client";

// « Rechercher ou agir » (Ctrl K) : pages de l'admin, actions courantes, et
// fiches par reference ou par nom. Aucune IA. Les fiches sont cherchees par le
// serveur, apres la garde de l'admin ; rien n'est garde sur l'appareil.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { X } from "lucide-react";
import { chercherFichesAction, type FicheTrouvee } from "@/app/admin/recherche-actions";
import { MENU_TOUTES } from "@/components/admin/admin-menu";
import { useAdminNav } from "@/components/admin/AdminNavProvider";
import { useNomsMenu } from "@/components/admin/menu/noms";
import { useRechercheDifferee } from "@/components/admin/useRechercheDifferee";
import { chercherPages, type EntreeRecherche } from "@/lib/admin/menu-disposition";
import { ACTIONS, ADRESSE_GESTION_BIENS, ADRESSE_JOURNEE, ADRESSE_LISTE_CONTACTS, ENTREES } from "@/lib/admin2027/menu";
import { ficheEnPremier } from "@/lib/admin2027/recherche";
import { Fenetre27, type FermerFenetre } from "./Fenetre27";

type Resultat = { cle: string; href: string; nom: string; detail?: string };
type Reponse = { q: string; lignes: FicheTrouvee[]; panne: boolean };

export function Recherche({ surFermeture }: { surFermeture: () => void }) {
  const t = useTranslations("admin_2027");
  const router = useRouter();
  const id = useId();
  const fenetre = useRef<FermerFenetre | null>(null);
  const liste = useRef<HTMLDivElement | null>(null);
  const { masquees, recherche } = useAdminNav();
  const { nomOrigine } = useNomsMenu();
  const [q, setQ] = useState("");
  // Cle du resultat choisi, jamais sa position : des fiches qui arrivent au-dessus ne changent pas le choix.
  const [choisi, setChoisi] = useState<string | null>(null);
  const [fiches, setFiches] = useState<Reponse>({ q: "", lignes: [], panne: false });
  const demande = useRef("");

  const chercher = useRechercheDifferee((valeur) => {
    const v = valeur.trim();
    demande.current = v;
    if (v.length < 2) return;
    chercherFichesAction(v)
      .then((r): Reponse => (r.ok ? { q: v, lignes: r.fiches, panne: r.incomplet } : { q: v, lignes: [], panne: true }))
      .catch((): Reponse => ({ q: v, lignes: [], panne: true }))
      // Une reponse en retard ne remplace pas la recherche en cours.
      .then((r) => (demande.current === v ? setFiches(r) : undefined));
  });

  const entrees = useMemo<EntreeRecherche[]>(
    () => [
      ...ENTREES.map((x) => ({ id: `a27:${x.id}`, href: x.href, noms: [t(`entree_${x.id}`)] })),
      { id: "a27:journee", href: ADRESSE_JOURNEE, noms: [nomOrigine("auj.journee")] },
      { id: "a27:gestion-biens", href: ADRESSE_GESTION_BIENS, noms: [t("biens_gestion")] },
      { id: "a27:liste-contacts", href: ADRESSE_LISTE_CONTACTS, noms: [t("contacts_gestion")] },
      ...MENU_TOUTES.filter((p) => !masquees.includes(p.id) && !ENTREES.some((x) => x.href === p.href)).map((p) => ({ id: p.id, href: p.href, noms: [nomOrigine(p.id)] })),
      ...recherche,
    ],
    [t, masquees, nomOrigine, recherche],
  );
  const actions = useMemo<EntreeRecherche[]>(() => ACTIONS.map((a) => ({ id: a.id, href: a.href, noms: [t(`action_${a.id}`)] })), [t]);

  const v = q.trim();
  const trouvees = v.length >= 2 && fiches.q === v ? fiches.lignes : [];
  const sectionFiches = { nom: t("chercher_fiches"), lignes: trouvees.map((f): Resultat => ({ cle: f.href, href: f.href, nom: f.nom || f.reference, detail: t(f.genre === "contact" ? "epingle_contact" : "epingle_bien", { reference: f.reference }) })) };
  const autres: { nom: string; lignes: Resultat[] }[] = [
    { nom: t("chercher_actions"), lignes: (v ? chercherPages(actions, v).slice(0, 5) : actions).map((a) => ({ cle: `action:${a.id}`, href: a.href, nom: a.noms[0] })) },
    { nom: t("chercher_pages"), lignes: chercherPages(entrees, v).slice(0, 9).map((p) => ({ cle: p.id, href: p.href, nom: p.noms[0], detail: p.sorte })) },
  ];
  // Reference ou nom de contact : les fiches devant ; sinon les actions et les pages. Entree ouvre la premiere ligne, sauf autre choix.
  const devant = ficheEnPremier(v, trouvees, [...actions, ...entrees].flatMap((x) => x.noms));
  const sections = (devant ? [sectionFiches, ...autres] : [...autres, sectionFiches]).filter((s) => s.lignes.length);
  const plat = sections.flatMap((s) => s.lignes);
  const actuel = Math.max(0, plat.findIndex((r) => r.cle === choisi));
  const enAttente = v.length >= 2 && fiches.q !== v;
  const quitter = () => fenetre.current?.fermer();

  const surTouche = (e: KeyboardEvent) => {
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && plat.length) {
      e.preventDefault();
      const n = (actuel + (e.key === "ArrowDown" ? 1 : -1) + plat.length) % plat.length;
      setChoisi(plat[n].cle);
      liste.current?.querySelector(`[data-rang="${n}"]`)?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter" && plat[actuel]) {
      e.preventDefault();
      router.push(plat[actuel].href);
      quitter();
    }
  };

  return (
    <Fenetre27 ref={fenetre} nom={t("chercher")} className="a27-recherche" surFermeture={surFermeture}>
      <div className="a27-recherche-tete">
        <input
          className="a27-champ"
          type="text"
          inputMode="search"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={plat.length > 0}
          aria-controls={`${id}-liste`}
          aria-activedescendant={plat[actuel] ? `${id}-${actuel}` : undefined}
          aria-label={t("chercher")}
          placeholder={t("chercher_exemple")}
          maxLength={80}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setChoisi(null);
            chercher(e.target.value);
          }}
          onKeyDown={surTouche}
        />
        <button type="button" className="a27-rond" onClick={quitter} aria-label={t("fermer")}>
          <X className="a27-icone" aria-hidden />
        </button>
      </div>
      <div ref={liste} id={`${id}-liste`} role="listbox" aria-label={t("chercher_resultats")}>
        {sections.map((s) => (
          <div key={s.nom} role="group" aria-label={s.nom} className="a27-resultats">
            <p className="a27-resultats-nom" aria-hidden>{s.nom}</p>
            {s.lignes.map((r) => {
              const n = plat.indexOf(r);
              return (
                <Link key={r.cle} id={`${id}-${n}`} href={r.href} role="option" aria-selected={n === actuel} data-rang={n} data-choisi={n === actuel ? "" : undefined} className="a27-resultat" tabIndex={-1} onMouseMove={() => setChoisi(r.cle)} onClick={quitter}>
                  {r.nom}
                  {r.detail ? <span>{r.detail}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
      <p className="a27-recherche-note" role="status">
        {enAttente ? t("chercher_en_cours") : v.length >= 2 && fiches.panne ? t("chercher_panne") : v && !plat.length ? t("chercher_rien") : t("chercher_aide")}
      </p>
    </Fenetre27>
  );
}
