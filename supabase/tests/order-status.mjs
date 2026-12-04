import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const db = new PGlite();
const load = p => readFileSync(p, 'utf8');
// This isolated PGlite fixture simulates Supabase auth and storage; it never connects to hosted data.
const base = fileURLToPath(new URL('../..', import.meta.url));
await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth; create schema storage;
create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz);
create table auth.sessions(id uuid primary key, user_id uuid, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.user', true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('session_id', current_setting('request.session',true)) $$;
grant usage on schema auth, storage to authenticated, anon; grant execute on function auth.uid(),auth.jwt() to authenticated, anon;
create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text); alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
`);
await db.exec(load(`${base}/supabase/tests/local_base_fixture.sql`));
// Columns the storefront uses but the minimal base fixture omits.
await db.exec(`alter table public.orders add column address text, add column "paymentMethod" text, add column "createdAt" timestamptz default now();
alter table public.admin_users add column created_at timestamptz default now();
alter table public."Product" add column price double precision, add column colors text, add column sizes text, add column "imageUrl" text;
alter policy "public products" on public."Product" rename to "Products are publicly readable";
alter table public.cart_items add column "productId" text, add column "selectedColor" text, add column "selectedSize" text, add column quantity integer not null default 1 check (quantity > 0);
create policy "Admins can read all orders" on public.orders for select to authenticated using(exists(select 1 from public.admin_users a where a.user_id = auth.uid()));
create policy "Admins can update order status" on public.orders for update to authenticated using(exists(select 1 from public.admin_users a where a.user_id = auth.uid())) with check(exists(select 1 from public.admin_users a where a.user_id = auth.uid()));
grant update(status) on public.orders to authenticated;`);
await db.exec(load(`${base}/supabase/migrations/20261104210428_account_deactivation.sql`));
await db.exec(load(`${base}/supabase/migrations/20261106115645_admin_panel.sql`));
await db.exec(`insert into auth.users values ('00000000-0000-0000-0000-0000000000aa','legacy@example.test',now());
insert into public.orders(user_id,"customerName",email,"totalPrice",items) values ('00000000-0000-0000-0000-0000000000aa','Legacy','legacy@example.test',5,'[]');`);
await db.exec(load(`${base}/supabase/migrations/20261201120000_server_checkout.sql`));

await db.exec(load(`${base}/supabase/migrations/20261204120000_order_status_machine.sql`));

// Order status state machine (20261204120000_order_status_machine.sql).
const transitions = JSON.parse(load(`${base}/src/lib/orderTransitions.json`));
const STATUSES = Object.keys(transitions);
const staff='00000000-0000-0000-0000-000000000002', session='10000000-0000-0000-0000-000000000002';
await db.exec(`insert into auth.users values ('${staff}','staff@example.test',now());
insert into auth.sessions(id,user_id) values ('${session}','${staff}');
insert into public.profiles(id,name,email) values ('${staff}','Staff','staff@example.test');
insert into public.admin_users(user_id,role) values ('${staff}','staff');
insert into public."Product"(id,title,price,colors,sizes,stock,is_active) values
  ('hoodie','Hoodie',100,'[]','[]',5,true), ('retired','Retired',50,'[]','[]',5,false);
