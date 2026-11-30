# Handover

Last updated 29 Nov 2026. If you are a new chat or a new developer, read this first, then docs/architecture.md and docs/database.md.

## Who and what

- Owner: Judah Olayinka, working on Windows with PowerShell. Project folder: C:\Users\olayi\chopdesk
- Product: Chopdesk, a multi-tenant restaurant management PWA (shifts, live stock, orders, expenses, shift reports, voice assistant). Uptimyzas Kitchen is the first real customer and its data lives in the same database.
- Stack: Next.js 16.4.3 (currently output: 'export'), React 19, TypeScript, Tailwind v4, Supabase.
- Repo: github.com/chopdesk/chopdesk. Live: chopdeskapp.vercel.app (deploys from main). Database: Supabase project chopdesk-dev (also holds the kitchen's real data).
- A full review of the code (what is built, problems found, roadmap) is in a Claude Doc: https://claude.ai/artifact/QAdSJZuAf6AAhYzADnTKj7

## How to work with Judah (important)

- Give very specific step-by-step instructions: exact commands, exact clicks, exact file paths.
- One action at a time. Never dump many files at once or send zips.
- Create folders and files from the terminal (PowerShell here-strings), never "right-click, New File".
- No em dashes in any text users see. Short, plain wording. The app should look like a polished app, not a draft.
- Ask him to paste terminal output after each step before moving on.
- Never test on the Uptimyzas Kitchen business. Use the throwaway business "Test Kitchen" (separate account, incognito window).

## Done in this session

1. Docs moved into the repo: README.md, .env.example (allowed in .gitignore), docs/architecture.md, docs/database.md, docs/voice.md, docs/deployment.md, docs/decisions/0001-move-to-server-rendering.md. Merged into main.
2. Migration 0011_open_shift.sql written AND RUN on chopdesk-dev. It adds open_shift(p_location_id, p_stock) (creates shift, stock rows and opener in one transaction) and a safer increment_stock (same name and result shape). Nothing is locked yet.
3. On branch fix-stock-tampering:
   - Start Shift page now calls open_shift (one transaction).
   - Orders page shows a "left" number on every item, "Out of stock" in red when none.
   - Back arrow removed from nav pages, Close Shift and Receipt. It stays only on Payment, Expenses and Shift Details.
   - Shift page redesigned (teal hero, counters, grouped items, "Your team is selling" join card), no em dashes.
   - The last commit and push (step 18) was given to Judah. Confirm with: git status and git log --oneline -5

## Next steps, in order

1. Confirm step 18 ran (commit and push of layout.tsx and shift/page.tsx). Check the Vercel preview for branch fix-stock-tampering works (start shift, orders show counts).
2. Em dash cleanup: Judah runs a command that lists every em dash in app, components and lib (non-comment lines). Then give one script that replaces each with the right punctuation. Known places: Close Shift header, shift report title (lib/shiftReport.ts), and others.
3. Merge fix-stock-tampering into main and wait for the live site to deploy.
4. Run migration 0012 (to be written) only AFTER step 3 is live: revoke direct update and insert on shift_stock from authenticated, drop the members add stock rows and members update stock while open policies. Add an add_stock path if needed (increment_stock already covers top-ups). Then test: staff cannot edit stock through the API, Start Shift and top-up still work.
5. Small database and payment fixes still to do:
   - Persist the order id with the cart so a lost connection cannot create a duplicate order (payment page).
   - Shift report must total sold amounts from orders.items_json, not the current menu prices (lib/shiftReport.ts and shifts/view page).
   - Dashboard "today" must use Africa/Lagos day boundaries, filter by business, use business stock thresholds.
   - Expenses: staff should delete only their own expenses.
   - Fix the 4 lint errors in VoiceOrderMic (lines 83, 302) and VoiceCountMic (lines 108, 110).
6. Mount VoiceCountMic on shift/page.tsx and shift/close/page.tsx (it is written but not used anywhere).
7. Auth completeness: forgot password, custom SMTP, business switcher (people in two businesses are stuck on the oldest), one password rule (8 characters), business settings screen.
8. Server rendering move, following docs/decisions/0001-move-to-server-rendering.md (10 steps, branch ssr, tag static-final first).
9. Before outside businesses: separate production Supabase project with backups, terms and privacy pages, error monitoring, Vercel Pro (Hobby is non-commercial).

## State to confirm before relying on it

- Whether migrations 0009 and 0010 are applied to chopdesk-dev.
- Whether email confirmation is on in Supabase, and the minimum password length there.
- Which branch is checked out: git branch --show-current

## Rules that protect the data

- Orders are created only through place_order(). Shifts are closed only through close_shift(). Keep it that way.
- A migration that locks something the old app uses must run only after the new app is live (like 0005 and 0008). Say so in a comment at the top of the file.
- Never commit .env.local or any key. SUPABASE_SERVICE_ROLE_KEY is server-only and never gets a NEXT_PUBLIC_ prefix.
