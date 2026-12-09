<!-- BEGIN:nextjs-agent-rules -->
# Next.js 16 — breaking changes vs training data

- Convention `proxy.ts` à la racine remplace `middleware.ts`
- `params` et `searchParams` sont async (Promise) dans pages dynamiques
- `next/font/google` : `Big_Shoulders` (consolidé), pas `Big_Shoulders_Display`

Lire `node_modules/next/dist/docs/` pour les détails. Respecter les deprecations.
<!-- END:nextjs-agent-rules -->

# MAPA Property — règles projet

## Déploiement (décembre 2026)

- `mapaproperty.lu` → servi par cette codebase Next.js (projet Vercel `mapa-property-nextjs`). Le site v28 n'est plus en production.
- Mise en ligne faite par Julien, depuis `~/Projects-Claude/mapa-deploy-sauvegarde`. Jamais depuis une session Claude.
- Le dépôt GitHub `origin` sert de copie de sauvegarde des branches. On n'y pousse jamais `main`.
- `robots.ts` et `sitemap.ts` détectent `beta.` dans `NEXT_PUBLIC_SITE_URL` : sur une adresse beta, robots disallow et sitemap vide.

## Conventions inviolables

- Domaine : `mapaproperty.lu` — JAMAIS `.com`
- Adresses : MAPA Property a deux bureaux. L'adresse du bureau de Luxembourg-Ville n'est JAMAIS publiée. L'adresse publique est celle de Dudelange (26 Rue du Commerce, L-3450 Dudelange, identique à la fiche Google Business Profile) : établissement unique des données structurées (`lib/seo.ts`, ORGANIZATION_ADDRESS) et mentions légales. Dans les textes du site, écrire "Luxembourg" pour situer l'agence.
- Numéros AE/RCS/TVA : UNIQUEMENT dans `app/[locale]/legal/mentions-legales/page.tsx` (et `lib/legal/`).
- Toutes les chaînes UI passent par `next-intl` — jamais en dur dans les composants.
- Tailwind v4 : couleurs via variables CSS (`bg-bg`, `text-ink`, `text-gold`, etc.) — jamais d'hexa en dur.
- Server Components par défaut. `'use client'` uniquement si hooks/state/events.
- Pas d'emoji dans l'UI.

## Stack

- Next.js 16.2.6 + React 19.2.4 + Tailwind v4 + TypeScript strict
- next-intl 4 (routes `/fr`, `/en`, `/de`)
- next-themes (light/dark via classe `.dark`)
- Supabase JS v2 (lecture 6 tables, écriture `leads` uniquement)
- Vercel + Cloudflare (WAF, Turnstile, DNS)

## Données Supabase intouchées

Tables : `properties`, `property_images`, `properties_offmarket`, `reviews`, `blog_posts`, `interest_rates`. Écriture autorisée uniquement sur `leads`. Schema dans `MAPA_BRIEF_CLAUDE_CODE.md`.

## Variables d'environnement

Cf. `.env.example`. Si une clé est absente, le code dégrade gracieusement (cf. README). Ne jamais throw si une clé manque.

## Comportements documentés

- `lib/data.ts` : tous les fetchers Supabase loggent `console.error` et retournent `[]` ou `null` plutôt que de throw.
- `lib/use-favorites.ts` : localStorage avec event `mapa-favorites-change` pour sync inter-onglets.
- `app/api/lead/route.ts` : Turnstile verify si `TURNSTILE_SECRET_KEY` présent, sinon skip. Email via SMTP IONOS (`lib/email/smtp.ts`) si les 4 variables `SMTP_*` sont présentes, sinon INSERT Supabase only.
- `app/api/chatbot/route.ts` : Mistral → fallback heuristique, dans cet ordre. Groq retiré.
- Auto-lead chatbot : si email/phone détecté dans la conversation, INSERT silencieux dans `leads`.
