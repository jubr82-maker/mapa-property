// Espace conformite (dec. 2026) : telechargement d'un modele prerempli, en
// PDF a remplir ou en Word, depuis les lignes de l'espace conformite.
//   - nomination, politique, evaluation : modeles 07 et 08, preremplis avec
//     l'equipe (gerant, suppleant), les dates connues et, pour l'evaluation,
//     les chiffres de l'annee calcules par le CRM ;
//   - questionnaire_personne, questionnaire_societe, notice : modeles 01, 02
//     et 03 vierges (pour relecture ; les versions client sont preremplies
//     depuis la fiche de l'affaire).
// Ordre : session admin, ligne au journal des acces (refus si indisponible),
// puis rendu. Jamais mis en cache. Aucun nom de client.
import { NextResponse } from "next/server";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { rendreDocx } from "@/lib/conformite/documents/docx";
import type { Document } from "@/lib/conformite/documents/modele";
import { noticeDonnees } from "@/lib/conformite/documents/notice";
import { documentOrganisation, FICHIERS_ORGANISATION, type DonneesOrganisation } from "@/lib/conformite/documents/organisation";
import { rendrePdf } from "@/lib/conformite/documents/pdf";
import { questionnairePersonne, questionnaireSociete, type Prerempli } from "@/lib/conformite/documents/questionnaires";
import { FR } from "@/lib/conformite/documents/textes-fr";
import { jourLux } from "@/lib/conformite/ecrans/espace";
import { FORMATS_MODELE, MODELES_TELECHARGEABLES, type CleModele, type FormatModele } from "@/lib/conformite/ecrans/signatures";
import { journaliser } from "@/lib/conformite/journal";
import { reponseTexteProvisoire } from "@/lib/documents/reponse-texte-provisoire";
import { siDefinitif } from "@/lib/documents/texte-provisoire";
import { supabaseService } from "@/lib/supabase-service";
import { dateCourte, montantCourt, nombre } from "@/app/admin/conformite/_components/format";
import { formatPercent } from "@/lib/format/numbers";
import { lireChiffresAnnee, lireReglages } from "@/app/admin/conformite/_components/lecture";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0, must-revalidate" };
const NON_CALCULE = "Non calculé : à compter dans les dossiers KYC de l'année";
const TYPES: Record<FormatModele, string> = { pdf: "application/pdf", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };

const VIERGE: Prerempli = { langue: "fr", referenceAffaire: null, role: null, identite: {}, bien: {} };
const FICHIERS_VIERGES = { questionnaire_personne: "01-Questionnaire-personne-physique", questionnaire_societe: "02-Questionnaire-societe", notice: "03-Notice-donnees-personnelles" } as const;

export async function GET(req: Request, { params }: { params: Promise<{ cle: string }> }) {
  const admin = await requireAdminRoute();
  if (!admin.ok) return admin.response;
  const { cle } = await params;
  const format = new URL(req.url).searchParams.get("format") ?? "pdf";
  if (!(MODELES_TELECHARGEABLES as readonly string[]).includes(cle) || !(FORMATS_MODELE as readonly string[]).includes(format)) {
    return NextResponse.json({ ok: false, erreur: "saisie" }, { status: 400, headers: NO_STORE });
  }
  const modele = cle as CleModele;
  const fmt = format as FormatModele;
  const svc = supabaseService();
  const trace = await journaliser(svc, { qui: admin.user.email ?? "inconnu", objet: "registre", action: "telechargement", detail: `modele:${modele}:${fmt}` });
  if (!trace) return NextResponse.json({ ok: false, erreur: "journal" }, { status: 503, headers: NO_STORE });

  const maintenant = new Date();
  let doc: Document;
  let nom: string;
  if (modele === "nomination" || modele === "politique" || modele === "evaluation") {
    // Reglages ou chiffres illisibles (IA18) : aucun document faux n'est rendu.
    const { reglages, illisible } = await lireReglages(svc);
    if (illisible) return NextResponse.json({ ok: false, erreur: "lecture" }, { status: 503, headers: NO_STORE });
    const d: DonneesOrganisation = {
      responsable: reglages?.responsable_nom ?? null,
      suppleant: reglages?.suppleant_nom ?? null,
      goamlLe: reglages?.goaml_acces_le ? dateCourte(reglages.goaml_acces_le, "fr") : null,
      politiqueVersion: reglages?.politique_version ?? null,
      aujourdhui: dateCourte(jourLux(maintenant), "fr"),
      chiffres: null,
    };
    if (modele === "evaluation") {
      const annee = Number(jourLux(maintenant).slice(0, 4));
      const c = await lireChiffresAnnee(svc, annee);
      if (!c) return NextResponse.json({ ok: false, erreur: "lecture" }, { status: 503, headers: NO_STORE });
      const pct = (n: number | null) => (n === null ? NON_CALCULE : formatPercent(n, "fr"));
      d.chiffres = {
        ventes: nombre(c.ventes, "fr"),
        locations: `${nombre(c.locations, "fr")}, dont ${nombre(c.locations10000, "fr")}`,
        societes: pct(c.pctSocietes),
        nonResidents: pct(c.pctNonResidents),
        distance: pct(c.pctDistance),
        pays: c.pays === null ? NON_CALCULE : nombre(c.pays, "fr"),
        prixMax: c.prixMax === null ? "Aucune vente avec un prix" : montantCourt(c.prixMax, "fr"),
      };
    }
    doc = documentOrganisation(modele, d);
    nom = FICHIERS_ORGANISATION[modele];
  } else {
    doc = modele === "questionnaire_personne" ? questionnairePersonne(FR, VIERGE) : modele === "questionnaire_societe" ? questionnaireSociete(FR, { ...VIERGE, societe: {} }) : noticeDonnees(FR, { langue: "fr", nomClient: null, dateRemise: "" });
    nom = FICHIERS_VIERGES[modele];
  }

  const cree = await siDefinitif(async () => (fmt === "pdf" ? await rendrePdf(doc, { date: maintenant }) : new Uint8Array(await rendreDocx(doc))));
  if (!cree.ok) return reponseTexteProvisoire(cree.texte);
  return new Response(new Uint8Array(cree.valeur), {
    status: 200,
    headers: {
      ...NO_STORE,
      "Content-Type": TYPES[fmt],
      "Content-Disposition": `attachment; filename="${nom}.${fmt}"`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
