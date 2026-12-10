# Gros chantier avant mise en ligne : bilan (10 décembre 2026)

Branche `chantier2b-20261210`. Sauvegarde : tag `avant-gros-chantier-20261210` et bundle `~/Projects-Claude/Backups-MAPA-a-deplacer/mapa-avant-gros-chantier-20261210.bundle` (vérifié). Rien poussé, rien mis en ligne, aucun SQL exécuté.

- **Partie 1, confort visuel : fait dans le code, pas prouvé en navigateur.** Format commun des montants, surfaces, pourcentages et dates (`lib/format/numbers.ts`, `Valeur`, `DateAvecPastille`), un seul modèle de tableau admin (`AdminTable` : défilement dans son cadre, première colonne fixe, titres sur une ligne), noms composés entiers (`NomPropre`), fiches sur téléphone (admin sous 768 px, tableaux publics sous 760 px). Appliqué à 43 fichiers admin, 21+ publics et `lib/`. Formats selon la langue de la page dans les simulateurs, l'estimation, Elena et les mails.
- **Problèmes visuels :** contrôle statique (`scripts/test-confort-visuel.mts`, 38 règles) : tous les oublis trouvés par les deux relectures corrigés, 0 restant. Contrôle en navigateur (`scripts/controle-visuel/`, 5 largeurs) : **pas lancé**, aucun navigateur ne démarre dans le bac à sable ; trouvés et restants en navigateur : inconnu. Pas de captures avant et après de Ventes réalisées (vue rendue hors ligne seulement : `node --import tsx scripts/captures-2b/construire.tsx ventes`).
- **Partie 2, types de biens : fait.** 83 types en 9 groupes, une seule liste (`lib/taxonomy/property-types.ts`), famille « projet », listes groupées partout, recherche et Elena en fr, en, de. Aucun slug changé ; aucune adresse publique changée (vérifié type par type dans les 3 langues). Hors liste unique, motivé dans le test : 7 types du moteur d'estimation (calibrage), table des codes Apimo.
- **Partie 3, Mes couleurs : fait.** `/admin/couleurs`, 7 thèmes, ronds du menu retirés. « Crème d'origine » = admin d'avant le 2B tiré de l'historique git (menu sur le fond #F0E6CC avec son filet, puces #E5DBC0), test comparé à l'historique.
- **Partie 4, SQL 51 : fait, non exécuté** (pas de PostgreSQL local, relu deux fois).
- **Partie 5 :** `tsc` 0 erreur ; tous les tests verts (deux fichiers bloqués par le bac à sable via le lanceur passent en direct : 25/25 et 54/54) ; sécurité 773/773 ; `pnpm build` réussi (312 pages). Deux relectures neutres : corrections faites.

**SQL à lancer, dans l'ordre :** `supabase/sql/50_chantier2b.sql` (22 lignes OK), puis `supabase/sql/51_avant_mise_en_ligne.sql` : 5 lignes OK (« creme » accepté, anciennes couleurs gardées, une seule règle, choix enregistrés valides, partie « projet » du modèle d'annonce acceptée). Puis l'adresse du responsable du contrôle (UPDATE du bilan 2B).

**Termes à faire relire :** de : Mietvertragsübernahme, Grundstück im Neubaugebiet, Praxisräume, Renditehaus, Ebenerdiges Haus, Gewerberäume (traité au féminin pour garder l'adresse), Klimadarlehen, Ermäßigte MwSt., genre des mots du modèle d'annonce ; en : Multi-unit rental house, Plot in a housing development, Climate loan.

**Rendus qui changent :** « 500 k€ », dates courtes « 28 févr. 2027 », « 12,5 % », montants en format anglais ou allemand sur les pages en et de, tableaux de taux et d'amortissement en fiches sur téléphone.

**Ce qui part en ligne :** la branche `chantier2b-20261210` telle quelle, soit les 18 commits depuis `avant-chantier2b-20261210` (chantier 2B, correctif localhost, ce chantier) et ce bilan, plus tout commit antérieur pas encore en ligne (à comparer avec la production). Liste : `git log --oneline avant-chantier2b-20261210..chantier2b-20261210`.

**À faire par Julien avant :** `pnpm dev -p 3100`, puis `node scripts/controle-visuel/controler.mjs tout` (site public et écrans à données fictives seulement : les modes « connexion » et « admin » ont été retirés le 10 décembre 2026, aucun outil n'accède à l'admin réel) ; rapport dans `docs/confort-visuel/rapport.md`, à envoyer à Claude.
