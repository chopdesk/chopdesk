# Chopdesk: Developer and AI Handover

**Last updated:** 4 December 2026  
**Purpose:** This is the starting point for any new developer or AI coding assistant. Read this file before editing code, SQL or deployment settings.

## 1. Read these documents first

1. `CLAUDE.md` and `AGENTS.md`
2. `docs/HANDOVER.md` (this file)
3. `docs/engineering-review.md` (full findings and prioritized roadmap)
4. `docs/architecture.md`
5. `docs/database.md`
6. `docs/deployment.md`
7. `docs/voice.md`

The engineering review is the main task list. Do not repeat the entire review unless the code has materially changed.

## 2. Product and repository

- Product: Chopdesk, a multi-tenant restaurant operations PWA.
- Owner/product lead: Judah Olayinka.
- First real operating business: Uptimyzas Kitchen.
- Main capabilities: business onboarding, team invites, menu, shifts, opening/live stock, orders, payment recording, expenses, shift reports, voice order/count assistance, subscriptions and PWA installation.
- Repository: `github.com/chopdesk/chopdesk`.
- Live frontend recorded in the previous handover: `https://chopdeskapp.vercel.app`.
- Supabase project recorded in the previous handover: project named `chopdesk-dev`.
- **Critical environment warning:** the Supabase project named `chopdesk-dev` contains real Uptimyzas Kitchen data and is used by the live app. Treat it as production. Do not reset it, seed it, run destructive tests against it or assume it is a disposable development database.

Verify current hosting, branch, project and deployment state before acting. These details can change.

## 3. Current stack and architecture

- Next.js 16.4.3, App Router, configured with `output: 'export'` and `trailingSlash: true`.
- React 19, TypeScript and Tailwind CSS v4.
- Supabase Auth, PostgreSQL, RLS and Realtime.
- Supabase Edge Functions for Paystack checkout, subscription management and webhook processing.
- Paystack subscription plan recorded as NGN 10,000 monthly. The previous handover recorded TEST MODE as of 1 December 2026. Recheck directly before any payment action.
- Vercel frontend hosting.

The current app is a static export. It uses a browser Supabase client and localStorage session cache. There are no Next.js route handlers, server actions, server-side session loaders or proxy middleware yet. The accepted server-rendering proposal is in `docs/decisions/0001-move-to-server-rendering.md`; it is not implemented.

## 4. Working features verified in the supplied source archive

The following are present in the current source tree. Their deployed status should still be confirmed before relying on them in production.

- Business creation, invitations and membership management.
- Menu management and active-shift operations.
- `open_shift()` for atomic shift/opening-stock/assignment creation.
- `place_order()` for database-side pricing, stock validation/deduction and order creation.
- `close_shift()` for blind stock counts, variance records and shift closure.
- `increment_stock()` for shift stock top-ups.
- Staff/owner expense deletion rules.
- Dashboard, stock board, order history, shift history and report screens.
- Voice order control on the Orders page.
- Voice count control on both start-shift and close-shift pages.
- Voice phrase teaching and learning modules.
- Subscription status and Paystack Edge Function integration.
- PWA manifest, service worker, update manager and connection status indicator.

Do not use old documentation statements that say the count microphone is not mounted or that the billing schema stops at migration 0010. Those statements were stale in the archive reviewed on 4 December 2026.

## 5. Database state and migration rules

The repository contains migrations `0001` through `0023`. See `docs/database.md` for the complete index.

Important rollout-sensitive migrations:

- `0005`: direct order inserts are revoked. Apply only after the frontend using `place_order()` is live.
- `0008`: direct shift close writes are revoked. Apply only after the frontend using `close_shift()` is live.
- `0012`: direct shift stock writes are revoked. Apply only after the frontend uses `open_shift()` and `increment_stock()`.
- `0013`: staff expense deletion is restricted to their own expenses. Apply only after the matching UI behavior is live.

Migration `0011` adds `open_shift()`, but the original direct authenticated shift insert grant/policy from `0002` remains. This is a known database gap, not a completed lock-down.

Never edit an already-applied migration. Add the next numbered migration and update `docs/database.md`.

## 6. Highest-priority engineering tasks

Use `docs/engineering-review.md` as the detailed reference. The recommended order is:

