/**
 * Account deactivation as an explicit, resumable sequence of idempotent steps.
 *
 *   begin/resume (DB: data access blocked by RLS from here on)
 *     -> sign out all sessions   best effort: RLS already blocks data and a banned user
 *                                cannot refresh a session, so this is hygiene, not security
 *     -> ban in Auth             required, retried
 *     -> confirm (DB)            required, retried
 *
 * Calling it again after any failure continues where it stopped, instead of failing at the
 * first step like before (which left accounts half-deactivated with no way to finish).
 */
export type BeginResult = 'started' | 'resumed' | 'completed';

export type DeactivationOutcome =
  | { status: 'completed' }
  /** Data access is already blocked; Auth ban or confirmation still has to happen. Safe to retry. */
  | { status: 'pending'; step: 'ban' | 'confirm' }
  /** Nothing was changed; the account is still active (or an operator is restoring it). */
  | { status: 'not_started'; reason: 'session_inactive' | 'restoration_in_progress' | 'profile_not_found' | 'error' };

export interface DeactivationDeps {
  beginOrResume: (userId: string, sessionId: string) => Promise<BeginResult>;
  signOutEverywhere: () => Promise<void>;
  ban: (userId: string) => Promise<void>;
  confirm: (userId: string) => Promise<void>;
  log?: (message: string) => void;
  /** Delay between retries (ms); injectable so tests do not wait. */
  sleep?: (ms: number) => Promise<void>;
}

const describe = (error: unknown) => (error instanceof Error ? error.message : String(error));

const notStartedReason = (error: unknown): Extract<DeactivationOutcome, { status: 'not_started' }>['reason'] => {
  const message = describe(error);
  if (message.includes('RESTORATION_IN_PROGRESS')) return 'restoration_in_progress';
  if (message.includes('Session is no longer active')) return 'session_inactive';
  if (message.includes('Active profile not found')) return 'profile_not_found';
  return 'error';
};

async function withRetries(
  step: () => Promise<void>,
  attempts: number,
  sleep: (ms: number) => Promise<void>,
  log: (message: string) => void,
  label: string
): Promise<boolean> {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await step();
      return true;
    } catch (error) {
      log(`${label} failed (attempt ${attempt}/${attempts}): ${describe(error)}`);
      if (attempt < attempts) await sleep(250 * 2 ** (attempt - 1));
    }
  }
  return false;
}

export async function runDeactivation(
  deps: DeactivationDeps,
  input: { userId: string; sessionId: string },
  attempts = 3
): Promise<DeactivationOutcome> {
  const log = deps.log ?? (() => undefined);
  const sleep = deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));

  let begin: BeginResult;
  try {
    begin = await deps.beginOrResume(input.userId, input.sessionId);
  } catch (error) {
    log(`begin failed: ${describe(error)}`);
    return { status: 'not_started', reason: notStartedReason(error) };
  }
  if (begin === 'completed') return { status: 'completed' };

  // Auth rejects a logout request for a banned user, so try it before banning.
  try {
    await deps.signOutEverywhere();
  } catch (error) {
    log(`sign-out skipped: ${describe(error)}`);
  }

  if (!(await withRetries(() => deps.ban(input.userId), attempts, sleep, log, 'ban'))) {
    return { status: 'pending', step: 'ban' };
  }
  if (!(await withRetries(() => deps.confirm(input.userId), attempts, sleep, log, 'confirm'))) {
    return { status: 'pending', step: 'confirm' };
  }
  return { status: 'completed' };
}

/** HTTP status for each outcome (202 = accepted, finishing later is safe). */
export const httpStatusFor = (outcome: DeactivationOutcome): number =>
  outcome.status === 'completed'
    ? 200
    : outcome.status === 'pending'
    ? 202
    : outcome.reason === 'session_inactive'
    ? 401
    : outcome.reason === 'error'
    ? 500
    : 409;
