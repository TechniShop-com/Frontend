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

const a='00000000-0000-0000-0000-000000000001', b='00000000-0000-0000-0000-000000000002', c='00000000-0000-0000-0000-000000000003', d='00000000-0000-0000-0000-000000000004';
const sa='10000000-0000-0000-0000-000000000001', sb='10000000-0000-0000-0000-000000000002', sc='10000000-0000-0000-0000-000000000003', sd='10000000-0000-0000-0000-000000000004';
await db.exec(`insert into auth.users values ('${a}','admin@example.test', now()),('${b}','staff@example.test',now()),('${c}','client@example.test',now()),('${d}','other@example.test',now());
insert into auth.sessions(id,user_id) values ('${sa}','${a}'),('${sb}','${b}'),('${sc}','${c}'),('${sd}','${d}');
insert into public.profiles(id,name,email) values ('${a}','Admin','admin@example.test'),('${b}','Staff','staff@example.test'),('${c}','Client','client@example.test'),('${d}','Other','other@example.test');
insert into public.admin_users(user_id,role) values ('${a}','admin'),('${b}','staff');
insert into public."Product"(id,title,price,colors,sizes,stock,is_active) values
  ('hoodie','Hoodie',100,'["Czarna","Fioletowa"]','["S","M"]',5,true),
  ('cap','Cap',19.99,'[]',null,10,true),
  ('unknown','Unknown stock',10,null,null,null,true),
  ('hidden','Hidden',10,null,null,10,false);
insert into public.cart_items(id,user_id,"productId","selectedColor","selectedSize",quantity) values
  (101,'${c}','cap','','',2),(102,'${c}','hoodie','Czarna','S',1),(103,'${d}','cap','','',2),(104,'${c}','cap','','',3);`);

async function identity(user,session) { await db.exec(`reset role; set "request.user" = '${user}'; set "request.session" = '${session}'; set role authenticated;`); }
async function anonymous() { await db.exec(`reset role; set "request.user" = ''; set "request.session" = ''; set role anon;`); }
async function superuser() { await db.exec('reset role;'); }
async function query(sql) { return (await db.query(sql)).rows; }
function check(v,msg) { if (!v) throw new Error(msg); console.log('PASS',msg); }
async function denied(sql,msg,expected){try{await db.exec(sql);throw new Error('unexpected success')}catch(e){if(e.message==='unexpected success')throw new Error(`${msg}: unexpected success`);if(expected&&!e.message.includes(expected))throw new Error(`${msg}: expected "${expected}", got "${e.message}"`);console.log('PASS',msg)}}
const items = list => `'${JSON.stringify(list)}'::jsonb`;
const order = (list, opts = {}) => `select public.create_order(${items(list)}, 'Jan Kowalski', 'jan@example.test', 'ul. Testowa 1', '500600700', '${opts.payment ?? 'blik'}', '${opts.delivery ?? 'kurier'}', ${opts.coupon ? `'${opts.coupon}'` : 'null'}) as r`;
const stock = async id => { await superuser(); return (await query(`select stock from public."Product" where id='${id}'`))[0].stock; };

await superuser();
check((await query(`select confirmation_email_sent_at from public.orders`))[0].confirmation_email_sent_at !== null,'historical orders are marked as already confirmed');
check((await query(`select count(*)::int n from public.discount_coupons`))[0].n===4,'legacy fallback coupons are seeded');
check(JSON.stringify((await query(`select private.json_string_array('["a",1,"b"]'::jsonb) v`))[0].v)==='["a","b"]','variant parser accepts JSON arrays');
check(JSON.stringify((await query(`select private.json_string_array(to_jsonb('["a"]'::text)) v`))[0].v)==='["a"]','variant parser accepts JSON-encoded strings');

// Direct writes and anonymous access.
await anonymous();
await denied(order([{product_id:'cap',color:'',size:'',quantity:1}]),'anonymous user cannot create orders');
await denied(`select public.validate_coupon('TECHNI20', 100)`,'anonymous user cannot validate coupons');
await identity(c,sc);
await denied(`insert into public.orders(user_id,"customerName",email,"totalPrice",items) values ('${c}','Client','client@example.test',0.01,'[]')`,'customer cannot insert orders directly');
await denied(`insert into public.orders(user_id,"customerName",email,"totalPrice",items,status) values ('${c}','Client','client@example.test',0.01,'[]','PENDING')`,'customer cannot insert orders even with legacy policy shape');
check((await query('select * from public.discount_coupons')).length===0,'customer cannot list coupons');
await denied(`insert into public.discount_coupons(code,type,value) values ('HACK','FIXED',1000)`,'customer cannot create coupons');
await denied(`select private.delivery_price('kurier')`,'customer cannot call private pricing helpers');

