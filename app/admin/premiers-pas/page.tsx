// Premiers pas (28 dec. 2026) : visite guidee des dix rubriques pour un nouvel
// agent. Aucune donnee de client. Textes : lib/admin/aide/rubriques.ts.
import Link from "next/link";
import { adresseRubrique, RUBRIQUES } from "@/components/admin/admin-rubriques";
import { AidePage } from "@/components/admin/aide/AidePage";
import { TexteEntier } from "@/components/ui/NomPropre";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { AIDE_RUBRIQUES } from "@/lib/admin/aide/rubriques";

export const dynamic = "force-dynamic";

const TITRE = "Premiers pas";
const INTRO = "Le back-office a dix rubriques. Voici à quoi sert chacune et ce que tu y feras le plus souvent.";
const TOUT = "Voir toutes les pages de cette rubrique";

export default async function PremiersPasPage() {
  await requireAdminPage();
  return (
    <>
      <AidePage route="/admin/premiers-pas" />
      <div className="ka-page">
        <header>
          <h1 className="ka-h1">{TITRE}</h1>
          <p><TexteEntier texte={INTRO} /></p>
        </header>
        <ol className="ka-sommaire">
          {RUBRIQUES.map((r) => (
            <li key={r.id}><a className="ka-lien" href={`#${r.slug}`}>{r.nom}</a></li>
          ))}
        </ol>
        {RUBRIQUES.map((r, i) => {
          const aide = AIDE_RUBRIQUES[r.id];
          return (
            <section key={r.id} id={r.slug} className="ka-section" aria-labelledby={`${r.slug}-titre`}>
              <h2 className="ka-h2" id={`${r.slug}-titre`}>{`${i + 1}. ${r.nom}`}</h2>
              <p><TexteEntier texte={aide.but} /></p>
              <ul className="ka-gestes">
                {aide.gestes.map((g) => (
                  <li key={g.href}>
                    <span><TexteEntier texte={g.texte} /></span>
                    <Link className="ka-lien" href={g.href}><TexteEntier texte={g.lien} /></Link>
                  </li>
                ))}
              </ul>
              <Link className="ka-lien" href={adresseRubrique(r.slug)}><TexteEntier texte={TOUT} /></Link>
            </section>
          );
        })}
      </div>
    </>
  );
}
