# Contrôle neutre, domaine F (formulaires et routes publiques)

Contrôle fait par lecture du code actuel. Aucun essai lancé, aucun fichier du projet modifié. « Contrôle » veut dire : un script existe et je l'ai lu. Je ne l'ai pas vu passer au vert.

## 1. Compte

| Gravité | Total | Corrigé et prouvé | Corrigé, sans contrôle | Préparé pour Julien | Restant | Non conforme |
|---|---|---|---|---|---|---|
| Bloquant | 1 | 1 | 0 | 0 | 0 | 0 |
| Important | 20 | 20 | 0 | 0 | 0 | 0 |
| Mineur | 25 | 17 | 2 | 2 | 1 | 3 |
| Total | 46 | 38 | 2 | 2 | 1 | 3 |

Défaut nouveau : 1, mineur (N1).

Demandes de vrais clients : aucune perte trouvée à la lecture. Les formulaires du site envoient l'accord et les champs que les routes exigent. Un type ou une source inconnus deviennent une demande de contact. Un téléphone douteux est gardé. Un navigateur qui n'envoie pas son origine passe. Sans le SQL 85, `envoi_id` est retiré et la demande est enregistrée. Aucun lien trouvé entre le SQL 78 et les routes publiques de formulaire.

## 2. Tableau

