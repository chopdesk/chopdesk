# Handover

Last updated 30 Nov 2026. If you are a new AI chat or a new developer, read this first, then README.md, docs/architecture.md and docs/database.md.

## Who and what

- Owner: Judah Olayinka, on Windows with PowerShell. Project folder: C:\Users\olayi\chopdesk
- Product: Chopdesk, a multi-tenant restaurant management PWA (shifts, live stock, orders, expenses, shift reports, voice assistant). Uptimyzas Kitchen is the first real customer and its data lives in the same database.
- Stack: Next.js 16.4.3 (currently output: 'export'), React 19, TypeScript, Tailwind v4, Supabase.
- Repo: github.com/chopdesk/chopdesk. Live: chopdeskapp.vercel.app (Vercel project "chopdesk", deploys from main). Database: Supabase project chopdesk-dev, which also holds the kitchen's real data.
- Full code review (what is built, problems found, roadmap): https://claude.ai/artifact/QAdSJZuAf6AAhYzADnTKj7

## Working rules (follow exactly)

- Judah wants very specific step-by-step instructions: exact commands, exact clicks, exact file paths.
- One action at a time. Never dump many files at once and never send zips.
- Create folders and files from the terminal (PowerShell here-strings), never "right-click, New File".
- Work directly on main. Every push to main goes live to real kitchen staff, so keep steps small and run `npx tsc --noEmit` before each push.
- Make scripted edits safe: check each replacement matches exactly once before writing, and stop if not.
- No em dashes in any text users see. Short, plain wording. The app should look like a polished app.
- Ask Judah to paste the terminal output after each step before moving on.
- Never test on the Uptimyzas Kitchen business. Use the throwaway business "Test Kitchen" (separate account, incognito window).
- Never ask for or paste keys. .env.local is never committed. SUPABASE_SERVICE_ROLE_KEY is server-only and never gets a NEXT_PUBLIC_ prefix.

## Done so far

1. Docs live in the repo: README.md, .env.example, docs/architecture.md, database.md, voice.md, deployment.md, decisions/0001-move-to-server-rendering.md, and this file.
2. Migration 0011 (open_shift, safer increment_stock) written and RUN on chopdesk-dev.
3. Migration 0012 (direct inserts and updates on shift_stock revoked, decrement_stock revoked from staff) written and RUN on chopdesk-dev. Verified: authenticated can select but cannot insert or update shift_stock. Staff can no longer edit expected stock through the API.
4. Start Shift page calls open_shift (one transaction). Shift page redesigned (teal hero, counters, grouped items, "Your team is selling" join card).
5. Orders page shows a "left" number on every item, "Out of stock" in red when none.
6. Back arrow removed from nav pages, Close Shift and Receipt. It stays on Payment, Expenses and Shift Details.
7. Visible em dashes removed (Close Shift header, report title). Em dashes inside code comments are left alone on purpose.
8. Payment page keeps one order id per cart in localStorage (key current_order_id). Same cart gives the same id after a lost connection. A changed cart gives a new id. Cleared after a successful order.

Heads up: phones with the installed app open may still run the old Start Shift page, which now fails. Fix: More menu, Update app, or close and reopen the app.

## Next steps, in order

1. Shift reports must total sold amounts from orders.items_json (the price actually charged), not current menu prices. Files: lib/shiftReport.ts and app/dashboard/shifts/view/page.tsx.
2. Dashboard "today" must use Africa/Lagos day boundaries, filter by business, and use the business stock thresholds from the settings table instead of the hard-coded 5 (app/dashboard/page.tsx).
3. Expenses: staff may delete only their own expenses (new migration, then adjust the page).
4. Fix the 4 lint errors: components/VoiceOrderMic.tsx (lines about 83 and 302) and components/VoiceCountMic.tsx (lines about 108 and 110).
5. Mount VoiceCountMic on app/dashboard/shift/page.tsx and app/dashboard/shift/close/page.tsx. It is written but not used anywhere. Counts must stay blind.
6. Auth completeness: forgot password, custom SMTP, business switcher (a person in two businesses is stuck on the oldest one), one password rule of 8 characters, business settings screen.
7. Move to server rendering, following docs/decisions/0001-move-to-server-rendering.md (tag static-final first, work on branch ssr with Vercel previews).
8. Before outside businesses: separate production Supabase project with backups, terms and privacy pages, error monitoring, Vercel Pro (Hobby is non-commercial).

The complete problem list is in the Claude Doc linked above (sections 4 to 7).

## State to confirm before relying on it

- Whether migrations 0009 and 0010 are applied to chopdesk-dev.
- Whether email confirmation is on in Supabase, and the minimum password length there.
- A second em dash check on user-visible text was requested but its output was not seen.

## Rules that protect the data

- Orders are created only through place_order(). Shifts are closed only through close_shift(). Shifts are opened only through open_shift(). Stock changes only through open_shift, increment_stock and place_order. Keep it that way.
- A migration that locks something the old app uses must run only after the new app is live (like 0005, 0008 and 0012). Say so in a comment at the top of the file.

## How to continue with another AI

1. Get the code to the AI. Best: use a tool that can read the repo folder directly (Claude Code, Cursor, GitHub Copilot, ChatGPT with the repo attached). Otherwise on github.com/chopdesk/chopdesk click Code, then Download ZIP, and upload that zip. Never include .env.local or any key.
2. Paste the prompt below as your first message.
3. The new AI cannot see old chats, so everything it needs is in this file and the docs folder. If it asks something answered here, point it to the file.
4. Check its first reply. It must ask you to run `git status` and `git log --oneline -5`, give one step at a time with exact commands, and not use em dashes. If it dumps many files or skips checks, remind it of the Working rules above.
5. After each working session, ask the AI to update the Done and Next steps sections of this file, then commit and push it.

### Prompt to paste

I am Judah. This is my project, Chopdesk. Read docs/HANDOVER.md first, then README.md, docs/architecture.md and docs/database.md. Follow the Working rules in HANDOVER.md exactly: one step at a time, exact PowerShell commands, files created from the terminal, no em dashes in app text, and checks before each push because I work directly on main. Start by asking me to run `git status` and `git log --oneline -5`, then continue from "Next steps", number 1.
