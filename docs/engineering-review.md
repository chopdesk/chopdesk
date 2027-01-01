# Chopdesk: Engineering Review and Remediation Plan

**Review date:** 4 December 2026  
**Review basis:** Static source review of the supplied `chopdesk-main (19).zip` archive.  
**Review type:** Architecture, database integrity, security boundaries, payment flow, maintainability and operational readiness.

## 1. Executive assessment

Chopdesk is a meaningful, working foundation for a multi-tenant restaurant operations product. It is not a throwaway prototype. The project already has several sound engineering decisions:

- Business data is scoped by organization and protected with PostgreSQL Row Level Security.
- Important operations are progressively moving from direct browser table writes into database functions.
- Order creation and stock deduction are designed as one transaction.
- Shift closing and opening stock creation have database-side transactional functions.
- Billing state is stored in the database, and the browser does not treat the Paystack redirect as proof of payment.
- Payment references are unique, giving duplicate webhook delivery a database-level idempotency guard.
- Voice parsing and ranking are separated into reusable modules.
- The PWA and update experience are already present.

**Recommendation: do not rewrite the application.** Keep the Next.js, Supabase and PostgreSQL foundation. The next phase should focus on transactional correctness, authorization consistency, payment verification, automated tests and production operations.

The most important risks are not visual or architectural. They concern concurrency around shifts/orders, retry identity, authorization of suspended organizations, direct database write paths and the verification of successful subscription payments.

## 2. Scope and limitations

This review inspected the source tree, application routes, shared components, database migrations `0001` through `0020`, Supabase Edge Functions and existing documentation.

It did **not** include:

- A successful `npm install`, production build, TypeScript run or ESLint run.
- A live connection to Supabase or inspection of deployed database policies/functions.
- A live Paystack transaction or webhook replay.
- A penetration test, load test or multi-user concurrency test.
- A backup/restore test or production infrastructure audit.

Therefore, findings below are source-level findings and risks. They should be confirmed against the deployed database and a safe test environment before remediation. No claim is made that a runtime test passed.

## 3. Architecture at a glance

| Layer | Current implementation | Assessment |
|---|---|---|
| Frontend | Next.js 16 static export, React 19, TypeScript, Tailwind v4 | Practical browser-first structure; limits server-side capabilities |
| Authentication | Supabase Auth in browser; local `chopdesk_session` cache | Works for current flow; browser cache is not a security boundary |
| Tenant model | `organizations`, `locations`, `memberships` | Good base; suspension enforcement and multi-business selection need work |
| Authorization | RLS, grants, helper functions, security-definer RPCs | Strong direction; several legacy write paths remain |
| Operations | Menu, shifts, stock, orders, expenses, reports | Database owns critical order/close logic; concurrency gap remains |
| Billing | Supabase Edge Functions and Paystack | Good separation of secrets; webhook validation needs stronger reconciliation |
| Voice | Browser speech APIs plus modular parser/learning code | Good modularity; browser/privacy limitations must be explicit |
| PWA | Manifest, service worker, update manager | Useful install experience; no offline selling |
| Delivery | Vercel plus Supabase | Current environment separation is inadequate for wider rollout |

## 4. Findings by priority

### P0/P1: Fix before wider commercial rollout

#### F-01. Order placement and shift closing do not use the same lock order

**Evidence**

- `supabase/migrations/0004_atomic_checkout.sql`: `place_order()` checks `shifts.closed_at is null` but does not lock the shift row before it proceeds to stock locking and order insertion.
- `supabase/migrations/0007_close_shift.sql`: `close_shift()` locks the shift row first (`FOR UPDATE`) and then locks the shift's stock rows.

**Risk**

A checkout can read the shift as open, then pause before it obtains the stock lock. A concurrent close can lock the shift and stock rows, finish closing and commit. The checkout may then continue using its earlier open-shift decision and write an order after the shift has closed. This is a classic check-then-act race.

**Recommended change**

