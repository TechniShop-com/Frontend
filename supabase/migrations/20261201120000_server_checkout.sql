-- Server-controlled checkout: prices, stock, delivery cost and coupons are
-- computed in the database. Clients can no longer insert orders directly.

-- ---------------------------------------------------------------------------
-- Orders: server-computed breakdown and confirmation e-mail claim.
-- ---------------------------------------------------------------------------
alter table public.orders
  add column phone text,
  add column delivery_method text check (delivery_method is null or delivery_method in ('paczkomat', 'kurier', 'szkola')),
  add column subtotal numeric(10, 2) check (subtotal is null or subtotal >= 0),
  add column discount_amount numeric(10, 2) check (discount_amount is null or discount_amount >= 0),
  add column delivery_cost numeric(10, 2) check (delivery_cost is null or delivery_cost >= 0),
  add column coupon_code text,
  add column confirmation_email_sent_at timestamptz,
  -- true while this order holds stock (and a coupon use) taken by create_order.
  add column stock_reserved boolean not null default false;
-- A checkout order always has a complete breakdown; legacy orders have none.
alter table public.orders add constraint orders_checkout_breakdown_check check (
  (subtotal is null and discount_amount is null and delivery_cost is null)
  or (subtotal is not null and discount_amount is not null and delivery_cost is not null));

-- Historical orders were confirmed (or not) by the previous flow. Mark them as
-- claimed so the new claim RPC cannot be used to resend mail for old orders.
update public.orders set confirmation_email_sent_at = now() where confirmation_email_sent_at is null;

-- create_order() is the only insert path. Table and column privileges are
-- additive, so remove table-level and any column-level INSERT grants, and
-- drop every client INSERT policy (the legacy policy name may differ).
revoke insert on public.orders from public, anon, authenticated;
do $$
declare
  cols text;
  pol record;
begin
  select string_agg(format('%I', attname), ', ' order by attnum) into cols
  from pg_attribute
  where attrelid = 'public.orders'::regclass and attnum > 0 and not attisdropped;
  execute format('revoke insert (%s) on public.orders from public, anon, authenticated', cols);
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'orders' and cmd in ('INSERT', 'ALL')
      and policyname <> 'Active account session required'
  loop
    execute format('drop policy %I on public.orders', pol.policyname);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Discount coupons (previously only in browser localStorage).
-- ---------------------------------------------------------------------------
create table public.discount_coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code = upper(btrim(code)) and length(code) between 1 and 40),
  type text not null check (type in ('PERCENTAGE', 'FIXED', 'FREE_SHIPPING')),
  value numeric(10, 2) not null default 0,
  description text not null default '' check (length(description) <= 500),
  min_order_value numeric(10, 2) check (min_order_value is null or min_order_value >= 0),
  active boolean not null default true,
  expires_at timestamptz,
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  usage_count integer not null default 0 check (usage_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (type = 'PERCENTAGE' and value > 0 and value <= 100)
    or (type = 'FIXED' and value > 0)
    or (type = 'FREE_SHIPPING' and value = 0)
  )
);
-- Codes are stored upper-case, so this is a case-insensitive unique key.
create unique index discount_coupons_code_key on public.discount_coupons (upper(code));
alter table public.discount_coupons enable row level security;
revoke all on public.discount_coupons from public, anon, authenticated;
grant select, insert, update, delete on public.discount_coupons to authenticated;

create policy "Staff read coupons" on public.discount_coupons
  for select to authenticated using ((select private.has_store_role()));
create policy "Staff insert coupons" on public.discount_coupons
  for insert to authenticated with check ((select private.has_store_role()));
create policy "Staff update coupons" on public.discount_coupons
  for update to authenticated using ((select private.has_store_role()))
  with check ((select private.has_store_role()));
create policy "Staff delete coupons" on public.discount_coupons
  for delete to authenticated using ((select private.has_store_role()));

create function private.touch_coupon_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.touch_coupon_updated_at() from public, anon, authenticated;
create trigger discount_coupons_updated_at before update on public.discount_coupons
  for each row execute function private.touch_coupon_updated_at();
create trigger audit_discount_coupons after insert or update or delete on public.discount_coupons
  for each row execute function private.audit_store_change();

