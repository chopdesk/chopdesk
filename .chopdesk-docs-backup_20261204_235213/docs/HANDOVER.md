# Handover

Last updated 1 Dec 2026. If you are a new AI chat or a new developer, read this first, then README.md, docs/architecture.md and docs/database.md.

## Who and what

- Owner: Judah Olayinka, on Windows with PowerShell. Project folder: C:\Users\olayi\chopdesk
- Product: Chopdesk, a multi-tenant restaurant management PWA (shifts, live stock, orders, expenses, shift reports, voice assistant, paid subscription). Uptimyzas Kitchen is the first real customer and its data lives in the same database.
- Stack: Next.js 16.4.3 (currently output: 'export', trailingSlash on), React 19, TypeScript, Tailwind v4, Supabase, Paystack for payments.
- Repo: github.com/chopdesk/chopdesk. Live: chopdeskapp.vercel.app (Vercel project "chopdesk", deploys from main). Database: Supabase project chopdesk-dev (reference xcjtzwveetwbbxnxvgvs, West EU Paris), which also holds the kitchen's real data.
- Brand: teal #12566B (primary), amber #F5A623 (accent), Geist font. Colours and type sizes live in app/globals.css and lib/brand.ts. Reuse the existing classes (btn-primary, press, t-h1 and so on) instead of inventing new styles.
- Full code review (what is built, problems found, roadmap): https://claude.ai/artifact/QAdSJZuAf6AAhYzADnTKj7

## Working rules (follow exactly)

- Judah wants very specific step-by-step instructions: exact commands, exact clicks, exact file paths. Simple, plain words and simple grammar. Put a short plain explanation in brackets after anything technical.
- One action at a time. Never dump many files at once and never send zips.
- Code goes to him as PowerShell commands to paste in the VS Code terminal. Create folders and files from the terminal (PowerShell here-strings), never "right-click, New File". Whole-file replacements, never snippets to merge by hand. A scripted patch is fine for a tiny change if it checks each match first.
- SQL goes ONLY in the Supabase SQL Editor (dashboard, project chopdesk-dev, SQL Editor, New query). PowerShell goes ONLY in the terminal. Judah once pasted SQL into PowerShell by mistake, so always say which one.
- Work directly on main. Every push to main goes live to real kitchen staff, so keep steps small and run `npx tsc --noEmit` and `npx eslint` on changed files before each push. When a change touches screens, test it locally first with `npm run dev` and an incognito window at http://localhost:3000, then push.
- Make scripted edits safe: check each replacement matches exactly once before writing, and stop if not. Files can have mixed LF and CRLF line endings, so match both when a replacement spans lines. Write non-English symbols as escapes (for example the naira sign as \u20A6) so the terminal never garbles them.
- No em dashes in any text users see. Short, plain wording. The app should look like a polished app, and every payment step is a full screen, never a small card floating on a page.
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
7. Expenses: staff can delete only expenses they added, owners can delete any. Migration 0013 (commit 9b4f168).
8. Shift report splits expenses into paid in cash and paid by transfer. Commit ab64668.
9. Lint: 0 errors (commit 85ed9d2). About 41 warnings remain, mostly react-hooks advice, and are not blocking.
10. Voice count mic added to Start Shift (abb1f51) and Close Shift (4ce39f7). Counts stay blind.
11. Billing database. Migration 0014: organizations gets trial_ends_at (default 7 days from creation), subscription_status (trialing, active, past_due, canceled), paid_until, is_founding and max_people (default 5). A trigger on memberships enforces max_people. Billing columns are never writable by owners or staff. Uptimyzas Kitchen is is_founding = true and max_people = 10 (it already has 8 active people). Test Kitchen and Other Kitchen have max_people 5.
12. Billing lock rule. Migration 0015: public.org_is_locked(org) is the single lock rule (founding never locked; trialing is locked after trial_ends_at; active, past_due and canceled are locked 3 days after paid_until; no paid_until on a non-active status means locked). Triggers on orders and shifts INSERT refuse new rows for a locked business. close_shift and all reading stay open.
13. Migration 0016: public.my_billing(p_org) returns {phase, locked, ends_at, days_left} from the server clock, members of that business only. phase is founding, trial, trial_ended, active, grace or expired.
14. Paystack billing, server side (billing step 3), all deployed to chopdesk-dev and working in TEST MODE:
    - Migration 0017: billing_payments table (unique Paystack reference, owners can read their own business rows) and paystack_customer_code and paystack_subscription_code on organizations.
    - Migration 0018: apply_payment saves a payment and extends paid_until in one step. The same reference can never count twice. Service role only.
    - Migration 0019: apply_billing_event handles subscription.create (stores codes), invoice.payment_failed (past_due), subscription.disable and subscription.not_renew (canceled).
    - Migration 0020: my_subscription(p_org) for the owner's Subscription page: status, is_founding, trial_ends_at, paid_until, has_card_plan, max_people. Owners only.
    - Edge Functions (supabase/functions, all deployed with --no-verify-jwt, each checks the login itself): paystack-webhook, create-checkout, manage-subscription. See "How billing works".