| N° | Gravité | Verdict | Preuve (fichier:ligne) |
|---|---|---|---|
| F1 | BLOQUANT | CORRIGÉ ET PROUVÉ | app/api/estimate/route.ts, `persistEstimationRequest` ; scripts/test-audit-4-estimation.mts:145-230 |
| F2 | IMPORTANT | CORRIGÉ ET PROUVÉ | même route ; test-audit-4-estimation.mts:264-286 |
| F3 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/security/captcha.ts:17-20 ; test-audit-4-routes.mts:245 ; test-audit-6-connexion.mts:140. L'estimation reste acceptée sans clé, avec alerte : l'inventaire demandait un refus, choix soumis à Julien |
| F4 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/email/lead-emails.ts:118-131, 171-182 ; test-audit-4-routes.mts:117 |
| F5, F6 | IMPORTANT | CORRIGÉ ET PROUVÉ | accord exigé dans les sept routes ; test-audit-4-routes.mts:131 |
| F7 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/email/refus.ts ; app/api/email-preferences/route.ts:30 ; test-audit-5-preferences.mts:139-165 |
| F8 | IMPORTANT | CORRIGÉ ET PROUVÉ | WaitlistForm.tsx:68-72, NDAForm, DemandeAction ; test-audit-4-navigateur.mts:73 |
| F9, F44 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/chatbot/accord.ts ; app/api/chatbot/route.ts:175-183 ; test-audit-3-accord.mts:59-116 |
| F10 | IMPORTANT | CORRIGÉ ET PROUVÉ | `combinerNumero`, `lireTelephone` ; test-audit-4-routes.mts:143 |
| F11 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/forms/listes.ts:22-38 ; lib/crm/avant-premiere.ts:64-75 ; test-audit-4-routes.mts:155-178 |
| F12 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/validators/contact.ts ; test-audit-4-routes.mts:190 |
| F13 | IMPORTANT | CORRIGÉ ET PROUVÉ | app/api/search-ia/route.ts:34 ; test-audit-3-plafonds.mts:77-91 |
| F14 | IMPORTANT | CORRIGÉ ET PROUVÉ | app/api/chatbot/route.ts:85-102, 359-366 ; test-audit-3-plafonds.mts:93-116 |
| F15 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/email/smtp.ts:125-136 ; test-audit-5-envoi.mts:126-162 |
| F16 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/tracking/nettoyer.ts ; lib/search/url.ts:101 ; test-audit-4-mesure.mts:60, 164 |
| F17 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/lead-insert.ts, liste des colonnes facultatives ; test-audit-4-routes.mts:197 |
| F18 | IMPORTANT | CORRIGÉ ET PROUVÉ | lib/test-email.ts ; test-audit-4-routes.mts:180 |
| F19 | IMPORTANT | CORRIGÉ ET PROUVÉ | app/api/health/route.ts:19-27, ligne retirée (preuve directe) |
| F22 | IMPORTANT | CORRIGÉ ET PROUVÉ | ContactForm.tsx:53 ; WaitlistForm.tsx:87-88 ; test-audit-4-navigateur.mts:87 |
| F20 | MINEUR | CORRIGÉ, SANS CONTRÔLE | lib/apimo/client.ts:109 ; push-lead.ts:81. Aucun essai vu dans les contrôles lus |
| F41 | MINEUR | CORRIGÉ, SANS CONTRÔLE | RevealEmail et RevealPhone supprimés (diff-liste.txt:369-370) |
| F21, F23, F26, F31 | MINEUR | CORRIGÉ ET PROUVÉ | lib/turnstile.ts ; `LONGUEURS` ; `autreSite` ; test-audit-4-routes.mts:217, 263, 313 ; test-audit-4-navigateur.mts:98 |
| F25, F27, F28, F29 | MINEUR | CORRIGÉ ET PROUVÉ | garder-contact/route.ts:22-24 ; chatbot/route.ts:218-222 ; lib/forms/estimation-bornes.ts ; track/route.ts:65, 104 |
| F33, F34, F35 | MINEUR | CORRIGÉ ET PROUVÉ | proxy.ts:34-40, 253-254 ; lib/supabase-reglages.ts ; lib/vendeur/espace.ts:206-210 |
| F38, F39, F40 | MINEUR | CORRIGÉ ET PROUVÉ | app/admin/auth/callback/route.ts:50-57 ; auth-actions.ts:317-341 ; next.config.ts:116-118 ; test-audit-1-exports.mts |
| F42, F45, F46 | MINEUR | CORRIGÉ ET PROUVÉ | arcova/page.tsx:57 ; biens/[slug]/page.tsx:342, 586 ; exports/_lecture.ts |
| F32 | MINEUR | PRÉPARÉ POUR JULIEN | supabase/manual/85_envois_uniques_formulaires.sql |
| F36 | MINEUR | PRÉPARÉ POUR JULIEN | supabase/manual/80d_rapports_de_securite_du_navigateur.sql |
| F43 | MINEUR | RESTANT | AGENTS.md pas changé ; texte proposé dans etat-lot-9.md:205-215. Agit : Julien |
| F24 | MINEUR | NON CONFORME | components/forms/ContactForm.tsx:112-130, 192-291 |
| F30 | MINEUR | NON CONFORME | app/api/email-preferences/route.ts:15 et quatre autres routes |
| F37 | MINEUR | NON CONFORME | AdminLoginForm.tsx:68 ; ForgotPasswordForm.tsx:54 |

Le code de tous les défauts a été lu. Aucun verdict de correction n'est pris seulement dans l'état des correcteurs.

## 3. NON CONFORMES

### F24, mineur : le formulaire principal n'a toujours pas de champ piège

- Fichier : components/forms/ContactForm.tsx:112-130 (contenu envoyé) et 192-291 (champs affichés).
- Preuve : aucun champ `honeypot`, ni dans la page, ni dans l'envoi. La route, elle, le lit (app/api/lead/route.ts:89). Un robot qui remplit le formulaire ne rencontre donc aucun piège. NDAForm.tsx:213-222 et WaitlistForm.tsx:108-115 ont ce champ.
- Le contrôle ne le voit pas : test-audit-4-routes.mts:281 envoie lui-même `honeypot` à la route.
- Conséquence limitée : Turnstile protège toujours ce formulaire.
- Correction : ajouter dans ContactForm le champ caché de WaitlistForm.tsx:108-115, et `honeypot: String(formData.get("honeypot") ?? "")` dans l'envoi. Ajouter à test-audit-4-navigateur.mts une vérification sur ContactForm, NDAForm et WaitlistForm.

