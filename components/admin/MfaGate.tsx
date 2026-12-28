"use client";

import type { FactorSummary } from "@/app/admin/auth-actions";
import { MfaEnroll, MfaVerify } from "@/components/admin/MfaPanel";

/** Apres verification ou inscription : session aal2, retour vers l'admin. */
export function MfaGate({
  mode,
  factors,
  redirectTo,
  defaultName,
}: {
  mode: "verify" | "enroll";
  factors: FactorSummary[];
  redirectTo: string;
  defaultName: string;
}) {
  // Chargement complet, comme la connexion par Passkey : le menu et les textes
  // du back-office ne sont envoyes qu'a partir d'ici, session complete ouverte.
  const done = () => window.location.assign(redirectTo);
  return mode === "verify" ? (
    <MfaVerify factors={factors} onSuccess={done} />
  ) : (
    <MfaEnroll defaultName={defaultName} onSuccess={done} />
  );
}
