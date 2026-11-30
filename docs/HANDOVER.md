# Handover

Last updated 30 Nov 2026. If you are a new AI chat or a new developer, read this first, then README.md, docs/architecture.md and docs/database.md.

## Who and what

- Owner: Judah Olayinka, on Windows with PowerShell. Project folder: C:\Users\olayi\chopdesk
- Product: Chopdesk, a multi-tenant restaurant management PWA (shifts, live stock, orders, expenses, shift reports, voice assistant). Uptimyzas Kitchen is the first real customer and its data lives in the same database.
- Stack: Next.js 16.4.3 (currently output: 'export'), React 19, TypeScript, Tailwind v4, Supabase.
- Repo: github.com/chopdesk/chopdesk. Live: chopdeskapp.vercel.app (Vercel project "chopdesk", deploys from main). Database: Supabase project chopdesk-dev (reference xcjtzwveetwbbxnxvgvs, West EU Paris), which also holds the kitchen's real data.
- Full code review (what is built, problems found, roadmap): https://claude.ai/artifact/QAdSJZuAf6AAhYzADnTKj7

## Working rules (follow exactly)

- Judah wants very specific step-by-step instructions: exact commands, exact clicks, exact file paths. Simple, plain words. Put a short plain explanation in brackets after anything technical.
- One action at a time. Never dump many files at once and never send zips.
- Code goes to him as PowerShell commands to paste in the VS Code terminal. Create folders and files from the terminal (PowerShell here-strings), never "right-click, New File". Whole-file replacements, never snippets to merge by hand.
- SQL goes ONLY in the Supabase SQL Editor (dashboard, project chopdesk-dev, SQL Editor, New query). PowerShell goes ONLY in the terminal. Judah once pasted SQL into PowerShell by mistake, so always say which one.
- Work directly on main. Every push to main goes live to real kitchen staff, so keep steps small and run `npx tsc --noEmit` before each push. When a change touches screens, test it locally first with `npm run dev` and an incognito window at http://localhost:3000, then push.
- Make scripted edits safe: check each replacement matches exactly once before writing, and stop if not. Files can have mixed LF and CRLF line endings, so match both when a replacement spans lines.
- No em dashes in any text users see. Short, plain wording. The app should look like a polished app.
- Ask Judah to paste the terminal output after each step before moving on. He may say to skip a manual test; then commit and fix issues later.
- Never test on the Uptimyzas Kitchen business. Use the throwaway business "Test Kitchen" (separate account, incognito window).
- Never ask for or paste keys, passwords, ID numbers, login links or verification codes. .env.local is never committed. SUPABASE_SERVICE_ROLE_KEY is server-only and never gets a NEXT_PUBLIC_ prefix. Paystack secret keys follow the same rule. Secrets go in with `supabase secrets set`, typed by Judah in his own terminal.
- A migration that locks something the old app uses must run only after the new app is live. Say so in a comment at the top of the file. A migration that only adds things can run first.

## Done so far

