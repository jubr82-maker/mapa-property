# Domaine H, seconde partie : preuves par défaut temporaire, agent 3 (étapes 0 et 1)

« Annulé et relancé » : « oui » = Edit inverse fait, `git diff --stat -- <fichier>` vide, contrôle relancé avec le même résultat qu'au départ.

| Contrôle | Défaut introduit (fichier:ligne, avant, après) | Vérification qui a échoué | Verdict | Annulé et relancé |
|---|---|---|---|---|
| scripts/test-etape0-compteur.mts | lib/claude/spend.ts:12, `OVERUSE_RATIO = 3` devient `4` | « alerte : jour > 3 fois la moyenne des 7 jours precedents » | VU | oui, 7 / 0 |
| scripts/test-etape0-elena.mts | lib/elena/limits.ts:9, `ELENA_MAX_MESSAGE_CHARS = 500` devient `600` | « limites : 500 caracteres, 20 messages, 40 par jour, 3 dollars » | VU | oui, 22 / 0 |
| scripts/test-etape0-emails.mts | lib/email/outage.ts:19, `OUTAGE_MIN_CONSECUTIVE = 2` devient `3` | « 2 echecs consecutifs : panne » et « periodes de panne : fermee par le premier succes » | VU | oui, 13 / 0 |
| scripts/test-etape0-formulaire.mts | lib/listing/main-surface.ts:12, `usable_surface` devient `living_surface` pour un commerce ou un parking | « une seule surface principale par type (habitable, utile, terrain) » | VU | oui, 12 / 0 |
| scripts/test-etape0-preferences.mts, premier défaut | lib/email/layout.ts:312, `${prefsH}` retiré : plus de lien de préférences dans la version HTML de l'e-mail client | aucune : 6 / 0, y compris « accuse de reception : lien personnel de preferences (texte et HTML) » | NON VU | oui, 6 / 0 |
| scripts/test-etape0-preferences.mts, second défaut | lib/email/smtp.ts:198, `preferences` devient `preferences: null` : plus de lien ni en texte ni en HTML | « accuse de reception : lien personnel de preferences (texte et HTML) » | VU | oui, 6 / 0 |
| scripts/test-etape0-sans-mistral.mts | lib/ia/passerelle.ts:32, une constante contenant l'adresse `https://api.mistral.ai/v1` ajoutée (jamais appelée). Défaut proposé (accord non exigé) écarté : il ne vise pas le nom du contrôle | « aucun appel ni module Mistral dans le site », nomme lib/ia/passerelle.ts | VU | oui, 7 / 0 |
| scripts/test-etape0-securite.mts | lib/pilotage/journee.ts:250, `libelle: encryptField(net, CONTEXTE)` devient `libelle: net` | trois vérifications « chiffrement » : ligne de chiffrement présente, tâches du jour jamais en clair, liste fermée | VU | oui, 14 / 0 |
| scripts/test-etape0-seo.mts | lib/seo.ts:124, `JULIEN_INSTAGRAM_URL` retiré de `sameAs` (personJulien) | « page auteur : ... Person reliee a l'agence, LinkedIn et Instagram » | VU | oui, 6 / 0 |
| scripts/test-etape0-sql.mts | supabase/sql/44_etape0.sql:173, `REVOKE ALL ON public.email_preferences FROM anon, authenticated;` retiré | « RLS admin (is_mapa_admin) sur chaque nouvelle table ; public : fonctions par jeton seulement » : email_preferences | VU | oui, 6 / 0 |
| scripts/test-etape1-cache.mts | lib/published-blog-slugs.ts:25, après une erreur de lecture, `return null;` devient une liste vide gardée en mémoire | « base illisible : null, la page decide » | VU | oui, 10 / 0 |
| scripts/test-etape1-connexions.mts | lib/admin/device.ts:9, `LOGIN_FAILURES_BEFORE_BLOCK` 5 devient 50 | cinq vérifications du blocage après 5 échecs | VU | oui, 19 / 0 |
| scripts/test-etape1-donnees.mts | lib/security/fingerprint.ts:36, `salt()` devient `salt() ?? "secours"` | « empreintes : ... nulles sans sel » et « suivi : sans sel rien n'est ecrit ». Remarque : « aucun sel de secours ecrit dans le code » reste au vert, elle ne cherche que l'ancien texte `mapa_default_salt` | VU | oui, 15 / 0 |
