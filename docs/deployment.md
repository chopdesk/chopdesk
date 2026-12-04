# Deployment and environments

Last reviewed: 4 December 2026. Verify live account settings before acting. This file intentionally avoids storing credentials.

## 1. Current deployment shape

| Area | Current arrangement | Important warning |
|---|---|---|
| Frontend | Vercel project `chopdesk`, site `https://chopdeskapp.vercel.app` | Confirm current production branch/settings in Vercel before deployment |
| Source repository | `github.com/chopdesk/chopdesk` | The handover says production deploys from `main`; verify before pushing |
| Database/Auth/Realtime | Supabase project named `chopdesk-dev` | It contains real Uptimyzas Kitchen data and must be treated as production, not disposable staging |
| Payment provider | Paystack | Handover records TEST MODE as of 1 Dec 2026; verify current mode before any payment operation |
| Edge Functions | Supabase Functions | Checkout, subscription management and webhook functions use server-side secrets |

There is not yet a clearly isolated staging/production database arrangement in the supplied project. Create a separate staging project and a separate production project before onboarding more businesses or performing risky schema work. Do not assume the project name `chopdesk-dev` means it is safe to reset.

## 2. Environment variables

| Variable | Where it belongs | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel frontend and local `.env.local` | Public project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel frontend and local `.env.local` | Public key; safe only with correct RLS and grants |
| `VERCEL_GIT_COMMIT_SHA` | Vercel build environment | Used to create the app build/version identifier |
| `SUPABASE_SERVICE_ROLE_KEY` | Trusted server-side processes only | Never expose to browser code or prefix with `NEXT_PUBLIC_` |
| `PAYSTACK_SECRET_KEY` | Supabase Edge Function secret | Never commit or send in chat |

`.env.example` is the template. `.env.local` must remain untracked. Do not ask the user to paste secret values into the conversation. If a secret needs to be set, the user should enter it directly into the correct provider's secure settings or their own terminal.

## 3. Local development

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

Add the correct Supabase URL and anon key to `.env.local`. Then run:

```powershell
npx tsc --noEmit
npm run lint
npm run build
```

The build expects the Supabase public environment variables to be present. There is currently no automated test suite or `test` script in `package.json`.

## 4. Database migrations

Migrations are in `supabase/migrations/` and currently run from `0001` to `0020`.

- Apply in numeric order to a new isolated database.
- Read each migration's header comments.
- Migrations `0005`, `0008`, `0012` and `0013` revoke permissions used by earlier application versions. Apply them only after the matching frontend code is deployed and verified.
- Test migrations on an isolated staging project before production.
- Keep migration files in Git and update `docs/database.md` whenever the schema changes.

Never run SQL from PowerShell. Use the Supabase SQL Editor or a configured migration workflow.

## 5. Supabase Edge Functions

The repository contains:

- `create-checkout`
- `manage-subscription`
- `paystack-webhook`

The functions are configured to be deployed with JWT verification disabled at the platform gateway where the function performs its own authentication/signature checks. Confirm the code still performs those checks before changing deployment flags. Checkout and subscription-management functions validate the Supabase user token and owner role. The webhook validates Paystack's HMAC signature against the raw request body.

Before deployment:

1. Confirm the Supabase CLI is linked to the intended project. Run `supabase projects list` and inspect the linked project indicator.
2. Confirm the function source matches the migrations already applied to that project.
3. Set required secrets directly in Supabase using the CLI or dashboard.
4. Deploy one function at a time and inspect its logs.
5. Test using Paystack test mode and a throwaway business, never Uptimyzas Kitchen.

Do not copy a secret into a source file, shell history shared with others, commit, screenshot or chat.

## 6. Frontend release procedure

1. Confirm the current Git branch and working tree.
2. Create a feature branch. Do not make routine work directly on `main` because pushes to `main` are reported to deploy to the live site.
3. Review the diff before running checks.
4. Run `npx tsc --noEmit` and `npm run lint`.
5. Run `npm run build` with the correct public environment variables.
6. For UI changes, test locally in a separate test account and throwaway business. Test at least one narrow mobile viewport and one desktop viewport.
7. Push the branch and inspect the Vercel preview.
8. Merge only after checks and manual verification pass.
9. After production deploy, confirm the installed PWA updates correctly. Existing installed copies may continue running cached assets until refreshed.

Do not run sales or stock tests against Uptimyzas Kitchen.

## 7. Paystack release checklist

The handover records the plan as NGN 10,000 monthly and Paystack TEST MODE as of 1 December 2026. Those facts may have changed. Verify directly in Paystack before any live release.

Before enabling live billing:

- Complete Paystack business verification and settlement setup.
- Create or confirm the live monthly plan. A test plan code cannot be reused in live mode.
- Configure the live webhook URL and live secret key in Supabase Edge Function secrets.
- Verify webhook signature handling, transaction verification, exact amount/currency/plan checks and business/customer association. The current implementation has an open verification gap; see `docs/engineering-review.md`.
- Confirm duplicate webhook delivery cannot extend the subscription twice.
- Run a controlled end-to-end test on a throwaway business, including success, cancellation, failed renewal and repeated webhook delivery.
- Verify the app's billing lock/grace behavior against the intended business rules.

Do not test a live charge against the real kitchen business.

## 8. Production readiness still required

- Separate staging and production Supabase projects with a verified migration process.
- Backups and a tested restore process for the production database.
- Production email/SMTP configuration and complete password recovery/invitation flow.
- Terms of service and privacy policy, including browser speech recognition disclosure.
- Error monitoring and operational alerting.
- Verified payment reconciliation and webhook observability.
- A documented support and incident process.
- Review hosting plan terms for commercial use and choose plans appropriate to actual usage.

Pricing, provider plan details and hosting costs are time-sensitive. Recheck them with the providers rather than copying old estimates from the handover.
