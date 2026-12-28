// Chantier 2B (dec. 2026) : espace conformite (maquette 7). Lecture avec la
// cle de service APRES la garde admin ; seuls les chiffres, dates et etats
// partent vers l'ecran (aucun nom de client, aucune piece).
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ouvrir } from "@/lib/conformite/chiffrement";
import {
  bilanAED, calculerPointsAED, chiffresAnnee, documentsReference, echeances, erreurSchema, etatsRegistres, fraicheurListes, jourLux,
  type AffaireResume, type DossierResume, type LigneVeille, type PartieResume,
} from "@/lib/conformite/ecrans/espace";
import { PARTIES_DOSSIER, type EtatPartie } from "@/lib/conformite/listes";
import { supabaseService } from "@/lib/supabase-service";
import { dernieresSignatures } from "@/lib/conformite/ecrans/signatures";
import { EspaceView } from "./_components/EspaceView";
import { echeanceActes, lireActesAVenir } from "@/lib/conformite/actes";
import { compter, compterControlesManquants, derniereDate, lireListesSiPossible, lireReglages, lireSignatures, un } from "./_components/lecture";
import "./_components/espace.css";

export const dynamic = "force-dynamic";
// Le bouton « Telecharger les listes maintenant » (action serveur de cette
// page) peut prendre jusqu'a 270 secondes : limite de la fonction a 300 s.
export const maxDuration = 300;

type Ligne = Record<string, unknown>;

