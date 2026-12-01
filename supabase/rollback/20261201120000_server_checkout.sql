-- MANUAL COMPATIBILITY ROLLBACK, NOT A POINT-IN-TIME DATABASE RESTORE.
-- Review against a verified backup and the exact target schema before use.
-- Coupons and the new order columns are copied to a locked archive first.
-- Stock decrements and coupon usage counts made by create_order() are NOT
-- undone (open reservations stay taken; stock_reserved is archived). Restoring client INSERT on orders reintroduces client-controlled
-- prices: deploy the previous storefront only together with this rollback.
begin;
lock table public.orders, public.discount_coupons in access exclusive mode;
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'server_checkout_rollback_20261201120000') then
    raise exception 'Rollback archive already exists; inspect it before proceeding';
  end if;
end;
$$;

create schema server_checkout_rollback_20261201120000;
revoke all on schema server_checkout_rollback_20261201120000 from public, anon, authenticated;
create table server_checkout_rollback_20261201120000.coupons as
  select * from public.discount_coupons;
create table server_checkout_rollback_20261201120000.order_metadata as
  select id, phone, delivery_method, subtotal, discount_amount, delivery_cost, coupon_code,
         confirmation_email_sent_at, stock_reserved
  from public.orders;
revoke all on all tables in schema server_checkout_rollback_20261201120000 from public, anon, authenticated;

drop trigger sync_order_reservation on public.orders;
drop function private.sync_order_reservation();
drop function private.expire_unpaid_orders(interval);
drop function public.create_order(jsonb, text, text, text, text, text, text, text);
drop function public.validate_coupon(text, numeric);
drop function public.claim_order_confirmation_email(bigint);
drop function private.create_order(jsonb, text, text, text, text, text, text, text);
drop function private.validate_coupon(text, numeric);
drop function private.claim_order_confirmation_email(bigint);
drop function private.coupon_attempts_exceeded(uuid);
drop function private.record_coupon_failure(uuid);
drop table private.coupon_attempts;
drop function private.coupon_discount(text, numeric, numeric, numeric);
drop function private.json_string_array(jsonb);
drop function private.delivery_price(text);
drop function private.free_shipping_threshold();

drop table public.discount_coupons;
drop function private.touch_coupon_updated_at();

alter table public.orders drop constraint orders_checkout_breakdown_check;
alter table public.orders
  drop column phone, drop column delivery_method, drop column subtotal,
  drop column discount_amount, drop column delivery_cost, drop column coupon_code,
  drop column confirmation_email_sent_at, drop column stock_reserved;

-- Restore the inspected pre-migration client insert path. Adjust the policy
-- name/expression if the target project's original policy differed.
grant insert on public.orders to authenticated;
create policy "create own orders" on public.orders for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'PENDING');
commit;
