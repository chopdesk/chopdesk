# Instructions for coding agents

This project uses Next.js 16, which has breaking changes from older releases. Read the relevant guide in `node_modules/next/dist/docs/` before changing framework APIs or conventions.

Before making changes, read `CLAUDE.md`, `docs/HANDOVER.md` and `docs/engineering-review.md`.

The Supabase project named `chopdesk-dev` contains real Uptimyzas Kitchen data. Treat it as production. Never use it for destructive tests. Use an isolated staging project and a throwaway business.

Do not make broad rewrites. Preserve database-side tenant authorization and transactional business rules. Never treat localStorage roles or hidden UI controls as security. Do not edit migrations that may already be applied; add a new numbered migration and update `docs/database.md`. Read rollout comments before applying migrations.

Keep service-role and Paystack secret keys server-side only. Never put secrets in source, browser code, commits or chat. Run the relevant type, lint, build and test checks and report their actual results. Update documentation whenever routes, schema, feature status, security or deployment order changes.
