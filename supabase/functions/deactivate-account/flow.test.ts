import { describe, expect, it, vi } from 'vitest';
import { httpStatusFor, runDeactivation, type DeactivationDeps } from './flow';

const input = { userId: 'user-1', sessionId: 'session-1' };

/** In-memory stand-in for the database + Auth, with switchable failures. */
const fakeBackend = () => {
  const state = { account: 'active' as 'active' | 'deactivating' | 'deactivated', banned: false, signedOut: false };
  const failures = { signOut: 0, ban: 0, confirm: 0, begin: null as Error | null };
  const deps: DeactivationDeps = {
    beginOrResume: vi.fn(async () => {
      if (failures.begin) throw failures.begin;
      if (state.account === 'deactivated') return 'completed' as const;
      if (state.account === 'deactivating') return 'resumed' as const;
      state.account = 'deactivating';
      return 'started' as const;
    }),
    signOutEverywhere: vi.fn(async () => {
      if (failures.signOut-- > 0) throw new Error('Auth timeout');
      state.signedOut = true;
    }),
    ban: vi.fn(async () => {
      if (failures.ban-- > 0) throw new Error('Auth outage');
      state.banned = true;
    }),
    confirm: vi.fn(async () => {
      if (failures.confirm-- > 0) throw new Error('DB timeout');
      state.account = 'deactivated';
    }),
    sleep: async () => undefined,
  };
  return { state, failures, deps };
};

describe('runDeactivation', () => {
  it('happy path: blocks data, signs out, bans, confirms', async () => {
    const { state, deps } = fakeBackend();
    expect(await runDeactivation(deps, input)).toEqual({ status: 'completed' });
    expect(state).toEqual({ account: 'deactivated', banned: true, signedOut: true });
  });

  it('a failed sign-out no longer stops the deactivation', async () => {
    const { state, failures, deps } = fakeBackend();
    failures.signOut = 1;
    expect(await runDeactivation(deps, input)).toEqual({ status: 'completed' });
    expect(state.banned).toBe(true);
  });

  it('retries a transient Auth failure', async () => {
    const { state, failures, deps } = fakeBackend();
    failures.ban = 2;
    expect(await runDeactivation(deps, input)).toEqual({ status: 'completed' });
    expect(deps.ban).toHaveBeenCalledTimes(3);
    expect(state.banned).toBe(true);
  });

  it('reports a pending deactivation when Auth stays down — and a later call finishes it', async () => {
    const { state, failures, deps } = fakeBackend();
    failures.ban = 10;
    expect(await runDeactivation(deps, input)).toEqual({ status: 'pending', step: 'ban' });
    expect(state.account).toBe('deactivating'); // data already blocked, not undone

    // Previously the retry failed at the first step ("Active profile not found").
    failures.ban = 0;
    expect(await runDeactivation(deps, input)).toEqual({ status: 'completed' });
    expect(state).toMatchObject({ account: 'deactivated', banned: true });
  });

  it('a pending confirmation is finished by the next call too', async () => {
    const { state, failures, deps } = fakeBackend();
    failures.confirm = 10;
    expect(await runDeactivation(deps, input)).toEqual({ status: 'pending', step: 'confirm' });
    failures.confirm = 0;
    expect(await runDeactivation(deps, input)).toEqual({ status: 'completed' });
    expect(state.account).toBe('deactivated');
  });

  it('is idempotent once completed (double click / second tab)', async () => {
    const { deps } = fakeBackend();
    await runDeactivation(deps, input);
    expect(await runDeactivation(deps, input)).toEqual({ status: 'completed' });
    expect(deps.ban).toHaveBeenCalledTimes(1);
  });

  it('maps refusals of the first step to not_started without touching Auth', async () => {
    for (const [message, reason] of [
      ['Session is no longer active', 'session_inactive'],
      ['RESTORATION_IN_PROGRESS', 'restoration_in_progress'],
      ['Active profile not found', 'profile_not_found'],
      ['connection reset', 'error'],
    ] as const) {
      const { failures, deps } = fakeBackend();
      failures.begin = new Error(message);
      expect(await runDeactivation(deps, input)).toEqual({ status: 'not_started', reason });
      expect(deps.ban).not.toHaveBeenCalled();
    }
  });

  it('maps outcomes to HTTP statuses', () => {
    expect(httpStatusFor({ status: 'completed' })).toBe(200);
    expect(httpStatusFor({ status: 'pending', step: 'ban' })).toBe(202);
    expect(httpStatusFor({ status: 'not_started', reason: 'session_inactive' })).toBe(401);
    expect(httpStatusFor({ status: 'not_started', reason: 'restoration_in_progress' })).toBe(409);
    expect(httpStatusFor({ status: 'not_started', reason: 'error' })).toBe(500);
  });
});