1. In `place_order()`, lock the requested shift row with `SELECT ... FOR UPDATE` before checking `closed_at`.
2. Verify the caller is an active member of the shift's organization after the row is locked.
3. Keep the lock order consistent across both functions: shift row first, stock rows second, then order/count writes.
4. Add a concurrency test with one transaction attempting checkout while another closes the same shift.

**Acceptance criteria**

No order can be committed to a shift after `close_shift()` has successfully closed it. Repeated simultaneous attempts produce a valid serial outcome, not a partial order or stock mismatch.

#### F-02. Order idempotency is not bound to the full checkout request

**Evidence**

- `app/dashboard/payment/page.tsx`: `orderIdFor()` signs only sorted `item_id:quantity` pairs.
- `supabase/migrations/0004_atomic_checkout.sql`: the existing-order lookup checks `id = p_order_id` and `staff_id = auth.uid()`, then immediately returns the row.

**Risk**

The same browser order ID can be reused when the same staff member has the same item IDs and quantities but a different shift, business context, menu price, or payment details. The database returns the earlier order without confirming that the retry is the same logical request. This can produce a misleading receipt and make a new checkout appear to succeed using an old transaction.

**Recommended change**

1. Define the idempotency identity on the server, not only in localStorage.
2. Bind an idempotency record to organization, staff, shift and a canonical request fingerprint. Include item IDs/quantities and the payment details that affect the order.
3. When the same idempotency key is retried with the same fingerprint, return the saved order.
4. When the key is reused with a different fingerprint, reject it clearly rather than returning an unrelated order.
5. Scope the client key to the current checkout context and clear it only after the saved order has been safely acknowledged.

**Acceptance criteria**

A retry of the exact same request returns one saved order. Reusing the same key with a different shift, cart, staff member or payment request is rejected. A lost connection cannot create a duplicate sale.

#### F-03. Paystack webhook accepts a minimum amount rather than verifying the exact expected transaction

**Evidence**

- `supabase/functions/paystack-webhook/index.ts`: validates HMAC signature, `status === 'success'`, `currency === 'NGN'`, integer amount and `amount >= 1,000,000` kobo.
- It selects the organization from `metadata.org_id` first, otherwise from a unique customer code.
- It then calls `apply_payment()`.
- `supabase/migrations/0018_apply_payment.sql`: accepts the amount and currency supplied by the caller and extends `paid_until` by one month. It does not itself enforce the expected amount or plan.

**Risk**

A valid signed event is authentic, but the current code does not independently retrieve the transaction from Paystack or confirm that its amount exactly matches the product's expected subscription price and plan. The minimum check allows any larger amount to qualify for one month. The metadata/customer association also deserves stronger cross-checking so an event cannot accidentally be applied to the wrong business.

**Recommended change**

1. Use the Paystack transaction verification endpoint with the reference before applying a payment.
2. Confirm the verified transaction status, exact amount, currency, plan/subscription context and customer identity.
3. Check that metadata organization ID and the known Paystack customer/subscription codes agree where those values are available.
4. Reject mismatches and log enough non-secret reference data for manual reconciliation.
5. Keep `apply_payment()` service-role-only and preserve the unique reference constraint.
6. Add tests for wrong amount, wrong currency, unknown customer, mismatched metadata, duplicate event and valid renewal.

**Acceptance criteria**

Only a verified transaction for the configured subscription price and correct business can extend the subscription. Duplicate events do not extend it twice.

#### F-04. Suspended organization status is not part of database membership authorization

**Evidence**

- `supabase/migrations/0001_tenancy_core.sql`: `is_org_member()` and `is_org_owner()` check active membership rows only.
- `organizations.status` supports `active` and `suspended`.
- `lib/auth.ts` checks organization status in the browser and signs the user out when it is suspended.

**Risk**

A user with an active membership in a suspended organization may still satisfy RLS policies or RPC checks that rely on `is_org_member()` or `is_org_owner()`. The browser check is bypassable by direct API requests and must not be the enforcement boundary.

