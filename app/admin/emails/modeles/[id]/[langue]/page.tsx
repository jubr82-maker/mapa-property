// E-mails clients (16 dec. 2026) : un modele dans une langue. Objet et
// paragraphes modifiables, retour en un clic a la version validee, apercu
// exact (donnees inventees, visiblement fausses).
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { sql60Present } from "@/lib/crm/liste-enrichie";
import { apercuFictif } from "@/lib/email/apercu-fictif";
import { texteDuModele } from "@/lib/email/campagnes";
import { estLangueEmail, LANGUES_EMAIL, modele, texteValide } from "@/lib/email/modeles-clients";
import { supabaseService } from "@/lib/supabase-service";
import { EditeurModele } from "../../../_components/EditeurModele";

export const dynamic = "force-dynamic";

export default async function ModelePage({ params }: { params: Promise<{ id: string; langue: string }> }) {
  await requireAdminPage();
  const { id, langue } = await params;
  const m = modele(id);
  if (!m || !estLangueEmail(langue)) notFound();
  const t = await getTranslations("admin_emails");
  const svc = supabaseService();
  const sql60 = await sql60Present(svc);
  const actuel = (sql60 ? await texteDuModele(svc, id, langue) : null) ?? { texte: texteValide(id, langue)!, modifie: false };
  const apercu = apercuFictif(id, langue, actuel.texte);

  return (
    <div className="k-page">
      <Link href="/admin/emails" className="k-retour"><span className="k-retour-fleche" aria-hidden="true">←</span>{t("retour")}</Link>
      <header className="k-head">
        <div>
          <p className="k-lbl" style={{ marginBottom: 10 }}>{m.groupe}</p>
          <h1 className="k-h1">{m.nom}</h1>
          <p className="k-sub">{m.quand} · {m.public}</p>
        </div>
      </header>
      {!sql60 ? <p className="k-band k-band-jaune">{t("etat_sql60")}</p> : null}
      {m.note ? <p className="k-note">{m.note}</p> : null}
      <nav className="ke-langues" aria-label={t("langues")}>
        {LANGUES_EMAIL.map((l) => (
          <Link key={l} href={`/admin/emails/modeles/${id}/${l}`} className={`ke-langue ${l === langue ? "k-chip-on" : ""}`} aria-current={l === langue ? "page" : undefined}>
            {t(`langue.${l}`)}
          </Link>
        ))}
      </nav>
      <EditeurModele
        id={id}
        langue={langue}
        initial={actuel.texte}
        modifie={actuel.modifie}
        desactive={!sql60}
        apercu={apercu.ok ? { objet: apercu.email.objet, html: apercu.email.html } : null}
      />
    </div>
  );
}