15. Billing in the app (billing step 3, app) and the payment journey redesign (1 Dec 2026). Judah tested the whole journey on Test Kitchen and approved it. See "The payment journey".
16. Paystack account is in TEST MODE only. Plan "Chopdesk Monthly", plan code PLN_a6kobbj37f8d826, NGN 10,000, monthly, "create a subscription page" left unticked (payments must be started by the app so each is tied to a business).
17. Supabase CLI (v2.117.0) is logged into the account that owns chopdesk-dev and the folder is linked (`supabase link --project-ref xcjtzwveetwbbxnxvgvs`). The CLI was once logged into a different account (projects ipayetori-v2, campusmate, campus-companion), so always run `supabase projects list` and check the row with the dot in the LINKED column before deploying. supabase/config.toml exists locally, has no secrets, and is not committed. Decide later whether to commit it.

Heads up: phones with the installed app open may run an old version. Fix: More menu, Update app, or close and reopen the app.

## How billing works

- Money flow: the owner taps Pay in the app. The app calls create-checkout. It starts a Paystack transaction with the plan code and metadata {org_id, cancel_action}, and returns Paystack's page address. The owner pays there. Paystack sends the webhook to paystack-webhook, which checks the signature and calls apply_payment. The app learns about it by reading the database, never by trusting the redirect.
- create-checkout rules: caller must be a signed-in owner of that business; a founding business cannot pay; a business that already has a live card subscription (not canceled) is refused. Amount is 1,000,000 kobo (NGN 10,000) and the plan sets the real amount.
- manage-subscription: action card_link returns Paystack's page to change the card; action cancel disables the Paystack subscription and marks the business canceled at once (the webhook repeats it safely). Access stays until paid_until plus 3 grace days.
- paystack-webhook: HMAC SHA512 of the RAW body against x-paystack-signature. charge.success is ignored if under NGN 10,000 or not NGN. The business comes from metadata.org_id (first payment) or paystack_customer_code (renewals). Answers 500 on database errors so Paystack retries; answers 200 when retrying cannot help.
- Known limit: if one Paystack customer pays for two businesses, a renewal cannot be matched by customer code. create-checkout always sends org_id in the metadata.
- Billing columns are changed only by the Edge Functions (service role) and by Judah in the SQL Editor.

## The payment journey (app)

Files: lib/billing.ts (all billing calls, constants, saved state), components/billing/useCheckout.ts (one hook for starting a payment), components/billing/BillingScreens.tsx (all full screens), components/BillingGate.tsx (wraps the dashboard), app/dashboard/subscription/page.tsx (owner Subscription page, under Manage in the menu).

