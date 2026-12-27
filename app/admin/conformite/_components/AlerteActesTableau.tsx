// Documents exacts (dec. 2026) : alerte du tableau de bord quand un acte
// notarie (ou une entree dans les lieux) est dans 15 jours ou moins et
// qu'un client de l'affaire n'est pas « Client valide ». Composant serveur
// sans acces a la base : il recoit le calcul deja fait (references seules).
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ActeAVenir } from "@/lib/conformite/actes";
import { Alerte } from "@/components/admin/Etat";
import { TexteEntier } from "@/components/ui/NomPropre";

const jour = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export function AlerteActesTableau({ alertes }: { alertes: ActeAVenir[] }) {
  const t = useTranslations("admin_conformite");
  if (!alertes.length) return null;
  return (
    <Alerte data-alerte-actes>
      {alertes.map((a) => (
        <p key={a.affaire} className="text-sm font-semibold">
          <Link href={`/admin/affaires/${a.affaire}`} className="underline underline-offset-4">
            <TexteEntier
              texte={t("actes.alerte", {
                affaire: a.affaire,
                quoi: a.location ? "entree" : "acte",
                precision: a.precision ?? "au_plus_tard",
                date: jour(a.date),
                clients: a.nonValides.join(", "),
                n: a.nonValides.length,
              })}
            />
          </Link>
        </p>
      ))}
    </Alerte>
  );
}
