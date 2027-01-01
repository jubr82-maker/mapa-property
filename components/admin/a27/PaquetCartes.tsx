"use client";

// « Tes decisions » (janv. 2027) : une carte a la fois. Fleches a l'ecran,
// fleches du clavier, glisser a la souris ou au doigt ; Entree ouvre, E
// modifie, L remet a demain. Aucun bouton n'envoie quoi que ce soit : ils
// ouvrent l'ecran existant. Les regles sont dans lib/admin2027/paquet.ts.
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import { plusTardAction } from "@/app/admin/briefing-actions";
import { TexteEntier } from "@/components/ui/NomPropre";
import { allerVers, borner, glisser, raccourci, SEUIL_TENIR, type Foyer, type Sens } from "@/lib/admin2027/paquet";

/** Une face de la carte ; deux faces : deux versions de l'e-mail, au choix. */
export type FaceCarte = { nom: string; href: string; ouvrir: string; hrefModifier: string | null; contenu: ReactNode };
/** `hrefFiche` : la fiche, quand le bouton principal mene a l'e-mail. */
export type VueCarte = { cle: string; titre: string; faces: [FaceCarte, ...FaceCarte[]]; hrefFiche: string | null; telephone: string | null };
type Message = { texte: string; annuler: string | null };

/** Ou est le curseur : les raccourcis ne genent ni une saisie, ni une fenetre, ni un autre bouton de la page. */
function foyerDe(paquet: HTMLElement | null): Foyer {
  if (document.querySelector("dialog[open], [popover]:popover-open")) return "occupe";
  const a = document.activeElement;
  if (!a || a === document.body) return "libre";
  if (!paquet?.contains(a) || a.matches("input, textarea, select, [contenteditable]")) return "occupe";
  return a.closest("a, button, summary") ? "controle" : "libre";
}