Screens, all full screen:
- Locked owner: PaywallScreen. Teal half with the headline and the big price (NGN 10,000 a month, about NGN 333 a day), white half with what you get and a Pay button fixed at the bottom on phones. Links: View reports, Pay by bank transfer (WhatsApp), I have already paid.
- Locked staff: PausedScreen, "Orders are paused", Check again, Close my shift. No price.
- Leaving for Paystack: RedirectScreen. Coming back: ConfirmingScreen, then SuccessScreen ("You are subscribed", amount, paid until, Start taking orders). If the webhook is slow (about 30 seconds): DelayedScreen, which tells the owner not to pay again.
- Subscription page: status area with one main button, plan and features, update card, cancel (asks first in a bottom sheet), payment list. Not a stack of cards.
- Owners see a slim banner in the last 3 days of a trial and during the 3 grace days.

How the return works:
- Paystack sends the owner back to /dashboard/subscription/?reference=... The page polls billing_payments for that reference (12 tries, 2.5 seconds apart) and then shows success.
- If the owner closes Paystack, cancel_action sends them to /dashboard/subscription/?cancelled=1 and they see "Payment cancelled. You were not charged." This needs create-checkout deployed with the cancel_action change.
- Before leaving, the app saves chopdesk_checkout in localStorage (3 hour limit). If the owner comes back another way, BillingGate sees the business is now active and shows the success screen once.
- The Subscription page announces fresh billing state to the gate (event chopdesk:billing, also saved in chopdesk_billing), so the lock screen never flashes right after a payment.
- Pages still open when locked: owners can use shifts, order-history, shift/close and subscription; staff can use shift/close. The app opens normally if the billing check cannot reach the server (the database still blocks new orders).

## Billing decisions (made 30 Nov 2026)

- Price: NGN 10,000 per month per business, one flat price. No free tier.
- Trial: 7 days, no card needed to start. The owner can extend a trial by hand (update trial_ends_at) for a business that opens rarely.
- People limit: 5 active people per business including the owner. ASSUMED, confirm with Judah if he meant owner plus 5 staff. Enforced in the database. Removed members do not count. A 6th person who tries to join still sees the raw database message "This business has reached its limit of 5 people. Remove someone first." A friendly message is the next job.
- When payment lapses: 3 days grace, then staff cannot take orders or start shifts, but the owner can still view past reports. Never hold a business's records hostage.
- Uptimyzas Kitchen is a founding customer and is never locked. Its price is still to be decided.
- Possible yearly option (for example 10 months for 12). Not decided.
- Payment provider: Paystack. Fee is 1.5 percent plus NGN 100 per local payment (the NGN 100 is waived under NGN 2,500, fee capped at NGN 2,000). On NGN 10,000 Judah keeps about NGN 9,750.
- Hosting costs when leaving the free plans: Vercel Pro about USD 20 per seat per month, Supabase Pro USD 25 per organization per month plus USD 10 for a second project (a separate production project is planned). Roughly USD 55 per month, about NGN 77,000 at NGN 1,400 per dollar. About 8 paying businesses cover hosting.
- The app is a static export with no server code, so all Paystack server work lives in Supabase Edge Functions. Billing does not wait for the server rendering move.

## Paystack facts (checked 30 Nov 2026, re-check before going live)

- Automatic renewal works with card and direct debit only, not bank transfer. A card owner pays once through a transaction with the plan code, then Paystack charges every month by itself. An owner who pays by transfer needs a one-off payment each month (the WhatsApp link covers this for now, and Judah records it by hand).
- A failed subscription charge is NOT retried by Paystack. invoice.payment_failed sets the business to past_due; the 3 grace days then apply.
- Paystack can send an event more than once. apply_payment is safe to repeat.

## Go-live checklist (nothing here is done yet)

1. Paystack paperwork, which Judah can start now because approval takes time: Owner tab (ID and proof of address), Account tab (settlement bank account), service agreement, 2FA, and a check of current Starter Business limits.
2. Create a separate production Supabase project with backups. Run migrations 0001 to 0020 on it in order, and deploy the three Edge Functions to it.
3. In Paystack live mode: create the plan "Chopdesk Monthly" again (the live plan code is different), put the new code in create-checkout (PLAN_CODE), set the live webhook address, and set the live secret key with `supabase secrets set` typed by Judah.
4. Rotate the TEST secret key in Paystack (part of it was pasted in a chat once) and set the new one.
5. Move to Vercel Pro (Hobby is non-commercial) and point the app at the production project (environment variables).
6. Do one real payment of NGN 10,000 with Judah's own card on a throwaway business, then cancel it.
7. Before outside businesses join: terms and privacy pages, and error monitoring.

