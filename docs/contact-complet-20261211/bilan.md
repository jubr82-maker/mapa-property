# Bilan « Contact complet, contrôles automatiques, pack en un bouton » (11 décembre 2026)

**Fait** (sur `chantier2b-20261210`, rien d'envoyé ; sauvegarde : étiquette `avant-contact-complet-20261211` et `.bundle` vérifié dans `~/Projects-Claude/Backups-MAPA-a-deplacer/`)
- Fiche : création courte (nom, prénom, téléphone ou e-mail, rôle), barre « Fiche complète à X % » avec un lien vers chaque champ manquant. Identité complète, pièce, argent, société, adresse en 4 champs (code postal L-1234 et ville vérifiés ensemble), « Ce qu'il cherche » ou « Ce qu'il vend ou loue » selon le rôle, chargé en liste, téléphone avec indicatif. Tout est chiffré (f1:).
- « Lancer les contrôles » sur le serveur : UE et ONU sur toutes les orthographes, faux positifs automatiques (date ou nationalité), entrée affichée à côté du client, « Ce n'est pas lui » (motif) rouvert si l'entrée change, « C'est lui » (objet avec C- seul, goAML). Aussi : pays à risque, PPE, pièce, fonds, presse construite dans le navigateur, RBE déposé chiffré, personnes liées. Une ligne verte, orange ou rouge, chacune avec son lien ou son bouton.
- « Client validé » seulement si tout est vert, registre d'abord, badge sur la fiche et dans la liste. La validation est retirée (alerte) quand : un champ utile change, une personne liée change, une nouvelle liste donne une correspondance. Relance avant l'acte à l'ouverture d'une affaire, si jamais contrôlé ou plus de 30 jours. « Créer le pack » : contenu selon rôles et type, langue du contact, envoyé à Julien seulement, noté à l'historique.
- tsc sans erreur ; nouveaux tests `test-contact-complet.mts` 14/14 ; contacts, CRM et conformité au vert ; règle admin 118/118 ; sécurité sans réseau 786/786. Relecture neutre faite, corrigée une fois. Défaut grave corrigé ainsi : une ancienne fiche enregistrée ne perd plus son adresse ni sa date de naissance.

**Pas fait / écarts**
- Expiration de la pièce sous 60 jours : signalée sur la ligne, sans alerte au tableau de bord. `vend_commune` et `vend_prix` restent en clair, comme le budget et les communes de 2B. Pas de `pnpm build`.
- Décision à confirmer : une exception étroite du test de sécurité laisse le nom de Frédéric Mannis dans la liste des personnes MAPA, comme le demande le prompt.

**SQL à lancer par Julien** : `supabase/sql/53_fiche_contact.sql` puis `54_contact_complet.sql`. Tout doit être OK dans les tableaux finaux.

**URL à vérifier par Claude** : https://www.lbr.lu (lien RBE). Listes GAFI et UE de `lib/conformite/pays-risque.ts` (datées 2025-10, les liens de l'espace pointent sur octobre 2026) : à comparer aux pages officielles.

```
cd ~/Projects-Claude/mapa-property-nextjs && pnpm build > /tmp/mapa-build.log 2>&1; B=$?; MAPA_TEST_PAR_JULIEN=1 node --import tsx scripts/security/test-security.ts > /tmp/mapa-secu.log 2>&1; S=$?; node scripts/test-luxembourg-communes.mjs > /tmp/mapa-communes.log 2>&1; G=$?; node scripts/test-property-types.mjs > /tmp/mapa-types.log 2>&1; T=$?; { echo "build=$B securite=$S communes=$G types=$T"; echo "--- fin du build"; tail -40 /tmp/mapa-build.log; echo "--- fin de la securite"; tail -20 /tmp/mapa-secu.log; echo "--- communes"; tail -5 /tmp/mapa-communes.log; echo "--- types"; tail -5 /tmp/mapa-types.log; } | pbcopy; echo "TOUT COPIE"
```