-- Seed the codes that previously shipped as browser fallbacks; counters start
-- at zero because the old localStorage counts were per-browser only.
insert into public.discount_coupons (code, type, value, description, min_order_value) values
  ('TECHNI20', 'PERCENTAGE', 20, '20% zniżki dla społeczności Techni Schools & Zdalni', null),
  ('START30', 'FIXED', 30, '30 zł rabatu na zakupy od 120 zł', 120),
  ('ZDALNI15', 'PERCENTAGE', 15, '15% rabatu na cały asortyment', null),
  ('FREESHIP', 'FREE_SHIPPING', 0, 'Darmowa dostawa do Paczkomatu i Kuriera', null);

-- ---------------------------------------------------------------------------
-- Pricing helpers.
-- ---------------------------------------------------------------------------
-- KEEP IN SYNC with src/config/shipping.ts (DELIVERY_PRICES and
-- FREE_SHIPPING_THRESHOLD). The browser only displays these values; the
-- amounts charged are the ones computed here.
create function private.delivery_price(p_method text)
returns numeric language sql immutable set search_path = '' as $$
  select case p_method
    when 'paczkomat' then 14.99
    when 'kurier' then 16.99
    when 'szkola' then 0.00
  end::numeric(10, 2);
$$;
create function private.free_shipping_threshold()
returns numeric language sql immutable set search_path = '' as $$
  select 200.00::numeric(10, 2);
$$;

