"use client";

// Inscription de cet appareil aux notifications (25 dec. 2026). La demande
// d'autorisation part toujours d'un appui sur le bouton (regle de l'iPhone),
// dans l'application ajoutee a l'ecran d'accueil.
import { useEffect, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { formatDateTime } from "@/lib/datetime";
import type { Appareil } from "@/lib/push/envoi";
import { essaiAction, inscrireAppareilAction, retirerAppareilAction } from "../actions";
import { TexteEntier } from "@/components/ui/NomPropre";
import { BoutonFerme } from "@/components/admin/aide/BoutonFerme";
import { ListeVide } from "@/components/admin/aide/ListeVide";

type Etat = "inconnu" | "possible" | "ecran_accueil" | "impossible" | "refuse";

function octets(cle: string): Uint8Array<ArrayBuffer> {
  const b = atob(cle.replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(b.length));
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
const url64 = (b: ArrayBuffer | null): string => (b ? btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "");

function etatAppareil(): Etat {
  const iphone = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (iphone && !window.matchMedia("(display-mode: standalone)").matches) return "ecran_accueil";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "impossible";
  return Notification.permission === "denied" ? "refuse" : "possible";
}

export function Notifications({ cle, disponible, appareils }: { cle: string | null; disponible: boolean; appareils: Appareil[] }) {
  const t = useTranslations("admin_alertes_secu");
  const [etat, setEtat] = useState<Etat>("inconnu");
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [enCours, demarrer] = useTransition();
  useEffect(() => {
    const id = requestAnimationFrame(() => setEtat(etatAppareil()));
    return () => cancelAnimationFrame(id);
  }, []);

  const dire = (ok: boolean, k: string) => setMessage({ ok, texte: t(k) });
  const activer = () => {
    if (!cle) return;
    // Demande directement dans l'appui, avant toute attente.
    const demande = Notification.requestPermission();
    demarrer(async () => {
      try {
        if ((await demande) !== "granted") {
          setEtat(etatAppareil());
          return dire(false, "notif_refuse");
        }
        const reg = await navigator.serviceWorker.register("/admin/sw.js", { scope: "/admin" });
        const actif = reg.active ?? reg.waiting ?? reg.installing;
        if (actif && actif.state !== "activated") {
          await new Promise<void>((fini) => {
            const secours = setTimeout(fini, 5000);
            actif.addEventListener("statechange", () => {
              if (actif.state !== "activated") return;
              clearTimeout(secours);
              fini();
            });
          });
        }
        const ab = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: octets(cle) }));
        const ua = navigator.userAgent;
        const nom = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : t("notif_appareil");
        const r = await inscrireAppareilAction({ endpoint: ab.endpoint, p256dh: url64(ab.getKey("p256dh")), auth: url64(ab.getKey("auth")), nom });
        dire(r.ok, r.ok ? "notif_activee" : "erreur_echec");
      } catch {
        dire(false, "erreur_echec");
      }
    });
  };

  const pret = disponible && Boolean(cle);
  const ferme = !disponible ? "alertes.base" : !cle ? "alertes.cles" : etat === "ecran_accueil" ? "alertes.accueil" : etat === "refuse" ? "alertes.refuse" : "alertes.impossible";
  return (
    <section className="k-section" id="telephone">
      <h2 className="k-h2">{t("notif_titre")}</h2>
      <p className="k-sub">{t("notif_aide")}</p>
      {disponible && !cle ? <p className="k-band k-band-jaune">{t("notif_cles_absentes")}</p> : null}
      {etat === "ecran_accueil" ? (
        <div className="k-band k-band-gris">
          <strong><TexteEntier texte={t("notif_accueil_titre")} /></strong>
          <ol>
            <li>{t("notif_accueil_1")}</li>
            <li><TexteEntier texte={t("notif_accueil_2")} /></li>
            <li><TexteEntier texte={t("notif_accueil_3")} /></li>
          </ol>
        </div>
      ) : null}
      {etat === "impossible" || etat === "refuse" ? <p className="k-band k-band-gris">{t(`notif_${etat}`)}</p> : null}
      <div className="ks-actions">
        <BoutonFerme ferme={!pret || etat !== "possible"} cle={ferme} enCours={enCours || (pret && etat === "inconnu")}>
          <button type="button" className="k-btn" disabled={!pret || etat !== "possible" || enCours} onClick={activer}>{t("notif_activer")}</button>
        </BoutonFerme>
        <BoutonFerme ferme={!disponible} cle="alertes.base" enCours={enCours}>
          <button
            type="button"
            className="k-btn k-btn-ghost"
            disabled={!disponible || enCours}
            onClick={() => demarrer(async () => { const r = await essaiAction().catch(() => ({ ok: false as const, erreur: "echec" as const })); dire(r.ok, r.ok ? "essai_envoye" : `erreur_${r.erreur}`); })}
          >
            {t("essai")}
          </button>
        </BoutonFerme>
      </div>
      {message ? <p className={message.ok ? "k-success" : "k-error"} role="status">{message.texte}</p> : null}
      {appareils.length ? (
        <ul className="ks-liste">
          {appareils.map((a) => (
            <li key={a.id}>
              <span><strong>{a.nom}</strong> <span className="k-note">{t("notif_depuis", { compte: a.compte, date: formatDateTime(a.cree_le) })}</span></span>
              <BoutonFerme enCours={enCours}>
                <button type="button" className="k-btn k-btn-ghost" disabled={enCours} onClick={() => demarrer(async () => { const r = await retirerAppareilAction(a.id).catch(() => ({ ok: false })); dire(r.ok, r.ok ? "notif_retiree" : "erreur_echec"); })}>{t("notif_retirer")}</button>
              </BoutonFerme>
            </li>
          ))}
        </ul>
      ) : disponible ? <ListeVide cle="alertes.appareils" /> : null}
    </section>
  );
}
