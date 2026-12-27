// PDF « Le repere de votre commune » (A3, 27 dec. 2026) : prix officiels ou,
// a defaut, la donnee la plus proche, toujours nommee, avec sa source et sa
// periode. Ce n'est JAMAIS l'estimation du bien et le document le dit.
// Meme presentation que l'avis de valeur (lib/estimation/value-opinion-pdf).
import type { QType, ReplyLang } from "@/components/forms/estimate-questionnaire-logic";
import { libelleLieu, libelleSource, tEstimation } from "@/lib/estimation/avis-textes";
import { reperePrix, type PrixImporte, type PrixRepere } from "@/lib/estimation/prix-reference";
import { creerDocument, dateParts, footers, paragraph, section, voPrice, type TraceEvent } from "@/lib/estimation/value-opinion-pdf";
import { VO_GREY } from "@/lib/admin/exports/theme";

export interface ArgsRepere {
  type: QType;
  commune: string;
  quartier?: string;
  vefa?: boolean;
  langue: ReplyLang;
  imports?: readonly PrixImporte[];
  maintenant?: Date;
}

export async function genererRepere(a: ArgsRepere, trace?: TraceEvent[]): Promise<Buffer> {
  const t = tEstimation(a.langue);
  const { lignes, notes } = reperePrix(a.type, a.commune, a.quartier, { vefa: a.vefa, imports: a.imports });
  const { ctx, fini } = creerDocument({ titre: t("repere.title"), sujet: t("repere.commune", { commune: a.commune }), trace, entete: true });
  const prixTexte = (l: PrixRepere) => t(l.genre === "terrain" ? "repere.per_are" : "repere.per_sqm", { price: voPrice(l.prix, a.langue) });

  section(ctx, t("repere.title"));
  paragraph(ctx, t("repere.commune", { commune: a.commune }), { bold: true, size: 14, gap: 0.3 });
  paragraph(ctx, t("repere.date", { date: dateParts(a.maintenant ?? new Date(), a.langue, true) }), { color: VO_GREY });
  paragraph(ctx, t("repere.not_estimate"), { bold: true, size: 12 });
  paragraph(ctx, t("repere.intro"));
  for (const n of notes) paragraph(ctx, t(`repere.note_${n}`));

  lignes.forEach((l, k) => {
    section(ctx, t(`repere.genre_${l.genre}`));
    if (k === 0) paragraph(ctx, t("repere.votre_bien"), { color: VO_GREY, gap: 0.2 });
    paragraph(ctx, prixTexte(l), { bold: true, size: 16, gap: 0.3 });
    paragraph(ctx, t(`repere.nature_${l.nature}`, { lieu: libelleLieu(t, l) }), { gap: 0.2 });
    if (l.fourchette) paragraph(ctx, t("repere.range", { low: voPrice(l.fourchette[0], a.langue), high: voPrice(l.fourchette[1], a.langue) }), { gap: 0.2 });
    if (l.ventes) paragraph(ctx, t("repere.sales", { count: l.ventes }), { gap: 0.2 });
    paragraph(ctx, libelleSource(t, l), { size: 9, color: VO_GREY });
  });

  section(ctx, t("repere.next_title"));
  paragraph(ctx, t("repere.next_text"));
  footers(ctx, t("repere.footer"), (n, total) => t("repere.page", { n, total }));
  ctx.doc.end();
  return fini;
}
