# MAPA Property

Site officiel — agence immobilière luxembourgeoise & broker international.
Construit par Julien Brebion avec Claude Code (Anthropic).

## Déploiement (décembre 2026)

- **`mapaproperty.lu`** → servi par cette codebase Next.js (projet Vercel
  `mapa-property-nextjs`). Le site v28 n'est plus en production.
- La mise en ligne est faite par Julien, depuis le dossier
  `~/Projects-Claude/mapa-deploy-sauvegarde`. Jamais depuis une session Claude.
- Le dépôt GitHub `origin` sert de copie de sauvegarde des branches. On n'y
  pousse jamais `main`.
- `robots.ts` et `sitemap.ts` détectent la chaîne `beta.` dans
  `NEXT_PUBLIC_SITE_URL` : sur une adresse beta, `robots.txt` retourne
  `Disallow: /` et le sitemap est vide.

---

- Stack : Next.js 16 · TypeScript · Tailwind v4 · next-intl (FR/EN/DE) · Supabase · Vercel
- Domaine cible final : `mapaproperty.lu` (jamais `.com`)

## Développement

```bash
npm install
cp .env.example .env.local   # remplir avec les vraies valeurs
npm run dev
```

Ouvrir http://localhost:3000 — redirige vers `/fr` par défaut.

## Variables d'environnement

Voir `.env.example`. Comportements quand une clé est absente :

| Variable | Absente → comportement |
|---|---|
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASSWORD` | Leads INSERT Supabase only, pas d'email envoyé |
| `ANTHROPIC_API_KEY` | Eléna répond seulement par règles ; import et traduction affichent un message clair |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | **Obligatoires en production** : sans elles, l'anti-robots ne protège plus les formulaires ni la connexion de l'admin, et une alerte part par e-mail |
| `FIELD_ENCRYPTION_KEY` | Le CRM et la conformité refusent d'écrire. Ne jamais la perdre ni la changer |

## Scripts

```bash
npm run dev      # serveur dev avec Turbopack
npm run build    # build production
npm run start    # serveur production (après build)
npm run lint     # ESLint strict
```

## Architecture

```
app/[locale]/          → routing i18n FR/EN/DE
  ├── biens/           → liste + fiche [slug]
  ├── off-market/      → liste + fiche [id] avec NDA
  ├── mandats/[type]/  → 5 mandats (exclusif/semi/simple/autonome/recherche)
  ├── services/        → vendre, acheter (redirect /biens), louer, estimer,
  │                      simulateurs, marches-actifs
  ├── qui-sommes-nous/ → storytelling
  ├── blog/            → liste + [slug] format livret swipable
  ├── contact/         → form général
  └── legal/           → mentions, cgu, cgv, rgpd, honoraires

app/api/               → routes serveur
  ├── lead             → POST INSERT Supabase + email SMTP IONOS
  ├── chatbot          → POST règles validées, puis Claude (Anthropic)
  ├── estimate         → POST modèle hédoniste + aides LU
  └── search-ia        → POST parse demande → filtres /biens

components/            → UI (server + client)
i18n/                  → routing/navigation/request next-intl
lib/                   → data (Supabase fetchers), seo, finance,
                        legal/{mentions,cgu,cgv,rgpd,honoraires},
                        rate-limit, mandates, markets, types, contrast
messages/{fr,en,de}    → ~280 clés par langue
```

## Données Supabase (lecture)

Tables existantes (v28, intouchées) :

- `properties` (16 biens publiés)
- `property_images` (187 photos)
- `properties_offmarket` (off-market avec galerie verrouillée)
- `reviews` (avis clients)
- `blog_posts` (articles avec FAQ JSONB par langue)
- `interest_rates` (dernière ligne BCL utilisée par simulateurs)

Écriture : `leads` uniquement (forms + auto-detection chatbot).

## Déploiement Vercel

1. Importer le repo GitHub dans Vercel
2. Framework preset : Next.js (auto-détecté)
3. Variables d'environnement : les ajouter une par une, environnement Production, en suivant
   `docs/securite/rotation-des-cles.md`. Jamais en bloc : `SUPABASE_SERVICE_ROLE_KEY` reste absente
   de Preview, et `SUPABASE_DB_URL`, `KYC_OFFLINE_KEY`, `PG_DUMP_BIN`, `PSQL_BIN` ne servent que sur le Mac
4. Domain : `mapaproperty.lu` (DNS Cloudflare proxified vers Vercel)
5. Build command : `npm run build` (par défaut)
6. Output directory : `.next` (par défaut)

DNS Cloudflare devant Vercel pour :
- WAF (Bot Fight Mode + Rate Limiting Rules 60 req/min/IP)
- Turnstile (clés déjà configurées)
- Caching et anti-scraping

## Sécurité

- Headers : X-Frame, HSTS 2 ans, Permissions-Policy (plus de X-Robots-Tag noai depuis oct. 2026)
- Rate limit IP-based : `/api/lead` 5/min, `/api/chatbot` 30/min
- Turnstile sur tous formulaires
- Validation côté client + serveur
- Source maps désactivées en prod

## Licence

© 2026 MAPA Synergy Sàrl. Tous droits réservés. Reproduction interdite.
