// Chantier 2B (dec. 2026) : petites aides d'affichage des ecrans des
// affaires (sans acces base, utilisables cote serveur comme cote client).
import type { useTranslations } from "next-intl";
import type { TitreAffaire } from "@/lib/crm/affaires";
import { luxembourgIsoDate } from "@/lib/datetime";

export type T = ReturnType<typeof useTranslations>;

/** 1490000 -> "1 490 000" (espaces insecables fines). */
export function nombre(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** "2026-12-09" ou une date avec heure (jour de Luxembourg, audit IA6) -> "09/12/2026" ; vide : "". */
export function jour(v: string | null | undefined): string {
  const s = String(v ?? "");
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s.length > 10 ? luxembourgIsoDate(s) : s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/**
 * Reponse d'une action, ou « reseau » si elle n'arrive pas (coupure, session
 * fermee : audit IA3) : l'ecran le dit et garde la saisie.
 */
export function reponse<T>(appel: Promise<T>): Promise<T | { ok: false; raison: "reseau" }> {
  return appel.catch(() => ({ ok: false as const, raison: "reseau" as const }));
}

/** Titre compose : « Vente de la maison de Hagen ». */
export function titreAffaire(t: T, ti: TitreAffaire): string {
  const action = t(`titre.action.${ti.type === "vente" ? "vente" : "location"}`);
  const bien = ti.typeBien ?? "autre";
  if (!ti.commune && !ti.typeBien) return ti.bienTitre ? t("titre.avec_titre", { action, titre: ti.bienTitre }) : t("titre.sans_bien", { action });
  if (!ti.commune) return t("titre.sans_commune", { action, bien });
  return t("titre.complet", { action, bien, commune: ti.commune, elide: ti.elide ? "oui" : "non" });
}

/** Prix d'une vente ou loyer mensuel d'une location. */
export function prixAffaire(t: T, type: TitreAffaire["type"], prix: number | null): string {
  if (prix === null) return t("commun.prix_absent");
  return type === "vente" ? t("commun.prix", { montant: nombre(prix) }) : t("commun.loyer", { montant: nombre(prix) });
}
