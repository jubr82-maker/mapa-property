// Liste des contacts enrichie (16 dec. 2026, maquette
// docs/emails/maquette-liste-contacts.html). Garde admin, lecture avec la
// cle de service, noms dechiffres sur le serveur. Vues avec compteurs (et
// vues enregistrees), recherche, filtres, tri sur chaque colonne, apercu
// lateral, chargement progressif au-dela de 100 contacts.
import { AidePage } from "@/components/admin/aide/AidePage";
import { Contacts, type ContactVu } from "@/components/admin/a27/Contacts";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { etatA27 } from "@/lib/admin2027/activation";
import { lireApercus } from "@/lib/crm/apercus-contacts";
import { demandeAncienneListe, etiquettesDe, filtrerContacts, lireFiltresContacts } from "@/lib/crm/liste-2027";
import { empreinteTelephone, normaliserTelephone } from "@/lib/conformite/chiffrement";
import { chargerListeEnrichie } from "@/lib/crm/liste-enrichie";
import { appliquer, compterVues, lireFiltres, PAGE_LISTE, versQuery, type LigneListe } from "@/lib/crm/liste-filtres";
import { listerVues } from "@/lib/crm/vues-contacts";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";
import { TEXTES_EMAIL } from "@/lib/email/modeles-clients";
import { VendeursARappeler } from "./_components/VendeursARappeler";
import { ListeContactsView, type LigneVue } from "./_components/ListeContactsView";

export const dynamic = "force-dynamic";

const vers = (l: LigneListe): LigneVue => ({
  reference: l.reference,
  nom: l.nom,
  prenom: l.prenom,
  type_contact: l.type_contact,
  langue: l.langue,
  roles: l.roles,
  projet: l.projet,
  projet_deduit: l.projet_deduit,
  recherche: l.recherche,
  vend: l.vend,
  demande: l.demande,
  etape: l.etape,
  accord: l.accord,
  kyc: l.kyc,
  compatibles: l.compatibles.length,
  prochaine_action: l.prochaine_action,
  prochaine_action_le: l.prochaine_action_le,
  retard: l.retard,
  a_anonymiser: l.a_anonymiser,
  anonymise: l.anonymise,
  telephone: l.telephone,
  email: l.email,
});

export default async function ContactsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const sp = await searchParams;
  const filtres = lireFiltres(sp);
  const n = Math.min(5000, Math.max(PAGE_LISTE, Math.round(Number(typeof sp.n === "string" ? sp.n : PAGE_LISTE) / PAGE_LISTE) * PAGE_LISTE || PAGE_LISTE));
  const maintenantIso = new Date().toISOString();
  const { actif } = await etatA27();

  const e = await chargerListeEnrichie(svc);
  const outils = filtres.q && e.cle && /\d{4}/.test(filtres.q) ? { telNormalise: normaliserTelephone(filtres.q), empreinteTel: empreinteTelephone(filtres.q), normaliser: (v: string | null) => normaliserTelephone(v) } : {};
  // Nouvel admin (janv. 2027) : etiquettes et apercu. La liste d'avant (vues,
  // accords, export, e-mail a une liste) s'ouvre avec liste=complete ou un de
  // ses propres filtres.
  if (actif && !demandeAncienneListe(sp)) {
    const f = lireFiltresContacts(sp);
    const lisible = e.sql50 && e.cle && !e.erreur;
    const { lignes, nombres } = filtrerContacts(e.lignes, f, outils);
    const page = lisible ? lignes.slice(0, n) : [];
    const a = await lireApercus(svc, page.map((l) => l.id));
    await logSensitive({ actor: user.email, action: "list", target: "contacts", count: page.length });
    const contacts = page.map((l): ContactVu => ({
      reference: l.reference, nom: [l.prenom, l.nom].filter((x) => x?.trim()).join(" ") || null, langue: l.langue, etiquettes: etiquettesDe(l), deduit: l.projet_deduit,
      types: l.recherche.types, communes: l.recherche.communes, chambres: l.recherche.chambres_min, budgetMin: l.recherche.budget_min, budgetMax: l.recherche.budget_max, vend: l.vend,
      etape: l.etape, demande: l.demande, compatibles: l.compatibles.length,
      prochaine: l.prochaine_action ? { texte: l.prochaine_action, le: l.prochaine_action_le, retard: l.retard } : null,
      derniere: a.actions === "panne" ? "panne" : (a.actions.get(l.id) ?? null), rdv: typeof a.rdv === "string" ? a.rdv : (a.rdv.get(l.id) ?? []),
      telephone: l.telephone, email: l.email,
    }));
    const lieux = [...new Set(e.lignes.filter((l) => !l.anonymise).flatMap((l) => [...l.recherche.communes, l.vend.commune ?? ""]).filter(Boolean))].sort((x, y) => x.localeCompare(y, "fr"));
    return <Contacts contacts={lisible ? contacts : null} total={lignes.length} nombres={nombres} communes={lieux} filtres={f} n={n} doublons={e.paires} aide={<AidePage route="/admin/contacts" />} />;
  }
  const lignes = appliquer(e.lignes, filtres, outils);
  const compteurs = compterVues(e.lignes, { ...filtres, vue: "tous" }, outils);
  const vues = e.sql60 ? await listerVues(svc) : { sql60: false, vues: [] };
  const compteursVues = Object.fromEntries(vues.vues.map((v) => {
    const f = lireFiltres(new URLSearchParams(v.query));
    return [v.id, appliquer(e.lignes, f, {}).length];
  }));
  const communes = [...new Set(e.lignes.flatMap((l) => [...l.recherche.communes, l.vend.commune ?? ""]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const origines = [...new Set(e.lignes.map((l) => l.demande?.origine ?? "").filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr"));
  const doublons = e.paires;

  await logSensitive({ actor: user.email, action: "list", target: "contacts", count: Math.min(n, lignes.length) });

  return (
    <>
    <AidePage route="/admin/contacts" />
    <VendeursARappeler />
    <ListeContactsView
      lignes={lignes.slice(0, n).map(vers)}
      total={lignes.length}
      n={n}
      filtres={filtres}
      query={versQuery(filtres)}
      compteurs={compteurs}
      vues={vues.vues.map((v) => ({ ...v, n: compteursVues[v.id] ?? 0 }))}
      communes={communes}
      origines={origines}
      maintenantIso={maintenantIso}
      etat={{ sql50: e.sql50, sql59: e.sql59, sql60: e.sql60, cle: e.cle, erreur: !!e.erreur }}
      doublons={doublons}
      modeles={TEXTES_EMAIL.modeles.map((m) => ({ id: m.id, nom: m.nom, groupe: m.groupe }))}
      complete={actif}
    />
    </>
  );
}
