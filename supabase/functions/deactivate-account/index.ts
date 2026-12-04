import { createClient } from 'npm:@supabase/supabase-js@2.118.0';
import { httpStatusFor, runDeactivation, type BeginResult } from './flow.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function respond(status: number, body: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const BAN_DURATION = '876000h';

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== 'POST') return respond(405, { error: 'Method not allowed' });

  const authorization = request.headers.get('Authorization') ?? '';
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return respond(401, { error: 'Authentication required' });

  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return respond(500, { error: 'Service not configured' });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  try {
    const { data: { user }, error: userError } = await admin.auth.getUser(token);
    if (userError || !user) return respond(401, { error: 'Invalid session' });

    // getUser verified the JWT above; the database also checks this session
    // belongs to the authenticated user before starting a deactivation.
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (typeof payload.session_id !== 'string') return respond(401, { error: 'Invalid session' });

    const outcome = await runDeactivation(
      {
        beginOrResume: async (userId, sessionId) => {
          const { data, error } = await admin.rpc('begin_or_resume_account_deactivation', {
            p_user_id: userId,
            p_session_id: sessionId,
          });
          if (error) throw new Error(error.message);
          return data as BeginResult;
        },
        signOutEverywhere: async () => {
          const { error } = await admin.auth.admin.signOut(token, 'global');
          if (error) throw error;
        },
        ban: async (userId) => {
          const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: BAN_DURATION });
          if (error) throw error;
        },
        confirm: async (userId) => {
          const { error } = await admin.rpc('complete_account_deactivation', { p_user_id: userId });
          if (error) throw new Error(error.message);
        },
        log: (message) => console.error('Account deactivation:', message),
      },
      { userId: user.id, sessionId: payload.session_id }
    );

    const body: Record<string, string> = { status: outcome.status };
    if (outcome.status === 'pending') body.step = outcome.step;
    if (outcome.status === 'not_started') body.reason = outcome.reason;
    return respond(httpStatusFor(outcome), body);
  } catch (error) {
    console.error('Account deactivation failed', error instanceof Error ? error.message : 'unknown error');
    return respond(500, { status: 'not_started', reason: 'error' });
  }
});