## Next steps, in order

1. Friendly people-limit messages: Team page shows "X of 5 people" and explains when the business is full; the join screen turns the raw database message into plain words.
2. Trial reminder: tell owners 3 days before the trial ends (WhatsApp or email). The channel is not decided.
3. Go-live checklist above.
4. Decide the Uptimyzas Kitchen price and the yearly option.
5. Auth completeness: forgot password, custom SMTP, business switcher (a person in two businesses is stuck on the oldest one), one password rule of 8 characters, business settings screen.
6. Move to server rendering, following docs/decisions/0001-move-to-server-rendering.md (tag static-final first, work on branch ssr with Vercel previews).
7. Add the billing tables and functions to docs/database.md (it does not mention them yet).
8. Optional cleanup: the lint warnings.

The complete problem list is in the Claude Doc linked above (sections 4 to 7).

## State to confirm before relying on it

- Test Kitchen: what state was it left in after the payment tests? Cancel any leftover Paystack test subscription, then set the trial back (trial_ends_at = now() + 7 days, subscription_status = 'trialing', paid_until = null, paystack_subscription_code = null) if you want a clean start. Check all three businesses show locked = false.
- create-checkout was redeployed with the cancel_action change (`npx supabase functions deploy create-checkout --no-verify-jwt`), and closing the Paystack page brings the owner back to the Subscription page.
- The Paystack test webhook URL is set to https://xcjtzwveetwbbxnxvgvs.supabase.co/functions/v1/paystack-webhook (Paystack, Settings, API Keys and Webhooks, Test Webhook URL).
- Whether migrations 0009 and 0010 are applied to chopdesk-dev.
- Whether email confirmation is on in Supabase, and the minimum password length there.
- The report layout with cash and transfer expenses, the voice count mic on Start Shift and Close Shift, and the expenses delete rule with a real staff account have not all been tried on a phone.

## Rules that protect the data

- Orders are created only through place_order(). Shifts are closed only through close_shift(). Shifts are opened only through open_shift(). Stock changes only through open_shift, increment_stock and place_order. Keep it that way.
- Expenses can be deleted only by the person who added them or by an owner, and only while the shift is open (migration 0013).
- Billing columns on organizations are never writable by owners or staff. Only the Edge Functions (service role) and Judah in the SQL Editor change them.
- New orders and shifts are blocked by database triggers when org_is_locked is true. Do not remove them. Closing a shift and reading reports are never blocked.
- Never trust the browser to say a payment happened. Only the webhook (signature checked) extends paid_until.

## How to continue with another AI

1. Get the code to the AI. Best: use a tool that can read the repo folder directly (Claude Code, Cursor, GitHub Copilot, ChatGPT with the repo attached). Otherwise on github.com/chopdesk/chopdesk click Code, then Download ZIP, and upload that zip. Never include .env.local or any key.
2. Paste the prompt below as your first message.
3. The new AI cannot see old chats, so everything it needs is in this file and the docs folder. If it asks something answered here, point it to the file.
4. Check its first reply. It must ask you to run `git status` and `git log --oneline -5`, give one step at a time with exact commands, and not use em dashes. If it dumps many files or skips checks, remind it of the Working rules above.
5. After each working session, ask the AI to update the Done and Next steps sections of this file, then commit and push it.

### Prompt to paste

I am Judah. This is my project, Chopdesk. Read docs/HANDOVER.md first, then README.md, docs/architecture.md and docs/database.md. Follow the Working rules in HANDOVER.md exactly: one step at a time, exact PowerShell commands, files created from the terminal, SQL only in the Supabase SQL Editor, no em dashes in app text, and checks before each push because I work directly on main. Start by asking me to run `git status` and `git log --oneline -5`, then continue from "Next steps", number 1.