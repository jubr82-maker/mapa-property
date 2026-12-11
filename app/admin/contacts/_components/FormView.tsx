// Chantier 2B (dec. 2026) : ecran « Nouveau contact » et « Modifier » (meme
// formulaire). Vue sans acces a la base.
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ContactForm, type ContactFormProps } from "./ContactForm";
import { Retour } from "@/app/admin/_k/Retour";

export type FormViewProps = ContactFormProps & { sql50: boolean; cle: boolean };

export function FormView({ sql50, cle, ...form }: FormViewProps) {
  const t = useTranslations("admin_contacts");
  return (
    <div className="k-page">
      <Retour parent={form.reference ? `/admin/contacts/${form.reference}` : "/admin/contacts"} />
      <p className="k-lbl">
        <Link href="/admin/contacts" className="k-a-plain">{t("titre")}</Link>
        {form.reference ? (
          <>
            {" / "}
            <Link href={`/admin/contacts/${form.reference}`} className="k-a-plain">{form.reference}</Link>
          </>
        ) : null}
        {" / "}
        {form.reference ? t("fil_modifier") : t("fil_nouveau")}
      </p>
      <header className="k-head k-head-rule">
        <h1 className="k-h1">{form.reference ? t("titre_modifier") : t("titre_nouveau")}</h1>
      </header>
      {!sql50 ? <p className="k-band k-band-jaune">{t("etat_sql50")}</p> : null}
      {!cle ? <p className="k-band k-band-orange">{t("etat_cle_ecriture")}</p> : null}
      <ContactForm {...form} desactive={!cle} />
    </div>
  );
}
