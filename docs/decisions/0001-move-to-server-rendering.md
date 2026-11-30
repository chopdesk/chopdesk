# 0001: Move from static export to server rendering

Status: accepted (29 Nov 2026), not yet implemented

## Context

Chopdesk is built with `output: 'export'`, so every page is static and runs in the browser. Next.js documents that a static export cannot use cookies, route handlers, a proxy, or dynamic routes without pre-generated paths. Sessions live in the browser's localStorage, plus a cached copy of the user's role and business (`chopdesk_session`).

Things the product needs next cannot be done safely from the browser:

- Password recovery and invite emails.
- Payment webhooks (Paystack or Flutterwave).
- A platform admin that uses the Supabase service-role key.
- Blocking `/dashboard` on the server before any page is sent, instead of a spinner followed by a redirect.
- Real URLs such as `/dashboard/shifts/[id]`.

## Decision

Remove `output: 'export'` and run Chopdesk on the Next.js server runtime, as a hybrid:

- Cookie-based Supabase sessions through `@supabase/ssr`.
- A `proxy.ts` that refreshes the session and gates `/dashboard` and `/auth`.
- The session (profile, business, location, role) loaded on the server in the dashboard layout and passed to a client provider.
- Read-heavy pages (home, shift history, order history, team, menu) fetched on the server.
- The order, payment and stock-count screens stay client-driven so taps stay instant.

## Consequences

- Everyone is signed out once at cutover, because tokens move from localStorage to cookies. Installed iPhone apps keep separate storage and will need a fresh sign-in.
- `public/sw.js` must stop caching HTML. Cache static assets and an offline page only, and rename the cache so old copies are removed.
- `ConnectionStatus` must stop sending `HEAD /` (it would render the home page every 30 seconds). Use `/api/health`. Replace `/version.json` with `/api/version`.
- Dates and numbers must use one formatter pinned to Africa/Lagos, otherwise server and browser output differ and React reports hydration mismatches.
- `SUPABASE_SERVICE_ROLE_KEY` may exist only as a server variable, never with a `NEXT_PUBLIC_` prefix.
- Offline selling needs its own design later. Server rendering does not provide it.

## Steps

1. Commit and tag `static-final`, then work on an `ssr` branch with Vercel previews.
2. Remove `output: 'export'` and the `version.json` write from `next.config.ts`.
3. Install `@supabase/ssr`. Add browser and server clients and `proxy.ts`. Keep `lib/supabase.ts` re-exporting the browser client.
4. Load the session on the server and provide it to the client. Remove `AuthGuard` and the `chopdesk_session` cache.
5. Split `dashboard/layout.tsx` into a server layout and a client navigation component.
6. Move read-heavy pages to the server. Add database functions for order totals and the shift list.
7. Replace `/dashboard/shifts/view?id=` with `/dashboard/shifts/[id]` and redirect the old URL.
8. Rewrite the service worker, add `/api/health` and `/api/version`, add the Lagos formatter.
9. Add the server-only features (recovery, invite email, webhooks, `/admin`).
10. Test two businesses on Android Chrome and an installed iPhone app, then release.
