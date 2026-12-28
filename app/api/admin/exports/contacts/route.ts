// Chantier 2B (dec. 2026) : export Excel des contacts du CRM, protege comme
// l'export des registres AED (app/api/admin/conformite/export-aed/route.ts) :
//   1. session admin (liste autorisee + double authentification aal2) ;
//   2. code a 6 chiffres saisi de nouveau il y a moins de 10 minutes
//      (reverifierCodeAction, app/admin/conformite/actions.ts) ;
//   3. Passkey utilisee dans cette session.
// Chaque refus et chaque export laisse une ligne dans le journal des acces
// a la conformite (objet contact) et dans le journal de securite du site.
// POST seulement : jamais declenche par un simple lien.
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { requireAdminRoute } from "@/lib/admin/require-admin";
import { buildExcelWorkbook, type ExcelColumn } from "@/lib/admin/exports/excel";
import { excelResponse, exportListFilename } from "@/lib/admin/exports/http";
import { evaluerTripleAcces, methodesSession } from "@/lib/conformite/acces";
import { journaliser } from "@/lib/conformite/journal";
import { chargerExport, type ContactLu } from "@/lib/crm/contacts";
import { ADMIN_LOCALE } from "@/lib/datetime";
import { logSensitive } from "@/lib/security/journal";
import { supabaseService } from "@/lib/supabase-service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "private, no-store, max-age=0, must-revalidate" };

type Traducteur = Awaited<ReturnType<typeof getTranslations>>;
const libelle = (tl: Traducteur, liste: string, code: string | null) => {
  if (!code) return "";
  const cle = `${liste}.${code}`;
  return tl.has(cle) ? tl(cle) : code;
};
const date = (v: string | null) => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};

function colonnes(t: Traducteur, tl: Traducteur): ExcelColumn<ContactLu>[] {
  return [
    { header: t("export_col_reference"), key: "reference", type: "text", width: 16, value: (c) => c.reference },
    { header: t("export_col_type"), key: "type", type: "text", value: (c) => libelle(tl, "types_contact", c.type_contact) },
    { header: t("champ_nom"), key: "nom", type: "text", value: (c) => c.nom ?? "" },
    { header: t("champ_prenom"), key: "prenom", type: "text", value: (c) => c.prenom ?? "" },
    { header: t("champ_telephone"), key: "telephone", type: "text", value: (c) => c.telephone ?? "" },
    { header: t("champ_email"), key: "email", type: "text", width: 28, value: (c) => c.email ?? "" },
    { header: t("champ_adresse"), key: "adresse", type: "longText", value: (c) => c.adresse ?? "" },
    { header: t("champ_langue"), key: "langue", type: "text", width: 12, value: (c) => libelle(tl, "langues", c.langue) },
    { header: t("champ_source"), key: "source", type: "text", value: (c) => libelle(tl, "sources_contact", c.source) },
    { header: t("champ_roles"), key: "roles", type: "text", value: (c) => c.roles.map((r) => libelle(tl, "roles_contact", r)).join(", ") },
    { header: t("champ_projet"), key: "projet", type: "text", width: 12, value: (c) => libelle(tl, "projets", c.projet) },
    { header: t("champ_types_bien"), key: "types", type: "text", value: (c) => c.types_bien.map((x) => libelle(tl, "types_bien_recherche", x)).join(", ") },
    { header: t("champ_communes"), key: "communes", type: "longText", value: (c) => c.communes.join(", ") },
    { header: t("champ_chambres_min"), key: "chambres", type: "number", value: (c) => c.chambres_min },
    { header: t("champ_budget_min"), key: "budget_min", type: "amount", value: (c) => c.budget_min },
    { header: t("champ_budget_max"), key: "budget_max", type: "amount", value: (c) => c.budget_max },
    { header: t("champ_prochaine_action"), key: "action", type: "longText", value: (c) => c.prochaine_action ?? "" },
    { header: t("champ_prochaine_action_le"), key: "action_le", type: "datetime", value: (c) => date(c.prochaine_action_le) },
    { header: t("champ_consentement"), key: "consentement", type: "text", width: 12, value: (c) => (c.consentement_offres === null ? "" : c.consentement_offres ? t("oui") : t("non")) },
    { header: t("export_col_cree_le"), key: "cree_le", type: "datetime", value: (c) => date(c.cree_le) },
  ];
}

export async function POST() {
  const admin = await requireAdminRoute();
  if (!admin.ok) return admin.response;
  const qui = admin.user.email ?? "inconnu";
  const svc = supabaseService();

  const triple = evaluerTripleAcces({ adminAal2: true, amr: await methodesSession(admin.supabase) });
  if (!triple.ok) {
    await journaliser(svc, { qui, objet: "contact", action: "refus", detail: `export_triple_verification:${triple.refus}` });
    return NextResponse.json({ ok: false, refus: triple.refus }, { status: 403, headers: NO_STORE });
  }

  const exportId = randomUUID();
  const trace = await journaliser(svc, { qui, objet: "contact", action: "export", export_id: exportId, detail: "contacts_excel" });
  if (!trace) return NextResponse.json({ ok: false, refus: "journal" }, { status: 503, headers: NO_STORE });

  const contacts = await chargerExport(svc);
  if (!contacts) return NextResponse.json({ ok: false, refus: "lecture" }, { status: 503, headers: NO_STORE });
  const t = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_contacts" });
  const tl = await getTranslations({ locale: ADMIN_LOCALE, namespace: "admin_listes" });
  const fichier = await buildExcelWorkbook({ sheetName: t("titre"), columns: colonnes(t, tl), rows: contacts });
  // Journal de securite du site aussi (alerte au-dela de 50 fiches) ; refuse
  // l'export si ce journal est indisponible (JournalUnavailableError).
  await logSensitive({ actor: qui, action: "export", detail: "contacts_excel", target: "contacts", id: exportId, count: contacts.length });
  return excelResponse(fichier, exportListFilename("contacts"));
}