**Recommended change**

1. Update the database helper functions or introduce a shared authorization helper that also requires `organizations.status = 'active'` for normal operations.
2. Decide explicitly which actions remain possible while suspended, such as viewing billing, exporting records or contacting support.
3. Ensure owner billing access and platform support access are not accidentally broken by the new rule.
4. Add tests for active, removed-member and suspended-organization cases across direct table access and RPC calls.

**Acceptance criteria**

Suspended businesses cannot perform normal operational reads/writes through the public client unless an explicitly documented exception applies.

#### F-05. Direct shift creation is still permitted even though `open_shift()` is the intended atomic path

**Evidence**

- `supabase/migrations/0002_operations.sql`: grants authenticated users insert permission on `shifts` and defines a direct insert policy.
- `supabase/migrations/0011_open_shift.sql`: adds `open_shift()` to create the shift, stock rows and opener assignment in one transaction.
- `supabase/migrations/0012_lock_direct_stock_writes.sql`: revokes direct `shift_stock` insert/update, but does not revoke direct `shifts` insert permission or drop the shift insert policy.

**Risk**

The normal app calls `open_shift()`, but a caller can still attempt a direct shift insert. Since direct stock writes are locked, that path can create an incomplete shift without the stock rows and assignment that `open_shift()` guarantees.

**Recommended change**

1. Confirm no deployed app version still creates shifts directly.
2. Add a migration revoking authenticated insert on `shifts` and dropping the old direct insert policy.
3. Keep `open_shift()` as the only supported creation path.
4. Test that direct inserts fail and the RPC succeeds for valid members only.

**Acceptance criteria**

Every shift created by an authenticated user has its opening stock rows and opener assignment created atomically.

#### F-06. Last-owner protection can race under concurrent updates

**Evidence**

- `supabase/migrations/0003_onboarding.sql`: `protect_last_owner()` checks whether another active owner exists before allowing an owner to be demoted or removed.
- The trigger does not lock a shared organization row while checking the invariant.

**Risk**

Two concurrent transactions could each observe the other owner as still active, then both demote/remove their respective owner rows. The business could be left without an active owner.

**Recommended change**

Serialize owner-role/status changes per organization, for example by locking the organization row inside the trigger/function before checking the invariant. Consider all membership mutations that can affect owner count, and keep the logic in one database-side path.

**Acceptance criteria**

Concurrent attempts cannot leave an organization with zero active owners.

### P2: Important product correctness and maintainability work

#### F-07. Multi-business users are silently assigned to their oldest membership

**Evidence**

- `lib/auth.ts`: `loadAuthState()` orders active memberships by `created_at` ascending and takes only the first row.
- No business switcher is present in the route tree or dashboard navigation.

**Impact**

A user who belongs to more than one business cannot choose which business to operate. This is a product limitation and can lead to staff using the wrong business context without realizing it.

**Recommended change**

Add a business selector after login and persist the selected organization only as a preference. Every database query/function must still verify membership. Do not treat the selected organization in localStorage as authorization.

#### F-08. Stock health percentage ignores stock added during the shift

**Status:** fixed in code. `lib/stock.ts` now sets status by quantity (Out 0, Low 5 or fewer) on Home, Stock and Orders. The Stock page bar uses `opening_qty + added_qty`. The text below describes the earlier behaviour.

**Evidence**

- `app/dashboard/stock/page.tsx`: `soldQty()` correctly uses `opening_qty + added_qty - quantity`, but `getStockStatus()` calculates percentage as `remaining / opening`.
- `app/dashboard/page.tsx`: low-stock calculation selects `quantity, opening_qty` and uses the same opening-only baseline.

**Impact**

When stock is topped up during a shift, the percentage can be inaccurate because the baseline excludes `added_qty`. A stock item with no opening stock but a later top-up can continue to appear as `No Stock` in the status calculation.

**Recommended change**