### F30, mineur : trois parcours sur quatre ne sont toujours pas suivis

- Fichiers : app/api/email-preferences/route.ts:15 ; email-preferences/un-clic/[token]/route.ts:15 ; garder-contact/route.ts:19 ; garder-contact/un-clic/[jeton]/route.ts:14 ; espace-vendeur/confirmer/route.ts:12.
- Preuve : ces cinq routes n'appellent ni `withFormEvents` ni `recordFormEvent`. Les noms `email_preferences` et `garder_contact` existent (lib/pilotage/form-events.ts:19-20), mais aucune de ces routes ne s'en sert. L'inventaire demandait de les suivre. L'état du lot 4 dit CORRIGÉ sans parler d'elles.
- Ce qui est bon : robots et adresses d'essai comptés à part dans les huit routes, et `contact-reveal` suivie.
- Conséquence : si la désinscription tombe en panne, la page Santé ne le montre pas. La trace reste seulement dans les journaux techniques.
- Correction : envelopper les trois routes simples avec `withFormEvents` (`email_preferences`, `garder_contact`, `espace_vendeur`). Pour les deux routes « un clic », qui reçoivent aussi `params`, laisser l'enveloppe transmettre ce second argument. Ajouter un essai par route.

### F37, mineur : un cas sur trois n'est pas traité

- Fichiers : components/admin/AdminLoginForm.tsx:68 et components/admin/ForgotPasswordForm.tsx:54.
- Preuve : `<Turnstile>` y est posé sans `onUnavailable`. Si Cloudflare est bloqué, Turnstile.tsx:166-170 appelle seulement `onUnavailable` et n'affiche rien lui-même (216-223). L'administrateur voit une place vide. Il n'a un message (`captcha_error`) qu'après avoir envoyé le formulaire.
- Ce qui est bon : la coupure de réseau et le message brut de Supabase sont corrigés (test-audit-8-coupures.mts:97-118, 294).
- Correction : passer `onUnavailable` dans les deux formulaires et afficher tout de suite un texte clair, dans les trois langues, avec le conseil de recharger la page ou d'enlever le bloqueur. Ajouter ce cas à test-audit-8-coupures.mts.

## 4. Défauts nouveaux

### N1, mineur : des refus sont comptés à tort comme des échecs anti-robots

- Fichier : lib/pilotage/form-events.ts:40.
- Preuve : tout statut 403 devient `captcha`. Or les routes répondent aussi 403 à la page d'un autre site (`autreSite`, par exemple app/api/lead/route.ts:90), ajout de cet audit, et `contact-reveal` le fait pour un navigateur suspect.
- Conséquence : la page Santé peut montrer une panne de l'anti-robots qui n'existe pas. Aucun client n'est touché.
- Correction : ajouter un résultat `refuse` à `FormOutcome`, le poser avec `marquerReponse` sur ces réponses 403, et l'afficher à part comme `robot` et `essai`.

## 5. Ce que je n'ai pas pu vérifier

- Le résultat des contrôles : aucun n'a été lancé.
- Un vrai navigateur, Cloudflare, Apimo et la messagerie.
- La vraie base : SQL 45, 78, 80d et 85 lancés ou non, colonnes réelles, structure réelle de `form_events`.
- Les clés Turnstile en ligne (F3), et l'adresse du visiteur lue derrière Cloudflare, dont dépendent les limites.
- Chatbot : la route n'accepte dans un téléphone que chiffres, espaces et `+ ( ) . / -` (chatbot/route.ts:177). Un numéro écrit avec un autre séparateur pourrait être refusé en 400. Pas démontré.
- Aucun refus d'outil. Deux chemins inexacts au départ, relus ensuite au bon endroit.