// Staff manage coupons.
await identity(b,sb);
check((await query('select * from public.discount_coupons')).length===4,'staff can list coupons');
await db.exec(`insert into public.discount_coupons(code,type,value,usage_limit) values ('ONCE','FIXED',10,1);
insert into public.discount_coupons(code,type,value,expires_at) values ('OLD','PERCENTAGE',50,now() - interval '1 day');
update public.discount_coupons set active=false where code='ZDALNI15';`);
await denied(`insert into public.discount_coupons(code,type,value) values ('once','FIXED',5)`,'coupon codes must be stored upper-case');
await denied(`insert into public.discount_coupons(code,type,value) values ('ONCE','FIXED',5)`,'coupon codes are unique');
await denied(`insert into public.discount_coupons(code,type,value) values ('BIG','PERCENTAGE',150)`,'percentage coupons cannot exceed 100');
await identity(a,sa);
check((await query(`select * from public.admin_audit_log where table_name='discount_coupons'`)).length===3,'coupon changes are audited');

// Coupon preview does not consume usage.
await identity(c,sc);
let v = (await query(`select public.validate_coupon(' techni20 ', 150) as r`))[0].r;
check(v.valid===true && Number(v.discount_amount)===30 && v.code==='TECHNI20' && v.free_shipping===false,'validate_coupon previews percentage discount case-insensitively');
v = (await query(`select public.validate_coupon('START30', 100) as r`))[0].r;
check(v.valid===false && v.reason==='COUPON_MIN_ORDER_NOT_MET' && Number(v.min_order_value)===120 && Number(v.missing_amount)===20,'validate_coupon reports unmet minimum order value');
for (const code of ['NOPE','ZDALNI15','OLD']) {
  v = (await query(`select public.validate_coupon('${code}', 500) as r`))[0].r;
  check(v.valid===false && v.reason==='COUPON_NOT_AVAILABLE',`validate_coupon rejects ${code}`);
}
v = (await query(`select public.validate_coupon('', 500) as r`))[0].r;
check(v.valid===false && v.reason==='EMPTY_CODE','validate_coupon rejects empty code');
await superuser();
check((await query(`select usage_count from public.discount_coupons where code='TECHNI20'`))[0].usage_count===0,'validate_coupon does not increment usage');

// Input validation.
await identity(c,sc);
await denied(order([{product_id:'nope',color:'',size:'',quantity:1}]),'unknown products are rejected','PRODUCT_UNAVAILABLE');
await denied(order([{product_id:'hidden',color:'',size:'',quantity:1}]),'inactive products are rejected','PRODUCT_UNAVAILABLE');
await denied(order([{product_id:'unknown',color:'',size:'',quantity:1}]),'products with unknown stock are rejected','STOCK_UNKNOWN');
await denied(order([{product_id:'hoodie',color:'Czarna',size:'S',quantity:3},{product_id:'hoodie',color:'Fioletowa',size:'M',quantity:3}]),'aggregated quantity above stock is rejected','INSUFFICIENT_STOCK');
check(await stock('hoodie')===5,'rejected order does not change stock');
await identity(c,sc);
for (const q of [0,100,1.5,-1]) await denied(order([{product_id:'cap',color:'',size:'',quantity:q}]),`quantity ${q} is rejected`,'INVALID_QUANTITY');
await denied(order([{product_id:'hoodie',color:'Zielona',size:'S',quantity:1}]),'unknown colour is rejected','INVALID_VARIANT');
await denied(order([{product_id:'hoodie',color:'Czarna',size:'XXL',quantity:1}]),'unknown size is rejected','INVALID_VARIANT');
await denied(order([]),'empty order is rejected','INVALID_ITEMS');
await denied(order([{product_id:'cap',color:'',size:'',quantity:1}],{delivery:'drone'}),'unknown delivery method is rejected','INVALID_DELIVERY_METHOD');
await denied(order([{product_id:'cap',color:'',size:'',quantity:1}],{payment:'free'}),'unknown payment method is rejected','INVALID_PAYMENT_METHOD');
await denied(order([{product_id:'cap',color:'',size:'',quantity:1}],{coupon:'START30'}),'coupon minimum is enforced at checkout','COUPON_MIN_ORDER_NOT_MET');
const attempts = async uid => { await superuser(); const n = (await query(`select count(*)::int n from private.coupon_attempts where user_id='${uid}'`))[0].n; return n; };
const attemptsBefore = await attempts(c);
const ordersBefore = (await query('select count(*)::int n from public.orders'))[0].n;
await identity(c,sc);
let r = (await query(order([{product_id:'cap',color:'',size:'',quantity:1}],{coupon:'OLD'})))[0].r;
check(r.error==='COUPON_NOT_AVAILABLE' && r.detail==='OLD' && r.order_id===undefined,'expired coupon is rejected at checkout');
await superuser();
check((await query('select count(*)::int n from public.orders'))[0].n===ordersBefore && await stock('cap')===10,'rejected coupon creates no order and keeps stock');
check(await attempts(c)===attemptsBefore+1,'unknown coupon at checkout counts towards the guessing throttle');