1. **F-01:** Fix `place_order()` / `close_shift()` lock ordering to prevent orders racing with shift closure.
2. **F-02:** Bind idempotency to the complete checkout request, not just item IDs and quantities.
3. **F-05:** Revoke direct shift creation so `open_shift()` is the only supported path.
4. **F-04:** Enforce suspended organization status in database authorization helpers.
5. **F-06:** Make last-owner protection safe under concurrent membership changes.
6. **F-03 (done):** Paystack transactions are verified with Paystack, and the exact amount, currency and business are enforced (webhook verify step, migrations 0023 and 0025).
7. Add automated tests for database rules and critical flows.
8. Fix stock percentage calculation to account for added stock and standardize money arithmetic.
9. Add a business switcher for users with multiple memberships.
10. Complete staging/production separation, monitoring, backups, privacy and terms readiness.

Do not begin with a broad rewrite or visual redesign. Protect transaction correctness first.

## 7. How to work with Judah

- Use simple, direct language. Explain technical terms briefly in plain words.
- Give one action at a time and wait for the result before moving to the next action when guiding Judah through a local workflow.
- Be explicit about where a command goes: PowerShell terminal, VS Code terminal, Supabase SQL Editor, Vercel dashboard or Supabase dashboard.
- Prefer exact file paths and complete replacement files when editing. For small scripted patches, verify the target text matches exactly once before writing.
- Judah uses Windows and PowerShell. Use PowerShell-compatible commands unless there is a clear reason not to.
- Avoid em dashes in user-facing text.
- Do not dump a large list of manual edits for Judah to merge by hand. Keep implementation steps small and verifiable.
- Never ask Judah to paste passwords, API keys, access tokens, verification codes or service-role credentials into chat.

## 8. Safe development rules

1. Start by checking `git status`, current branch and recent commits.
2. Make a backup or use a feature branch before changes.
3. Never test sales, stock changes, shift opening/closing, staff deletion or billing against Uptimyzas Kitchen.
4. Use a dedicated test account and throwaway business such as `Test Kitchen`.
5. Do not assume the Supabase project named `chopdesk-dev` is safe for destructive tests. It contains real kitchen data.
6. Before SQL changes, confirm the target project and backup. Apply to an isolated staging project first.
7. Do not paste SQL into PowerShell. SQL belongs in Supabase SQL Editor or a configured migration tool.
8. Read migration comments before applying them. App/database rollout order matters.
9. Run `npx tsc --noEmit`, `npm run lint` and `npm run build` as appropriate. Do not claim they passed unless the commands actually ran successfully.
10. For UI changes, test locally using the throwaway business and check mobile and desktop layouts.
11. Review the Git diff before committing. Never include `.env.local`, secrets, real customer records or screenshots containing private data.
12. Do not push directly to `main` without confirming the release plan. The previous setup says `main` deploys to the live Vercel site.

## 9. Secrets and payments

- Frontend variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- Server-only secrets: `SUPABASE_SERVICE_ROLE_KEY`, `PAYSTACK_SECRET_KEY`.
- Never expose service-role or Paystack secret values to browser code.
- Edge Functions: `create-checkout`, `manage-subscription`, `paystack-webhook`.
- Webhook checks: the signature, then every payment is verified with Paystack (status, reference, NGN). The business is matched from our own checkout metadata or the Paystack customer code, and apply_payment requires the exact amount for that business (plan_amount_kobo). The plan code is not compared separately. Tested end to end on staging in Paystack Test mode. Run one live-mode test payment before calling billing production-hardened.
- The browser redirect from Paystack is not proof of payment. The database state updated by the trusted webhook is authoritative.

## 10. Validation status

This documentation update is based on a static source review of the supplied archive. It does not establish that the current deployed app, Supabase database or Paystack configuration matches the files. It also does not establish that lint, typecheck, build, integration tests or concurrency tests pass.

Before the next production change, establish a reproducible baseline and record actual command output. The repository currently has no automated test script in `package.json`.

## 11. Instruction to the next Claude / coding agent

Start by reading this handover and `docs/engineering-review.md`. Then:

1. Inspect the current Git branch and working tree.
2. Confirm whether the source archive matches the latest repository commit.
3. Confirm which migrations are actually applied to staging and production without changing anything.
4. Establish a safe isolated staging environment.
5. Start with F-01, not a rewrite.
6. Before editing a database function, inspect its callers and the migration rollout requirements.
7. Propose the smallest safe patch, explain its effect, add a test, and wait for approval before touching the live database.

**Do not assume any task is complete merely because it appears in a plan. Verify the code, deployment and database state separately.**
