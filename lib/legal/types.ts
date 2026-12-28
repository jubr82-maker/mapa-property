import type { LegalSection } from "@/components/legal/LegalLayout";

/** Contenu d'une page legale, une seule description pour toutes (I120). */
export interface LegalContent {
  eyebrow: string;
  title: string;
  updatedAt: string;
  pdfLabel: string;
  intro?: string[];
  sections: LegalSection[];
  copyright: string;
}
