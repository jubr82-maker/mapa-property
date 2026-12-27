// Espace conformite (dec. 2026) : alerte (icone et texte, palette de l'admin)
// sur le tableau de bord quand une liste de sanctions n'a jamais ete telechargee ou a plus de
// 48 heures. Le lien mene au bouton « Telecharger les listes maintenant ».
// Composant serveur sans acces a la base : il recoit le calcul deja fait.
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ListeSanctions } from "@/lib/conformite/listes";
import { Alerte } from "@/components/admin/Etat";
import { TexteEntier } from "@/components/ui/NomPropre";

export function AlerteListesTableau({ jamais, anciennes }: { jamais: ListeSanctions[]; anciennes: ListeSanctions[] }) {
  const t = useTranslations("admin_conformite");
  if (!jamais.length && !anciennes.length) return null;
  const noms = (ls: ListeSanctions[]) => {
    const n = ls.map((l) => t(`listes.${l}`));
    return n.length === 2 ? t("listes_action.et", { a: n[0], b: n[1] }) : (n[0] ?? "");
  };
  return (
    <Alerte data-alerte-listes-tableau>
      {jamais.length > 0 && (
        <p className="text-sm font-semibold">
          <TexteEntier texte={t("listes_action.alerte_jamais", { listes: noms(jamais) })} />
        </p>
      )}
      {anciennes.length > 0 && (
        <p className="text-sm font-semibold">
          <TexteEntier texte={t("listes_action.alerte_anciennes", { listes: noms(anciennes) })} />
        </p>
      )}
      <Link href="/admin/conformite#listes-sanctions" className="text-sm font-semibold underline underline-offset-4">
        <TexteEntier texte={t("listes_action.alerte_tableau")} />
      </Link>
    </Alerte>
  );
}