export default async function EspaceConformitePage() {
  await requireAdminPage();
  const svc = supabaseService();
  const maintenant = new Date();
  const annee = Number(jourLux(maintenant).slice(0, 4));

  const { reglages, sql: sqlReglages } = await lireReglages(svc);
  const listesLues = await lireListesSiPossible(svc);
  const listes = listesLues ?? [];
  const { signatures, sql: sql52 } = await lireSignatures(svc);
  const controles = await compterControlesManquants(svc);

  // Dossiers (etats, revues, conservation, piece d'identite dechiffree ici)
  const colonnesEtats = PARTIES_DOSSIER.map((p) => p.colonne).join(",");
  const { data: dossiersBruts, error: eDossiers } = await svc
    .from("kyc_dossiers")
    .select(`id,${colonnesEtats},mode_rencontre,prochaine_revue,fin_relation,fin_conservation,piece_expiration,crm_parties(affaire_id,contact_id,crm_affaires(statut))`)
    .limit(5000);
  const lus = ((dossiersBruts ?? []) as unknown as Ligne[]).map((d): DossierResume & { illisible: boolean } => {
    const partie = un(d.crm_parties as Ligne | Ligne[] | null);
    const affaire = un(partie?.crm_affaires as Ligne | Ligne[] | null);
    const o = typeof d.piece_expiration === "string" && d.piece_expiration ? ouvrir("kyc_dossiers", { piece_expiration: d.piece_expiration }) : null;
    const expiration = typeof o?.piece_expiration === "string" ? o.piece_expiration : null;
    return {
      id: d.id as string,
      contact_id: (partie?.contact_id as string) ?? null,
      affaire_id: (partie?.affaire_id as string) ?? null,
      affaire_statut: (affaire?.statut as string) ?? null,
      etats: PARTIES_DOSSIER.map((p) => d[p.colonne] as EtatPartie),
      mode_rencontre: (d.mode_rencontre as string) ?? null,
      prochaine_revue: (d.prochaine_revue as string) ?? null,
      fin_relation: (d.fin_relation as string) ?? null,
      fin_conservation: (d.fin_conservation as string) ?? null,
      expiration,
      illisible: !!o?.illisibles?.length,
    };
  });
  const cleAbsente = lus.some((d) => d.illisible);
  const dossiers: DossierResume[] = lus;

  const { data: filtrages } = await svc.from("kyc_filtrages").select("dossier_id,source").in("source", ["sanctions_ue", "sanctions_onu"]).limit(20000);

  // Affaires et parties (chiffres de l'annee, societes)
  const { data: affairesBrutes } = await svc.from("crm_affaires").select("id,type_affaire,prix,statut,cree_le").limit(10000);
  const affaires: AffaireResume[] = ((affairesBrutes ?? []) as Ligne[]).map((a) => ({
    id: a.id as string,
    type_affaire: String(a.type_affaire),
    prix: a.prix === null || a.prix === undefined ? null : Number(a.prix),
    statut: String(a.statut),
    cree_le: String(a.cree_le ?? ""),
  }));
  const { data: partiesBrutes } = await svc
    .from("crm_parties")
    .select("affaire_id,contact_id,role,societe_representee_id,crm_contacts!crm_parties_contact_id_fkey(type_contact)")
    .limit(20000);
  const statutAffaire = new Map(affaires.map((a) => [a.id, a.statut]));
  const parties: PartieResume[] = [];
  const societes: string[] = [];
  for (const p of (partiesBrutes ?? []) as unknown as Ligne[]) {
    const c = un(p.crm_contacts as Ligne | Ligne[] | null);
    const type = (c?.type_contact as string) ?? null;
    parties.push({ affaire_id: p.affaire_id as string, contact_id: p.contact_id as string, role: String(p.role), type_contact: type });
    if (statutAffaire.get(p.affaire_id as string) !== "abandonnee") {
      if (type === "societe") societes.push(p.contact_id as string);
      if (p.societe_representee_id) societes.push(p.societe_representee_id as string);
    }
  }
  const { data: beneficiaires } = await svc.from("kyc_beneficiaires").select("societe_id,identite_verifiee,rbe_extrait_depose").limit(10000);

  const { count: declarations } = await svc
    .from("kyc_alertes")
    .select("id", { count: "exact", head: true })
    .eq("decision", "declaration_crf")
    .gte("signale_le", `${annee}-01-01`)
    .lt("signale_le", `${annee + 1}-01-01`);

  // Registres
  const derniereFormation = await derniereDate(svc, "registre_formations", "date_formation");
  const dernierControle = await derniereDate(svc, "registre_controles_internes", "date_controle");
  const comptes = {
    dossiers: dossiers.length,
    beneficiaires: (await compter(svc, "kyc_beneficiaires")).n,
    filtrages: (await compter(svc, "kyc_filtrages")).n,
    vigilance: (await compter(svc, "kyc_dossiers", { eq: ["niveau_risque", "eleve"] })).n,
    demandes: (await compter(svc, "registre_demandes_autorites")).n,
    formations: (await compter(svc, "registre_formations")).n,
    controles: (await compter(svc, "registre_controles_internes")).n,
    incidents: (await compter(svc, "registre_incidents_donnees")).n,
    reprise: (await compter(svc, "registre_reprise_dossiers")).n,
    veille: (await compter(svc, "registre_veille")).n,
  };
  const aRegulariser = (await compter(svc, "registre_reprise_dossiers", { dans: ["etat", ["a_reprendre", "en_cours"]] })).n;

  const { data: veilleBrute, error: eVeille } = await svc.from("registre_veille").select("id,date_veille,source,texte_reference,resume,impact,action_prevue,faite_le").order("date_veille", { ascending: false }).limit(50);

  const points = calculerPointsAED({
    reglages,
    dossiers,
    filtrages: (filtrages ?? []) as { dossier_id: string; source: string }[],
    societes,
    beneficiaires: ((beneficiaires ?? []) as Ligne[]).map((b) => ({ societe_id: b.societe_id as string, identite_verifiee: b.identite_verifiee === true, rbe_extrait_depose: b.rbe_extrait_depose === true })),
    derniereFormation,
    dernierControle,
    listes,
    maintenant,
  });

  return (
    <>
    <AidePage route="/admin/conformite" />
    <EspaceView
      sqlManquant={sqlReglages || (!!eDossiers && erreurSchema(eDossiers.code)) || (!!eVeille && erreurSchema(eVeille.code))}
      sql52={sql52}
      bilan={bilanAED(points)}
      points={points}
      organisation={{
        responsableNom: reglages?.responsable_nom ?? null,
        responsableFonction: reglages?.responsable_fonction ?? null,
        suppleantNom: reglages?.suppleant_nom ?? null,
        nominationLe: reglages?.nomination_signee_le ?? null,
        goamlLe: reglages?.goaml_acces_le ?? null,
        suppleantPret: !!reglages?.suppleant_email,
        questionnaireReluLe: reglages?.questionnaire_societe_relu_le ?? null,
        noticeRelueLe: reglages?.notice_relue_le ?? null,
      }}
      documents={documentsReference(reglages, maintenant)}
      chiffres={chiffresAnnee({ annee, affaires, parties, dossiers, declarationsCrf: declarations ?? 0 })}
      registres={etatsRegistres(comptes, aRegulariser)}
      echeances={echeances({ derniereFormation, dossiers, maintenant, cleAbsente })}
      actes={echeanceActes((await lireActesAVenir(svc, maintenant)) ?? [], maintenant)}
      veille={(veilleBrute ?? []) as LigneVeille[]}
      listes={listes}
      fraicheur={listesLues ? fraicheurListes(listes, maintenant) : { jamais: [], anciennes: [] }}
      signatures={dernieresSignatures(signatures)}
      controles={controles}
      aujourdhui={jourLux(maintenant)}
    />
    </>
  );
}
