# Admin panel deployment notes

The admin panel requires `migrations/20261106115645_admin_panel.sql`. The migration in this repository is **not applied to the hosted project by adding the file**. Review the target project's current schema, grants, policies, storage configuration and migration history, then apply the migration through the project's normal deployment process after approval. Test it on an isolated Supabase instance first. Do not put service-role keys, database passwords or tokens in the repository or browser.

Existing rows in `admin_users` become administrators when the migration is applied. Each person must use their own confirmed Supabase Auth account. An administrator can grant or revoke panel access in the panel. To bootstrap the first administrator if the target database has no `admin_users` row, a trusted database operator can run the following in the SQL editor after the migration, substituting the confirmed account's actual address and checking that exactly one row was returned:

```sql
insert into public.admin_users (user_id, role)
select u.id, 'admin'
from auth.users u
join public.profiles p on p.id = u.id
where lower(u.email) = lower('confirmed-account@example.com')
  and u.email_confirmed_at is not null
  and not p.is_deleted
on conflict (user_id) do update set role = 'admin'
returning user_id, role;
```

The SQL editor uses privileged database access; do not expose it or a service-role key to panel users. Panel access is checked using the current membership and active session. Revoking access takes effect on subsequent database requests. A user cannot change or revoke their own role through the panel.

Run the repeatable isolated migration and permissions checks with:

```sh
npm ci
node supabase/tests/admin-panel.mjs
node supabase/tests/server-checkout.mjs
```

These checks use PGlite and simulated Auth and Storage tables. They test the migration and PostgreSQL permission rules without contacting hosted services; they are not an end-to-end test of Supabase Auth, PostgREST, Storage or the browser. Run the full application and authorization tests against an isolated Supabase stack before deployment.

## Operational limitations

