// Chantier 2B (dec. 2026) : fiche contact (maquette 1). L'ouverture est
// journalisee AVANT tout dechiffrement (lib/crm/contacts.ts ouvrirFiche) :
// si le journal est indisponible, la fiche ne s'affiche pas.
import { redirect } from "next/navigation";
import { blocRendezVous } from "@/app/admin/agenda/bloc";
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { lireContactParReference, ouvrirFiche, TYPES_ECHANGE_SAISIS, type ContactLu } from "@/lib/crm/contacts";
import { chargerFichesEntrees, dernierControle, manuelsPourFiche, relancerAvantActeSiBesoin } from "@/lib/crm/controles";
import { nomsAFiltrer } from "@/lib/crm/fiche";
import { LIENS_OFFICIELS } from "@/lib/conformite/ecrans/espace";
import { nomPays } from "@/lib/geo/pays";
import { aUneAffaire } from "@/lib/crm/pack";
import { ADRESSE_FORMULAIRE } from "../_components/valeurs";
import type { ControlesProps } from "../_components/ControlesPanel";
import { estRefContact } from "@/lib/crm/contacts-outils";
import { supabaseService } from "@/lib/supabase-service";
import { emailsDuContact } from "@/lib/email/campagnes";
import { lireMarquages } from "@/lib/email/marquages";
import { modele as modeleEmail } from "@/lib/email/modeles-clients";
import { verifierProposition } from "@/lib/email/proposer-bien";
import { Epingler } from "@/components/admin/a27/Epingler";
import { FicheView } from "../_components/FicheView";
import { MessageView } from "../_components/MessageView";
import { getTranslations } from "next-intl/server";
import { rechercheDetail } from "@/lib/crm/avant-premiere";
import { TexteEntier } from "@/components/ui/NomPropre";
import { partiDepuis } from "@/lib/crm/vendeurs-crm";
import { ADMIN_LOCALE, formatDateOnly } from "@/lib/datetime";
import { estRoleVendeur } from "@/lib/vendeur/espace";
import { PartiAilleurs } from "../../vendeurs/_components/Vendeur";

export const dynamic = "force-dynamic";

