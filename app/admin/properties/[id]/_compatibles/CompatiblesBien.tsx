// Croisements biens et contacts (16 dec. 2026) : sur la fiche d'un bien
// dans l'admin, les contacts dont la recherche correspond (score, distance,
// accord des envois), le bouton « Proposer a ces contacts » (modele
// « selection ») et, avant la publication, l'avant-premiere de 24 h
// proposee quand des contacts compatibles ont donne leur accord. Julien
// choisit : rien n'est automatique. Garde admin dans ce composant, avant la
// cle de service.
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { avantPremiereDe, bienCandidat, contactsCompatibles } from "@/lib/crm/croisements";
import { dateCourte, heureDe } from "@/lib/crm/contacts-outils";
import { chargerListeEnrichie } from "@/lib/crm/liste-enrichie";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { formatDecimal } from "@/lib/format/numbers";
import { TexteEntier } from "@/components/ui/NomPropre";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { ListeVide } from "@/components/admin/aide/ListeVide";
import { StatutExplique } from "@/components/admin/aide/StatutExplique";
import { AnnulerAvantPremiere, AvantPremiereBouton, PublierQuandMeme } from "./AvantPremiereBouton";

const MAX_AFFICHES = 30;

export async function CompatiblesBien({ bienId, publie }: { bienId: string; publie: boolean }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_emails" });
  const ta = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_avant_premiere" });
  const bien = await bienCandidat(svc, bienId);
  if (!bien) return null;
  const e = await chargerListeEnrichie(svc);
  const liste = contactsCompatibles(e, bien);
  // Noms de clients montres : une ligne au journal des acces (audit, IA63).
  if (liste.length) await logSensitive({ actor: user.email, action: "list", target: "contacts", id: bienId, count: Math.min(liste.length, MAX_AFFICHES) });
  const avecAccord =liste.filter((c) => c.accord === "oui").length;
  const { sql60, ap } = await avantPremiereDe(svc, bienId);
  const h = ap ? heureDe(ap.publier_apres) : null;

  return (
    <section id="contacts-compatibles" className="k-section" style={{ marginTop: 24 }}>
      <h2 className="k-h2">{t("bien_compatibles_titre", { n: liste.length })}</h2>
      {!sql60 ? <p className="k-band k-band-jaune"><TexteEntier texte={t("etat_sql60")} /></p> : null}
      {publie && liste.length ? <p className="k-band k-band-vert">{t("bien_alerte_publie", { n: liste.length })}</p> : null}
      {ap ? (
        <p className="k-band k-band-jaune">
          <TexteEntier texte={t("avant_premiere_en_cours", { date: dateCourte(ap.publier_apres), heure: h ? `${h.h}:${h.mi}` : "" })} />
          {ap.envoi_id ? <> <Link href={`/admin/emails/envoi/${ap.envoi_id}`} className="k-a">{t("ouvrir_envoi")}</Link></> : null}
        </p>
      ) : null}
      {ap && !publie ? <AnnulerAvantPremiere bienId={bienId} /> : null}
      {ap && !publie ? <PublierQuandMeme bienId={bienId} /> : null}
      <p><Link href={`/admin/rendez-vous-vendeur?bien=${bienId}`} className="k-a"><TexteEntier texte={ta("fiche_vendeur")} /></Link></p>
      <p><Link href={`/admin/properties/${bienId}/espace-vendeur`} className="k-a">{ta("espace_vendeur")}</Link></p>
      {liste.length ? (
        <>
          <p className="k-wrap">
            {(["oui", "a_demander", "non"] as const).filter((a) => liste.slice(0, MAX_AFFICHES).some((c) => c.accord === a)).map((a) => (
              <StatutExplique key={a} statut={`contacts_accord.${a}`}><span className={`kb-accord kb-accord-${a}`}>{t(`accord.${a}`)}</span></StatutExplique>
            ))}
          </p>
          <ul className="kb-compat">
            {liste.slice(0, MAX_AFFICHES).map((c) => (
              <li key={c.reference}>
                <Link href={`/admin/contacts/${c.reference}`} className="k-a">{[c.prenom, c.nom].filter(Boolean).join(" ") || c.reference}</Link>
                <span className="k-note">{c.reference} · {c.langue.toUpperCase()}</span>
                <span className="kb-score">{t("score", { n: c.score })}</span>
                <span className="k-note">{c.distance_km !== null ? t("distance", { km: formatDecimal(c.distance_km, ADMIN_LOCALE, { maxDecimals: 1 }) }) : t("distance_commune")}</span>
                <span className={`kb-accord kb-accord-${c.accord}`}>{t(`accord.${c.accord}`)}</span>
              </li>
            ))}
          </ul>
          {liste.length > MAX_AFFICHES ? <p className="k-note">{t("compatibles_plus", { n: liste.length - MAX_AFFICHES })}</p> : null}
          <div className="ke-actions" style={{ marginTop: 12 }}>
            <Link href={`/admin/emails/envoi/nouveau?modele=selection&bien=${bienId}`} className="k-btn">{t("proposer_contacts")}</Link>
            <Link href={`/admin/contacts?bien=${bienId}`} className="k-btn k-btn-ghost">{t("voir_dans_liste")}</Link>
          </div>
          {!publie && !ap && avecAccord > 0 && sql60 ? <p className="k-band k-band-jaune"><TexteEntier texte={ta("avertissement_sans_avant_premiere", { n: avecAccord })} /></p> : null}
      {!publie && !ap && avecAccord > 0 && sql60 ? <AvantPremiereBouton bienId={bienId} n={avecAccord} /> : null}
        </>
      ) : (
        <ListeVide cle="biens.compatibles" />
      )}
    </section>
  );
}
