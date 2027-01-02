// Barriere IA (15 dec. 2026) : rapport du jour (meme contenu que l'e-mail de
// 7 h), historique de 30 jours (table rapports_quotidiens, SQL 56). Aucune
// donnee de client : references, nombres et liens de l'admin.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { afficherRapport, chargerHistorique, construireRapport, dateRapport, rapportSansDonnee, type Rapport, type Traduire } from "@/lib/security/rapport-quotidien";
import { aujourdhuiLux } from "@/lib/conformite/ecrans/dossier";
import { supabaseService } from "@/lib/supabase-service";
import { PastilleEtat, RapportVue } from "@/components/admin/rapport/RapportVue";
import { TexteEntier } from "@/components/ui/NomPropre";
import { AidePage } from "@/components/admin/aide/AidePage";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";

export const dynamic = "force-dynamic";

export default async function RapportDuJourPage({ searchParams }: { searchParams: Promise<{ jour?: string | string[] }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const brut = Array.isArray(sp.jour) ? sp.jour[0] : sp.jour;
  const demande = /^\d{4}-\d{2}-\d{2}$/.test(String(brut ?? "")) ? String(brut) : null;
  const tr = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_rapport" });
  const t: Traduire = (cle, valeurs) => tr(cle as never, valeurs as never);
  const svc = supabaseService();
  const historique = await chargerHistorique(svc);
  const disponible = historique.disponible;
  // Table absente ou lecture ratee : deux textes, seul le premier demande un SQL.
  const sansHistorique = historique.illisible ? "page_illisible" : "page_indisponible";
  // Contenu enregistre verifie de nouveau avant affichage.
  const rapports = historique.rapports.filter((r) => rapportSansDonnee(r.contenu));
  const aujourdhui = aujourdhuiLux();
  let rapport: Rapport | null = rapports.find((r) => r.jour === (demande ?? aujourdhui))?.contenu ?? null;
  // Pas encore de rapport ce matin : calcule a l'instant (rien n'est enregistre).
  let direct = false;
  if (!rapport && !demande) {
    // Chaque lecture ratee est deja dite dans le rapport : une erreur qui sort
    // d'ici vient du site, pas de la base. L'ecran d'erreur la montre avec son code.
    const calcule = await construireRapport(svc);
    if (!rapportSansDonnee(calcule)) throw new Error("rapport refuse : il contient autre chose que des references et des nombres");
    rapport = calcule;
    direct = true;
  }
  const etats = { vert: t("etat_vert"), orange: t("etat_orange"), rouge: t("etat_rouge") };
  return (
    <>
    <AidePage route="/admin/rapport-du-jour" />
    <div className="space-y-8">
      <header className="space-y-2">
        <h1 className="font-display text-4xl font-bold text-[#3D4F63]"><TexteEntier texte={t("titre")} /></h1>
        <p className="text-sm text-[#3D4F63]/70"><TexteEntier texte={t("page_intro")} /></p>
        {/* Une explication par couleur, une seule fois pour toute la page. */}
        <p className="flex flex-wrap gap-x-5">
          {(["vert", "orange", "rouge"] as const).map((e) => (
            <StatutExplique key={e} statut={`voyant.${e}`} compact><PastilleEtat etat={e} libelle={etats[e]} /></StatutExplique>
          ))}
        </p>
      </header>
      {rapport ? (
        <div className="space-y-3">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#3D4F63]/70">{t("page_genere", { date: dateRapport(rapport.jour) })}</p>
          {direct ? <p className="text-sm text-[#3D4F63]/70"><TexteEntier texte={t(historique.illisible ? "page_direct_illisible" : "page_direct")} /></p> : null}
          <RapportVue rapport={afficherRapport(rapport, t)} libelles={{ etat: etats, ouvrir: t("ouvrir") }} />
        </div>
      ) : disponible ? (
        <ListeVide cle="rapport.jour" />
      ) : (
        <p className="text-sm text-[#3D4F63]/70"><TexteEntier texte={t(sansHistorique)} /></p>
      )}
      <section className="rounded-2xl border border-[#3D4F63]/15 bg-white p-5">
        <h2 className="font-display text-xl font-bold text-[#3D4F63]">{t("page_historique")}</h2>
        {!disponible ? (
          <p className="mt-2 text-sm text-[#3D4F63]/70"><TexteEntier texte={t(sansHistorique)} /></p>
        ) : rapports.length === 0 ? (
          <ListeVide cle="rapport.historique" />
        ) : (
          <ul className="mt-3 divide-y divide-[#3D4F63]/10">
            {rapports.map((r) => (
              <li key={r.jour} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm text-[#3D4F63]">
                <span className="font-mono">{dateRapport(r.jour)}</span>
                <PastilleEtat etat={r.etat} libelle={etats[r.etat]} />
                <span className="text-[#3D4F63]/70">{r.envoye_le ? t("page_envoye") : t("page_non_envoye")}</span>
                <Link href={`/admin/rapport-du-jour?jour=${r.jour}`} className="font-mono text-xs uppercase tracking-[0.15em] underline underline-offset-4 hover:no-underline">
                  {t("page_voir")}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
    </>
  );
}
