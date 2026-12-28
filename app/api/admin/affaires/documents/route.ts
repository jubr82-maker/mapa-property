// Chantier 2B (dec. 2026) : telechargement d'un document client genere
// pour une partie d'une affaire (boutons « PDF prerempli », « Word » et
// « Voir » de la fiche). Admin seulement, verifie en premier. Ligne au
// journal AVANT de produire le fichier (sans journal, pas de fichier).
// Langue : celle du client si sa traduction est validee, sinon le francais.
import { NextResponse, type NextRequest } from "next/server";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { chargerAffaire } from "@/lib/conformite/donnees";
import { chargerReglagesTraduction, genererDocumentsClient, langueAutorisee, langueDoc, nomsFichiers, type LangueDoc } from "@/lib/conformite/documents/generer";
import { journaliser } from "@/lib/conformite/journal";
import { reponseTexteProvisoire } from "@/lib/documents/reponse-texte-provisoire";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DOCS = ["questionnaire_pdf", "questionnaire_docx", "pieces", "notice"] as const;
type Doc = (typeof DOCS)[number];

const refus = (code: string, status: number) => NextResponse.json({ error: code }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(req: NextRequest) {
  const admin = await requireAdminRoute();
  if (!admin.ok) return admin.response;
  const q = req.nextUrl.searchParams;
  const affaireId = q.get("affaire") ?? "";
  const partieId = q.get("partie") ?? "";
  const doc = q.get("doc") ?? "";
  const voir = q.get("mode") === "voir";
  if (!UUID.test(affaireId) || !UUID.test(partieId) || !(DOCS as readonly string[]).includes(doc)) return refus("saisie", 400);
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();

  const a = await chargerAffaire(svc, affaireId);
  if (!a.ok) return a.erreur === "introuvable" ? refus("introuvable", 404) : refus("lecture", 503);
  const partie = a.valeur.parties.find((p) => p.id === partieId);
  if (!partie) return refus("partie_introuvable", 404);
  const noms = nomsFichiers(a.valeur.affaire.reference, partie.role);
  const nom = { questionnaire_pdf: noms.questionnairePdf, questionnaire_docx: noms.questionnaireDocx, pieces: noms.pieces, notice: noms.notice }[doc as Doc];

  const trace = await journaliser(svc, { qui, objet: "affaire", action: "telechargement", cible_id: affaireId, cible_reference: a.valeur.affaire.reference, detail: `${doc} ${partie.contact.reference}` });
  if (!trace) return refus("journal", 503);

  const reglages = await chargerReglagesTraduction(svc);
  const langueClient: LangueDoc = langueDoc(partie.contact.langue);
  const langue: LangueDoc = langueAutorisee(langueClient, reglages) ? langueClient : "fr";
  const g = await genererDocumentsClient(a.valeur, partieId, { langue, reglages, seulement: [nom] });
  if (!g.ok) return g.erreur === "texte_provisoire" ? reponseTexteProvisoire(g.texte) : refus(g.erreur, 409);
  const f = g.fichiers.find((x) => x.nom === nom);
  if (!f) return refus("sans_objet", 404);
  return new NextResponse(Buffer.from(f.contenu), {
    status: 200,
    headers: {
      "Content-Type": f.type,
      "Content-Disposition": `${voir && f.type === "application/pdf" ? "inline" : "attachment"}; filename="${f.nom}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
