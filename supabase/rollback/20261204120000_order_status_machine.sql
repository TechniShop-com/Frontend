-- MANUAL ROLLBACK of 20261204120000_order_status_machine.sql.
-- Restores the previous behaviour: any status in the staff whitelist can be set from any
-- other status, and reopening a cancelled order does not re-check coupon or product
-- availability. Data is not changed.
begin;

drop trigger if exists a_validate_store_order_status on public.orders;

create or replace function private.validate_store_order_status()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null and new.status is distinct from old.status
     and new.status not in ('PENDING', 'PACKED', 'SHIPPED', 'COMPLETED', 'CANCELLED') then
    raise exception 'Invalid order status';
  end if;
  return new;
end;
$$;
revoke all on function private.validate_store_order_status() from public, anon, authenticated;
create trigger validate_store_order_status before update of status on public.orders
  for each row execute function private.validate_store_order_status();

create or replace function private.sync_order_reservation()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_stock integer;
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
      select p.stock into v_stock from public."Product" p where p.id::text = r.id for update;
      if v_stock is null or v_stock < r.qty then
        raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001', detail = r.id;
      end if;
      update public."Product" p set stock = p.stock - r.qty where p.id::text = r.id;
    end loop;
    if old.coupon_code is not null then
      update public.discount_coupons d set usage_count = d.usage_count + 1 where d.code = old.coupon_code;
    end if;
    new.stock_reserved := true;
  end if;
  return new;
end;
$$;
revoke all on function private.sync_order_reservation() from public, anon, authenticated;

drop table private.order_status_transitions;

commit;
