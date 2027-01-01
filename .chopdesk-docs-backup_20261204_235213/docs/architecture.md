# Architecture

How the app is put together today. Last reviewed 29 Nov 2026.

## Overview

- Next.js 16 App Router with `output: 'export'` in `next.config.ts`. The whole app is built as static files. There are no server components that fetch data, no route handlers, no server actions and no proxy.
- Every page is a client component. The browser talks to Supabase directly with the anon key. The database rules (row-level security and functions) are the real security layer.
- Hosted on Vercel. Database, auth and realtime on Supabase.
- Installable PWA: manifest, icons, a service worker and an install prompt.

## Folders

| Path | Role |
|---|---|
| `app/layout.tsx` | Root layout: font, toast provider, install prompt |
| `app/page.tsx` | Landing page. Redirects signed-in users to the dashboard |
| `app/auth/` | Login and signup (signup also handles invite join and business naming) |
| `app/dashboard/layout.tsx` | The shell: sidebar, top bar, bottom bar, More sheet. Wrapped in AuthGuard |
| `app/dashboard/*/page.tsx` | One folder per screen (see below) |
| `components/` | AuthGuard, ConnectionStatus, InstallPrompt, UpdateManager, OrderCart, NoShiftState, Spinner, ResetPasswordSheet, voice components, `brand/` |
| `lib/auth.ts` | Sign in, sign up, create business, invites, sign out, session cache |
| `lib/supabase.ts` | The single browser Supabase client |
| `lib/shift.ts` | Find the open shift, join a shift |
| `lib/shiftReport.ts` | The only place the WhatsApp shift report text is built |
| `lib/brand.ts` | Name, theme colour, icon, description. Single source for branding |
| `lib/toast.tsx` | Toasts and alert dialogs |
| `lib/voice/` | Voice engine (see `docs/voice.md`) |
| `public/sw.js` | Service worker |
| `scripts/` | Icon generator and the Uptimyzas Kitchen migration tools |

## Screens

| Route | Purpose | Notes |
|---|---|---|
| `/` | Landing page | Public |
| `/auth/login`, `/auth/signup` | Sign in, create account and business, join by `?invite=` | Public |
| `/dashboard` | Today's stats and shortcuts | |
| `/dashboard/orders` | Take orders, add stock, voice mic | Needs an open shift |
| `/dashboard/payment` | Cash, transfer or split | Calls `place_order` |
| `/dashboard/receipt` | Last order confirmation | Reads `last_order` from localStorage |
| `/dashboard/expenses` | Shift expenses | Needs an open shift |
| `/dashboard/stock` | Live stock board | Realtime on `shift_stock` |
| `/dashboard/shift` | Start a shift or join the open one | |
| `/dashboard/shift/close` | Blind count and close | Calls `close_shift` |
| `/dashboard/shifts`, `/dashboard/shifts/view?id=` | Closed shift history and report | Query string because static export has no dynamic routes |
| `/dashboard/order-history` | Filterable orders with real totals | |
| `/dashboard/menu` | Menu management | Owner edits, staff view |
| `/dashboard/team` | Members, invites, password reset, removal | Owner acts |
| `/dashboard/voice` | Voice practice and teaching | |

## Sign-in and session

1. `signIn` uses Supabase Auth. The Supabase client keeps its tokens in the browser's localStorage.
2. `loadAuthState` then reads the profile, the first active membership (oldest first) and the business's default location.
3. The result is cached in localStorage as `chopdesk_session` (name, org_id, location_id, role). Pages read it through `getSession()` for names and ids.
4. `AuthGuard` opens the dashboard instantly from the cache, then verifies in the background. No business sends the person to business setup. A suspended business signs them out.
5. The cached role only hides buttons. The database enforces every permission.

## Key flows

**Create a business:** sign up, then `create_organization` makes the business, the Main location, the owner membership and default stock thresholds.

**Join a team:** the owner creates an invite link. The invitee opens `/auth/signup?invite=TOKEN` (or logs in with it), and `accept_invite` adds them as staff.

**Open a shift:** the page inserts a shift, then one `shift_stock` row per available menu item (blank means 0), then joins the opener. Anyone arriving later while a shift is open joins it instead.

**Take an order:** the cart lives in localStorage (`current_order_cart`). Payment creates one order id and calls `place_order`, which prices, checks and deducts stock and saves the order in one transaction. The saved order is written to `last_order` for the receipt.

**Close a shift:** staff count every involved item without seeing the expected number. `close_shift` checks every count is present, records variances, and freezes the shift. The report is rebuilt on demand from `shift_stock`, `shift_close`, `orders`, `expenses` and the staff list.

## PWA, updates and connection

- `public/sw.js` caches same-origin GET responses and falls back to the cache when offline. It does not make selling work offline: orders still need a connection.
- `UpdateManager` compares the build id baked into the app with `/version.json` every minute. `next.config.ts` writes that file at build time from `VERCEL_GIT_COMMIT_SHA`. The Update button unregisters the service worker, clears caches and reloads.
- `ConnectionStatus` sends `HEAD /` every 30 seconds for a real connectivity check.

## Styling

- Tailwind v4. Colours, radii, type scale and fonts are theme tokens in `app/globals.css`. `themeColor` in `lib/brand.ts` must match `--color-primary`.
- Shared classes include `btn-primary`, `btn-secondary`, `input-base`, `card`, `press`, and the `t-h1`, `t-body`, `t-small` type classes.
- Layout rule used everywhere: bottom bar on phones, icon rail on tablets, full sidebar on large screens, with iPhone safe-area padding.

## Where this is heading

The plan is to move from static export to server rendering with cookie sessions, a proxy and server-only features. See `docs/decisions/0001-move-to-server-rendering.md`.