// Missing keys must not pass validation (NULL-safe checks).
await identity(c,sc);
await denied(order([{product_id:'hoodie',color:'Czarna',size:'S',quantity:5},{product_id:'hoodie',color:'Czarna',size:'S'}]),'line without quantity mixed with a valid line is rejected','INVALID_ITEMS');
await denied(order([{product_id:'hoodie',color:'Czarna',size:'S'}]),'line without quantity is rejected','INVALID_ITEMS');
await denied(order([{color:'',size:'',quantity:1}]),'line without product_id is rejected','INVALID_ITEMS');
await denied(order([{product_id:'cap',quantity:null}]),'null quantity is rejected','INVALID_ITEMS');
await denied(order([{product_id:'cap',quantity:'1'}]),'string quantity is rejected','INVALID_ITEMS');
await denied(order([{product_id:'',quantity:1}]),'empty product_id is rejected','INVALID_ITEMS');
await denied(`select public.create_order('[1]'::jsonb,'Jan','jan@example.test','ul. Testowa 1',null,'blik','kurier',null)`,'non-object line is rejected','INVALID_ITEMS');
await denied(order([{product_id:'cap',quantity:1,cart_item_id:1.5}]),'fractional cart_item_id is rejected','INVALID_ITEMS');
await denied(order([{product_id:'cap',quantity:1,cart_item_id:101},{product_id:'hoodie',color:'Czarna',size:'S',quantity:1,cart_item_id:101}]),'duplicate cart_item_id is rejected','INVALID_ITEMS');
await denied(order([{product_id:'cap',quantity:50},{product_id:'hoodie',color:'Czarna',size:'S',quantity:50}]),'more than 99 units per order is rejected','ORDER_TOO_LARGE');
await denied(order([{product_id:'cap',quantity:1}],{coupon:'START30'}),'coupon minimum cannot be skipped','COUPON_MIN_ORDER_NOT_MET');
check(await stock('hoodie')===5 && await stock('cap')===10,'malformed orders do not change stock');
await denied(`insert into public.orders(user_id,"customerName",email,"totalPrice",items,subtotal,discount_amount) values ('${c}','X','x@example.test',0,'[]',1,0)`,'an order cannot store a partial breakdown');

