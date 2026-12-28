// Chantier 2B (dec. 2026) : envoi des documents d'une partie (maquette 8).
// Garde admin en tete. Le corps du mail affiche est celui qui partira
// (corpsMail), pour chaque combinaison de documents coches.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AidePage } from "@/components/admin/aide/AidePage";
import { LectureImpossible } from "@/components/admin/LectureImpossible";
import { requireAdminPage } from "@/lib/admin/require-admin";
import { chargerAffaire } from "@/lib/conformite/donnees";
import { chargerReglagesTraduction, langueAutorisee, langueDoc, LANGUES_DOC, type LangueDoc } from "@/lib/conformite/documents/generer";
import { journaliser } from "@/lib/conformite/journal";
import { corpsMail, DESTINATAIRE_DOCUMENTS, signaturePourMail, sujetMail } from "@/lib/conformite/mail";
import { cleCombinaison, combinaisons, documentsPrevus, estSocietePartie } from "@/lib/crm/affaires-calculs";
import { estRefAffaire, idAffaireParRef, nomContact, sectionBien, titrePour } from "@/lib/crm/affaires";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { supabaseService } from "@/lib/supabase-service";
import { EnvoiView } from "../../_components/EnvoiView";
import { FicheMessage } from "../../_components/FicheView";
import "../../_components/affaires.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_affaires" });
  return { title: t("envoi.fil"), robots: { index: false, follow: false } };
}

export default async function Page({ params, searchParams }: { params: Promise<{ ref: string }>; searchParams: Promise<{ partie?: string }> }) {
  const { user } = await requireAdminPage();
  const svc = supabaseService();
  const { ref } = await params;
  const { partie: partieId } = await searchParams;
  if (!estRefAffaire(ref)) notFound();
  const id = await idAffaireParRef(svc, ref);
  const illisible = <><AidePage route="/admin/affaires/[ref]/envoi" /><LectureImpossible parent={`/admin/affaires/${ref}`} /></>;
  if (id === undefined) return illisible;
  if (!id) notFound();
  // Audit C21 : ligne au journal AVANT d'ouvrir le nom et l'e-mail des clients.
  const trace = await journaliser(svc, { qui: user.email ?? "inconnu", objet: "affaire", action: "ouverture", cible_id: id, cible_reference: ref, detail: "envoi des documents" });
  if (!trace) return <FicheMessage reference={ref} code="journal"><AidePage route="/admin/affaires/[ref]/envoi" /></FicheMessage>;
  const r = await chargerAffaire(svc, id);
  if (!r.ok) {
    if (r.erreur === "introuvable") notFound();
    return illisible;
  }
  const a = r.valeur;
  const titre = await titrePour(svc, a);
  const parties = a.parties.map((p) => ({ id: p.id, role: p.role, nom: nomContact(p.contact), contactRef: p.contact.reference }));
  const p = a.parties.find((x) => x.id === partieId) ?? null;
  const commun = { reference: ref, titre, bienRef: a.bien?.reference ?? null, dateCompromis: a.affaire.date_compromis_prevue, compromisSigne: a.details?.compromisEtat === "signe", parties };
  if (!p) return <><AidePage route="/admin/affaires/[ref]/envoi" /><EnvoiView {...commun} partie={null} form={null} /></>;

  const reglages = await chargerReglagesTraduction(svc);
  const langues = LANGUES_DOC.map((l) => ({ code: l, autorisee: langueAutorisee(l, reglages) }));
  // Audit G38 : l'e-mail part dans la langue du client, l'apercu aussi (meme
  // si ses documents partent en francais, traduction non validee).
  const langueClient: LangueDoc = langueDoc(p.contact.langue);
  const docs = documentsPrevus(a, p.id);
  const corps: Record<string, string> = {};
  for (const c of combinaisons(docs)) {
    const fichiers = docs.filter((d) => c.includes(d.code)).flatMap((d) => d.fichiers.map((f) => f.nom));
    corps[cleCombinaison(c)] = corpsMail({ typeAffaire: a.affaire.type_affaire, role: p.role, ...signaturePourMail(a), fichiers, langue: langueClient });
  }
  const bien = await sectionBien(svc, a);
  return (
    <>
    <AidePage route="/admin/affaires/[ref]/envoi" />
    <EnvoiView
      {...commun}
      bien={bien}
      partie={{ role: p.role, nom: nomContact(p.contact), contactRef: p.contact.reference, societe: estSocietePartie(p) }}
      form={{
        affaireId: id,
        partieId: p.id,
        docs,
        langues,
        langueDefaut: langueAutorisee(langueClient, reglages) ? langueClient : "fr",
        destinataire: DESTINATAIRE_DOCUMENTS,
        sujet: sujetMail(a.affaire.type_affaire, p.role, a.bien?.commune ?? null, langueClient),
        corps,
        emailClient: p.contact.email,
      }}
    />
    </>
  );
}
