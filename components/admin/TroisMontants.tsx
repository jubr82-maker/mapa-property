// Un montant dans l'admin (30 dec. 2026, regle de Julien) : toujours trois
// lignes, prix HT, TVA avec son taux, total. Seul l'admin affiche un total ;
// cote client, le prix reste « montant HT + TVA 17 % ».
// `taux` null ou absent : somme de ventes a plusieurs taux, ou sans commission.
// Sans etat : page serveur ou composant client.
import { useTranslations } from "next-intl";
import { Valeur } from "@/components/ui/Valeur";

export function TroisMontants({ ht, tva, total, taux, className = "" }: { ht: number; tva: number; total: number; taux?: number | null; className?: string }) {
  const t = useTranslations("admin_sales");
  const lignes = [
    { nom: t("montants.ht"), valeur: ht },
    { nom: taux === undefined || taux === null ? t("montants.tva") : t("form.commissionVat", { rate: taux }), valeur: tva },
    { nom: t("montants.total"), valeur: total, fort: true },
  ];
  return (
    <dl className={`m-0 flex flex-col gap-1 ${className}`.trim()} data-trois-montants>
      {lignes.map((l) => (
        <div key={l.nom} className="flex items-baseline justify-between gap-4">
          <dt>{l.nom}</dt>
          <dd className={l.fort ? "m-0 font-bold" : "m-0"}>
            <Valeur type="prixCentimes" valeur={l.valeur} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