// Successful checkout with server prices, delivery and coupon.
await identity(c,sc);
r = (await query(order([{product_id:'cap',color:'ignored-when-no-colors',size:'',quantity:2,price:0.01,totalPrice:0.01,cart_item_id:101}])))[0].r;
check(Number(r.subtotal)===39.98 && Number(r.delivery_cost)===16.99 && Number(r.total_price)===56.97 && r.status==='PENDING','server computes subtotal, courier delivery and total; client prices are ignored');
let row = (await query(`select * from public.orders where id=${r.order_id}`))[0];
check(row.user_id===c && Number(row.totalPrice)===56.97 && row.items[0].product.price===19.99 && row.items[0].quantity===2 && row.paymentMethod==='BLIK' && row.delivery_method==='kurier' && row.phone==='500600700' && row.confirmation_email_sent_at===null && row.stock_reserved===true,'order stores server-built snapshot and breakdown');
await superuser();
check((await query('select id from public.cart_items order by id')).map(x=>x.id).join()==='102,103,104','checkout removes only the ordered cart rows');
check(await stock('cap')===8,'checkout decrements stock');
await identity(c,sc);
r = (await query(order([{product_id:'hoodie',color:'Czarna',size:'M',quantity:2}],{coupon:'techni20',delivery:'paczkomat'})))[0].r;
check(Number(r.subtotal)===200 && Number(r.discount_amount)===40 && Number(r.delivery_cost)===0 && Number(r.total_price)===160 && r.coupon_code==='TECHNI20','free-shipping threshold uses pre-discount subtotal and percentage coupon applies');
const hoodieOrder = r.order_id;
r = (await query(order([{product_id:'cap',color:'',size:'',quantity:1,cart_item_id:104}],{coupon:'FREESHIP',delivery:'paczkomat'})))[0].r;
check(Number(r.delivery_cost)===0 && Number(r.total_price)===19.99 && r.free_shipping===true,'free-shipping coupon removes delivery cost');
await superuser();
check((await query('select quantity from public.cart_items where id=104'))[0].quantity===2,'cart row that grew after the snapshot keeps the unordered quantity');
await identity(c,sc);
r = (await query(order([{product_id:'cap',color:'',size:'',quantity:1,cart_item_id:103}],{coupon:'ONCE',delivery:'szkola'})))[0].r;
check(Number(r.discount_amount)===10 && Number(r.total_price)===9.99,'fixed coupon applies');
await superuser();
check((await query('select count(*)::int n from public.cart_items where id=103'))[0].n===1,'another account cart row is never removed');
await identity(c,sc);
r = (await query(order([{product_id:'cap',color:'',size:'',quantity:1}],{coupon:'ONCE'})))[0].r;
check(r.error==='COUPON_NOT_AVAILABLE','coupon usage limit is enforced');
await superuser();
check((await query(`select code, usage_count from public.discount_coupons where code in ('TECHNI20','FREESHIP','ONCE') order by code`)).map(x=>x.usage_count).join()==='1,1,1','checkout increments coupon usage once per order');
check(await stock('hoodie')===3,'variant lines decrement shared product stock');
await identity(c,sc);
await denied(`update public.orders set "totalPrice"=1 where user_id='${c}'`,'customer cannot change order amounts');
await denied(`update public.orders set confirmation_email_sent_at=null where user_id='${c}'`,'customer cannot reset the e-mail claim');
await denied(`update public.orders set stock_reserved=false where user_id='${c}'`,'customer cannot release a reservation');
check((await query(`update public.orders set status='CANCELLED' where user_id='${c}' returning id`)).length===0,'customer cannot cancel orders to release stock');

// Reservation cap, cancellation and reopening.
r = (await query(order([{product_id:'cap',color:'',size:'',quantity:1}],{delivery:'szkola'})))[0].r;
check(r.order_id!=null,'fifth open order is accepted');
await denied(order([{product_id:'cap',color:'',size:'',quantity:1}]),'open unpaid orders per account are capped','TOO_MANY_PENDING_ORDERS');
await identity(b,sb);
check((await query(`update public.orders set status='CANCELLED' where id=${hoodieOrder} returning stock_reserved`))[0].stock_reserved===false,'staff cancellation releases the reservation');
check(await stock('hoodie')===5,'cancellation restores stock');
check((await query(`select usage_count from public.discount_coupons where code='TECHNI20'`))[0].usage_count===0,'cancellation returns the coupon use');
await identity(b,sb);
await db.exec(`update public.orders set status='CANCELLED' where id=${hoodieOrder}`);
check(await stock('hoodie')===5,'repeated cancellation does not restock twice');
await identity(b,sb);
await db.exec(`update public.orders set status='PENDING' where id=${hoodieOrder}`);
check(await stock('hoodie')===3,'reopening a cancelled order takes stock again');
check((await query(`select usage_count from public.discount_coupons where code='TECHNI20'`))[0].usage_count===1,'reopening takes the coupon use again');
await identity(b,sb);
await db.exec(`update public.orders set status='CANCELLED' where id=${hoodieOrder}`);
await superuser();
await db.exec(`update public."Product" set stock=1 where id='hoodie'`);
await identity(b,sb);
await denied(`update public.orders set status='PENDING' where id=${hoodieOrder}`,'reopening fails when stock is short','INSUFFICIENT_STOCK');
check(await stock('hoodie')===1,'failed reopening leaves stock unchanged');
await db.exec(`update public."Product" set stock=5 where id='hoodie'`);
await identity(c,sc);
r = (await query(order([{product_id:'cap',color:'',size:'',quantity:1}],{delivery:'szkola'})))[0].r;
check(r.order_id!=null,'cancelling frees a slot under the open-order cap');
await denied(`select private.expire_unpaid_orders(interval '48 hours')`,'customer cannot expire orders');
await superuser();
const capBefore = await stock('cap');
await db.exec(`update public.orders set "createdAt" = now() - interval '3 days' where id=${r.order_id}`);
check((await query(`select private.expire_unpaid_orders(interval '48 hours') as n`))[0].n===1,'operator can expire stale unpaid orders');
check(await stock('cap')===capBefore+1 && (await query(`select status from public.orders where id=${r.order_id}`))[0].status==='CANCELLED','expired order is cancelled and its stock released');
await denied(`select private.expire_unpaid_orders(interval '1 minute')`,'expiry window has a lower bound');

