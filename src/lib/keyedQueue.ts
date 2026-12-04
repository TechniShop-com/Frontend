/**
 * Kolejka operacji asynchronicznych szeregowanych per klucz.
 *
 * - operacje z tym samym kluczem wykonują się po kolei (nigdy równolegle),
 *   operacje z różnymi kluczami — niezależnie;
 * - błąd jednej operacji nie blokuje następnych;
 * - `isLast()` mówi operacji, czy za nią nie czeka już nic z tym kluczem
 *   (wtedy jej wynik można uznać za ostateczny);
 * - `flush()` czeka, aż wszystkie kolejki będą puste (także na operacje
 *   dodane w trakcie czekania).
 */
export interface KeyedQueue {
  enqueue: (key: string, op: (isLast: () => boolean) => Promise<void>) => Promise<void>;
  flush: () => Promise<void>;
  readonly size: number;
}

export interface KeyedQueueOptions {
  onError?: (error: unknown, key: string) => void;
  /** Wywoływane, gdy po zakończeniu operacji wszystkie kolejki są puste. */
  onIdle?: () => void;
}

export const createKeyedQueue = ({ onError, onIdle }: KeyedQueueOptions = {}): KeyedQueue => {
  const tails = new Map<string, Promise<void>>();
  const pending = new Map<string, number>();

  const enqueue: KeyedQueue['enqueue'] = (key, op) => {
    pending.set(key, (pending.get(key) ?? 0) + 1);
    const previous = tails.get(key) ?? Promise.resolve();
    const run = previous.then(() => op(() => pending.get(key) === 1));
    const tail: Promise<void> = run
      .catch((error) => onError?.(error, key))
      .finally(() => {
        const left = (pending.get(key) ?? 1) - 1;
        if (left > 0) pending.set(key, left);
        else pending.delete(key);
        if (tails.get(key) === tail) tails.delete(key);
        if (tails.size === 0) onIdle?.();
      });
    tails.set(key, tail);
    return run;
  };

  const flush = async () => {
    while (tails.size > 0) await Promise.allSettled(Array.from(tails.values()));
  };

  return {
    enqueue,
    flush,
    get size() {
      return tails.size;
    },
  };
};
