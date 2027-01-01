# Database

PostgreSQL on Supabase. The migration files are the schema source of truth. Apply them in numerical order to a verified project, and keep every database change in a new migration. Do not make undocumented manual changes in the SQL editor.

Last reviewed: 5 December 2026. This guide describes the repository migrations `0001` through `0023`.

## 1. Migration index

| Migration | Main changes | Rollout note |
|---|---|---|
| `0001_tenancy_core.sql` | Organizations, locations, profiles, memberships, RLS helpers, signup profile trigger and base policies/grants | Foundation |
| `0002_operations.sql` | Menu, shifts, assignments, shift stock, shift close, orders, expenses, settings, stock functions and initial policies/grants | Foundation; later migrations revoke selected direct writes |
| `0003_onboarding.sql` | Invites, create business, create/accept invite, invite lookup and last-owner trigger | Foundation |
| `0004_atomic_checkout.sql` | `place_order()` performs menu pricing, stock validation/deduction and order insert atomically | Deploy function before locking direct order inserts |
| `0005_lock_direct_order_inserts.sql` | Revokes direct authenticated order inserts | Apply only after the app version using `place_order()` is live |
| `0006_owner_reset_password.sql` | Owner-only staff password reset function | Requires server-side/admin implementation inside the function |
| `0007_close_shift.sql` | `close_shift()` validates blind counts, records variance and closes atomically | Deploy close screen before locking direct close |
| `0008_lock_direct_close.sql` | Revokes direct authenticated shift close writes | Apply only after the app version using `close_shift()` is live |
| `0009_voice_phrases.sql` | Business voice phrase table and teaching function | Required for taught voice phrases |
| `0010_voice_learning.sql` | Voice utterances, feedback evidence and learning functions | Required for voice learning |
| `0011_open_shift.sql` | Atomic `open_shift()` and hardened `increment_stock()` | Function can be added before app rollout; direct shift insert permissions remain a known gap |
| `0012_lock_direct_stock_writes.sql` | Revokes direct authenticated inserts/updates on `shift_stock`; removes direct-write policies and disables authenticated `decrement_stock()` | Apply only after app uses `open_shift()` and `increment_stock()` |
| `0013_expense_delete_own.sql` | Staff may delete only their own expenses; owners may delete any expense while shift is open | Apply only after matching UI behavior is live |
| `0014_billing_foundation.sql` | Trial/subscription columns, founding-customer flag, member limit and membership-limit trigger | Adds billing foundation; check intended customer limits before applying |
| `0015_billing_lock.sql` | `org_is_locked()` and triggers blocking new orders/shifts for locked businesses | Changes live business operations; verify billing data before applying |
| `0016_my_billing.sql` | `my_billing()` returns member-visible billing phase and lock status | Apply before the app version that calls it |
| `0017_paystack_billing.sql` | Paystack customer/subscription codes and `billing_payments` with unique transaction reference | Apply before deploying dependent Edge Functions |
| `0018_apply_payment.sql` | Service-role-only `apply_payment()` saves a payment and extends paid-through date atomically | Apply before webhook deployment |
| `0019_apply_billing_event.sql` | Service-role-only `apply_billing_event()` processes subscription lifecycle events | Apply before webhook deployment |
| `0020_my_subscription.sql` | Owner-only `my_subscription()` read function | Apply before Subscription screen version that calls it |
| `0021_trial_14_days.sql` | New businesses get a 14-day free trial (default changed from 7 days). Existing businesses keep their dates | Safe at any time |
| `0022_plan_amount.sql` | Adds `plan_amount_kobo` (expected monthly price, default NGN 10,000) and `paystack_plan_code` to organizations. Owners cannot edit them | Apply before 0023 and before deploying the updated Edge Functions |
| `0023_apply_payment_exact_amount.sql` | `apply_payment()` now requires NGN and the exact `plan_amount_kobo`, otherwise returns `amount_mismatch` or `currency_mismatch` | Apply after 0022. Deploy the updated paystack-webhook together with it |

Migration comments are authoritative for exact rollout sequencing. In particular, do not run migrations `0005`, `0008`, `0012` or `0013` against a live database until the corresponding deployed app version is confirmed.

## 2. Main tables

### Tenant and identity tables

- `organizations`: business identity, slug, active/suspended status, plan and branding. Billing migrations add `trial_ends_at`, `subscription_status`, `paid_until`, `is_founding`, `max_people`, Paystack customer/subscription codes.
- `locations`: belongs to an organization; one default location per organization is enforced by a partial unique index.
- `profiles`: one row per Supabase Auth user; first name, surname and phone.
- `memberships`: user-to-organization relationship, owner/staff role and active/removed status. One membership per user and organization.
- `invites`: single-use staff invitation token, creator, expiry and usage details.

### Operations tables

- `menu_items`: organization menu item, category, numeric price, unit and availability.
- `shifts`: organization/location, opener, closer, opened/closed timestamps. A partial unique index prevents more than one open shift per location.
- `shift_assignments`: staff members assigned to a shift.
- `shift_stock`: shift-specific stock snapshot and running quantity. `opening_qty` is the opening count, `added_qty` is stock added during the shift, and `quantity` is expected remaining stock. Sold quantity is `opening_qty + added_qty - quantity`.
- `shift_close`: blind count results and variance at shift close.
- `orders`: order/shift/staff, line snapshots in `items_json`, subtotal/total, payment method, cash, transfer and change.
- `expenses`: shift expense, amount, payment method and staff member who recorded it.
- `settings`: key/value settings scoped to an organization. Current defaults include `stock_threshold_high` and `stock_threshold_low`. The app no longer reads these two; stock status is set in `lib/stock.ts`.