/** `essai` : apercu avec donnees d'exemple, rien n'est envoye au serveur. `vide` : texte quand aucune carte n'est a montrer. */
export function PaquetCartes({ cartes, essai = false, entete, vide }: { cartes: VueCarte[]; essai?: boolean; entete: ReactNode; vide: string }) {
  const t = useTranslations("admin_2027");
  const [position, setPosition] = useState(0);
  const [sens, setSens] = useState<Sens>(1);
  const [remises, setRemises] = useState<ReadonlySet<string>>(new Set());
  const [message, setMessage] = useState<Message | null>(null);
  const [decalage, setDecalage] = useState<number | null>(null);
  const [choisies, setChoisies] = useState<Readonly<Record<string, number>>>({});
  const zone = useRef<HTMLDivElement | null>(null);
  const ouvrir = useRef<HTMLAnchorElement | null>(null);
  const modifier = useRef<HTMLAnchorElement | null>(null);
  const depart = useRef<{ x: number; y: number; id: number; tenue: boolean } | null>(null);
  const occupe = useRef(false);

  const visibles = cartes.filter((c) => !remises.has(c.cle));
  const n = visibles.length;
  const ici = borner(position, n);
  const carte = visibles[ici];
  const numero = carte ? (choisies[carte.cle] ?? 0) : 0;
  const face = carte ? (carte.faces[numero] ?? carte.faces[0]) : null;

  const changer = (s: Sens) => {
    if (n < 2) return;
    // Le lien utilise part avec sa carte : le clavier reste dans le paquet.
    if (document.activeElement?.closest(".a27-carte")) zone.current?.focus({ preventScroll: true });
    setSens(s);
    setMessage(null);
    setPosition(allerVers(ici, n, s));
  };

  const remettre = async (cle: string, titre: string, demain: boolean) => {
    if (occupe.current) return;
    occupe.current = true;
    const r = essai ? ({ ok: true } as const) : await plusTardAction(cle, demain).catch(() => ({ ok: false, erreur: "enregistrement" }) as const);
    occupe.current = false;
    if (!r.ok) return setMessage({ texte: r.erreur === "session" ? t("remise_session") : r.erreur === "sql71" ? t("remise_sql") : t("remise_echec"), annuler: null });
    setSens(1);
    setRemises((avant) => {
      const apres = new Set(avant);
      if (demain) apres.add(cle);
      else apres.delete(cle);
      return apres;
    });
    setMessage(demain ? { texte: t("remise_faite", { titre }), annuler: cle } : { texte: t("remise_annulee"), annuler: null });
    // Le bouton utilise vient de partir avec sa carte : le clavier reste dans le paquet.
    zone.current?.focus({ preventScroll: true });
  };

  // Toujours la derniere version de la touche, sans reposer l'ecoute a chaque rendu.
  const surTouche = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    surTouche.current = (e) => {
      if (e.defaultPrevented || !carte) return;
      const c = raccourci(e, foyerDe(zone.current));
      if (!c) return;
      e.preventDefault();
      if (c === "suivante") changer(1);
      else if (c === "precedente") changer(-1);
      else if (c === "ouvrir") ouvrir.current?.click();
      else if (c === "modifier") modifier.current?.click();
      else void remettre(carte.cle, carte.titre, true);
    };
  });
  useEffect(() => {
    const ecouter = (e: KeyboardEvent) => surTouche.current(e);
    window.addEventListener("keydown", ecouter);
    return () => window.removeEventListener("keydown", ecouter);
  }, []);

  const poser = (e: PointerEvent<HTMLElement>) => {
    if (n < 2 || e.button !== 0 || (e.target as Element).closest("a, button, summary, .a27-pret")) return;
    depart.current = { x: e.clientX, y: e.clientY, id: e.pointerId, tenue: false };
  };
  const bouger = (e: PointerEvent<HTMLElement>) => {
    const d = depart.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.tenue) {
      if (Math.abs(dx) < SEUIL_TENIR || Math.abs(dx) <= Math.abs(e.clientY - d.y)) return;
      d.tenue = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      window.getSelection()?.removeAllRanges();
    }
    setDecalage(dx);
  };
  const lacher = (e: PointerEvent<HTMLElement>) => {
    const d = depart.current;
    if (!d || d.id !== e.pointerId) return;
    depart.current = null;
    setDecalage(null);
    const s = d.tenue && e.type === "pointerup" ? glisser(e.clientX - d.x, e.clientY - d.y) : 0;
    if (s) changer(s);
  };

  return (
    <div ref={zone} tabIndex={-1} role="group" aria-label={t("decisions")} className="a27-zone a27-decisions">
      <div className="a27-zone-tete">
        {entete}
        {n > 1 ? (
          <div className="a27-navigation">
            <button type="button" className="a27-fleche" aria-label={t("precedente")} onClick={() => changer(-1)}><ChevronLeft size={22} aria-hidden /></button>
            <span className="a27-position">{t("position", { n: ici + 1, total: n })}</span>
            <button type="button" className="a27-fleche" aria-label={t("suivante")} onClick={() => changer(1)}><ChevronRight size={22} aria-hidden /></button>
          </div>
        ) : null}
      </div>
      <p className="a27-annonce" aria-live="polite">{carte ? t("annonce", { n: ici + 1, total: n, titre: carte.titre }) : ""}</p>
      {carte && face ? (
        <div className="a27-paquet">
          {n > 1 ? <div className="a27-dessous a27-dessous-1" aria-hidden /> : null}
          {n > 2 ? <div className="a27-dessous a27-dessous-2" aria-hidden /> : null}
          <article
            className="a27-carte"
            data-tenue={decalage === null ? undefined : ""}
            data-fixe={n < 2 ? "" : undefined}
            style={decalage === null ? undefined : { transform: `translateX(${decalage}px)` }}
            onPointerDown={poser}
            onPointerMove={bouger}
            onPointerUp={lacher}
            onPointerCancel={lacher}
          >
            <div key={carte.cle} className={`a27-carte-corps ${sens > 0 ? "a27-entre-droite" : "a27-entre-gauche"}`}>
              {face.contenu}
              {carte.faces.length > 1 ? (
                <div role="group" aria-label={t("versions")} className="a27-versions">
                  <p className="a27-carte-note"><TexteEntier texte={t("versions_aide")} /></p>
                  {carte.faces.map((f, i) => (
                    <button key={f.nom} type="button" className="a27-btn a27-btn-doux" aria-pressed={i === numero} onClick={() => setChoisies((x) => ({ ...x, [carte.cle]: i }))}>{f.nom}</button>
                  ))}
                </div>
              ) : null}
              <div className="a27-actions">
                <Link ref={ouvrir} href={face.href} className="a27-btn">{face.ouvrir} <kbd className="a27-touche">{t("touche_entree")}</kbd></Link>
                {face.hrefModifier ? <Link ref={modifier} href={face.hrefModifier} className="a27-btn a27-btn-doux">{t("modifier")} <kbd className="a27-touche">E</kbd></Link> : null}
                {carte.hrefFiche ? <Link href={carte.hrefFiche} className="a27-btn a27-btn-doux">{t("ouvrir_fiche")}</Link> : null}
                {carte.telephone ? <a href={`tel:${carte.telephone.replace(/[^+\d]/g, "")}`} className="a27-btn a27-btn-doux"><Phone size={18} aria-hidden /> {t("appeler", { numero: carte.telephone })}</a> : null}
                <button type="button" className="a27-btn a27-btn-doux" onClick={() => void remettre(carte.cle, carte.titre, true)}>{t("plus_tard")} <kbd className="a27-touche">L</kbd></button>
              </div>
            </div>
          </article>
        </div>
      ) : (
        <p className="a27-bloc a27-vide">{cartes.length ? t("decisions_fin") : vide}</p>
      )}
      <div role="status" className="a27-zone-nom">
        {message ? (
          <>
            <span>{message.texte}</span>
            {message.annuler ? <button type="button" className="a27-lien" onClick={() => void remettre(message.annuler!, "", false)}>{t("annuler")}</button> : null}
          </>
        ) : n > 1 ? <span className="a27-note"><TexteEntier texte={t("paquet_aide")} /></span> : null}
      </div>
    </div>
  );
}