-- Mirrors src/utils/toStringArray.ts: accepts a JSON array or a JSON-encoded
-- string holding an array, and keeps only string elements.
create function private.json_string_array(p_value jsonb)
returns text[] language plpgsql immutable set search_path = '' as $$
declare parsed jsonb := p_value;
begin
  if parsed is null then return '{}'; end if;
  if jsonb_typeof(parsed) = 'string' then
    begin
      parsed := (parsed #>> '{}')::jsonb;
    exception when others then
      return '{}';
    end;
  end if;
  if jsonb_typeof(parsed) <> 'array' then return '{}'; end if;
  return coalesce(
    (select array_agg(e #>> '{}') from jsonb_array_elements(parsed) e where jsonb_typeof(e) = 'string'),
    '{}');
end;
$$;

-- Mirrors computeCouponDiscount in src/services/api.ts. Returns 0 when the
-- minimum order value is not met.
create function private.coupon_discount(p_type text, p_value numeric, p_min_order numeric, p_subtotal numeric)
returns numeric language sql immutable set search_path = '' as $$
  select case
    when p_min_order is not null and p_min_order > 0 and p_subtotal < p_min_order then 0
    when p_type = 'PERCENTAGE' then round(p_subtotal * p_value / 100, 2)
    when p_type = 'FIXED' then least(p_value, p_subtotal)
    else 0
  end::numeric(10, 2);
$$;
revoke all on function private.delivery_price(text), private.free_shipping_threshold(),
  private.json_string_array(jsonb), private.coupon_discount(text, numeric, numeric, numeric)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Coupon guessing throttle: failed lookups per account in a sliding window.
-- ---------------------------------------------------------------------------
create table private.coupon_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  attempted_at timestamptz not null default now()
);
create index coupon_attempts_user_time_idx on private.coupon_attempts (user_id, attempted_at);
revoke all on private.coupon_attempts from public, anon, authenticated;

-- At most 10 unknown/unavailable codes per account per 15 minutes.
create function private.coupon_attempts_exceeded(p_uid uuid)
returns boolean language sql stable set search_path = '' as $$
  select count(*) >= 10 from private.coupon_attempts a
  where a.user_id = p_uid and a.attempted_at > now() - interval '15 minutes';
$$;
create function private.record_coupon_failure(p_uid uuid)
returns void language sql volatile set search_path = '' as $$
  delete from private.coupon_attempts a where a.user_id = p_uid and a.attempted_at <= now() - interval '1 day';
  insert into private.coupon_attempts (user_id) values (p_uid);
$$;
revoke all on function private.coupon_attempts_exceeded(uuid), private.record_coupon_failure(uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- validate_coupon: preview only, never increments usage.
-- ---------------------------------------------------------------------------
create function private.validate_coupon(p_code text, p_subtotal numeric)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  c public.discount_coupons%rowtype;
  normalized text := upper(btrim(coalesce(p_code, '')));
  subtotal numeric := round(greatest(coalesce(p_subtotal, 0), 0), 2);
  discount numeric;
begin
  if (select auth.uid()) is null or not (select private.is_active_account_session()) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if normalized = '' then
    return jsonb_build_object('valid', false, 'reason', 'EMPTY_CODE', 'code', normalized);
  end if;
  if private.coupon_attempts_exceeded((select auth.uid())) then
    return jsonb_build_object('valid', false, 'reason', 'TOO_MANY_ATTEMPTS', 'code', normalized);
  end if;
  select * into c from public.discount_coupons d where d.code = normalized;
  if not found or not c.active or (c.expires_at is not null and c.expires_at <= now())
     or (c.usage_limit is not null and c.usage_count >= c.usage_limit) then
    perform private.record_coupon_failure((select auth.uid()));
    return jsonb_build_object('valid', false, 'reason', 'COUPON_NOT_AVAILABLE', 'code', normalized);
  end if;
  if c.min_order_value is not null and c.min_order_value > 0 and subtotal < c.min_order_value then
    return jsonb_build_object('valid', false, 'reason', 'COUPON_MIN_ORDER_NOT_MET', 'code', c.code,
      'min_order_value', c.min_order_value, 'missing_amount', c.min_order_value - subtotal);
  end if;
  discount := private.coupon_discount(c.type, c.value, c.min_order_value, subtotal);
  return jsonb_build_object(
    'valid', true, 'reason', null, 'code', c.code, 'type', c.type, 'value', c.value,
    'description', c.description, 'min_order_value', c.min_order_value,
    'discount_amount', discount, 'subtotal_after_discount', greatest(subtotal - discount, 0),
    'free_shipping', c.type = 'FREE_SHIPPING');
end;
$$;

-- ---------------------------------------------------------------------------
-- create_order: the only way for a client to create an order.
-- ---------------------------------------------------------------------------
create function private.create_order(
  p_items jsonb,
  p_customer_name text,
  p_email text,
  p_address text,
  p_phone text,
  p_payment_method text,
  p_delivery_method text,
  p_coupon_code text default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  line jsonb;
  v_line_count integer;
  v_product_id text;
  v_color text;
  v_size text;
  v_qty integer;
  v_prod jsonb;
  v_colors text[];
  v_sizes text[];
  v_unit_price numeric;
  v_stock integer;
  v_subtotal numeric := 0;
  v_discount numeric := 0;
  v_delivery numeric;
  v_free_shipping boolean := false;
  v_total numeric;
  v_snapshot jsonb := '[]'::jsonb;
  c public.discount_coupons%rowtype;
  v_coupon text := nullif(upper(btrim(coalesce(p_coupon_code, ''))), '');
  v_new_id bigint;
  r record;
begin
  if v_uid is null or not (select private.is_active_account_session()) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  -- Customer and checkout options.
  if length(btrim(coalesce(p_customer_name, ''))) not between 1 and 200 then
    raise exception 'INVALID_CUSTOMER_NAME' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_email, ''))) > 320 or btrim(coalesce(p_email, '')) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'INVALID_EMAIL' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_address, ''))) not between 1 and 500 then
    raise exception 'INVALID_ADDRESS' using errcode = '22023';
  end if;
  if p_phone is not null and length(btrim(p_phone)) > 40 then
    raise exception 'INVALID_PHONE' using errcode = '22023';
  end if;
  if p_payment_method is null or p_payment_method not in ('blik', 'karta', 'paypo', 'odbior') then
    raise exception 'INVALID_PAYMENT_METHOD' using errcode = '22023';
  end if;
  v_delivery := private.delivery_price(p_delivery_method);
  if v_delivery is null then
    raise exception 'INVALID_DELIVERY_METHOD' using errcode = '22023';
  end if;

  -- Item shape: [{ "product_id": text, "color": text, "size": text, "quantity": int,
  --               "cart_item_id": int (optional, the cart row being ordered) }]
  -- Every check is wrapped in coalesce(..., true): a missing key yields NULL,
  -- which must reject the line instead of silently passing.
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'INVALID_ITEMS' using errcode = '22023';
  end if;
  v_line_count := jsonb_array_length(p_items);
  if v_line_count not between 1 and 50 then
    raise exception 'INVALID_ITEMS' using errcode = '22023';
  end if;
  for line in select value from jsonb_array_elements(p_items) loop
    if coalesce(
         jsonb_typeof(line) is distinct from 'object'
         or jsonb_typeof(line -> 'product_id') is distinct from 'string'
         or length(line ->> 'product_id') not between 1 and 200
         or coalesce(jsonb_typeof(line -> 'color'), 'null') not in ('string', 'null')
         or coalesce(jsonb_typeof(line -> 'size'), 'null') not in ('string', 'null')
         or jsonb_typeof(line -> 'quantity') is distinct from 'number'
         or coalesce(jsonb_typeof(line -> 'cart_item_id'), 'null') not in ('number', 'null')
         or length(coalesce(line ->> 'color', '')) > 100 or length(coalesce(line ->> 'size', '')) > 100,
         true) then
      raise exception 'INVALID_ITEMS' using errcode = '22023';
    end if;
    if coalesce(
         (line ->> 'quantity')::numeric <> trunc((line ->> 'quantity')::numeric)
         or (line ->> 'quantity')::numeric not between 1 and 99,
         true) then
      raise exception 'INVALID_QUANTITY' using errcode = '22023', detail = line ->> 'product_id';
    end if;
    if jsonb_typeof(line -> 'cart_item_id') = 'number' and coalesce(
         (line ->> 'cart_item_id')::numeric <> trunc((line ->> 'cart_item_id')::numeric)
         or (line ->> 'cart_item_id')::numeric not between 1 and 9223372036854775807,
         true) then
      raise exception 'INVALID_ITEMS' using errcode = '22023';
    end if;
  end loop;
  if (select count(e -> 'cart_item_id') <> count(distinct e -> 'cart_item_id')
      from jsonb_array_elements(p_items) e where jsonb_typeof(e -> 'cart_item_id') = 'number') then
    raise exception 'INVALID_ITEMS' using errcode = '22023';
  end if;
  if (select sum((e ->> 'quantity')::integer) from jsonb_array_elements(p_items) e) > 99 then
    raise exception 'ORDER_TOO_LARGE' using errcode = '22023';
  end if;

  -- Unpaid orders reserve stock immediately, so cap open reservations per
  -- account. The advisory lock serialises concurrent checkouts of one account.
  perform pg_advisory_xact_lock(hashtextextended('private.create_order:' || v_uid::text, 0));
  if (select count(*) from public.orders o
      where o.user_id = v_uid and o.status = 'PENDING' and o.stock_reserved) >= 5 then
    raise exception 'TOO_MANY_PENDING_ORDERS' using errcode = 'P0001';
  end if;

  -- Lock every referenced product in a stable order to avoid deadlocks, then
  -- validate availability against the aggregated quantity per product.
  for r in
    select p.id::text as id, to_jsonb(p) as data
    from public."Product" p
    where p.id::text in (select e ->> 'product_id' from jsonb_array_elements(p_items) e)
    order by p.id
    for update
  loop
    null;
  end loop;

  for r in
    select e ->> 'product_id' as id, sum((e ->> 'quantity')::integer) as qty
    from jsonb_array_elements(p_items) e group by 1 order by 1
  loop
    select to_jsonb(p) into v_prod from public."Product" p where p.id::text = r.id;
    if v_prod is null or not coalesce((v_prod ->> 'is_active')::boolean, false) then
      raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001', detail = r.id;
    end if;
    v_stock := (v_prod ->> 'stock')::integer;
    if v_stock is null then
      raise exception 'STOCK_UNKNOWN' using errcode = 'P0001', detail = r.id;
    end if;
    if r.qty > v_stock then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001', detail = r.id;
    end if;
    v_unit_price := (v_prod ->> 'price')::numeric;
    if v_unit_price is null or v_unit_price < 0 then
      raise exception 'PRODUCT_UNAVAILABLE' using errcode = 'P0001', detail = r.id;
    end if;
  end loop;

  -- Build the snapshot from server data only.
  for line in select value from jsonb_array_elements(p_items) loop
    v_product_id := line ->> 'product_id';
    v_color := coalesce(line ->> 'color', '');
    v_size := coalesce(line ->> 'size', '');
    v_qty := (line ->> 'quantity')::integer;
    select to_jsonb(p) into v_prod from public."Product" p where p.id::text = v_product_id;
    v_colors := private.json_string_array(v_prod -> 'colors');
    v_sizes := private.json_string_array(v_prod -> 'sizes');
    if (cardinality(v_colors) > 0 and not v_color = any(v_colors))
       or (cardinality(v_sizes) > 0 and not v_size = any(v_sizes)) then
      raise exception 'INVALID_VARIANT' using errcode = 'P0001', detail = v_product_id;
    end if;
    v_unit_price := round((v_prod ->> 'price')::numeric, 2);
    v_subtotal := v_subtotal + v_unit_price * v_qty;
    v_snapshot := v_snapshot || jsonb_build_array(jsonb_build_object(
      'product', jsonb_build_object(
        'id', v_prod ->> 'id', 'title', v_prod ->> 'title', 'price', v_unit_price,
        'imageUrl', v_prod ->> 'imageUrl', 'brand', v_prod ->> 'brand', 'gender', v_prod ->> 'gender',
        'colors', to_jsonb(v_colors), 'sizes', to_jsonb(v_sizes)),
      'selectedColor', v_color, 'selectedSize', v_size, 'quantity', v_qty,
      'unitPrice', v_unit_price, 'lineTotal', v_unit_price * v_qty));
  end loop;
  v_subtotal := round(v_subtotal, 2);

  -- Coupon: lock, enforce limits, and count the use atomically. An unknown
  -- code counts towards the guessing throttle; to keep that record the
  -- function returns an error object instead of raising (nothing has been
  -- written yet at this point, so no order, stock or usage change persists).
  if v_coupon is not null then
    if private.coupon_attempts_exceeded(v_uid) then
      raise exception 'TOO_MANY_COUPON_ATTEMPTS' using errcode = 'P0001';
    end if;
    select * into c from public.discount_coupons d where d.code = v_coupon for update;
    if not found or not c.active or (c.expires_at is not null and c.expires_at <= now())
       or (c.usage_limit is not null and c.usage_count >= c.usage_limit) then
      perform private.record_coupon_failure(v_uid);
      return jsonb_build_object('error', 'COUPON_NOT_AVAILABLE', 'detail', v_coupon);
    end if;
    if c.min_order_value is not null and c.min_order_value > 0 and v_subtotal < c.min_order_value then
      raise exception 'COUPON_MIN_ORDER_NOT_MET' using errcode = 'P0001', detail = c.min_order_value::text;
    end if;
    v_discount := private.coupon_discount(c.type, c.value, c.min_order_value, v_subtotal);
    v_free_shipping := c.type = 'FREE_SHIPPING';
    update public.discount_coupons set usage_count = usage_count + 1 where id = c.id;
  end if;

  -- Free-shipping threshold uses the pre-discount subtotal (as in checkout UI).
  if v_free_shipping or v_subtotal >= private.free_shipping_threshold() then
    v_delivery := 0;
  end if;
  v_total := greatest(v_subtotal - v_discount, 0) + v_delivery;
  if v_subtotal is null or v_discount is null or v_delivery is null or v_total is null then
    raise exception 'ORDER_TOTAL_UNAVAILABLE' using errcode = 'P0001';
  end if;

  for r in
    select e ->> 'product_id' as id, sum((e ->> 'quantity')::integer) as qty
    from jsonb_array_elements(p_items) e group by 1 order by 1
  loop
    update public."Product" p set stock = p.stock - r.qty where p.id::text = r.id;
  end loop;

  insert into public.orders (
    user_id, "customerName", email, address, phone, "paymentMethod", "totalPrice", items, status,
    delivery_method, subtotal, discount_amount, delivery_cost, coupon_code, stock_reserved)
  values (
    v_uid, btrim(p_customer_name), btrim(p_email), btrim(p_address), nullif(btrim(coalesce(p_phone, '')), ''),
    upper(p_payment_method), v_total, v_snapshot, 'PENDING',
    p_delivery_method, v_subtotal, v_discount, v_delivery, case when v_coupon is not null then c.code end, true)
  returning id into v_new_id;

  -- Remove only the cart rows that were ordered. A row whose quantity grew
  -- after the client's snapshot keeps the difference; rows added elsewhere
  -- (or lines sent without cart_item_id) stay in the cart.
  for line in
    select value from jsonb_array_elements(p_items) where jsonb_typeof(value -> 'cart_item_id') = 'number'
  loop
    delete from public.cart_items ci
      where ci.id = (line ->> 'cart_item_id')::bigint and ci.user_id = v_uid
        and ci."productId"::text = line ->> 'product_id' and ci.quantity <= (line ->> 'quantity')::integer;
    update public.cart_items ci set quantity = ci.quantity - (line ->> 'quantity')::integer
      where ci.id = (line ->> 'cart_item_id')::bigint and ci.user_id = v_uid
        and ci."productId"::text = line ->> 'product_id' and ci.quantity > (line ->> 'quantity')::integer;
  end loop;

  return jsonb_build_object(
    'order_id', v_new_id, 'status', 'PENDING', 'subtotal', v_subtotal, 'discount_amount', v_discount,
    'delivery_cost', v_delivery, 'total_price', v_total,
    'coupon_code', case when v_coupon is not null then c.code end, 'free_shipping', v_delivery = 0,
    'items', v_snapshot);
