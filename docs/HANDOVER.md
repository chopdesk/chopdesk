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
- Make scripted edits safe: check each replacement matches exactly once before writing, and stop if not. Files can have mixed LF and CRLF line endings, so match both when a replacement spans lines.
- No em dashes in any text users see. Short, plain wording. The app should look like a polished app.
- Ask Judah to paste the terminal output after each step before moving on. He may say to skip a manual test; then commit and fix issues later.
- Never test on the Uptimyzas Kitchen business. Use the throwaway business "Test Kitchen" (separate account, incognito window).
- Never ask for or paste keys. .env.local is never committed. SUPABASE_SERVICE_ROLE_KEY is server-only and never gets a NEXT_PUBLIC_ prefix. Paystack secret keys follow the same rule.

## Done so far

1. Docs live in the repo: README.md, .env.example, docs/architecture.md, database.md, voice.md, deployment.md, decisions/0001-move-to-server-rendering.md, and this file.
2. Migrations 0011 (open_shift, safer increment_stock) and 0012 (shift_stock writes locked to functions) run on chopdesk-dev.
3. Start Shift calls open_shift. Shift page redesigned. Orders page shows stock left on each item.
4. Payment page keeps one order id per cart so a lost connection cannot save twice.
5. Shift reports total sold amounts from orders.items_json (prices actually charged), so old reports never change when menu prices change. Commit 4467520.
6. Dashboard "today" uses Africa/Lagos day boundaries, filters by business, and uses the business stock threshold from settings. The Low Stock tile follows the same rule as the Stock page. Commit 0228379.
7. Expenses: staff can delete only expenses they added, owners can delete any. Page commit bb43fff. Migration 0013 (commit 9b4f168) run on chopdesk-dev and verified: one DELETE policy "members delete own expenses while open".
8. Shift report splits expenses into paid in cash and paid by transfer. Cash after expenses uses cash expenses only, and there is a Transfer after expenses line. Net is unchanged. Commit ab64668.
9. Lint: 0 errors (commit 85ed9d2). 40 warnings remain, mostly react-hooks advice, and are not blocking.
10. Voice count mic added to Start Shift (abb1f51) and Close Shift (4ce39f7). Counts stay blind: the mic only gets item ids, names and what staff said, never expected stock. It never starts or closes a shift.

Heads up: phones with the installed app open may run an old version. Fix: More menu, Update app, or close and reopen the app.

## Billing decisions (made 30 Nov 2026)

- Price: NGN 10,000 per month per business, one flat price. No free tier.
- Trial: 7 days, no card needed to start. The owner can extend a trial by hand for a business that opens rarely.
- People limit: 5 active people per business including the owner (owner plus 4 staff). ASSUMED, confirm with Judah if he meant owner plus 5 staff. Enforced in the database, not only on screen. Removed members do not count.
- When payment lapses: 3 days grace, then staff cannot take orders or start shifts, but the owner can still view and download past reports. Never hold a business's records hostage.
- Uptimyzas Kitchen is a founding customer and must never be locked out by accident. Mark it exempt when billing turns on. Price for it is still to be decided.
- Possible yearly option (for example 10 months for 12). Not decided.
- Payment provider: Paystack. Fee is 1.5 percent plus NGN 100 per local payment (the NGN 100 is waived under NGN 2,500, fee capped at NGN 2,000). On NGN 10,000 Judah keeps about NGN 9,750.
- Automatic monthly charging works with a saved card. For owners who prefer bank transfer, send a payment link each month. VERIFY the exact Paystack recurring rules in their docs before building that part.
- The app is a static export and has no server code, so the Paystack webhook goes in a Supabase Edge Function. Billing does not have to wait for the server rendering move.
- Hosting costs when leaving the free plans: Vercel Pro about USD 20 per seat per month, Supabase Pro USD 25 per organization per month plus USD 10 for a second project (a separate production project is planned). Roughly USD 55 per month, about NGN 77,000 at NGN 1,400 per dollar. At NGN 10,000 per business, about 8 paying businesses cover hosting. Hosting is only the floor.
- The app already has a "suspended" auth state, which can be reused for locked businesses.

Build order for billing, one small piece at a time:
1. Database: plan, trial end date and subscription status on each business, plus the 5 person limit. New migration, then update any page that needs it.
2. Trial and lock rules in the app, with a founding customer exemption.
3. Paystack account in test mode, then the webhook in a Supabase Edge Function. Never paste keys into chat.
4. Billing screen for owners, then a full test in Test Kitchen before real customers.
5. Move to Vercel Pro and a separate production Supabase project with backups.

## Next steps, in order

1. Billing, in the build order above, starting with step 1 (database).
2. Auth completeness: forgot password, custom SMTP, business switcher (a person in two businesses is stuck on the oldest one), one password rule of 8 characters, business settings screen.
3. Move to server rendering, following docs/decisions/0001-move-to-server-rendering.md (tag static-final first, work on branch ssr with Vercel previews).
4. Before outside businesses: terms and privacy pages, error monitoring, Vercel Pro (Hobby is non-commercial).
5. Optional cleanup: the 40 lint warnings.

The complete problem list is in the Claude Doc linked above (sections 4 to 7).

## State to confirm before relying on it

- Whether migrations 0009 and 0010 are applied to chopdesk-dev.
- Whether email confirmation is on in Supabase, and the minimum password length there.
- The new report layout (cash and transfer expenses) has not been looked at on screen yet.
- The voice count mic on Start Shift and Close Shift has not been tried on a phone yet.
- The expenses delete rule has not been tried with a real staff account yet.

## Rules that protect the data

- Orders are created only through place_order(). Shifts are closed only through close_shift(). Shifts are opened only through open_shift(). Stock changes only through open_shift, increment_stock and place_order. Keep it that way.
- Expenses can be deleted only by the person who added them or by an owner, and only while the shift is open (migration 0013).
- A migration that locks something the old app uses must run only after the new app is live (like 0005, 0008, 0012 and 0013). Say so in a comment at the top of the file.

## How to continue with another AI

1. Get the code to the AI. Best: use a tool that can read the repo folder directly (Claude Code, Cursor, GitHub Copilot, ChatGPT with the repo attached). Otherwise on github.com/chopdesk/chopdesk click Code, then Download ZIP, and upload that zip. Never include .env.local or any key.
2. Paste the prompt below as your first message.
3. The new AI cannot see old chats, so everything it needs is in this file and the docs folder. If it asks something answered here, point it to the file.
4. Check its first reply. It must ask you to run `git status` and `git log --oneline -5`, give one step at a time with exact commands, and not use em dashes. If it dumps many files or skips checks, remind it of the Working rules above.
5. After each working session, ask the AI to update the Done and Next steps sections of this file, then commit and push it.

### Prompt to paste

I am Judah. This is my project, Chopdesk. Read docs/HANDOVER.md first, then README.md, docs/architecture.md and docs/database.md. Follow the Working rules in HANDOVER.md exactly: one step at a time, exact PowerShell commands, files created from the terminal, no em dashes in app text, and checks before each push because I work directly on main. Start by asking me to run `git status` and `git log --oneline -5`, then continue from "Next steps", number 1.
