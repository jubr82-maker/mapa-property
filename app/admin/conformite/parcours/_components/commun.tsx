"use client";

// Refonte KYC, etape 2 (23 dec. 2026) : morceaux communs aux ecrans du
// parcours (fil, barre d'avancement A a H, envoi d'une action, libelle d'une
// reponse). Aucune donnee lue ici : seulement ce que la page a deja lu.
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { formatPrice } from "@/lib/format/numbers";
import { nomPays } from "@/lib/geo/pays";
import { choixDe, LETTRES_PARCOURS, premiereDePartie, QUESTIONS, type CodeQuestion, type LettreParcours } from "@/lib/conformite/parcours/questions";
import type { VueParcours } from "@/lib/conformite/parcours/serveur";

export type Retour = { ok: true; info?: Record<string, number> } | { ok: false; erreur: string };
export type Message = { ok: boolean; texte: string } | null;

/** Codes d'erreur traduits (admin_parcours.erreurs) ; tout autre code : « inconnu ». */
export const ERREURS_PARCOURS = new Set([
  "interdit", "saisie", "introuvable", "journal", "cle_absente", "ecriture", "contrainte", "branchement", "deja_repondu", "numero", "date", "aucun_beneficiaire",
  "financement_absent", "compte_incomplet", "justification", "niveau_interdit", "niveau_absent", "validation", "conditions", "motif", "decision_bloquee", "attente_impossible", "valide_par", "pas_tout_vert", "client_non_valide", "sql58", "fichier",
  "fichier_trop_gros", "depot", "stockage", "listes_absentes", "sql50", "sql54", "sql55", "sql61", "prix", "preuve_pas_pdf", "preuve_trop_grosse", "reponse", "resultat",
  "dossier", "filtrage", "lecture", "role", "signal_niveau",
]);

export const base = (ref: string) => `/admin/conformite/dossiers/${ref}/parcours`;

/** Routeur, ou rechargement de la page (rendu statique des captures : routeur sans effet). */
function useAller(): { aller: (href: string) => void; rafraichir: () => void } {
  let routeur: { push: (h: string) => void; refresh: () => void } | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    routeur = useRouter();
  } catch {
    routeur = null;
  }
  return {
    aller: (href) => (routeur ? routeur.push(href) : window.location.assign(href)),
    rafraichir: () => (routeur ? routeur.refresh() : window.location.reload()),
  };
}

/**
 * Envoi d'une action. Apres un succes : « suivante » passe tout seul a la
 * question suivante (calculee par la page apres l'ecriture), « rester »
 * recharge l'ecran, ou une adresse donnee.
 */
export function useEnvoi(ref: string, code: CodeQuestion | null) {
  const t = useTranslations("admin_parcours");
  const { aller, rafraichir } = useAller();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<Message>(null);
  const envoyer = (fn: () => Promise<Retour>, apres: "suivante" | "rester" | { href: string } = "suivante") =>
    demarrer(async () => {
      try {
        const r = await fn();
        if (!r.ok) {
          const c = r.erreur.split(":")[0];
          setMessage({ ok: false, texte: t(`erreurs.${ERREURS_PARCOURS.has(c) ? c : "inconnu"}`) });
          return;
        }
        setMessage({ ok: true, texte: t("enregistre") });
        if (apres === "rester") rafraichir();
        else if (apres === "suivante") aller(code ? `${base(ref)}/${code}?apres=1` : `${base(ref)}/recap`);
        else aller(apres.href);
      } catch {
        setMessage({ ok: false, texte: t("erreurs.inconnu") });
      }
    });
  return { enCours, message, envoyer, aller };
}

export function MessageRetour({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p className="pq-message" data-ok={message.ok ? "true" : "false"} role={message.ok ? "status" : "alert"}>
      {message.texte}
      {message.ok ? null : <ErreurExpliquee cle="conformite.parcours" suite />}
    </p>
  );
}

/** Fil : dossier, contact, ecran complet du dossier (inchange). */
export function Fil({ vue }: { vue: VueParcours }) {
  const t = useTranslations("admin_parcours");
  return (
    <nav className="pq-fil" aria-label={t("fil_aria")}>
      <a href={`/admin/conformite/dossiers/${vue.reference}`}>{t("fil_dossier", { ref: vue.reference })}</a>
      <a href={`/admin/contacts/${vue.contact.reference}`}>{vue.contact.nom ? `${vue.contact.nom} · ${vue.contact.reference}` : vue.contact.reference}</a>
      {vue.affaire ? <a href={`/admin/affaires/${vue.affaire.reference}`}>{t("fil_affaire", { ref: vue.affaire.reference })}</a> : null}
    </nav>
  );
}

/** Barre d'avancement : 8 segments A a H ; un clic mene a la premiere question de la partie. */
export function Barre({ vue, actuelle }: { vue: VueParcours; actuelle: LettreParcours | null }) {
  const t = useTranslations("admin_parcours");
  return (
    <ol className="pq-barre" aria-label={t("barre_aria")}>
      {LETTRES_PARCOURS.map((l) => {
        const q = premiereDePartie(l, vue.instant);
        const etat = vue.parties[l];
        return (
          <li key={l}>
            <a
              className="pq-seg"
              data-etat={etat}
              href={q ? `${base(vue.reference)}/${q}` : `${base(vue.reference)}/recap`}
              aria-current={actuelle === l ? "step" : undefined}
              aria-label={t("segment_aria", { lettre: l, libelle: t(`segments.${l}`), etat: t(`etats_partie.${etat}`) })}
            >
              <span className="pq-seg-l">{l}</span>
              <span className="pq-seg-e">{t(`etats_partie.${etat}`)}</span>
            </a>
          </li>
        );
      })}
    </ol>
  );
}

/** Libelle de la reponse enregistree d'une question (recapitulatif, etat de l'ecran). */
export function useLibelleReponse(vue: VueParcours) {
  const t = useTranslations("admin_parcours");
  const tl = useTranslations("admin_listes");
  const ts = useTranslations("admin_contact_complet.listes.secteurs");
  return (code: CodeQuestion, rep: string | null): string => {
    if (rep === null) return "";
    const d = vue.details;
    switch (code) {
      case "role":
        return tl(`roles.${rep}`);
      case "prix":
        return d.prix !== null ? formatPrice(d.prix, "fr") : "";
      case "fiche":
        return t("q.fiche.complete");
      case "expiration":
        return d.piece.expiration_courte;
      case "pays_piece":
        return nomPays(rep, "fr");
      case "filtrage":
        return t("q.filtrage.fait");
      case "vr":
        return t("q.vr.fait");
      case "signaux": {
        const n = Object.values(vue.instant.dossier.signaux).filter((x) => x === true).length;
        const niveau = d.risque.niveau ? tl(`niveaux_risque.${d.risque.niveau}`) : "";
        return t("q.signaux.resume", { n, niveau });
      }
      case "decision":
        return tl(`decisions.${rep}`);
      case "profession":
        return choixDe(code).includes(rep) ? t(`q.profession.choix.${rep}`) : ts(rep);
      default:
        if (choixDe(code).includes(rep)) return t(`q.${code}.choix.${rep}`);
        if (["oui_depose", "recue", "non", "sans_objet"].includes(rep)) return t(`doc.reponses.${rep}`);
        return rep;
    }
  };
}

export const partieDe = (code: CodeQuestion): LettreParcours => QUESTIONS.find((q) => q.code === code)!.partie;
