import { describe, expect, it, vi } from 'vitest';
import { createKeyedQueue } from './keyedQueue';

const deferred = () => {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('createKeyedQueue', () => {
  it('runs operations with the same key one after another', async () => {
    const queue = createKeyedQueue();
    const log: string[] = [];
    const first = deferred();
    const a = queue.enqueue('line', async () => {
      log.push('add:start');
      await first.promise;
      log.push('add:end');
    });
    const b = queue.enqueue('line', async () => {
      log.push('remove');
    });
    await Promise.resolve();
    expect(log).toEqual(['add:start']); // remove waits for the add
    first.resolve();
    await Promise.all([a, b]);
    expect(log).toEqual(['add:start', 'add:end', 'remove']);
  });

  it('runs different keys independently', async () => {
    const queue = createKeyedQueue();
    const blocked = deferred();
    const log: string[] = [];
    void queue.enqueue('a', () => blocked.promise);
    await queue.enqueue('b', async () => {
      log.push('b');
    });
    expect(log).toEqual(['b']);
    blocked.resolve();
    await queue.flush();
  });

  it('tells an operation whether it is the last one for its key', async () => {
    const queue = createKeyedQueue();
    const seen: boolean[] = [];
    const gate = deferred();
    void queue.enqueue('k', async (isLast) => {
      await gate.promise;
      seen.push(isLast());
    });
    void queue.enqueue('k', async (isLast) => {
      seen.push(isLast());
    });
    gate.resolve();
    await queue.flush();
    expect(seen).toEqual([false, true]);
  });

  it('keeps going after a failure and reports it', async () => {
    const onError = vi.fn();
    const queue = createKeyedQueue({ onError });
    const failing = queue.enqueue('k', async () => {
      throw new Error('network');
    });
    const ran = vi.fn();
    void queue.enqueue('k', async () => ran());
    await expect(failing).rejects.toThrow('network');
    await queue.flush();
    expect(ran).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith(expect.any(Error), 'k');
  });

  it('flush waits for operations enqueued while flushing; onIdle fires once empty', async () => {
    const onIdle = vi.fn();
    const queue = createKeyedQueue({ onIdle });
    const log: string[] = [];
    void queue.enqueue('a', async () => {
      log.push('a');
      void queue.enqueue('b', async () => {
        log.push('b');
      });
    });
    await queue.flush();
    expect(log).toEqual(['a', 'b']);
    expect(queue.size).toBe(0);
    expect(onIdle).toHaveBeenCalled();
  });
});
