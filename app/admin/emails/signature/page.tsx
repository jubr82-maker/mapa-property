// Signature des e-mails (C1 et C2, 27 dec. 2026) : apercu de la signature
// unique (lib/email/layout.ts) sur fond blanc, sur fond sombre et images
// bloquees ; etat de l'interrupteur des brouillons Outlook. Rien a modifier ici.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { EMAIL_CLIENT_COLORS, EMAIL_COLORS, langueEmail, piedLegalHtml, signatureHtml } from "@/lib/email/layout";
import { LANGUES_EMAIL } from "@/lib/email/modeles-clients";
import { outlookActif } from "@/lib/email/outlook";

export const dynamic = "force-dynamic";

export default async function SignaturePage({ searchParams }: { searchParams: Promise<{ langue?: string }> }) {
  await requireAdminPage();
  const langue = langueEmail((await searchParams).langue);
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_signature" });
  const ta = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_avis" });
  const contenu = `${signatureHtml(langue)}<div style="padding:16px 0 0 0">${piedLegalHtml(langue)}</div>`;
  // Le fond blanc est ecrit dans l'e-mail : sur un ecran sombre, le bloc reste blanc et lisible.
  const page = (fond: string, corps: string) =>
    `<!doctype html><html lang="${langue}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@media (max-width:520px){.mapa-sig{width:100%!important}.mapa-logo{width:170px!important;height:auto!important}}</style></head><body style="margin:0;padding:18px;background:${fond}"><div style="max-width:600px;box-sizing:border-box;padding:16px;background:${EMAIL_CLIENT_COLORS.fond}">${corps}</div></body></html>`;
  const apercus = [
    { titre: t("fond_blanc"), html: page(EMAIL_CLIENT_COLORS.fond, contenu) },
    { titre: t("fond_sombre"), html: page(EMAIL_COLORS.fir, contenu) },
    { titre: t("sans_images"), html: page(EMAIL_CLIENT_COLORS.fond, contenu.replace(/ src="[^"]*"/g, ' src="data:,"')) },
  ];
  return (
    <>
    <AidePage route="/admin/emails/signature" />
    <div className="kn-page">
      <header className="kn-pile">
        <p><Link className="kn-a" href="/admin/emails"><TexteEntier texte={t("lien_emails")} /></Link></p>
        <h1 className="kn-h1"><TexteEntier texte={t("titre")} /></h1>
        <p><TexteEntier texte={t("intro")} /></p>
      </header>
      <nav className="kn-rang" aria-label={t("langue")}>
        {LANGUES_EMAIL.map((l) => (
          <Link key={l} href={`/admin/emails/signature?langue=${l}`} className={`kn-btn${l === langue ? "" : " kn-btn-2"}`} aria-current={l === langue ? "page" : undefined}>{ta(`langue_${l}`)}</Link>
        ))}
      </nav>
      <div className="kn-deux">
        {apercus.map((a) => (
          <section key={a.titre} className="kn-pile">
            <h2 className="kn-h2">{a.titre}</h2>
            <iframe className="kn-apercu" title={a.titre} srcDoc={a.html} sandbox="" />
          </section>
        ))}
        <section className="kn-pile">
          <h2 className="kn-h2">{t("outlook_titre")}</h2>
          <p className="kn-fort">{t(outlookActif() ? "outlook_allume" : "outlook_eteint")}</p>
          <p className="kn-note">{t("outlook_aide")}</p>
        </section>
      </div>
    </div>
    </>
  );
}
