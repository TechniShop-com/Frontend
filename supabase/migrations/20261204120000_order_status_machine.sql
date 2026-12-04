-- Order status state machine.
--
-- Before: private.validate_store_order_status only checked that the *target* status was
-- one of five values, so any jump was possible (COMPLETED -> PENDING, CANCELLED -> SHIPPED,
-- SHIPPED -> CANCELLED which put already shipped goods back on stock). Reopening a
-- cancelled order re-took the coupon use without checking the coupon's limit, expiry or
-- whether it was still active, and re-took stock of products that were archived.
--
-- After: every status change (staff, service role and SQL alike) must be listed in
-- private.order_status_transitions. The same table lives in src/lib/orderTransitions.json
-- for the admin panel; supabase/tests/order-status.mjs checks both agree.
--
--   PENDING -> PACKED -> SHIPPED -> COMPLETED
--   PACKED  -> PENDING                       (undo a mistake)
--   PENDING | PACKED -> CANCELLED -> PENDING (restore: stock and coupon are reserved again)
--   PAID (legacy) -> PACKED | SHIPPED | CANCELLED
-- Keeping the same status is always allowed (e.g. only the tracking number changes).

create table private.order_status_transitions (
  from_status text not null,
  to_status text not null,
  primary key (from_status, to_status),
  check (from_status <> to_status)
);
revoke all on private.order_status_transitions from public, anon, authenticated;

insert into private.order_status_transitions (from_status, to_status) values
  ('PENDING', 'PACKED'),
  ('PENDING', 'CANCELLED'),
  ('PACKED', 'PENDING'),
  ('PACKED', 'SHIPPED'),
  ('PACKED', 'CANCELLED'),
  ('PAID', 'PACKED'),
  ('PAID', 'SHIPPED'),
  ('PAID', 'CANCELLED'),
  ('SHIPPED', 'COMPLETED'),
  ('CANCELLED', 'PENDING');

create or replace function private.validate_store_order_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  if not exists (
    select 1 from private.order_status_transitions t
    where t.from_status = old.status and t.to_status = new.status
  ) then
    raise exception 'INVALID_STATUS_TRANSITION'
      using errcode = 'P0001', detail = coalesce(old.status, 'NULL') || ' -> ' || coalesce(new.status, 'NULL');
  end if;
  return new;
end;
$$;
revoke all on function private.validate_store_order_status() from public, anon, authenticated;

-- BEFORE triggers fire in name order, so the transition check must run before the
-- stock/coupon reservation (sync_order_reservation). Recreate it under a name that sorts
-- first; an invalid change is then rejected before any stock is touched.
drop trigger validate_store_order_status on public.orders;
create trigger a_validate_store_order_status before update of status on public.orders
  for each row execute function private.validate_store_order_status();

-- Reopening a cancelled order re-checks what create_order checks for a new order:
-- products must still be on sale and in stock, and the coupon must still be usable.
create or replace function private.sync_order_reservation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_stock integer;
  v_active boolean;
begin
  if new.status is not distinct from old.status or old.subtotal is null then
    return new;
  end if;
  if new.status = 'CANCELLED' and old.stock_reserved then
    for r in
      select e -> 'product' ->> 'id' as id, sum((e ->> 'quantity')::integer) as qty
      from jsonb_array_elements(old.items) e group by 1 order by 1
    loop
      update public."Product" p set stock = p.stock + r.qty where p.id::text = r.id and p.stock is not null;
    end loop;
    if old.coupon_code is not null then
      update public.discount_coupons d set usage_count = greatest(d.usage_count - 1, 0)
        where d.code = old.coupon_code;
    end if;
    new.stock_reserved := false;
  elsif old.status = 'CANCELLED' and new.status <> 'CANCELLED' and not old.stock_reserved then
    for r in
      select e -> 'product' ->> 'id' as id, sum((e ->> 'quantity')::integer) as qty
      from jsonb_array_elements(old.items) e group by 1 order by 1
    loop
      select p.stock, p.is_active into v_stock, v_active from public."Product" p where p.id::text = r.id for update;
      if not found or v_active is not true then
        raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001', detail = r.id;
      end if;
      if v_stock is null or v_stock < r.qty then
        raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001', detail = r.id;
      end if;
      update public."Product" p set stock = p.stock - r.qty where p.id::text = r.id;
    end loop;
    if old.coupon_code is not null then
      update public.discount_coupons d set usage_count = d.usage_count + 1
        where d.code = old.coupon_code
          and d.active
          and (d.expires_at is null or d.expires_at > now())
          and (d.usage_limit is null or d.usage_count < d.usage_limit);
      if not found then
        raise exception 'COUPON_NOT_AVAILABLE' using errcode = 'P0001', detail = old.coupon_code;
      end if;
    end if;
    new.stock_reserved := true;
  end if;
  return new;
end;
$$;
revoke all on function private.sync_order_reservation() from public, anon, authenticated;
