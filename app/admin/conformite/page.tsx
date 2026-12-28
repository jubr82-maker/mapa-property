// Chantier 2B (dec. 2026) : espace conformite (maquette 7). Lecture avec la
// cle de service APRES la garde admin ; seuls les chiffres, dates et etats
// partent vers l'ecran (aucun nom de client, aucune piece).
// Audit du 28 dec. 2026 (IA18) : une lecture en echec s'affiche « lecture
// impossible » et ses points ne comptent jamais comme prets.
import { AidePage } from "@/components/admin/aide/AidePage";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { ouvrir } from "@/lib/conformite/chiffrement";
import {
  bilanAED, calculerPointsAED, chiffresAnnee, documentsReference, echeances, erreurSchema, etatsRegistres, fraicheurListes, jourLux,
  type CleAED, type DossierResume, type LigneVeille,
} from "@/lib/conformite/ecrans/espace";
import { conservationDossier } from "@/lib/conformite/ecrans/dossier";
import { PARTIES_DOSSIER, type EtatPartie } from "@/lib/conformite/listes";
import { supabaseService } from "@/lib/supabase-service";
import { dernieresSignatures } from "@/lib/conformite/ecrans/signatures";
import { EspaceView, type LectureEspace } from "./_components/EspaceView";
import { echeanceActes, lireActesAVenir } from "@/lib/conformite/actes";
import {
  compter, compterControlesManquants, compterDeclarations, derniereDate, lireAffaires, lireListesSiPossible, lireParties, lireReglages, lireSignatures, lireTout, un,
} from "./_components/lecture";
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

  const { reglages, sql: sqlReglages, illisible: reglagesKo } = await lireReglages(svc);
  const listesLues = await lireListesSiPossible(svc);
  const listes = listesLues ?? [];
  const { signatures, sql: sql52, illisible: signaturesKo } = await lireSignatures(svc);
  const controles = await compterControlesManquants(svc);

  // Dossiers (etats, revues, conservation, piece d'identite dechiffree ici)
  const colonnesEtats = PARTIES_DOSSIER.map((p) => p.colonne).join(",");
  const colonnesDossier = (affaire: string) =>
    `id,${colonnesEtats},mode_rencontre,prochaine_revue,fin_relation,fin_conservation,piece_expiration,crm_parties(affaire_id,contact_id,crm_affaires(${affaire}))`;
  // Fin de relation notee sur l'affaire (SQL 50) : lue aussi (audit A9) ; colonne absente, sans elle.
  let lectureDossiers = await lireTout(svc, "kyc_dossiers", colonnesDossier("statut,fin_relation"));
  if (lectureDossiers.sql) lectureDossiers = await lireTout(svc, "kyc_dossiers", colonnesDossier("statut"));
  const lus = (lectureDossiers.lignes ?? []).map((d): DossierResume & { illisible: boolean } => {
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
      fin_conservation: conservationDossier(d.fin_conservation, affaire?.fin_relation),
      expiration,
      illisible: !!o?.illisibles?.length,
    };
  });
  const cleAbsente = lus.some((d) => d.illisible);
  const dossiersKo = !lectureDossiers.lignes;
  const dossiers: DossierResume[] = lus;

  const filtrages = (await lireTout(svc, "kyc_filtrages", "id,dossier_id,source", { dans: ["source", ["sanctions_ue", "sanctions_onu"]] })).lignes;

  // Affaires et parties (chiffres de l'annee, societes)
  const affaires = await lireAffaires(svc);
  const parties = await lireParties(svc);
  const statutAffaire = new Map((affaires ?? []).map((a) => [a.id, a.statut]));
  const societes: string[] = [];
  for (const p of parties ?? []) {
    if (statutAffaire.get(p.affaire_id) === "abandonnee") continue;
    if (p.type_contact === "societe") societes.push(p.contact_id);
    if (p.societe) societes.push(p.societe);
  }
  const beneficiaires = (await lireTout(svc, "kyc_beneficiaires", "id,societe_id,identite_verifiee,rbe_extrait_depose")).lignes;
  const declarations = await compterDeclarations(svc, annee);

  // Registres
  const formation = await derniereDate(svc, "registre_formations", "date_formation");
  const controle = await derniereDate(svc, "registre_controles_internes", "date_controle");
  const comptes = {
    dossiers: dossiersKo ? null : dossiers.length,
    beneficiaires: beneficiaires ? beneficiaires.length : null,
    filtrages: await compter(svc, "kyc_filtrages"),
    vigilance: await compter(svc, "kyc_dossiers", { eq: ["niveau_risque", "eleve"] }),
    demandes: await compter(svc, "registre_demandes_autorites"),
    formations: await compter(svc, "registre_formations"),
    controles: await compter(svc, "registre_controles_internes"),
    incidents: await compter(svc, "registre_incidents_donnees"),
    reprise: await compter(svc, "registre_reprise_dossiers"),
    veille: await compter(svc, "registre_veille"),
  };
  const aRegulariser = await compter(svc, "registre_reprise_dossiers", { dans: ["etat", ["a_reprendre", "en_cours"]] });

  const { data: veilleBrute, error: eVeille } = await svc.from("registre_veille").select("id,date_veille,source,texte_reference,resume,impact,action_prevue,faite_le").order("date_veille", { ascending: false }).limit(50);
  const actesLus = await lireActesAVenir(svc, maintenant);

  // Points dont une lecture a echoue, et liste pour le bandeau de la page.
  const pointsKo = new Set<CleAED>();
  if (reglagesKo) for (const c of ["nomination", "politique", "evaluation", "goaml"] as const) pointsKo.add(c);
  if (dossiersKo) pointsKo.add("dossiers").add("filtrage");
  if (!filtrages) pointsKo.add("filtrage");
  if (!affaires || !parties || !beneficiaires) pointsKo.add("societes");
  if (formation.illisible || controle.illisible) pointsKo.add("registres");
  if (!listesLues) pointsKo.add("listes");
  const chiffres = affaires && parties && !dossiersKo && declarations !== null ? chiffresAnnee({ annee, affaires, parties, dossiers, declarationsCrf: declarations }) : null;
  const registresKo = formation.illisible || controle.illisible || aRegulariser === null || Object.values(comptes).some((n) => n === null);
  const illisibles = (
    [
      ["reglages", reglagesKo],
      ["listes", !listesLues],
      ["signatures", signaturesKo && !sql52],
      ["dossiers", dossiersKo || !filtrages || !controles],
      ["societes", !beneficiaires],
      ["affaires", !affaires || !parties || !actesLus],
      ["alertes", declarations === null],
      ["registres", registresKo || !!eVeille],
    ] as [LectureEspace, boolean][]
  ).flatMap(([cle, ko]) => (ko ? [cle] : []));

  const points = calculerPointsAED({
    reglages,
    dossiers,
    filtrages: (filtrages ?? []) as { dossier_id: string; source: string }[],
    societes,
    beneficiaires: (beneficiaires ?? []).map((b) => ({ societe_id: b.societe_id as string, identite_verifiee: b.identite_verifiee === true, rbe_extrait_depose: b.rbe_extrait_depose === true })),
    derniereFormation: formation.date,
    dernierControle: controle.date,
    listes,
    maintenant,
    illisibles: pointsKo,
  });

  return (
    <>
    <AidePage route="/admin/conformite" />
    <EspaceView
      sqlManquant={sqlReglages || lectureDossiers.sql || (!!eVeille && erreurSchema(eVeille.code))}
      sql52={sql52}
      illisibles={illisibles}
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
      documents={documentsReference(reglages, maintenant, reglagesKo)}
      chiffres={chiffres}
      registres={etatsRegistres(comptes, aRegulariser)}
      echeances={echeances({ derniereFormation: formation.date, dossiers, maintenant, cleAbsente, illisibles: { formation: formation.illisible, dossiers: dossiersKo } })}
      actes={actesLus ? echeanceActes(actesLus, maintenant) : null}
      veille={eVeille ? null : ((veilleBrute ?? []) as LigneVeille[])}
      listes={listesLues}
      fraicheur={listesLues ? fraicheurListes(listes, maintenant) : { jamais: [], anciennes: [] }}
      signatures={dernieresSignatures(signatures)}
      controles={controles}
      aujourdhui={jourLux(maintenant)}
    />
    </>
  );
}
