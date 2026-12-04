// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useRequest } from './useRequest';

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('useRequest', () => {
  it('ignores run() while a request is pending (no double submit)', async () => {
    const gate = deferred<string>();
    const fn = vi.fn(() => gate.promise);
    const { result } = renderHook(() => useRequest(fn));

    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = result.current.run();
      second = result.current.run();
    });
    expect(result.current.state.status).toBe('pending');
    expect(fn).toHaveBeenCalledTimes(1);
    await expect(second).resolves.toBeUndefined();

    await act(async () => {
      gate.resolve('ok');
      await first;
    });
    expect(result.current.state).toEqual({ status: 'success', data: 'ok' });
  });

  it('maps errors to a message and allows a retry', async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error('Kod nie istnieje')).mockResolvedValueOnce(1);
    const { result } = renderHook(() => useRequest(fn));
    await act(async () => {
      await result.current.run();
    });
    expect(result.current.state).toEqual({ status: 'error', message: 'Kod nie istnieje' });
    await act(async () => {
      await result.current.run();
    });
    expect(result.current.state).toEqual({ status: 'success', data: 1 });
  });

  it('drops the result of a request that was reset while in flight', async () => {
    const gate = deferred<string>();
    const { result } = renderHook(() => useRequest(() => gate.promise));
    let pending!: Promise<unknown>;
    act(() => {
      pending = result.current.run();
    });
    act(() => result.current.reset());
    await act(async () => {
      gate.resolve('late');
      await pending;
    });
    expect(result.current.state).toEqual({ status: 'idle' });
  });
});
