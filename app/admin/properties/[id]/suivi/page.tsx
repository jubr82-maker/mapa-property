// Suivi d'un bien (janv. 2027) : qualite de l'annonce, recherches des clients,
// chiffres du site, demandes et rendez-vous. Lecture apres la garde.
import { notFound } from "next/navigation";
import { AidePage } from "@/components/admin/aide/AidePage";
import { BlocProprietaire } from "@/components/admin/a27/BlocProprietaire";
import { BlocRdvFiche } from "@/components/admin/a27/BlocRdvFiche";
import { SuiviBien } from "@/components/admin/a27/SuiviBien";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { etatA27 } from "@/lib/admin2027/activation";
import { chargerSuiviDuBien } from "@/lib/biens/donnees";
import { lireRendezVous } from "@/lib/crm/rendez-vous-donnees";
import { propertyPathFor } from "@/lib/listing/property-paths";
import { lireGestionProprietaire } from "@/lib/proprietaire/gestion";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

export default async function SuiviBienPage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = await requireAdminPage();
  const [{ id }, { actif, theme }] = await Promise.all([params, etatA27()]);
  const svc = supabaseService();
  const pannes: unknown[] = [];
  const suivi = await chargerSuiviDuBien(svc, id, undefined, (e) => void pannes.push(e));
  if (suivi === "absent") notFound();
  if (!suivi) return <><AidePage route="/admin/properties/[id]/suivi" /><LectureImpossible parent="/admin/properties" erreur={pannes[0]} /></>;
  const [rdv, gestion] = await Promise.all([lireRendezVous(svc, { bien: suivi.bien.id }), lireGestionProprietaire(svc, suivi.bien.id)]);
  const maintenant = new Date().toISOString();
  const rendezVous = rdv.ok ? rdv.lignes : [];
  // Noms montres : comptes au journal des acces, jamais ecrits.
  const contacts = new Set([...(suivi.recherches ?? []).slice(0, 30).map((c) => c.reference), ...rendezVous.flatMap((r) => r.contact?.reference ?? [])]).size;
  if (contacts) await logSensitive({ actor: user.email, action: "list", target: "crm_contacts", count: contacts });
  if (suivi.demandes?.length) await logSensitive({ actor: user.email, action: "list", target: "leads", count: Math.min(suivi.demandes.length, 20) });
  const lienSite = suivi.bien.enLigne && suivi.chemin.slug ? `/fr${propertyPathFor(suivi.chemin as Parameters<typeof propertyPathFor>[0], "fr")}` : null;
  return (
    <div className={actif ? undefined : "a27-scene-seule"} data-a27-theme={actif ? undefined : theme}>
      <SuiviBien
        suivi={suivi}
        lienSite={lienSite}
        rendezVous={<BlocRdvFiche surFeuille={false} etat={rdv.ok ? "ok" : rdv.erreur} lignes={rendezVous} lien={{ genre: "bien", valeur: suivi.bien.id }} maintenant={maintenant} />}
        proprietaire={<BlocProprietaire bien={suivi.bien.id} gestion={gestion} maintenant={maintenant} />}
        aide={<AidePage route="/admin/properties/[id]/suivi" />}
      />
    </div>
  );
}