end;
$$;

-- ---------------------------------------------------------------------------
-- Cancelling a checkout order releases its stock and coupon use; reopening a
-- cancelled checkout order takes them again (or fails if stock is short).
-- Legacy orders (no breakdown) never reserved stock and are left alone.
-- ---------------------------------------------------------------------------
create function private.sync_order_reservation()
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
create trigger sync_order_reservation before update of status on public.orders
  for each row execute function private.sync_order_reservation();

-- Operator-only: cancel unpaid checkout orders older than p_older_than, which
-- releases their stock through the trigger above. Not scheduled by this
-- migration; see supabase/ADMIN_PANEL.md before scheduling it (e.g. pg_cron).
create function private.expire_unpaid_orders(p_older_than interval)
returns integer language plpgsql volatile set search_path = '' as $$
declare n integer;
begin
  if p_older_than is null or p_older_than < interval '1 hour' then
    raise exception 'p_older_than must be at least 1 hour' using errcode = '22023';
  end if;
  update public.orders o set status = 'CANCELLED'
    where o.status = 'PENDING' and o.stock_reserved and o."createdAt" < now() - p_older_than;
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke all on function private.expire_unpaid_orders(interval) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Order confirmation e-mail: one atomic claim per order, owner only.
-- ---------------------------------------------------------------------------
create function private.claim_order_confirmation_email(p_order_id bigint)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null or not (select private.is_active_account_session()) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  update public.orders set confirmation_email_sent_at = clock_timestamp()
    where id = p_order_id and user_id = uid and confirmation_email_sent_at is null;
  if found then return true; end if;
  if not exists (select 1 from public.orders where id = p_order_id and user_id = uid) then
    raise exception 'Order not available' using errcode = '42501';
  end if;
  return false;
