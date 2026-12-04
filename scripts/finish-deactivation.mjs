import { createClient } from '@supabase/supabase-js';
import { pathToFileURL } from 'node:url';

// Only run in a trusted environment with a service role key; never in a browser.
// Finishes deactivations that started (data already blocked by RLS) but never got the
// Auth ban or the confirmation — e.g. after an Auth outage during deactivate-account.

export async function listPendingDeactivations(admin, olderThan = '10 minutes') {
  const { data, error } = await admin.rpc('pending_account_deactivations', { p_older_than: olderThan });
  if (error) throw error;
  return data ?? [];
}

export async function finishDeactivation(admin, userId) {
  // Both steps are idempotent: banning twice is harmless and confirming an already
  // confirmed deactivation succeeds. An account being restored is refused by the database.
  const { error: banError } = await admin.auth.admin.updateUserById(userId, { ban_duration: '876000h' });
  if (banError) throw banError;
  const { error } = await admin.rpc('complete_account_deactivation', { p_user_id: userId });
  if (error) throw error;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv[2];
  const url = process.env.TECHNISHOP_SUPABASE_URL;
  const key = process.env.TECHNISHOP_SUPABASE_SERVICE_ROLE_KEY;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!url || !key || !arg || !(arg === '--list' || arg === '--all' || uuid.test(arg))) {
    console.error('Usage: set TECHNISHOP_SUPABASE_URL and TECHNISHOP_SUPABASE_SERVICE_ROLE_KEY, then run');
    console.error('  node scripts/finish-deactivation.mjs --list        # show unfinished deactivations');
    console.error('  node scripts/finish-deactivation.mjs <user-uuid>   # finish one');
    console.error('  node scripts/finish-deactivation.mjs --all         # finish all listed');
    process.exitCode = 1;
  } else {
    const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    try {
      const pending = await listPendingDeactivations(admin);
      if (arg === '--list') {
        if (pending.length === 0) console.log('No unfinished deactivations.');
        for (const row of pending) console.log(`${row.user_id}  started ${row.deleted_at}`);
      } else {
        const targets = arg === '--all' ? pending.map((row) => row.user_id) : [arg];
        let failed = 0;
        for (const id of targets) {
          try {
            await finishDeactivation(admin, id);
            console.log(`Finished: ${id}`);
          } catch (error) {
            failed += 1;
            console.error(`Failed: ${id}:`, error instanceof Error ? error.message : 'unknown error');
          }
        }
        if (targets.length === 0) console.log('No unfinished deactivations.');
        if (failed) process.exitCode = 1;
      }
    } catch (error) {
      console.error('Failed:', error instanceof Error ? error.message : 'unknown error');
      process.exitCode = 1;
    }
  }
}
