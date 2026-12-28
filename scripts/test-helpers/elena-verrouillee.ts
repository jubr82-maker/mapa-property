// Reponses figees d'Elena, calculees par le vrai code (lib/chatbot/locked-topics.ts)
// pour les sept sujets et les trois langues. Elles remplacent, dans les
// controles de textes, l'ancien chatbot-knowledge.ts retire le 28 dec. 2026.
import assert from "node:assert/strict";
import { getLockedTopicsReply } from "../../lib/chatbot/locked-topics";

const QUESTIONS = {
  frais: "droits d'enregistrement",
  bellegen: "Bëllegen Akt",
  tva: "TVA",
  mandats: "vos honoraires",
  avance: "avance sur frais",
  duree: "durée du mandat",
  broker: "broker",
} as const;

export type ReponseVerrouillee = { sujet: string; langue: "fr" | "en" | "de"; texte: string };

export function reponsesVerrouillees(): ReponseVerrouillee[] {
  return (["fr", "en", "de"] as const).flatMap((langue) => {
    const lot = Object.entries(QUESTIONS).map(([sujet, q]) => {
      const texte = getLockedTopicsReply(q, langue);
      assert.ok(texte && texte.length > 20, `${langue} ${sujet} : aucune reponse figee`);
      return { sujet, langue, texte };
    });
    assert.equal(new Set(lot.map((r) => r.texte)).size, lot.length, `${langue} : deux sujets donnent la meme reponse`);
    return lot;
  });
}