Define the intended denominator. If the percentage represents remaining stock relative to all stock available during the shift, use `opening_qty + added_qty`. Handle a zero denominator explicitly. Use one shared calculation for the stock page and dashboard.

#### F-09. Split payment uses floating-point equality in the browser

**Evidence**

- `app/dashboard/payment/page.tsx`: `splitSum === total` is used to validate split amounts.
- The UI parses input with `parseFloat()` and passes numeric values to PostgreSQL.

**Impact**

Binary floating-point representation can make exact decimal comparisons unreliable. The database also compares numeric values, but browser calculations and formatting should use a consistent money representation.

**Recommended change**

Represent money as integer minor units where practical, or use a decimal-safe strategy consistently in the UI and database. Validate that all amounts are finite, non-negative and within expected limits. Preserve NGN formatting at the presentation boundary.

#### F-10. Connection polling repeatedly requests the application root

**Evidence**

- `components/ConnectionStatus.tsx`: sends `HEAD /` every 30 seconds.
- `docs/decisions/0001-move-to-server-rendering.md` already proposes `/api/health` as part of a future server-rendering migration.

**Impact**

The check is heavier than a dedicated health endpoint and can be affected by service-worker/site-root behavior. It is not a critical security issue, but it is unnecessary periodic traffic.

**Recommended change**

When a server runtime exists, add a lightweight health endpoint and use it. Until then, avoid adding more polling and retain the existing timeout/cleanup behavior.

#### F-11. Automated test coverage is missing

**Evidence**

- `package.json` has `dev`, `build`, `start` and `lint` scripts but no `test` script.
- There is no test directory or test runner in the supplied repository tree.

**Impact**

Critical database behavior is difficult to change safely. Manual testing alone will not reliably catch race conditions, tenant leaks, idempotency regressions or billing edge cases.

**Recommended change**

Add tests in layers:

1. Pure unit tests for `lib/voice/parse.ts`, `sound.ts`, `rank.ts`, `best.ts`, learned phrase promotion and money calculations.
2. Database integration tests for RLS, membership, shift lifecycle, order idempotency, concurrent order/close, expenses and billing functions.
3. End-to-end tests for signup, invitation, shift opening, order payment, receipt, shift close, report and subscription screens.

Keep test data isolated from the real kitchen business.

#### F-12. Documentation has drifted from the codebase

**Evidence**

- The previous README instructed applying migrations only through `0010`.
- The previous database guide documented only migrations through `0010`.
- The previous architecture/voice/handover text described some now-mounted voice features as unfinished and retained old next steps.
- The repository contains migrations through `0020` and current UI integrations for voice stock counts and billing.

**Impact**

A future developer or AI agent could follow obsolete rollout steps, repeat completed work or make unsafe database changes.

**Recommended change**

Keep README, handover, architecture, database, voice and deployment docs synchronized with code. Every schema change should update the migration index. Every completed feature should be reflected in the handover only after verifying the code and deployment state.

#### F-13. Static export limits future security and product capabilities

**Evidence**

- `next.config.ts` uses `output: 'export'`.
- Authentication state is browser-managed and cached in localStorage.
- The accepted but unimplemented decision record is `docs/decisions/0001-move-to-server-rendering.md`.

**Impact**

The current model cannot use Next.js server route handlers, server actions, cookie-based Supabase sessions or middleware/proxy gating. The current Edge Functions handle payment server work, but future password recovery, email workflows and platform administration need a trusted server-side design.

**Recommended change**

Treat the accepted server-rendering decision as a separate project. Before starting, create a safe staging database, tag the current static release, build a preview deployment and plan the auth/PWA cutover. Do not combine this large migration with the urgent database integrity fixes.

#### F-14. Commercial and operational readiness is incomplete

**Evidence**

- The repository has no visible terms or privacy routes.
- Voice recognition may use the browser vendor's speech service.
- Deployment notes describe the same Supabase project as holding live kitchen data and being named `chopdesk-dev`.
- No monitoring, restore test or support/incident runbook is present in the repository.

**Impact**

