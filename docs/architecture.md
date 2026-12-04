# Architecture

Last reviewed: 4 December 2026 against the supplied repository archive.

## 1. System overview

Chopdesk is a browser-first, multi-tenant restaurant operations PWA.

```text
Browser / installed PWA
  ├── Next.js static-exported UI
  ├── Supabase browser client (anon key)
  │     ├── Supabase Auth
  │     ├── PostgreSQL tables protected by RLS
  │     ├── PostgreSQL RPC functions and triggers
  │     └── Supabase Realtime (shift_stock)
  └── Supabase Edge Functions
        ├── create-checkout ── Paystack transaction initialization
        ├── manage-subscription ── Paystack subscription actions
        └── paystack-webhook ── signed Paystack events ── database RPCs
```

The application is configured with `output: 'export'` and `trailingSlash: true` in `next.config.ts`. Pages are client-side application screens. The browser communicates directly with Supabase using the public anon key. There are no Next.js route handlers, server actions, server-side session loaders or proxy middleware in the current codebase.

The database is the authoritative security and consistency layer. Client-side role checks are for presentation only. Every sensitive operation must remain protected by RLS, grants, triggers or a carefully checked database function.

## 2. Main directories

| Path | Responsibility |
|---|---|
| `app/layout.tsx` | Root layout, font setup and global providers/components |
| `app/page.tsx` | Public landing page and signed-in redirect behavior |
| `app/auth/` | Login, signup, invite acceptance and auth layout |
| `app/dashboard/layout.tsx` | Dashboard shell and navigation |
| `app/dashboard/*/page.tsx` | Operational and account screens |
| `components/` | Shared UI, auth guard, billing, PWA, connection and voice controls |
| `components/brand/` | Reusable branded panels and cards |
| `lib/supabase.ts` | Shared browser Supabase client |
| `lib/auth.ts` | Auth operations, active business lookup and local session cache |
| `lib/shift.ts` | Active shift lookup and shift helper operations |
| `lib/shiftReport.ts` | Shift report calculation and WhatsApp-ready report text |
| `lib/billing.ts` | Client-side billing state and Edge Function calls |
| `lib/brand.ts` | Brand metadata and theme color |
| `lib/voice/` | Voice recognition, parsing, ranking and learning logic |
| `public/sw.js` | PWA service worker and cache behavior |
| `supabase/migrations/` | Database source of truth, migrations `0001` through `0020` |
| `supabase/functions/` | Server-side Paystack integrations |

## 3. Routes and screens

| Route | Purpose | Important behavior |
|---|---|---|
| `/` | Public landing page | Sends an existing session toward the dashboard |
| `/auth/login` | Sign in | Supabase Auth |
| `/auth/signup` | Signup and business onboarding | Can accept an invite query parameter |
| `/dashboard` | Daily summary | Today's order/revenue totals, active staff, low-stock count and shortcuts |
| `/dashboard/orders` | Take an order | Reads menu and active shift; supports voice order input and stock top-ups |
| `/dashboard/payment` | Collect payment | Cash, transfer or split; calls `place_order()` |
| `/dashboard/receipt` | Order confirmation | Reads the saved receipt payload from localStorage |
| `/dashboard/expenses` | Record and review shift expenses | Staff can delete their own expense; owner can delete any allowed expense |
| `/dashboard/stock` | Live stock board | Subscribes to Supabase Realtime changes for `shift_stock` |
| `/dashboard/shift` | Start or join shift | Uses `open_shift()` for atomic opening stock creation; includes count voice control |
| `/dashboard/shift/close` | Close shift | Blind stock count; uses `close_shift()`; includes count voice control |
| `/dashboard/shifts` | Shift history | Lists closed shifts |
| `/dashboard/shifts/view?id=...` | Shift report | Query-string route retained for static export |
| `/dashboard/order-history` | Order history | Displays saved order totals and payment breakdowns |
| `/dashboard/menu` | Menu management | Owner manages items; staff can view |
| `/dashboard/team` | Team and invitations | Owner manages membership and staff password reset |
| `/dashboard/voice` | Voice practice and phrase teaching | Teaches business-specific speech phrases |
| `/dashboard/subscription` | Subscription status and actions | Uses `my_billing()` / `my_subscription()` and billing Edge Functions |

## 4. Authentication and tenant selection

1. Supabase Auth stores the authenticated session in the browser's storage through the Supabase client.
2. `loadAuthState()` in `lib/auth.ts` reads the user, profile and active memberships.
3. It currently selects the oldest active membership (`created_at` ascending, limit 1). A user who belongs to multiple businesses has no business switcher and is automatically placed in the oldest membership.
4. The selected business, location and role are cached in localStorage under `chopdesk_session`.
5. Dashboard pages read that cache for display and request parameters. `AuthGuard` validates the session in the background.
6. PostgreSQL RLS and function-level checks must independently validate the authenticated user and business. Never trust `org_id`, role or user id supplied by the browser without checking them in the database.

A stale or modified local cache must not grant database access. The database currently uses `is_org_member()` and `is_org_owner()` helper functions to check membership. A known gap is that `is_org_member()` does not also check `organizations.status = 'active'`; the client-side suspended-business check is not a substitute for database enforcement.

