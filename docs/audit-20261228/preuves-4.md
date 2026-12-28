# Preuves par défaut temporaire, agent 4 : section « Suite » (test-etapes-bulle à test-vendeurs)

Chaque défaut a été introduit seul, avec Edit, puis annulé par l'Edit inverse. « Annulé et relancé : oui » veut dire : `git diff --stat` vide sur le fichier, puis contrôle relancé avec le même résultat qu'au départ.

| Contrôle | Défaut introduit (fichier:ligne, avant, après) | Vérification qui a échoué | Verdict | Annulé et relancé |
|---|---|---|---|---|
| test-etapes-bulle | (1) lib/forms/step-scroll.ts:74, `window.scrollTo({...})` devient `void {...}` : plus de défilement ; (2) :141, `revealStep(ref.current)` devient `{}` : plus aucune remontée au changement d'étape | aucune, 6 / 0 les deux fois | NON VU. Le contrôle ne cherche que des morceaux de texte. Réparation : exécuter `scrollToAndFocus` et `revealStep` avec un faux `window` et un faux conteneur, et exiger un `focus` puis un `scrollTo` ; exiger aussi l'appel de `revealStep` dans `useStepReveal` | oui, 6 / 0 |
| test-faq | (1) lib/data.ts:368, `throw new Error(error.message)` devient `return []` ; (2) lib/faq/data.ts:84, `r.question && r.answer` devient `r.question` | (1) aucune nouvelle : l'essai « lectures en cache » échoue déjà au départ et cache ce défaut ; (2) « site : une section par page... », message « jamais de repli sur une autre langue » | VU pour (2), NON VU pour (1). Réparation de (1) : chercher la levée d'erreur dans `queryPropertiesRaw`, pas dans `queryPropertiesWithCover` | oui, 6 / 1 comme au départ |
| test-fiche-kyc4 | lib/crm/kyc4.ts:469, `toutVert && (...)` devient `toutVert \|\| (...)` | 4 essais, tous sur `!decisionPossible` : acquéreur incomplet, société, pays à haut risque, serveur | VU | oui, 22 / 0 |
| test-garde-ia | aucun | | IMPOSSIBLE : scripts/securite-ia/garde.mjs est réservé à Julien | sans objet |
| test-gardes-actions | app/admin/faq/actions.ts:63 (saveFaq), `await requireAdmin()` devient `{ ok: true }` | « B. toutes les actions serveur du site », nomme `app/admin/faq/actions.ts saveFaq` | VU | oui, 7 / 0 |
| test-honoraires | lib/legal/honoraires.ts:76, « gratuite et sans engagement. » devient « gratuite. » | « a) Estimation : les quatre phrases demandées », la troisième place vaut -1 | VU | oui, 9 / 0 |
| test-indicatifs | lib/geo/indicatifs.ts:71, CH `+41` devient `+42` | « lib/countries.ts intact... », nomme CH, `+42` au lieu de `+41` | VU | oui, 11 / 0 |