end;
$$;

revoke all on function private.validate_coupon(text, numeric),
  private.create_order(jsonb, text, text, text, text, text, text, text),
  private.claim_order_confirmation_email(bigint)
  from public, anon, authenticated;
grant execute on function private.validate_coupon(text, numeric),
  private.create_order(jsonb, text, text, text, text, text, text, text),
  private.claim_order_confirmation_email(bigint)
  to authenticated;

create function public.validate_coupon(p_code text, p_subtotal numeric)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.validate_coupon(p_code, p_subtotal);
$$;
create function public.create_order(
  p_items jsonb,
  p_customer_name text,
  p_email text,
  p_address text,
  p_phone text,
  p_payment_method text,
  p_delivery_method text,
  p_coupon_code text default null
)
returns jsonb language sql volatile security invoker set search_path = '' as $$
  select private.create_order(p_items, p_customer_name, p_email, p_address, p_phone,
    p_payment_method, p_delivery_method, p_coupon_code);
$$;
create function public.claim_order_confirmation_email(p_order_id bigint)
returns boolean language sql volatile security invoker set search_path = '' as $$
  select private.claim_order_confirmation_email(p_order_id);
$$;
revoke all on function public.validate_coupon(text, numeric),
  public.create_order(jsonb, text, text, text, text, text, text, text),
  public.claim_order_confirmation_email(bigint)
  from public, anon, authenticated;
grant execute on function public.validate_coupon(text, numeric),
  public.create_order(jsonb, text, text, text, text, text, text, text),
  public.claim_order_confirmation_email(bigint)
  to authenticated;