1. Docs live in the repo: README.md, .env.example, docs/architecture.md, database.md, voice.md, deployment.md, decisions/0001-move-to-server-rendering.md, and this file.
2. Migrations 0011 (open_shift, safer increment_stock) and 0012 (shift_stock writes locked to functions) run on chopdesk-dev.
3. Start Shift calls open_shift. Shift page redesigned. Orders page shows stock left on each item.
4. Payment page keeps one order id per cart so a lost connection cannot save twice.
5. Shift reports total sold amounts from orders.items_json (prices actually charged), so old reports never change when menu prices change. Commit 4467520.
6. Dashboard "today" uses Africa/Lagos day boundaries, filters by business, and uses the business stock threshold from settings. Commit 0228379.
7. Expenses: staff can delete only expenses they added, owners can delete any. Page commit bb43fff. Migration 0013 (commit 9b4f168) run and verified.
8. Shift report splits expenses into paid in cash and paid by transfer. Commit ab64668.
9. Lint: 0 errors (commit 85ed9d2). About 41 warnings remain, mostly react-hooks advice, and are not blocking.
10. Voice count mic added to Start Shift (abb1f51) and Close Shift (4ce39f7). Counts stay blind.
11. Billing database (billing step 1). Migration 0014 (commit 0bc630f), run on chopdesk-dev: organizations gets trial_ends_at (default 7 days from creation), subscription_status (trialing, active, past_due, canceled), paid_until, is_founding and max_people (default 5). A trigger on memberships enforces max_people on every add or reactivation, with a lock on the business row. Only owner-visible, never owner-editable (existing column grants only allow name, brand_color, logo_url). Uptimyzas Kitchen is marked is_founding = true and max_people = 10 because it already has 8 active people. Test Kitchen and Other Kitchen have max_people 5.
12. Billing lock rule (billing step 2, database). Migration 0015 (commit 479660e), run: public.org_is_locked(org) is the single lock rule (founding never locked; trialing is locked after trial_ends_at; active, past_due and canceled are locked 3 days after paid_until; no paid_until on a non-active status means locked). Triggers on orders and shifts INSERT refuse new rows for a locked business. close_shift and all reading stay open.
13. Billing lock screen (billing step 2, app). Migration 0016, run: public.my_billing(p_org) returns jsonb {phase, locked, ends_at, days_left} from the server clock, members of that business only. phase is founding, trial, trial_ended, active, grace or expired. App: lib/billing.ts, components/BillingGate.tsx, and one line in app/dashboard/layout.tsx that wraps the page content in BillingGate. Commit e5e8597, live. Behaviour: when locked, owners see a full card (price NGN 10,000 per month, Subscribe button that opens WhatsApp to +2349050778673 with a typed message, View reports, "I have paid. Check again"); staff see "Orders are paused" and a Check again button. Reports pages (shifts, order-history) stay open for owners and Close Shift stays open for everyone. Owners see a slim banner in the last 3 days of a trial and during the 3 grace days. The app opens normally if the check cannot reach the server (the database still blocks new orders). Tested on Test Kitchen as owner and as staff, both correct.
14. Paystack account created, in TEST MODE only. Profile and Contact tabs filled in. Plan created: "Chopdesk Monthly", plan code PLN_a6kobbj37f8d826, NGN 10,000, monthly, no invoice limit, "create a subscription page" left unticked (payments must be started by the app so each is tied to a business). Still to do on Paystack before real money: Owner tab (ID and proof of address), Account tab (settlement bank account), Service agreement, 2FA, and a check of current Starter Business limits.
15. Supabase CLI (v2.117.0) is logged into the account that owns chopdesk-dev and the folder is linked: `supabase link --project-ref xcjtzwveetwbbxnxvgvs`. Note: the CLI was first logged into a different account (projects ipayetori-v2, campusmate, campus-companion), so always run `supabase projects list` and check the row with the dot in the LINKED column. There is no supabase\functions folder yet.

Heads up: phones with the installed app open may run an old version. Fix: More menu, Update app, or close and reopen the app.

## Billing decisions (made 30 Nov 2026)

- Price: NGN 10,000 per month per business, one flat price. No free tier.
- Trial: 7 days, no card needed to start. The owner can extend a trial by hand (update trial_ends_at) for a business that opens rarely.
- People limit: 5 active people per business including the owner (owner plus 4 staff). ASSUMED, confirm with Judah if he meant owner plus 5 staff. Enforced in the database. Removed members do not count. A 6th person who tries to join currently sees the raw database message "This business has reached its limit of 5 people. Remove someone first." A friendlier message in the app is still to do.
- When payment lapses: 3 days grace, then staff cannot take orders or start shifts, but the owner can still view and download past reports. Never hold a business's records hostage.
- Uptimyzas Kitchen is a founding customer and is never locked. Price for it is still to be decided.
- Possible yearly option (for example 10 months for 12). Not decided.
- Payment provider: Paystack. Fee is 1.5 percent plus NGN 100 per local payment (the NGN 100 is waived under NGN 2,500, fee capped at NGN 2,000). On NGN 10,000 Judah keeps about NGN 9,750.
- Hosting costs when leaving the free plans: Vercel Pro about USD 20 per seat per month, Supabase Pro USD 25 per organization per month plus USD 10 for a second project (a separate production project is planned). Roughly USD 55 per month, about NGN 77,000 at NGN 1,400 per dollar. About 8 paying businesses cover hosting. Hosting is only the floor.
- The app is a static export and has no server code, so all Paystack server work goes in Supabase Edge Functions. Billing does not have to wait for the server rendering move.

