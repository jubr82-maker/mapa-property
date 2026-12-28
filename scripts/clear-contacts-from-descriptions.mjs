// 28 dec. 2026 : SCRIPT RETIRE (audit, D23). Il a servi une seule fois a
// retirer les coordonnees des descriptions de biens. Il ecrivait dans la vraie
// base avec la cle de service, et sa copie de secours arrivait apres coup, en
// clair. Le code d'origine est dans l'historique git (commit ff9a6a7).
console.error("Script retire : les coordonnees se retirent dans la fiche du bien, dans l'admin.");
process.exit(1);