export default async function FicheContactPage({ params }: { params: Promise<{ ref: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  if (!estRefContact(ref)) return <><AidePage route="/admin/contacts/[ref]" /><MessageView code="introuvable" /></>;
  const r = await ouvrirFiche(svc, user.email ?? "inconnu", ref);
  if (!r.ok) {
    if (r.erreur === "fusionne" && r.garde && estRefContact(r.garde)) redirect(`/admin/contacts/${r.garde}`);
    return <><AidePage route="/admin/contacts/[ref]" /><MessageView code={r.erreur} /></>;
  }
  const f = r.valeur;
  const c = f.contact;
  const controles = await donneesControles(user.email ?? "inconnu", c, f.sql54, f.cle);
  const rendezVous = await blocRendezVous(svc, user.email, "contact", c.id, c.reference);
  const emailsLus = await emailsDuContact(svc, c.id);
  const saluer = await svc.from("crm_contacts").select("saluer_prenom").eq("id", c.id).maybeSingle();
  const marquages = await lireMarquages(svc, c.id);
  const clientAffaire = await svc.from("crm_parties").select("affaire_id,crm_affaires!inner(statut)").eq("contact_id", c.id).in("crm_affaires.statut", ["acte_signe", "bail_signe"]).limit(1);
  const emails = {
    sql60: emailsLus.sql60 && !saluer.error,
    saluerPrenom: (saluer.data as { saluer_prenom?: boolean } | null)?.saluer_prenom === true,
    marquages: { ...marquages, clientAffaire: !clientAffaire.error && ((clientAffaire.data as unknown[] | null) ?? []).length > 0 },
    envoyes: emailsLus.emails.map((x) => ({ modele: x.modele, nom: modeleEmail(x.modele)?.nom ?? x.modele, langue: x.langue, envoye_le: x.envoye_le, choix: x.choix })),
  };
  // « Proposer » : verdict du serveur, lu seulement s'il y a un bien a proposer.
  const proposition = f.biens.tousPays.biens.length ? await verifierProposition(svc, c.reference) : null;
  // Delai et villages (D2) ; « Parti ailleurs » pour un vendeur ou bailleur (D3).
  const tv = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_vendeurs" });
  const detail = await rechercheDetail(svc, c.id).catch(() => null);
  const vendeur = estRoleVendeur(c.roles);
  const parti = vendeur ? await partiDepuis(svc, c.id).catch(() => null) : null;
  const complements = detail || vendeur ? (
    <section className="k-section" data-complements-fiche>
      {detail ? (
        <p className="k-sub" data-recherche-detail>
          <TexteEntier texte={tv("fiche_detail", { delai: detail.delai ? tv(`delai_acquereur_${detail.delai}`) : tv("delai_inconnu"), villages: detail.villages.join(", ") || tv("villages_aucun") })} />
        </p>
      ) : null}
      {vendeur ? (
        <div className="ks-actions">
          <span className="k-note">{parti === "sql68" ? tv("crm_sql68") : parti ? tv("crm_parti_depuis", { date: formatDateOnly(parti.slice(0, 10)) }) : tv("crm_pas_parti")}</span>
          {parti !== "sql68" ? <PartiAilleurs contactId={c.id} depuis={parti} /> : null}
        </div>
      ) : null}
    </section>
  ) : null;
  return (
    <>
    <AidePage route="/admin/contacts/[ref]" />
    {/* Nouvel admin seulement : garde la reference, jamais le nom. */}
    <Epingler href={`/admin/contacts/${c.reference}`} reference={c.reference} />
    {rendezVous}
    <FicheView
      complements={complements}
      propositionRefus={proposition && !proposition.ok ? proposition.erreur : null}
      contact={{
        reference: c.reference,
        nom: c.nom,
        prenom: c.prenom,
        type_contact: c.type_contact,
        langue: c.langue,
        roles: c.roles,
        telephone: c.telephone,
        email: c.email,
        adresse: c.adresse,
        projet: c.projet,
        types_bien: c.types_bien,
        communes: c.communes,
        chambres_min: c.chambres_min,
        budget_min: c.budget_min,
        budget_max: c.budget_max,
        options_bien: c.options_bien,
        prochaine_action: c.prochaine_action,
        prochaine_action_le: c.prochaine_action_le,
        consentement_offres: c.consentement_offres,
        consentement_le: c.consentement_le,
        source: c.source,
        reference_externe: c.reference_externe,
        origine_table: c.origine_table,
        charge_par: c.charge_par,
      }}
      historique={f.historique.map((h) => ({ id: h.id, le: h.le, type_echange: h.type_echange, texte: h.texte }))}
      biens={f.biens}
      doublons={f.doublons}
      conformite={f.conformite}
      demandes={f.demandes}
      nonLus={f.nonLus}
      fusions={f.fusions}
      typesEchange={TYPES_ECHANGE_SAISIS.map((x) => x.code)}
      maintenantIso={new Date().toISOString()}
      sql50={f.sql50}
      cle={f.cle}
      illisible={c.illisibles.length > 0}
      controles={controles}
      emails={emails}
    />
    </>
  );
}

const nomDe = (c: ContactLu) => [c.prenom, c.nom].filter(Boolean).join(" ") || c.reference;

/**
 * Contact complet : dernier controle (relance avant l'acte si plus de 30
 * jours et affaire en cours), entrees a examiner, personnes liees.
 */
async function donneesControles(qui: string, c: ContactLu, sql54: boolean, cle: boolean): Promise<ControlesProps> {
  const svc = supabaseService();
  const fi = c.fiche;
  const societe = c.type_contact === "societe";
  let controle = null as Awaited<ReturnType<typeof dernierControle>>;
  let presseNote: ControlesProps["presseNote"] = null;
  let entrees: ControlesProps["entrees"] = [];
  const liens: ControlesProps["liens"] = { representants: [], beneficiaires: [] };
  if (sql54 && cle && !c.illisibles.length) {
    await relancerAvantActeSiBesoin(svc, qui, c).catch(() => false);
    controle = await dernierControle(svc, c.id);
    const demandes = (controle?.lignes ?? []).flatMap((l) => l.examiner ?? []).map((x) => ({ liste: x.liste, identifiant: x.identifiant }));
    if (demandes.length) {
      entrees = (await chargerFichesEntrees(svc, demandes)).map((e) => ({
        liste: e.liste, identifiant: e.identifiant, nom_principal: e.nom_principal, noms: e.noms, dates_naissance: e.dates_naissance,
        lieux_naissance: e.lieux_naissance, nationalites: e.nationalites, pieces: e.pieces, programme: e.programme, motifs: e.motifs,
      }));
    }
    const presse = (await manuelsPourFiche(svc, c)).find((m) => m.controle === "presse" && m.a_jour);
    if (presse) presseNote = { resultat: presse.resultat, note: presse.note, le: presse.le };
    if (societe) {
      const noms = new Map<string, string>();
      const refs = [...new Set([...(fi.representants ?? []), ...(fi.beneficiaires ?? []).map((b) => b.reference)])].slice(0, 20);
      for (const ref of refs) {
        const lu = await lireContactParReference(svc, ref);
        noms.set(ref, lu ? nomDe(lu.contact) : ref);
      }
      liens.representants = (fi.representants ?? []).map((x) => ({ reference: x, nom: noms.get(x) ?? x }));
      liens.beneficiaires = (fi.beneficiaires ?? []).map((b) => ({ reference: b.reference, nom: noms.get(b.reference) ?? b.reference, pourcentage: b.pourcentage }));
    }
  }
  const codes = new Set<string>([...(fi.nationalites ?? []), ...(controle?.lignes ?? []).flatMap((l) => (l.pays ?? []).map((x) => x.code))]);
  const nomsPays = Object.fromEntries([...codes].map((x) => [x, nomPays(x, "fr")]));
  const prenom = societe ? "" : (fi.prenoms?.length ? fi.prenoms.join(" ") : (c.prenom ?? ""));
  return {
    reference: c.reference,
    societe,
    langue: c.langue,
    sql54,
    cle,
    presse: { prenom, nom: c.nom ?? "" },
    // La date d'expiration de la piece n'est pas gardee en clair avec le resultat : reprise de la fiche.
    controle: controle ? { fait_le: controle.fait_le, etat: controle.etat, lignes: controle.lignes.map((l) => (l.code === "piece" ? { ...l, date: fi.piece_expiration ?? null } : l)) } : null,
    client: {
      noms: societe ? [c.nom ?? ""] : nomsAFiltrer({ type_contact: c.type_contact, nom: c.nom, prenom: c.prenom, fiche: fi }).slice(0, 6),
      date_naissance: fi.date_naissance ?? null,
      lieu_naissance: [fi.ville_naissance, fi.pays_naissance ? nomPays(fi.pays_naissance, "fr") : null].filter(Boolean).join(", ") || null,
      nationalites: (fi.nationalites ?? []).map((x) => nomsPays[x] ?? x),
      piece: fi.piece_numero ? [fi.piece_numero, fi.piece_pays ? nomPays(fi.piece_pays, "fr") : null].filter(Boolean).join(", ") : null,
    },
    entrees,
    presseNote,
    validation: { valide_le: c.valide_le, valide_par: c.valide_par, retiree_le: c.validation_retiree_le, retiree_motif: c.validation_retiree_motif },
    rbe_depose_le: c.rbe_depose_le,
    liens,
    nomsPays,
    lienLbr: LIENS_OFFICIELS.find((l) => l.cle === "lbr")?.url ?? "https://www.lbr.lu",
    // Pack sans affaire liee : la fenetre propose les champs du bien (15 dec. 2026).
    packSansAffaire: (await aUneAffaire(svc, c.id).catch(() => null)) !== false
      ? null
      : { vente: !c.roles.some((r) => r === "bailleur" || r === "locataire") || c.roles.some((r) => r === "acquereur" || r === "vendeur"), listes: ADRESSE_FORMULAIRE() },
  };
}
