# Database

Postgres on Supabase. Every change lives in `supabase/migrations`, applied in order. Never edit the database by hand without also adding a migration file.

## Migrations

| File | What it adds |
|---|---|
| 0001_tenancy_core | organizations, locations, profiles, memberships, access helper functions, profile-on-signup trigger |
| 0002_operations | menu_items, shifts, shift_assignments, shift_stock, shift_close, orders, expenses, settings, increment/decrement_stock, Realtime on shift_stock |
| 0003_onboarding | invites, create_organization, create_invite, accept_invite, get_invite_info, last-owner protection |
| 0004_atomic_checkout | place_order (price, stock and order in one transaction) |
| 0005_lock_direct_order_inserts | orders can only be created through place_order |
| 0006_owner_reset_password | owner_reset_staff_password |
| 0007_close_shift | close_shift (count required for every involved item) |
| 0008_lock_direct_close | shifts can only be closed through close_shift |
| 0009_voice_phrases | voice_phrases, teach_voice_phrase |
| 0010_voice_learning | voice_utterances, voice_learning, log/finish/record functions |

Confirm 0009 and 0010 are applied to each Supabase project before relying on voice.

## Tables

### Tenancy
- `organizations`: name, unique slug, status (active or suspended), plan, brand_color, logo_url.
- `locations`: belongs to an organization. One default location per business (unique index).
- `profiles`: one per auth user (first_name, surname, phone). Created automatically on signup.
- `memberships`: user in organization, role (owner or staff), status (active or removed). Unique per user and business.
- `invites`: single-use token, expires after 7 days, records who used it.

### Operations
- `menu_items`: name, category, price, unit, available.
- `shifts`: opened_by, closed_by, opened_at, closed_at. Only one open shift per location (partial unique index). Closed shifts are frozen.
- `shift_assignments`: who joined which shift.
- `shift_stock`: per shift and item. `opening_qty`, `added_qty`, `quantity` (the expected remaining). Sold = opening + added - quantity. `item_id` has no foreign key, so a deleted menu item still keeps its stock history.
- `shift_close`: counted result per item with variance (counted minus expected). Written only by close_shift.
- `orders`: `items_json` holds lines as item_id, name, qty, unit_price, subtotal (the price actually charged). Also payment_method, cash_amount, transfer_amount, change_given.
- `expenses`: description, amount, payment_method (cash or transfer), tied to a shift.
- `settings`: key and value per business. Currently stock_threshold_high (30) and stock_threshold_low (10). No screen edits them yet.

### Voice
- `voice_phrases`, `voice_learning`, `voice_utterances`. See `docs/voice.md`.

## Functions the app calls

| Function | Who can call | What it guarantees |
|---|---|---|
| create_organization(name) | signed in | Creates business, Main location, owner membership, default thresholds |
| create_invite(org) | owner | Returns a single-use token |
| get_invite_info(token) | anyone | Business name for a valid unused invite, else nothing |
| accept_invite(token) | signed in | Joins as staff, marks invite used |
| place_order(...) | member | Prices from the menu, locks and checks stock, deducts, saves order. Same order id returns the saved order. Refuses if the total changed |
| close_shift(shift, counts) | member | Needs a count for every item with opening or added above 0. Computes variance, freezes the shift |
| increment_stock / decrement_stock | member | Run with the caller's permissions |
| owner_reset_staff_password(...) | owner | Staff only, one-business users only, minimum 8 characters, ends their sessions |
| teach_voice_phrase, record_voice_feedback, log_voice_utterance, finish_voice_utterance | member | Business always taken from the login or the menu item |

Helper functions used by the security rules: is_org_member, is_org_owner, shares_org_with, shift_is_open, protect_last_owner, handle_new_user.

## Security model

- Row-level security is on for every table. Members read their business's rows. Owners change the menu, settings, invites and locations.
- Column-level grants stop owners editing `plan` or `status` on their own organization.
- Orders: insert only through place_order. Shifts: close only through close_shift.
- Functions that change data use `security definer` with an empty search_path and check the caller inside.
- A business always keeps at least one active owner.

## Known gaps (to fix with new migrations)

- Staff can still update `shift_stock.added_qty` and `quantity` directly and insert new stock rows while a shift is open. This weakens the blind count. Plan: add `open_shift` and `add_stock` functions and revoke the direct writes, as was done for orders and closing.
- Starting a shift is three separate writes from the browser, so a failure part way can leave an open shift with missing stock rows.
- Staff can delete any expense while the shift is open, not just their own.
- Any signed-in user can create unlimited businesses.
- Shift reports price items from the current menu, not from the order, so old reports change when prices change.

## Adding a migration

1. Create the next numbered file, for example `0011_open_shift.sql`.
2. Test it on the staging project first.
3. Run it in the Supabase SQL editor, then commit the file.
4. If a migration must run only after a new app version is live (like 0005 and 0008), say so in a comment at the top of the file.