- Existing product stock is unknown (`NULL`) until a staff member enters it; do not treat it as zero or assume an actual quantity. The storefront blocks purchase of a product while its stock is unknown, so populate stock before enabling the updated storefront. The low-stock threshold defaults to five and is editable by an administrator.
- After `migrations/20261201120000_server_checkout.sql`, orders can only be created through `public.create_order()`. It locks the product rows, rejects inactive products, unknown (`NULL`) stock and quantities above stock, and decrements stock in the same transaction, so concurrent checkouts cannot oversell. Every line must contain `product_id` and an integer `quantity` (1-99); an order may hold at most 99 units in total.
- Stock and a coupon use are taken when the (unpaid) `PENDING` order is created and are tracked by `orders.stock_reserved`. Changing a checkout order to `CANCELLED` restores its stock and coupon use (trigger `sync_order_reservation`); moving a cancelled checkout order back to another status takes them again and fails with `INSUFFICIENT_STOCK` if stock is short. Orders created before the migration are never restocked. An account can hold at most 5 open (`PENDING`, reserved) orders; further checkouts fail with `TOO_MANY_PENDING_ORDERS` until staff process or cancel one. This limits, but does not prevent, stock hoarding by many free accounts; only a verified payment step removes that risk.
- Order status changes follow a fixed state machine (`20261204120000_order_status_machine.sql`, table `private.order_status_transitions`, mirrored in `src/lib/orderTransitions.json`): `PENDING → PACKED → SHIPPED → COMPLETED`, `PACKED → PENDING` (undo), `PENDING | PACKED → CANCELLED → PENDING` (restore), legacy `PAID → PACKED | SHIPPED | CANCELLED`. Anything else fails with `INVALID_STATUS_TRANSITION` for every role, including SQL run by an operator. A shipped order can no longer be cancelled (that used to put shipped goods back on stock). Restoring a cancelled order also fails with `PRODUCT_UNAVAILABLE` for archived products and `COUPON_NOT_AVAILABLE` when its coupon is inactive, expired or used up. The admin panel offers only allowed statuses and saves a status change only if the order still has the status the staff member saw. Coupon usage is linked by code text, so deleting a code and creating one with the same name makes old orders count against the new code.
- `private.expire_unpaid_orders(interval)` cancels `PENDING` checkout orders older than the given interval (minimum 1 hour) and so releases their stock. It is callable only by the database owner/operator and is **not scheduled** by the migration. Because payments are not verified, it would also cancel legitimate pay-on-pickup orders that staff have not yet moved to `PACKED`; agree on a timeout with the shop before scheduling it (e.g. `select cron.schedule('expire-unpaid-orders', '0 * * * *', $select private.expire_unpaid_orders(interval '72 hours')$);` with `pg_cron`).
- `create_order` removes from the cart only the rows sent as `cart_item_id` (and only the ordered quantity of each); items added in another tab during checkout stay in the cart.
- Prices, delivery cost and coupon discounts are computed in the database from `public."Product"` and `public.discount_coupons`; client-supplied totals are ignored and direct `INSERT` on `public.orders` is revoked from clients. Delivery prices and the free-shipping threshold are constants in `private.delivery_price()` / `private.free_shipping_threshold()` and must be kept in sync with `src/config/shipping.ts`, which is display-only. The migration also requires the storefront to call `create_order` (deploy them together); the old client insert path stops working.
- Coupons are stored in `public.discount_coupons` and managed by staff in the panel (*Kody rabatowe* tab: create with expiry, usage limit and minimum order value; enable/disable; delete; usage counts shown). Customers cannot list them and can only preview one code at a time via `public.validate_coupon()`. Usage limits are enforced and `usage_count` is incremented atomically at checkout and returned when the order is cancelled. Counts from the former browser-only coupons were not migrated; the four former fallback codes are seeded with zero usage. There is no per-customer coupon limit.
- Coupon guessing is throttled per account: after 10 unknown, inactive, expired or exhausted codes within 15 minutes (in `validate_coupon` or `create_order`, recorded in `private.coupon_attempts`), `validate_coupon` returns `TOO_MANY_ATTEMPTS` and `create_order` with a coupon fails with `TOO_MANY_COUPON_ATTEMPTS`. To keep that record, `create_order` returns `{"error": "COUPON_NOT_AVAILABLE", "detail": <code>}` instead of raising for an unavailable code (no order is created). The throttle is per account and signup is free, so use long random codes for promotions meant for a limited group; short seeded codes such as `TECHNI20` should be treated as public.
- Logged-out visitors cannot validate coupons, so the storefront shows a stored coupon as unverified and applies no discount until it has been confirmed by the server after login.
- Order confirmation e-mails can be sent once per order: the `send-order-email` Edge Function claims the send via `public.claim_order_confirmation_email()` before calling the mail provider. If the provider call fails, the function releases its own claim with the service role (`SUPABASE_SERVICE_ROLE_KEY`, available to Edge Functions by default) so the customer can retry; if that release fails, the order stays marked as sent and a trusted operator can reset `confirmation_email_sent_at` in the SQL editor. There is no client-callable release. Orders that existed before the migration are marked as already sent.
- The confirmation is sent only to the caller's verified Supabase Auth address (`email_confirmed_at` set), never to the e-mail typed into the order, and only for orders created within the last hour. Resend's response body is not returned to the browser.
- `send-order-email` reads the `ALLOWED_ORIGINS` secret: a comma-separated list of exact browser origins (scheme, host, optional port, no trailing slash), e.g. `supabase secrets set ALLOWED_ORIGINS=https://shop.example.com`. Requests from other origins are rejected with 403. If it is unset, only `http://localhost:5173` and `http://127.0.0.1:5173` are allowed, so set it before deploying the function to production.
- Checkout is still not a payment system. Orders are created as `PENDING` without verifying payment.
- The store does not verify payments. Staff cannot set an order to `PAID` via the panel/API; historical `PAID` records remain readable. A payment integration must verify provider events server-side before asserting payment.
- The audit log records supported product, category, order, membership and settings changes after this migration, not historical actions or every Storage operation. It does not store order contents or customer addresses.
