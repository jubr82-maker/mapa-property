// Questions frequentes : un seul texte pour la page et pour Google (27 dec.
// 2026). Les espaces insecables sont posees ICI, une fois ; la section
// affichee et le bloc FAQPage lisent ensuite la meme liste, dans le meme ordre.
import { typographie } from "@/lib/format/typographie";

export function faqAffichee<T extends { question: string; answer: string }>(items: T[]): T[] {
  return items.map((f) => ({ ...f, question: typographie(f.question), answer: typographie(f.answer) }));
}
