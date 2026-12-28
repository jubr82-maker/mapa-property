// Lexique (28 dec. 2026) : les mots du metier en francais simple, chacun avec
// son ancre. Aucune donnee de client. Textes : lib/admin/aide/lexique.ts.
import Link from "next/link";
import { AidePage } from "@/components/admin/aide/AidePage";
import { TexteEntier } from "@/components/ui/NomPropre";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { LEXIQUE } from "@/lib/admin/aide/lexique";

export const dynamic = "force-dynamic";

const TITRE = "Lexique";
const INTRO = "Les mots que tu verras partout ici, expliqués simplement, par ordre alphabétique.";

export default async function LexiquePage() {
  await requireAdminPage();
  return (
    <>
      <AidePage route="/admin/lexique" />
      <div className="ka-page">
        <header>
          <h1 className="ka-h1">{TITRE}</h1>
          <p><TexteEntier texte={INTRO} /></p>
        </header>
        <dl className="ka-lexique">
          {LEXIQUE.map((m) => (
            <div key={m.cle} id={m.cle}>
              <dt><TexteEntier texte={m.mot} /></dt>
              <dd>
                <p><TexteEntier texte={m.definition} /></p>
                {m.lien ? <Link className="ka-lien" href={m.lien.href}><TexteEntier texte={m.lien.texte} /></Link> : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}
