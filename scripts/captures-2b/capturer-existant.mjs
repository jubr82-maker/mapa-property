// Chantier 2B (dec. 2026) : ce script capturait 5 pages de l'admin reel
// (vraies donnees clients) apres une connexion.
//
// RETIRE le 10 dec. 2026 : aucun outil ne doit acceder a l'admin reel, meme
// en local, meme en lecture (regle de Julien, garde-fou :
// scripts/test-regle-admin.mts). Il ne se connecte plus a rien et ne lit
// plus rien. L'ancienne version reste dans l'historique git (tag
// avant-finitions-20261210). Le fichier peut etre supprime par Julien.
//
// Pour voir les ecrans de l'admin : ecrans rendus hors ligne avec des
// donnees fictives :
//   node --import tsx scripts/captures-2b/construire.tsx
//   node scripts/captures-2b/capturer.mjs
console.log("Script retire : aucune capture de l'admin reel. Utiliser scripts/captures-2b/construire.tsx puis capturer.mjs (donnees fictives).");
process.exitCode = 1;