## 5. Main operational flows

### Business creation

Signup creates the Supabase Auth user. `create_organization()` creates the organization, default Main location, owner membership and default stock thresholds in the database.

### Staff invitation

An owner calls `create_invite()`. The generated token is single-use and expires after seven days. The invited person signs in or signs up and calls `accept_invite()`, which locks and consumes the invitation and creates/reactivates a staff membership.

### Starting a shift

The shift screen gathers opening quantities and calls `open_shift(location_id, stock_json)`. Migration `0011` creates the shift, its stock rows and the opener's assignment in one database transaction. Menu item identity, name and unit are read from the database, not trusted from the browser.

Important caveat: the original authenticated grant and RLS policy for direct `shifts` inserts from migration `0002` have not been revoked by migration `0011`. The UI uses `open_shift()`, but the database still permits a direct shift insert path. That path can create a shift without the complete stock/assignment setup. See the engineering review.

### Taking an order

The cart is stored in localStorage under `current_order_cart`. The payment page creates or reuses an order UUID and calls `place_order()`. The function derives the business from the shift, reads prices from the menu, validates payment and stock, deducts stock and inserts the order in one transaction. The saved order is copied to `last_order` for the receipt screen.

The client idempotency signature currently contains sorted item IDs and quantities only. It does not include the business, shift, staff member, prices or payment details. The database also returns an existing order based on order ID and staff ID before checking that a retry matches the original request. This is a high-priority integrity issue described in `docs/engineering-review.md`.

### Adding stock

The Orders page uses `increment_stock()`. Migration `0012` revokes direct authenticated inserts and updates on `shift_stock`, and removes the old direct-write policies. The function in migration `0011` checks membership and that the shift is open.

### Closing a shift

The close screen collects a blind count and calls `close_shift()`. The database locks the shift row, locks stock rows, checks every involved item has a count, writes the count/variance records and closes the shift in one transaction.

There is a concurrency gap between `place_order()` and `close_shift()`: close locks the shift first, while place_order checks that it is open without locking the shift row. A checkout can pass the open check, wait on stock, and potentially commit after a close has acquired the shift lock. Both functions should use the same lock order, beginning with the shift row.

### Reports

The shift report combines shift stock, closing counts, orders, expenses and staff assignments. Order history/reporting should use the price snapshots saved in `orders.items_json`, not the current menu price. Confirm this remains true when changing report calculations.

## 6. Billing flow

1. An owner starts checkout from the Subscription screen.
2. `create-checkout` validates the bearer token with Supabase Auth, checks ownership, reads the organization's billing state and initializes a Paystack transaction using the monthly plan.
3. The owner completes the Paystack-hosted payment page.
4. Paystack sends a webhook to `paystack-webhook`. The function verifies the HMAC signature against the raw request body.
5. The webhook calls `apply_payment()` for successful charges or `apply_billing_event()` for subscription lifecycle events.
6. `apply_payment()` records the unique payment reference and extends `paid_until` in one database transaction. Duplicate references do not extend the subscription twice.
7. `manage-subscription` checks the caller is an owner before returning a card-management link or cancelling the Paystack subscription.
8. The app reads billing state from the database. It must not treat the browser redirect as proof of payment.

Current plan configuration is in `supabase/functions/create-checkout/index.ts`. It is currently set to a NGN 10,000 monthly plan code. Paystack account mode and plan identifiers must be rechecked before any live-mode release.

The webhook currently checks signature, success status, NGN currency and a minimum amount. It does not independently call Paystack's transaction verification endpoint or enforce an exact expected amount/plan/customer-to-business match before applying the payment. See the high-priority billing finding in the engineering review.

## 7. PWA, updates and connectivity

- `app/manifest.ts` defines the web app manifest.
- `public/sw.js` handles same-origin GET caching and offline fallback behavior.
- The app is not an offline POS. Creating orders and changing stock still require a live Supabase connection.
- `UpdateManager` compares the build identifier with `/version.json`; `next.config.ts` writes the file at build time from `VERCEL_GIT_COMMIT_SHA`.
- `ConnectionStatus` checks connectivity with a `HEAD /` request on a timer. Because the app is a static export, this is a request to the site root, not a dedicated lightweight health endpoint. The planned server-rendering decision proposes replacing this with `/api/health` after a server runtime exists.

## 8. Styling and brand

Tailwind v4 tokens and global classes are in `app/globals.css`; brand metadata is in `lib/brand.ts`. Keep those as the source of truth. Reuse the existing classes such as `btn-primary`, `btn-secondary`, `input-base`, `card`, `press`, `t-h1`, `t-body` and `t-small`. Do not introduce unrelated color values or a second type scale without a design decision.

## 9. Architecture direction

Decision record `docs/decisions/0001-move-to-server-rendering.md` proposes moving from static export to a hybrid server-rendered application with cookie-based Supabase sessions, a Next.js proxy, server-side data loading and server-only features. The decision is accepted but not implemented. Do not start this migration casually: it changes authentication storage, PWA caching, hosting behavior and deployment. First complete the integrity/security fixes and create a safe staging environment.
