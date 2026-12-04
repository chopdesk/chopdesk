# Chopdesk

Chopdesk is a multi-tenant restaurant operations application for food businesses. It currently supports staff and owner accounts, business onboarding, menu management, shifts, opening and live stock, order taking, cash/transfer/split payments, expenses, shift reports, voice-assisted ordering and stock counts, subscription billing, and an installable Progressive Web App (PWA).

The first real operating business is Uptimyzas Kitchen. Its data is stored in the same Supabase project currently used by the live application. Treat that database as production data, regardless of the project name.

## Current technology

- Next.js 16 App Router, configured as a static export
- React 19 and TypeScript
- Tailwind CSS v4
- Supabase: PostgreSQL, Auth, Row Level Security (RLS), Realtime and Edge Functions
- Paystack for subscription payments
- Browser speech recognition and speech synthesis for voice features
- Vercel hosting

The browser uses the Supabase anon/publishable key. PostgreSQL RLS, database functions and Supabase Edge Functions enforce the important permissions and business rules. Do not treat hidden UI controls or cached browser roles as security boundaries.

## Start locally

Requirements: Node.js 20 or newer and npm.

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Copy the example environment file:

   ```powershell
   Copy-Item .env.example .env.local
   ```

3. Add the Supabase project URL and anon key to `.env.local`. Get these from the correct Supabase project's API settings. Never paste secrets into source files or commit `.env.local`.

4. Install the database schema by applying migrations `0001` through `0020` in numerical order, but read the deployment notes first. Some migrations intentionally revoke permissions used by older app versions and must only be applied after the matching app version is live.

5. Start the development server:

   ```powershell
   npm run dev
   ```

6. Open `http://localhost:3000`.

Do not point local experiments at the live kitchen business. Use a separate test login and a throwaway business such as `Test Kitchen`.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Start the local development server |
| `npm run build` | Build the static production output |
| `npm run start` | Serve the production build locally |
| `npm run lint` | Run ESLint |
| `npx tsc --noEmit` | Check TypeScript without generating files |
| `node scripts/generate-icons.mjs` | Regenerate PNG icons from `public/icon.svg` |

There is currently no automated test script in `package.json`. Do not describe a change as tested merely because it was reviewed.

## Repository map

| Path | Purpose |
|---|---|
| `app/` | Landing, authentication and dashboard routes |
| `app/dashboard/` | Operational screens: orders, payment, shifts, stock, expenses, menu, team, reports and billing |
| `components/` | Shared UI, voice controls, billing screens, PWA and connection components |
| `components/brand/` | Shared brand and authentication presentation components |
| `lib/` | Supabase client, authentication, shift helpers, billing, reports, branding and voice engine |
| `lib/voice/` | Speech recognition, parsing, ranking, learning, feedback and speech output |
| `supabase/migrations/` | Ordered PostgreSQL schema, policies, functions and triggers |
| `supabase/functions/` | Paystack checkout, subscription management and webhook Edge Functions |
| `scripts/` | Icon generation and legacy data migration utilities |
| `docs/` | Architecture, database, deployment, voice, decisions and engineering handover |
| `AGENTS.md`, `CLAUDE.md` | Instructions for AI coding agents |

## Documentation reading order

A new developer or AI coding agent should read these files in order:

1. `CLAUDE.md` and `AGENTS.md`
2. `docs/HANDOVER.md`
3. `docs/engineering-review.md`
4. `docs/architecture.md`
5. `docs/database.md`
6. `docs/deployment.md`
7. `docs/voice.md`

## Important safety rules

- Do not run destructive SQL against the current Supabase project without explicit approval and a verified backup. It contains real business data.
- Do not test sales, stock changes, shift opening/closing or billing against Uptimyzas Kitchen. Use the dedicated test business.
- Never commit `.env.local`, service-role keys, Paystack secret keys, access tokens or customer data.
- `SUPABASE_SERVICE_ROLE_KEY` and `PAYSTACK_SECRET_KEY` are server-side secrets. They must never use a `NEXT_PUBLIC_` prefix or be imported into browser code.
- Do not bypass database functions by writing directly to protected tables.
- Read the migration header before applying any migration. App and database rollout order matters.
- Read the matching Next.js guide in `node_modules/next/dist/docs/` before changing framework APIs. This project uses a recent Next.js release.
- Do not perform a broad rewrite. The current architecture has useful foundations and should be improved incrementally.

## Current limitations

- The app is a static export. Authentication/session state is managed in the browser; there is no Next.js server session, proxy, route handler or server action in the current application.
- The PWA caches selected same-origin GET responses, but order taking and stock changes are not offline-capable.
- The voice features depend on browser speech APIs and are most reliable in Chrome on Android. Browser speech recognition may send audio to Google's speech service.
- The database project currently used for live operations is also the project named `chopdesk-dev`. A separate, isolated staging and production setup is still needed before wider commercial rollout.

See `docs/engineering-review.md` for the detailed findings and recommended order of work.