## Paystack facts (checked in their docs on 30 Nov 2026, re-check before going live)

- Automatic renewal works with card and direct debit only, not bank transfer. A card owner pays once through a transaction that includes the plan code, and Paystack then charges every month by itself. An owner who pays by transfer gets a one-off payment link each month (the WhatsApp Subscribe button covers this for now).
- A failed subscription charge is NOT retried by Paystack. So an invoice.payment_failed event must set the business to past_due; the 3 grace days then apply.
- Events to handle: charge.success (extend paid_until), invoice.payment_failed (past_due), subscription.create (store the codes), and the subscription disable or not_renew events (canceled).
- Every webhook must be verified: HMAC SHA512 of the RAW request body with the secret key, compared with the x-paystack-signature header. Without this anyone could fake a payment.
- Make every payment idempotent: keep a table of Paystack references so the same event can never extend paid_until twice. Paystack can send an event more than once.

## Next steps, in order

1. Billing step 3: migration 0017 (paystack_customer_code and paystack_subscription_code on organizations, plus a billing_payments table with a unique Paystack reference, row level security on, owners can read their own business rows). Run it before the functions.
2. Edge Function paystack-webhook (no login token needed, but signature verified): charge.success sets paid_until to one month after the later of now and the current paid_until and sets status active; invoice.payment_failed sets past_due; subscription disable or not_renew sets canceled. Idempotent by reference. Uses the service role inside the function.
3. Edge Function create-checkout (needs a signed-in owner of that business): starts a Paystack transaction with the plan code PLN_a6kobbj37f8d826 and the business id in the metadata, returns the checkout address.
4. Secrets typed by Judah with `supabase secrets set` (Paystack test secret key). Then set the webhook address in the Paystack dashboard (test mode).
5. Billing screen and the Subscribe button call create-checkout; the WhatsApp button stays as the backup for transfer payers. Show paid-until date to owners.
6. Full test with a Paystack test card on Test Kitchen only. Then go-live checklist: Owner and Account tabs, service agreement, 2FA, live keys, live webhook, Starter limits check.
7. Move to Vercel Pro and a separate production Supabase project with backups.
8. Small things noted: friendly app message for the 5 person limit; if the lock starts while a shift is open, Close Shift stays reachable but check that the flow feels right; decide the Uptimyzas Kitchen price and the yearly option.
9. Auth completeness: forgot password, custom SMTP, business switcher (a person in two businesses is stuck on the oldest one), one password rule of 8 characters, business settings screen.
10. Move to server rendering, following docs/decisions/0001-move-to-server-rendering.md (tag static-final first, work on branch ssr with Vercel previews).
11. Before outside businesses: terms and privacy pages, error monitoring, Vercel Pro (Hobby is non-commercial).
12. Optional cleanup: the lint warnings.

The complete problem list is in the Claude Doc linked above (sections 4 to 7).

## State to confirm before relying on it

- Test Kitchen trial: it was set to yesterday for the lock test. Run the restore SQL (trial_ends_at = now() + 7 days) and check all three businesses show locked = false.
- Whether migrations 0009 and 0010 are applied to chopdesk-dev.
- Whether email confirmation is on in Supabase, and the minimum password length there.
- The new report layout (cash and transfer expenses) has not been looked at on screen yet.
- The voice count mic on Start Shift and Close Shift has not been tried on a phone yet.
- The expenses delete rule has not been tried with a real staff account yet.

