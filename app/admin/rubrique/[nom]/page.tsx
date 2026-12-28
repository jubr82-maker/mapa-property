// Page d'accueil d'une rubrique du menu (28 dec. 2026) : a quoi elle sert,
// puis ses pages, chacune avec une phrase. Aucune donnee de client.
import Link from "next/link";
import { notFound } from "next/navigation";
import { MENU_TOUTES } from "@/components/admin/admin-menu";
import { RUBRIQUES } from "@/components/admin/admin-rubriques";
import { AidePage } from "@/components/admin/aide/AidePage";
import { TexteEntier } from "@/components/ui/NomPropre";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { AIDE } from "@/lib/admin/aide/libelles";
import { pagesOuvrables } from "@/lib/admin/aide/pages";
import { AIDE_RUBRIQUES } from "@/lib/admin/aide/rubriques";
import { chargerReglagesAcces, estResponsableConformite } from "@/lib/conformite/acces";

export const dynamic = "force-dynamic";

export default async function RubriquePage({ params }: { params: Promise<{ nom: string }> }) {
  const { supabase, user } = await requireAdminPage();
  const { nom } = await params;
  const rubrique = RUBRIQUES.find((r) => r.slug === nom);
  if (!rubrique) notFound();
  // Meme regle que le menu : la page reservee n'est montree qu'au responsable et a son suppleant.
  const responsable = estResponsableConformite(user.email, await chargerReglagesAcces(supabase).catch(() => null));
  // Pages du menu d'abord, dans l'ordre du menu, puis leurs sous-pages.
  const ordre = [...rubrique.pages, ...(rubrique.fixes ?? [])];
  const rang = (route: string) => {
    const i = ordre.findIndex((id) => MENU_TOUTES.find((p) => p.id === id)?.href === route);
    return i < 0 ? ordre.length : i;
  };
  const pages = pagesOuvrables(responsable)
    .filter((p) => p.rubrique === rubrique.id)
    .sort((a, b) => rang(a.route) - rang(b.route));
  return (
    <>
      <AidePage route="/admin/rubrique/[nom]" />
      <div className="ka-page" data-rubrique={rubrique.slug}>
        <header>
          <h1 className="ka-h1">{rubrique.nom}</h1>
          <p><strong>{AIDE.aQuoiSertRubrique}</strong> <TexteEntier texte={AIDE_RUBRIQUES[rubrique.id].but} /></p>
        </header>
        <section aria-label={AIDE.pagesRubrique}>
          <h2 className="ka-h2">{AIDE.pagesRubrique}</h2>
          <ul className="ka-liste">
            {pages.map((p) => (
              <li key={p.route}>
                <Link href={p.route} className="ka-lien"><TexteEntier texte={p.titre} /></Link>
                <span><TexteEntier texte={p.but} /></span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
