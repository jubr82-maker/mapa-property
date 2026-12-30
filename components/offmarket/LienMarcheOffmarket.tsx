// Lien vers la page « Le marché off-market », dont l'adresse change selon la
// langue (lib/offmarket/marche.ts). Meme style que le lien des recherches en cours.
import { getTranslations } from "next-intl/server";
import { TexteEntier } from "@/components/ui/NomPropre";
import { Link } from "@/i18n/navigation";
import { cheminMarche } from "@/lib/offmarket/marche";

export async function LienMarcheOffmarket({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "offmarket" });
  return (
    <Link href={cheminMarche(locale)} className="inline-flex min-h-11 items-center text-base text-ink underline decoration-line underline-offset-4 transition-colors hover:text-gold-deep">
      {/* Soulignement repris sur le span : un mot compose entier ne recoit pas celui du lien. */}
      <span className="underline decoration-line underline-offset-4">
        <TexteEntier texte={t("market_link")} />
      </span>
    </Link>
  );
}