insert into public.discount_coupons(code,type,value,usage_limit,usage_count) values ('ONCE','FIXED',10,1,1);`);

async function asStaff() { await db.exec(`reset role; set "request.user" = '${staff}'; set "request.session" = '${session}'; set role authenticated;`); }
async function superuser() { await db.exec('reset role;'); }
async function query(sql) { return (await db.query(sql)).rows; }
function check(v,msg) { if (!v) throw new Error(msg); console.log('PASS',msg); }
async function fails(sql,msg,expected){try{await db.exec(sql);throw new Error('unexpected success')}catch(e){if(e.message==='unexpected success')throw new Error(`${msg}: unexpected success`);if(expected&&!e.message.includes(expected))throw new Error(`${msg}: expected "${expected}", got "${e.message}"`);console.log('PASS',msg)}}

// Legacy-shaped order (no breakdown): only the transition rule applies, no reservation.
async function legacyOrder(status) {
  await superuser();
  return (await query(`insert into public.orders(user_id,"customerName",email,"totalPrice",items,status)
    values ('${staff}','X','x@example.test',1,'[]','${status}') returning id`))[0].id;
}
// Checkout-shaped order holding a reservation of 2 hoodies (+ optional coupon use).
async function checkoutOrder(status, { product = 'hoodie', coupon = null, reserved = true } = {}) {
  await superuser();
  const items = JSON.stringify([{ product: { id: product }, quantity: 2 }]);
  return (await query(`insert into public.orders(user_id,"customerName",email,"totalPrice",items,status,subtotal,discount_amount,delivery_cost,coupon_code,stock_reserved)
    values ('${staff}','X','x@example.test',200,'${items}','${status}',200,0,0,${coupon ? `'${coupon}'` : 'null'},${reserved}) returning id`))[0].id;
}
const stock = async id => { await superuser(); return (await query(`select stock from public."Product" where id='${id}'`))[0].stock; };

// 1. The database table and the admin panel's JSON are the same machine.
await superuser();
const dbPairs = (await query('select from_status, to_status from private.order_status_transitions order by 1,2'))
  .map(r => `${r.from_status}->${r.to_status}`);
const jsonPairs = Object.entries(transitions).flatMap(([from, tos]) => tos.map(to => `${from}->${to}`)).sort();
check(JSON.stringify(dbPairs) === JSON.stringify(jsonPairs), 'DB transitions match src/lib/orderTransitions.json');

// 2. Every (from, to) pair is accepted exactly when the table allows it.
for (const from of STATUSES) for (const to of STATUSES) {
  const id = await legacyOrder(from);
  await asStaff();
  const allowed = from === to || transitions[from].includes(to);
  const sql = `update public.orders set status='${to}' where id=${id}`;
  if (allowed) { await db.exec(sql); console.log('PASS', `${from} -> ${to} allowed`); }
  else await fails(sql, `${from} -> ${to} rejected`, 'INVALID_STATUS_TRANSITION');
}

// 3. Rules apply to the service role / SQL too (e.g. the expiry job), not only to staff.
{ const id = await legacyOrder('COMPLETED'); await superuser();
  await fails(`update public.orders set status='PENDING' where id=${id}`, 'superuser cannot reopen a completed order', 'INVALID_STATUS_TRANSITION'); }

// 4. A rejected transition does not touch stock (check runs before the reservation trigger).
{ const id = await checkoutOrder('SHIPPED'); const before = await stock('hoodie'); await asStaff();
  await fails(`update public.orders set status='CANCELLED' where id=${id}`, 'shipped order cannot be cancelled', 'INVALID_STATUS_TRANSITION');
  check(await stock('hoodie') === before, 'stock unchanged after a rejected cancellation'); }

// 5. Cancel + restore still moves stock both ways.
{ const id = await checkoutOrder('PENDING'); const before = await stock('hoodie'); await asStaff();
  await db.exec(`update public.orders set status='CANCELLED' where id=${id}`);
  check(await stock('hoodie') === before + 2, 'cancelling releases stock');
  await asStaff(); await db.exec(`update public.orders set status='PENDING' where id=${id}`);
  check(await stock('hoodie') === before, 'restoring reserves stock again'); }

// 6. Restoring re-checks the coupon like create_order does.
{ const id = await checkoutOrder('CANCELLED', { coupon: 'ONCE', reserved: false }); await asStaff();
  await fails(`update public.orders set status='PENDING' where id=${id}`, 'restore refused when the coupon limit is used up', 'COUPON_NOT_AVAILABLE');
  await superuser(); check((await query(`select usage_count from public.discount_coupons where code='ONCE'`))[0].usage_count === 1, 'coupon usage not pushed past its limit');
  check((await query(`select status from public.orders where id=${id}`))[0].status === 'CANCELLED', 'order stays cancelled'); }

// 7. ...and refuses products that were archived meanwhile.
{ const id = await checkoutOrder('CANCELLED', { product: 'retired', reserved: false }); await asStaff();
  await fails(`update public.orders set status='PENDING' where id=${id}`, 'restore refused for archived products', 'PRODUCT_UNAVAILABLE'); }

// 8. Rollback script restores the previous (permissive) behaviour cleanly.
await superuser();
await db.exec(load(`${base}/supabase/rollback/20261204120000_order_status_machine.sql`));
{ const id = await legacyOrder('COMPLETED'); await asStaff();
  await db.exec(`update public.orders set status='PENDING' where id=${id}`);
  console.log('PASS rollback restores the previous trigger'); }
console.log('Order status machine tests passed');
