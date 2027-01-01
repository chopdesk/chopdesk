# Deployment

## Environments

| Environment | App | Database |
|---|---|---|
| Local | `npm run dev` on http://localhost:3000 | Supabase project `chopdesk-dev` (through `.env.local`) |
| Live today | Vercel project in the "Chopdesk" team, https://chopdeskapp.vercel.app, deploys from the `main` branch of github.com/chopdesk/chopdesk | `chopdesk-dev` |
| Needed before outside businesses | Same Vercel project | A separate production Supabase project. Keep `chopdesk-dev` as staging |

## Environment variables

| Name | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel and `.env.local` | Public. Shipped to the browser |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel and `.env.local` | Public. Safe only because row-level security is on for every table |
| `VERCEL_GIT_COMMIT_SHA` | Set by Vercel | Becomes the build id used by the update check. Shows as `dev` locally |
| `SUPABASE_SERVICE_ROLE_KEY` | Not used by the app yet. Needed only by `scripts/migrate/` and the future admin | Server-only. Never commit it, never prefix it with `NEXT_PUBLIC_`. Keep it in a file outside the project |

The build fails if the two Supabase variables are missing.

## Releasing

1. Work on a branch. Vercel builds a preview URL for every pushed branch.
2. Run `npm run lint` and `npm run build` locally first.
3. Merge to `main`. Vercel deploys to production.
4. After a release, open the installed app on a phone. The "New update available" card should appear within a minute.

## Database changes

- Add a numbered file in `supabase/migrations`, run it in the Supabase SQL editor, then commit it.
- Order matters when a migration locks something the old app still uses. Migrations 0005 and 0008 must run only after the new app version is live. Write that in a comment at the top of any new migration of this kind.
- Test every migration on staging before production.

## Before real customers

- Vercel Hobby is for non-commercial use. Move to Pro (or another host) before charging anyone.
- Supabase free projects pause when idle and have no point-in-time backups. Use a paid production project with backups.
- Configure custom SMTP in Supabase. The built-in email sender has very low limits and is not for production.
- Add error monitoring.
- Buy a domain and add it in Vercel.