## Rules that protect the data

- Orders are created only through place_order(). Shifts are closed only through close_shift(). Shifts are opened only through open_shift(). Stock changes only through open_shift, increment_stock and place_order. Keep it that way.
- Expenses can be deleted only by the person who added them or by an owner, and only while the shift is open (migration 0013).
- Billing columns on organizations are never writable by owners or staff. Only the Edge Functions (service role) and Judah in the SQL Editor change them.
- New orders and shifts are blocked by database triggers when org_is_locked is true. Do not remove them. Closing a shift and reading reports are never blocked.

## How to continue with another AI

1. Get the code to the AI. Best: use a tool that can read the repo folder directly (Claude Code, Cursor, GitHub Copilot, ChatGPT with the repo attached). Otherwise on github.com/chopdesk/chopdesk click Code, then Download ZIP, and upload that zip. Never include .env.local or any key.
2. Paste the prompt below as your first message.
3. The new AI cannot see old chats, so everything it needs is in this file and the docs folder. If it asks something answered here, point it to the file.
4. Check its first reply. It must ask you to run `git status` and `git log --oneline -5`, give one step at a time with exact commands, and not use em dashes. If it dumps many files or skips checks, remind it of the Working rules above.
5. After each working session, ask the AI to update the Done and Next steps sections of this file, then commit and push it.

### Prompt to paste

I am Judah. This is my project, Chopdesk. Read docs/HANDOVER.md first, then README.md, docs/architecture.md and docs/database.md. Follow the Working rules in HANDOVER.md exactly: one step at a time, exact PowerShell commands, files created from the terminal, SQL only in the Supabase SQL Editor, no em dashes in app text, and checks before each push because I work directly on main. Start by asking me to run `git status` and `git log --oneline -5`, then continue from "Next steps", number 1.

## Progress log, 30 Nov 2026 (evening)

- Billing step 3 database part DONE. Migration 0017 (billing_payments table, Paystack codes on organizations) and migration 0018 (apply_payment function) are both run on chopdesk-dev and committed. apply_payment saves the payment and extends paid_until in one all-or-nothing step, and the same Paystack reference can never count twice. Only the service role can call it.
- Edge Function paystack-webhook DEPLOYED to chopdesk-dev with --no-verify-jwt. Code is in supabase/functions/paystack-webhook/index.ts (commit ff0ab48). URL: https://xcjtzwveetwbbxnxvgvs.supabase.co/functions/v1/paystack-webhook
- This version handles charge.success ONLY. It checks the signature, ignores anything under NGN 10,000 or not in NGN, finds the business from metadata.org_id (first payment) or from paystack_customer_code (renewals), then calls apply_payment. Other events are accepted and ignored for now.
- Secret PAYSTACK_SECRET_KEY (test key) is set in Supabase. Part of the test key was pasted in a chat, so rotate it in Paystack and set it again before go-live. Never type the live key anywhere except Judah's own terminal.
- Paystack test webhook URL: set it to the URL above in Settings, API Keys & Webhooks, Test Webhook URL. Confirm this was done.
- supabase/config.toml exists locally and is not committed. It has no secrets. Decide later whether to commit it.
- Known limit: if one Paystack customer pays for two businesses, a renewal cannot be matched by customer code. create-checkout should always send org_id in metadata.

### Next, in order

1. Add the other webhook events: invoice.payment_failed sets past_due; subscription.create stores paystack_subscription_code; subscription.disable and subscription.not_renew set canceled.
2. Build create-checkout (signed-in owner only) that starts a Paystack transaction with plan PLN_a6kobbj37f8d826 and org_id in the metadata.
3. Subscribe button calls create-checkout. Show paid-until date to owners.
4. Full test with a Paystack test card on Test Kitchen only.
