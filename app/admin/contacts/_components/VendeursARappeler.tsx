// En tete du CRM (25 dec. 2026) : vendeurs qui veulent vendre dans les 3 mois
// et que personne n'a encore rappeles. Rien a afficher : aucun bloc.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ErreurExpliquee } from "@/components/admin/aide/ErreurExpliquee";
import { chargerVendeurs } from "@/lib/crm/vendeurs";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { controlerLiens, demandesOuvertes, liensCoupes } from "@/lib/vendeur/gestion";

export async function VendeursARappeler() {
  const e = await chargerVendeurs(supabaseService()).catch(() => null);
  const demandesLues = await demandesOuvertes(supabaseService()).catch(() => null);
  // Liens vendeur coupes parce que le mandat a change ou s'est termine (B4).
  await controlerLiens(supabaseService()).catch(() => 0);
  const coupesLues = await liensCoupes(supabaseService()).catch(() => null);
  const demandes = demandesLues ?? [];
  const coupes = coupesLues ?? [];
  // Lecture en panne : dite, sinon un vendeur presse serait oublie (IA38).
  const panne = !e || e.erreur;
  // Demandes de l'espace vendeur ou liens coupes illisibles : ce n'est pas « aucun » (I188).
  const panneEspace = demandesLues === null || coupesLues === null;
  if (!panne && !panneEspace && !e.aRappeler.length && !demandes.length && !coupes.length) return null;
  const tv = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_vendeurs" });
  return (
    <section className="k-card k-card-orange" style={{ marginBottom: 24 }}>
      {panne ? <p style={{ margin: 0 }}>{tv("erreur_lecture")}<ErreurExpliquee cle="commun.lecture" suite /></p> : null}
      {panneEspace ? <div data-espace-illisible><strong>{tv("demandes_espace")}</strong><ErreurExpliquee cle="commun.lecture" /></div> : null}
      {e?.aRappeler.length ? <h2 className="k-card-title">{tv("bande_titre", { n: e.aRappeler.length })}</h2> : null}
      <ul style={{ margin: 0, paddingLeft: 20, overflowWrap: "anywhere" }}>
        {(e?.aRappeler ?? []).slice(0, 5).map((v) => <li key={v.id}>{v.nom || tv("sans_nom")}{v.commune ? `, ${v.commune}` : ""}</li>)}
      </ul>
      {demandes.length ? <p style={{ margin: 0 }}><strong>{tv("bande_demandes", { n: demandes.length })}</strong></p> : null}
      {coupes.length ? (
        <div data-liens-coupes>
          <p style={{ margin: 0 }}><strong>{tv("bande_liens_coupes", { n: coupes.length })}</strong></p>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {coupes.slice(0, 5).map((c) => <li key={c.id}><Link href={`/admin/properties/${c.bienId}/espace-vendeur#lien`}>{tv("bande_preparer_lien")}</Link></li>)}
          </ul>
        </div>
      ) : null}
      <Link href="/admin/vendeurs" className="k-btn" style={{ alignSelf: "flex-start" }}>{tv("bande_ouvrir")}</Link>
    </section>
  );
}
