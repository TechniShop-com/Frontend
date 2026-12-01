import { createClient } from 'npm:@supabase/supabase-js@2.118.0';

// Browser origins allowed to call this function, as a comma-separated list in
// the ALLOWED_ORIGINS secret (e.g. "https://shop.example.com,http://localhost:5173").
// Without it only the local Vite dev server is allowed, so a missing secret
// fails closed for production origins instead of opening the function to all.
const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];
const configuredOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',').map((origin) => origin.trim().replace(/\/+$/, '')).filter(Boolean);
if (!configuredOrigins.length) {
  console.warn('send-order-email: ALLOWED_ORIGINS is not set; allowing local dev origins only');
}
const allowedOrigins = new Set(configuredOrigins.length ? configuredOrigins : DEFAULT_ALLOWED_ORIGINS);

// Confirmation e-mails are only sent shortly after checkout.
const MAX_ORDER_AGE_MS = 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

const corsHeaders = (request: Request): Record<string, string> => {
  const base: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json',
    Vary: 'Origin',
  };
  const origin = request.headers.get('Origin');
  if (origin && allowedOrigins.has(origin)) base['Access-Control-Allow-Origin'] = origin;
  return base;
};

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[character] ?? character));

Deno.serve(async (request: Request) => {
  const headers = corsHeaders(request);
  const respond = (status: number, body: Record<string, string>) =>
    new Response(JSON.stringify(body), { status, headers });

  const origin = request.headers.get('Origin');
  if (origin && !allowedOrigins.has(origin)) return respond(403, { error: 'Origin not allowed' });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return respond(405, { error: 'Method not allowed' });

  const authorization = request.headers.get('Authorization') ?? '';
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return respond(401, { error: 'Authentication required' });
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!url || !anonKey) return respond(500, { error: 'Service not configured' });
  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Undo this request's claim so the customer can retry after a provider
  // failure. Clients cannot release a claim; only the trusted service role can.
  const releaseClaim = async (orderId: number, userId: string) => {
    if (!serviceKey) {
      console.error('send-order-email: cannot release claim, SUPABASE_SERVICE_ROLE_KEY missing', orderId);
      return;
    }
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await admin.from('orders').update({ confirmation_email_sent_at: null })
      .eq('id', orderId).eq('user_id', userId).not('confirmation_email_sent_at', 'is', null);
    if (error) console.error('send-order-email: claim release failed', orderId, error.message);
  };

  try {
    const { data: { user }, error: authError } = await client.auth.getUser(token);
    if (authError || !user) return respond(401, { error: 'Invalid session' });
    // Only ever mail the account's own verified address, never the e-mail
    // typed into the order form.
    if (!user.email || !user.email_confirmed_at) return respond(403, { error: 'Email not verified' });

    const payload = await request.json().catch(() => null);
    const orderId = Number(payload?.orderId);
    if (!['number', 'string'].includes(typeof payload?.orderId) || !Number.isSafeInteger(orderId) || orderId <= 0) {
      return respond(400, { error: 'Missing order ID' });
    }

    // Fetch through RLS, including the active-session policy, and require
    // ownership even if the caller also has an administrator role.
    const { data: order, error } = await client.from('orders')
      .select('id, user_id, customerName, totalPrice, items, createdAt')
      .eq('id', orderId).eq('user_id', user.id).maybeSingle();
    if (error || !order) return respond(403, { error: 'Order not available' });

    const createdAt = Date.parse(String(order.createdAt ?? ''));
    const age = Date.now() - createdAt;
    if (!Number.isFinite(createdAt) || age > MAX_ORDER_AGE_MS || age < -CLOCK_SKEW_MS) {
      return respond(409, { error: 'Confirmation window expired' });
    }
    if (!apiKey) return respond(500, { error: 'Service not configured' });

    // Build the message before claiming so a malformed order cannot leave a claim behind.
    const rawItems = typeof order.items === 'string' ? JSON.parse(order.items) : order.items;
    const items = (Array.isArray(rawItems) ? rawItems : [])
      .map((item) => `<li>${escapeHtml(item?.product?.title || 'Produkt')} × ${escapeHtml(item?.quantity || 1)}</li>`).join('');

    // Atomic claim: at most one request per order gets true.
    const { data: claimed, error: claimError } = await client.rpc('claim_order_confirmation_email', { p_order_id: orderId });
    if (claimError) return respond(403, { error: 'Order not available' });
    if (claimed !== true) return respond(409, { error: 'Confirmation already sent' });

    let sent = false;
    try {
      const result = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: 'TechniShop <onboarding@resend.dev>',
          to: [user.email],
          subject: `Potwierdzenie zamówienia #${order.id}`,
          html: `<h1>Dziękujemy za zamówienie, ${escapeHtml(order.customerName)}!</h1><p>Numer zamówienia: <strong>#${escapeHtml(order.id)}</strong></p><ul>${items}</ul><p>Razem: <strong>${Number(order.totalPrice).toFixed(2)} zł</strong></p>`,
        }),
      });
      sent = result.ok;
      if (!sent) console.error('send-order-email: provider rejected request', result.status);
      await result.body?.cancel();
    } finally {
      if (!sent) await releaseClaim(orderId, user.id);
    }
    if (!sent) return respond(502, { error: 'Could not send email' });
    return respond(200, { status: 'sent' });
  } catch (error) {
    console.error('send-order-email failed', error instanceof Error ? error.message : 'unknown error');
    return respond(500, { error: 'Could not send email' });
  }
});
