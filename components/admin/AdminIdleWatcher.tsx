"use client";

// Deconnexion automatique cote navigateur apres ADMIN_IDLE_TIMEOUT_MINUTES
// sans interaction (clavier, souris, toucher, defilement) : un ecran admin
// laisse ouvert se ferme de lui-meme. Le serveur applique la meme regle
// (proxy.ts, cookie d'activite), y compris si ce composant est contourne.
// Etape 1 (dec. 2026) : le delai est de 30 minutes. Une longue saisie sans
// enregistrement est signalee au serveur (/admin/presence, au plus toutes les
// 5 minutes) : sans cela, un texte en cours d'ecriture serait perdu.
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { logoutAction } from "@/app/admin/auth-actions";
import { ADMIN_IDLE_TIMEOUT_MINUTES, ADMIN_PRESENCE_INTERVAL_MINUTES } from "@/lib/admin/security-config";

const EVENTS = ["mousemove", "mousedown", "keydown", "touchstart", "scroll", "wheel"] as const;

export function AdminIdleWatcher() {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const limit = ADMIN_IDLE_TIMEOUT_MINUTES * 60_000;
    const expire = async () => {
      await logoutAction();
      router.replace("/admin/login?reason=idle");
      router.refresh();
    };
    let lastPresence = Date.now();
    const reset = () => {
      if (Date.now() - lastPresence > ADMIN_PRESENCE_INTERVAL_MINUTES * 60_000) {
        lastPresence = Date.now();
        void fetch("/admin/presence", { cache: "no-store" }).catch(() => undefined);
      }
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void expire(), limit);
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
