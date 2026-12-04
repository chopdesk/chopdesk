# Instructions for Claude and other coding agents

Read `AGENTS.md`, then `docs/HANDOVER.md`, `docs/engineering-review.md`, `docs/architecture.md` and `docs/database.md` before making changes.

## Project-specific rules

- The Supabase project named `chopdesk-dev` contains real Uptimyzas Kitchen data. Treat it as production. Never reset it or use it for destructive tests.
- Do not test orders, stock, shifts, expenses, membership changes or billing against Uptimyzas Kitchen. Use an isolated staging project and a throwaway business such as `Test Kitchen`.
- Do not make broad rewrites. Preserve the Next.js, Supabase and PostgreSQL architecture unless a documented decision is approved.
- Fix the prioritized findings in `docs/engineering-review.md` in order, beginning with F-01 (order/shift lock ordering).
- Inspect the current source and deployed state before assuming a documented feature or migration is live.
- Never edit an already-applied migration. Add the next numbered migration and update `docs/database.md`.
- Read each migration's rollout comments. Migrations `0005`, `0008`, `0012` and `0013` must not be applied until the matching app version is deployed.
- Keep all tenant authorization in PostgreSQL RLS/functions. Client-side roles and localStorage values are not security controls.
- Keep `SUPABASE_SERVICE_ROLE_KEY` and `PAYSTACK_SECRET_KEY` server-side only. Never place secrets in source, browser code, commits or chat.
- The Paystack webhook currently needs stronger transaction verification and exact amount/plan/business checks. Do not treat the billing flow as fully production-hardened until F-03 is fixed and tested.
- Use small changes, inspect diffs and add tests for database integrity behavior.
- Run `npx tsc --noEmit`, `npm run lint` and `npm run build` as appropriate. Report actual results; never claim a check passed unless it ran.
- For UI changes, test with a throwaway business on mobile and desktop.
- Update README and relevant docs whenever routes, schema, security, deployment order or feature status changes.

## Working with Judah

- Use plain, direct language and explain technical terms briefly.
- Judah uses Windows and PowerShell. Give PowerShell-compatible commands and exact file paths.
- Give one action at a time when guiding a manual workflow. Wait for the result before continuing.
- Clearly label where each action belongs: VS Code/PowerShell terminal, Supabase SQL Editor, Vercel dashboard or Supabase dashboard.
- Prefer complete file replacements over instructions to manually merge many snippets. For scripted patches, check each match is unique before writing.
- Avoid em dashes in user-facing text.
- Never ask for passwords, API keys, access tokens, ID numbers or verification codes.

## Next.js version rule

This project uses Next.js 16. Read the relevant guide in `node_modules/next/dist/docs/` before changing framework APIs or conventions. Do not rely on assumptions from older Next.js versions.
