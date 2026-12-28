"use client";

// Deconnexion automatique cote navigateur apres ADMIN_IDLE_TIMEOUT_MINUTES
// sans interaction (clavier, souris, toucher, defilement) : un ecran admin
// laisse ouvert se ferme de lui-meme. Le serveur applique la meme regle
// (proxy.ts, cookie d'activite), y compris si ce composant est contourne.
// Etape 1 (dec. 2026) : le delai est de 30 minutes. Une longue saisie sans
// enregistrement est signalee au serveur (/admin/presence, au plus toutes les
// 5 minutes) : sans cela, un texte en cours d'ecriture serait perdu.
// La derniere activite est partagee entre les onglets (localStorage, une date
// seulement) : un onglet oublie ne ferme pas la session pendant le travail
// dans un autre.
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { logoutAction } from "@/app/admin/auth-actions";
import { idleRemainingMs } from "@/lib/admin/idle";
import { ADMIN_IDLE_TIMEOUT_MINUTES, ADMIN_PRESENCE_INTERVAL_MINUTES } from "@/lib/admin/security-config";

const EVENTS = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel"] as const;
const SHARED_KEY = "mapa-admin-activite";
/** Au plus une ecriture partagee toutes les 5 secondes. */
const SHARE_EVERY_MS = 5_000;

function readShared(): string | null {
  try {
    return window.localStorage.getItem(SHARED_KEY);
  } catch {
    return null;
  }
}
function writeShared(at: number): void {
  try {
    window.localStorage.setItem(SHARED_KEY, String(at));
  } catch {
    // Stockage refuse : chaque onglet compte seul, comme avant.
  }
}

export function AdminIdleWatcher() {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const limit = ADMIN_IDLE_TIMEOUT_MINUTES * 60_000;
    let last = Date.now();
    let lastShared = 0;
    const schedule = (delay: number) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void expire(), delay);
    };
    const expire = async () => {
      const remaining = idleRemainingMs(Date.now(), last, readShared(), limit);
      if (remaining > 0) {
        schedule(remaining);
        return;
      }
      const fait = await logoutAction().then(() => true, () => false);
      if (!fait) {
        // Reseau coupe (reveil du Mac) : chargement complet, pour que les
        // donnees des clients quittent l'ecran meme sans reponse du serveur.
        window.location.replace("/admin/login?reason=idle");
        return;
      }
      router.replace("/admin/login?reason=idle");
      router.refresh();
    };
    let lastPresence = Date.now();
    const reset = () => {
      last = Date.now();
      if (last - lastShared > SHARE_EVERY_MS) {
        lastShared = last;
        writeShared(last);
      }
      if (Date.now() - lastPresence > ADMIN_PRESENCE_INTERVAL_MINUTES * 60_000) {
        lastPresence = Date.now();
        void fetch("/admin/presence", { cache: "no-store" }).catch(() => undefined);
      }
      schedule(limit);
    };
    reset();
    EVENTS.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    return () => {
      if (timer.current) clearTimeout(timer.current);
      EVENTS.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [router]);

  return null;
}
