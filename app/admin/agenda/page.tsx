// Agenda de rendez-vous (janv. 2027, SQL 94) : vue du jour ou de la semaine,
// ajout et modification. Lecture apres la garde. Tant que le SQL 94 n'est pas
// execute, la page le dit et rien ne casse.
import { AidePage } from "@/components/admin/aide/AidePage";
import { Agenda, type DonneesAgenda } from "@/components/admin/a27/Agenda";
import type { DepartRdv } from "@/components/admin/a27/FormulaireRdv";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { etatA27 } from "@/lib/admin2027/activation";
import { estUuid } from "@/lib/crm/contacts-outils";
import { bornes, DUREE_DEFAUT, dureeDe, estJour, semaineDe } from "@/lib/crm/rendez-vous";
import { lireRendezVous, liensDe, liensDemandes, type RendezVous } from "@/lib/crm/rendez-vous-donnees";
import { formatTime, luxembourgIsoDate } from "@/lib/datetime";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

type Recherche = Partial<Record<"vue" | "date" | "rdv" | "nouveau" | "contact" | "bien" | "affaire" | "estimation", string>>;

const departDe = (r: RendezVous): DepartRdv => ({
  // Un rendez-vous reporte qu'on ouvre recoit une nouvelle date : il redevient prevu.
  id: r.id, type: r.type, etat: r.etat === "reporte" ? "prevu" : r.etat, jour: luxembourgIsoDate(r.debut), heure: formatTime(r.debut), duree: dureeDe(r), lieu: r.lieu ?? "", note: r.note ?? "", liens: liensDe(r),
});

export default async function AgendaPage({ searchParams }: { searchParams: Promise<Recherche> }) {
  const { user } = await requireAdminPage();
  const [sp, { actif, theme }] = await Promise.all([searchParams, etatA27()]);
  const svc = supabaseService();
  const aujourdhui = luxembourgIsoDate(new Date());
  const date = estJour(sp.date) ? sp.date : aujourdhui;
  const vue = sp.vue === "semaine" ? "semaine" : "jour";
  const jours = vue === "semaine" ? semaineDe(date) : [date];
  const [periode, reportes, ouvert] = await Promise.all([
    lireRendezVous(svc, bornes(jours[0], jours[jours.length - 1])),
    lireRendezVous(svc, { reportes: true }),
    estUuid(sp.rdv) ? lireRendezVous(svc, { id: sp.rdv }) : null,
  ]);
  const enPanne = [periode, reportes, ouvert].find((r) => r && !r.ok);
  const trouve = ouvert?.ok ? (ouvert.lignes[0] ?? null) : null;
  const etat = enPanne && !enPanne.ok ? enPanne.erreur : "ok";
  const nouveau = sp.nouveau === "1" && etat === "ok";
  const donnees: DonneesAgenda = {
    vue, date, aujourdhui, etat,
    lignes: periode.ok ? periode.lignes : [],
    aReplacer: reportes.ok ? reportes.lignes : [],
    refus: sp.rdv && etat === "ok" ? (!trouve ? "introuvable" : trouve.illisible ? "illisible" : null) : null,
    formulaire: trouve && !trouve.illisible ? departDe(trouve) : nouveau ? { id: null, type: "visite_acquereur", etat: "prevu", jour: date, heure: "", duree: DUREE_DEFAUT, lieu: "", note: "", liens: await liensDemandes(svc, sp) } : null,
  };
  const noms = new Set([...donnees.lignes, ...donnees.aReplacer, ...(trouve ? [trouve] : [])].flatMap((r) => r.contact?.reference ?? []));
  for (const l of donnees.formulaire?.liens ?? []) if (l.genre === "contact") noms.add(l.valeur);
  if (noms.size) await logSensitive({ actor: user.email, action: "list", target: "crm_contacts", count: noms.size });
  return (
    // Dans l'ancien admin, le fond du theme n'existe pas : il est pose ici.
    <div className={actif ? undefined : "a27-scene-seule"} data-a27-theme={actif ? undefined : theme}>
      <Agenda donnees={donnees} aide={<AidePage route="/admin/agenda" />} />
    </div>
  );
}