`shift_stock.item_id` intentionally has no menu foreign key so historical stock rows can remain even if a menu item is deleted. `orders.items_json` stores the item name and charged unit price at sale time so historical receipts/reports can preserve the transaction snapshot.

### Voice tables

- `voice_phrases`: phrases explicitly taught by staff for a menu item.
- `voice_learning`: confirmed/corrected recognition evidence used to promote useful phrases.
- `voice_utterances`: text-only voice utterance records for future evaluation. Audio is not stored by this table.

### Billing table

- `billing_payments`: one record per Paystack payment reference, associated with an organization, amount in kobo, currency and paid timestamp. `reference` is unique to prevent a duplicate webhook from extending the subscription twice. Owners can read their own business payment records; service role writes them.

## 3. Important functions

| Function | Intended caller | Responsibility |
|---|---|---|
| `is_org_member(org)` | RLS and database functions | Checks the caller has an active membership in the organization |
| `is_org_owner(org)` | RLS and database functions | Checks the caller is an active owner |
| `shares_org_with(user)` | Profile RLS | Allows profile visibility for teammates in a shared organization |
| `create_organization(name, slug)` | Authenticated user | Creates organization, default location, owner membership and default settings |
| `create_invite(org)` | Owner | Creates a single-use invite token |
| `get_invite_info(token)` | Public/authenticated | Returns the name for a valid unused invite |
| `accept_invite(token)` | Authenticated user | Locks and consumes invite; joins as staff |
| `place_order(...)` | Authenticated member | Validates shift/menu/payment/stock; deducts stock and saves order atomically |
| `open_shift(location, stock)` | Authenticated member | Creates shift, opening stock rows and opener assignment atomically |
| `increment_stock(stock_row, quantity)` | Authenticated member | Adds stock to an open shift with server-side validation |
| `close_shift(shift, counts)` | Authenticated member | Locks shift/stock, validates blind counts, writes variances and closes |
| `owner_reset_staff_password(...)` | Owner | Resets a staff password subject to function-level checks |
| `teach_voice_phrase(...)` | Authenticated member | Saves a business-specific taught phrase |
| `record_voice_feedback(...)` | Authenticated member | Stores recognition confirmation/correction evidence |
| `log_voice_utterance(...)`, `finish_voice_utterance(...)` | Authenticated member | Records and completes text-only utterance logging |
| `enforce_member_limit()` | Membership trigger | Enforces the organization's active-person limit |
| `org_is_locked(org)` | Billing trigger/function | Determines whether the business may start new operations |
| `my_billing(org)` | Organization member | Returns billing phase, lock state and relevant date fields |
| `apply_payment(...)` | Service role only | Records unique successful payment and extends paid-through date atomically |
| `apply_billing_event(...)` | Service role only | Updates subscription codes/status from Paystack lifecycle events |
| `my_subscription(org)` | Organization owner | Returns owner-facing subscription data without exposing Paystack codes |

All security-definer functions should use a fixed/empty `search_path`, revoke execution from `public`/`anon` where appropriate, grant only intended roles and explicitly validate the caller. Preserve these practices in new functions.

## 4. Security model

- RLS is enabled on the application tables.
- The browser uses the anon key. It must not have service-role authority.
- Policies use membership/owner helper functions to scope rows to a business.
- Sensitive actions are moving behind database functions instead of allowing direct table writes.
- Billing columns are not intended to be writable by owners or staff. Billing updates happen through service-role-only functions invoked by trusted Edge Functions.
- The service role bypasses RLS. Keep it inside Supabase Edge Functions or other trusted server-only processes.

Important caveat: `is_org_member()` and `is_org_owner()` currently check membership status but do not also check whether the organization itself is suspended. The browser checks organization status during auth loading, but that is not enough to enforce suspension against direct API requests. See `docs/engineering-review.md`.

## 5. Migration and deployment procedure

1. Confirm the exact Supabase project and environment before opening SQL Editor.
2. Confirm a current backup exists and that the target is not the live kitchen database unless the change is approved for production.
3. Read the entire migration, including its rollout comments.
4. Apply it to an isolated staging project first.
5. Test the matching application version against that schema.
6. Apply to production only after the app/database ordering is confirmed.
7. Commit the migration file and update this document in the same change.

Never paste SQL into the PowerShell terminal. SQL belongs in the Supabase SQL Editor or a deliberately configured migration runner.

## 6. Known database integrity/security work

The authoritative prioritized list is in `docs/engineering-review.md`. The highest-priority items are:

1. Make `place_order()` and `close_shift()` lock the shift row first, in the same order, before checking or changing shift stock.
2. Bind order idempotency to the complete checkout identity and request, not just item IDs/quantities and staff ID.
3. Revoke direct shift inserts now that `open_shift()` is the intended path, after confirming no deployed client still needs the old path.
4. Include organization suspension in database authorization checks.
5. Make last-owner protection safe under concurrent membership changes.
6. Verify Paystack transactions and enforce exact expected amount, currency, plan and business/customer association before applying a payment.
7. Decide and enforce a per-user business-creation limit.
8. Review stock percentage calculations so top-ups are included in the comparison baseline.

## 7. Adding a new migration

Use the next four-digit number after `0023`. Do not edit a migration that has already been applied to any shared database. Add a header comment explaining whether it is safe before the new app deploy or must wait until after it. Include rollback/forward-recovery notes for destructive or permission-changing work, and update the migration index above.
