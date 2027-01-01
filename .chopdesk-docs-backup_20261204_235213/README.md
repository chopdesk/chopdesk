# Chopdesk

Restaurant management for food businesses: shifts, live stock, fast order taking, expenses and WhatsApp-ready shift reports, with a voice assistant. Multi-tenant: every business only ever sees its own data.

Built with Next.js 16 (App Router), React 19, TypeScript, Tailwind v4 and Supabase (Postgres, Auth, Realtime). Installable as a PWA.

## Quick start

1. Install Node.js 20 or newer.
2. Install packages:

       npm install

3. Copy `.env.example` to `.env.local` and fill in your Supabase project values (Supabase dashboard > Project Settings > API):

       Copy-Item .env.example .env.local

4. Apply the database migrations in `supabase/migrations` in order (0001 to 0010) in the Supabase SQL editor.
5. Run the app:

       npm run dev

Open http://localhost:3000.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build (needs the Supabase variables set) |
| `npm run start` | Run the production build |
| `npm run lint` | Check the code with ESLint |
| `node scripts/generate-icons.mjs` | Rebuild the PNG icons from `public/icon.svg` |

## Project layout

| Folder | Contents |
|---|---|
| `app/` | Pages and layouts (landing, auth, dashboard) |
| `components/` | Shared UI, brand pieces, voice assistant components |
| `lib/` | Auth, shifts, reports, toasts, branding, and `lib/voice/` (the voice engine) |
| `supabase/migrations/` | All database changes, applied in order |
| `scripts/` | Icon generator and the Uptimyzas Kitchen migration tools |
| `docs/` | Architecture, database, voice, deployment notes and decision records |

## Important notes

- Branding (name, colours, icon) is defined once in `lib/brand.ts` and `app/globals.css`. Do not hard-code colours in pages.
- The database enforces the rules. Orders are created only through `place_order()` and shifts are closed only through `close_shift()`.
- This project uses a recent Next.js with breaking changes. Read the guides in `node_modules/next/dist/docs/` before writing framework code (see `AGENTS.md`).
- Never commit `.env.local` or any key. Only `.env.example` is committed.