Wider customer onboarding increases legal, privacy, support and data-loss exposure.

**Recommended change**

Before wider rollout, separate staging and production, verify backups/restores, configure production email, add terms/privacy disclosures, add error monitoring and document support and incident procedures.

## 5. Existing design choices worth preserving

1. **Database-first operations.** Keep prices, stock deduction, shift closing and billing state authoritative in PostgreSQL.
2. **RLS tenant isolation.** Do not move tenant authorization into frontend conditionals.
3. **Atomic order creation.** The order and stock deduction should always commit together or not at all.
4. **Atomic shift opening and closing.** Keep opening stock and close counts in database transactions.
5. **Payment webhook as the source of truth.** A return URL or client-side success screen must never activate a subscription.
6. **Unique Paystack reference.** Preserve duplicate-event protection.
7. **Modular voice engine.** Keep parsing/ranking logic independent from UI and database concerns.
8. **Central brand tokens.** Continue using `lib/brand.ts` and `app/globals.css` as the visual source of truth.
9. **Incremental migrations.** Do not edit already-applied migrations or replace the database architecture wholesale.

## 6. Recommended implementation roadmap

### Phase 0: Establish a safe baseline

- Create a backup and verify restore steps for the database containing real kitchen data.
- Create an isolated staging Supabase project.
- Confirm which frontend and Edge Function versions are deployed.
- Establish a Git branch and baseline commit/tag before database changes.
- Run and record `npm run lint`, `npx tsc --noEmit` and `npm run build` in a correctly configured environment.

### Phase 1: Transaction integrity

1. Fix shift/order lock ordering (F-01).
2. Fix complete checkout idempotency (F-02).
3. Revoke direct shift inserts after verifying deployed app compatibility (F-05).
4. Add concurrency and retry tests.

### Phase 2: Authorization and billing integrity

1. Enforce suspended organization status in database helpers (F-04).
2. Serialize last-owner protection (F-06).
3. Add Paystack transaction verification and exact subscription checks (F-03).
4. Add tests for RLS and every billing event.
5. Review the member limit and business creation policy.

### Phase 3: Product correctness

1. Fix stock health denominator and share the calculation (F-08).
2. Standardize money arithmetic (F-09).
3. Design the multi-business switcher (F-07).
4. Add lightweight health checks when the hosting architecture supports them (F-10).

### Phase 4: Quality and operations

1. Add unit, database integration and end-to-end tests (F-11).
2. Remove current lint/type issues and add CI checks.
3. Add error monitoring and structured operational logs.
4. Complete privacy, terms, email and backup/restore readiness (F-14).
5. Update docs as part of every feature and migration (F-12).

### Phase 5: Server-rendering migration

Only after the earlier phases and staging environment are stable, implement `docs/decisions/0001-move-to-server-rendering.md` as its own project. It will affect sessions, auth, PWA caching, deployment and server-only features (F-13).

## 7. Suggested first engineering task

Start with **F-01: shift/order lock ordering**, because it protects the core sale and stock ledger. Before editing:

1. Confirm the exact deployed migration state in the intended Supabase project.
2. Create and verify a backup.
3. Reproduce the race in an isolated database or write a concurrency test.
4. Draft a forward-only migration replacing `place_order()` with a shift-row lock before stock locks.
5. Run the test suite and inspect the SQL diff.
6. Apply to staging and verify order/close behavior.
7. Only then plan production rollout.

Do not paste experimental SQL into the database that contains real kitchen data.

## 8. Definition of done for future changes

A change is not complete until:

- The code and migration agree.
- Tenant authorization is checked in the database.
- Failure/retry/concurrency behavior is considered.
- TypeScript and lint checks pass, or remaining failures are explicitly recorded.
- Relevant automated tests pass.
- UI changes are manually checked in a test business.
- No real customer data or secrets are included in commits/logs.
- README/docs/handover are updated where behavior, schema or rollout changes.
- Deployment order and rollback/forward-recovery plan are clear.
