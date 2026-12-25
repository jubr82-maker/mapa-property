// En tete du CRM (25 dec. 2026) : vendeurs qui veulent vendre dans les 3 mois
// et que personne n'a encore rappeles. Rien a afficher : aucun bloc.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { chargerVendeurs } from "@/lib/crm/vendeurs";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { demandesOuvertes } from "@/lib/vendeur/gestion";

export async function VendeursARappeler() {
  const e = await chargerVendeurs(supabaseService()).catch(() => null);
  const demandes = await demandesOuvertes(supabaseService()).catch(() => []);
  if (!e?.aRappeler.length && !demandes.length) return null;
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_vendeurs" });
  return (
    <section className="k-card k-card-orange" style={{ marginBottom: 24 }}>
      {e?.aRappeler.length ? <h2 className="k-card-title">{t("bande_titre", { n: e.aRappeler.length })}</h2> : null}
      <ul style={{ margin: 0, paddingLeft: 20, overflowWrap: "anywhere" }}>
        {(e?.aRappeler ?? []).slice(0, 5).map((v) => <li key={v.id}>{v.nom || t("sans_nom")}{v.commune ? `, ${v.commune}` : ""}</li>)}
      </ul>
      {demandes.length ? <p style={{ margin: 0 }}><strong>{t("bande_demandes", { n: demandes.length })}</strong></p> : null}
      <Link href="/admin/vendeurs" className="k-btn" style={{ alignSelf: "flex-start" }}>{t("bande_ouvrir")}</Link>
    </section>
  );
}