// Coupon guessing throttle.
await identity(d,sd);
for (let i = 0; i < 10; i++) {
  v = (await query(`select public.validate_coupon('GUESS${i}', 100) as r`))[0].r;
  if (v.reason !== 'COUPON_NOT_AVAILABLE') throw new Error('guess not rejected');
}
v = (await query(`select public.validate_coupon('TECHNI20', 100) as r`))[0].r;
check(v.valid===false && v.reason==='TOO_MANY_ATTEMPTS' && v.type===undefined,'validate_coupon is throttled after repeated unknown codes');
await denied(order([{product_id:'cap',color:'',size:'',quantity:1}],{coupon:'TECHNI20'}),'checkout coupon lookup is throttled too','TOO_MANY_COUPON_ATTEMPTS');
await identity(c,sc);
v = (await query(`select public.validate_coupon('TECHNI20', 100) as r`))[0].r;
check(v.valid===true,'throttle is per account');
await identity(d,sd);
await denied('select * from private.coupon_attempts','customers cannot read throttle records');
await superuser();
await db.exec(`update private.coupon_attempts set attempted_at = now() - interval '20 minutes' where user_id='${d}'`);
await identity(d,sd);
check((await query(`select public.validate_coupon('TECHNI20', 100) as r`))[0].r.valid===true,'throttle window expires');

// Confirmation e-mail claim.
await identity(c,sc);
const own = (await query(`select id from public.orders where user_id='${c}' order by id limit 1`))[0].id;
check((await query(`select public.claim_order_confirmation_email(${own}) as r`))[0].r===true,'owner can claim confirmation e-mail once');
check((await query(`select public.claim_order_confirmation_email(${own}) as r`))[0].r===false,'second claim is refused');
await identity(d,sd);
await denied(`select public.claim_order_confirmation_email(${own})`,'another account cannot claim the e-mail','Order not available');
await identity(a,sa);
await denied(`select public.claim_order_confirmation_email(${own})`,'administrator cannot claim another customer e-mail','Order not available');
await denied(`select public.claim_order_confirmation_email(1)`,'legacy orders cannot trigger a new e-mail','Order not available');

// Deactivated accounts.
await superuser();
await db.exec(`update public.profiles set is_deleted=true where id='${c}'`);
await identity(c,sc);
await denied(order([{product_id:'cap',color:'',size:'',quantity:1}]),'deactivated account cannot create orders','Access denied');
await denied(`select public.validate_coupon('TECHNI20', 100)`,'deactivated account cannot validate coupons','Access denied');

// Rollback and re-apply on the same database.
await superuser();
await db.exec(load(`${base}/supabase/rollback/20261201120000_server_checkout.sql`));
check((await query(`select count(*)::int n from server_checkout_rollback_20261201120000.coupons`))[0].n===6,'rollback archives coupons');
check((await query(`select to_regclass('public.discount_coupons') t`))[0].t===null,'rollback removes coupon table');
await db.exec(load(`${base}/supabase/migrations/20261201120000_server_checkout.sql`));
check((await query(`select count(*)::int n from pg_policies where tablename='orders' and cmd='INSERT'`))[0].n===0,'migration re-applies after rollback');
await db.close();
