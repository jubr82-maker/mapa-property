// 25 dec. 2026 : SCRIPT RETIRE. Il envoyait des textes d'annonces a une IA
// (Mistral) sans passer par le point de passage unique lib/ia/passerelle.ts.
// La traduction se fait dans l'admin. Le code d'origine est dans l'historique
// git (commit 8d34d3a).
console.error("Script retire : utilisez la traduction de l'admin (lib/ia/passerelle.ts).");
process.exit(1);
