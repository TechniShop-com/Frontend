import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Stan jednego żądania wywoływanego przez użytkownika (np. wysłanie formularza).
 *
 *   idle ──run──▶ pending ──▶ success | error
 *   success | error ──run──▶ pending        (ponowna próba)
 *   * ──reset──▶ idle                        (wynik trwającego żądania zostanie zignorowany)
 *
 * W stanie `pending` kolejne `run` są ignorowane — nie da się wysłać formularza dwa razy.
 */
export type RequestState<T> =
  | { status: 'idle' }
  | { status: 'pending' }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string };

export const errorMessage = (error: unknown, fallback = 'Wystąpił nieoczekiwany błąd. Spróbuj ponownie.') =>
  error instanceof Error && error.message ? error.message : fallback;

export interface UseRequest<A extends unknown[], T> {
  state: RequestState<T>;
  isPending: boolean;
  /** Zwraca `undefined`, gdy żądanie zostało pominięte (już trwa) lub jego wynik jest nieaktualny. */
  run: (...args: A) => Promise<RequestState<T> | undefined>;
  reset: () => void;
}

export const useRequest = <A extends unknown[], T>(
  fn: (...args: A) => Promise<T>,
  toMessage: (error: unknown) => string = (error) => errorMessage(error)
): UseRequest<A, T> => {
  const [state, setState] = useState<RequestState<T>>({ status: 'idle' });
  const generation = useRef(0);
  const pending = useRef(false);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const toMessageRef = useRef(toMessage);
  toMessageRef.current = toMessage;

  useEffect(
    () => () => {
      generation.current += 1;
    },
    []
  );

  const run = useCallback(async (...args: A) => {
    if (pending.current) return undefined;
    pending.current = true;
    const id = ++generation.current;
    setState({ status: 'pending' });
    let next: RequestState<T>;
    try {
      next = { status: 'success', data: await fnRef.current(...args) };
    } catch (error) {
      next = { status: 'error', message: toMessageRef.current(error) };
    } finally {
      if (generation.current === id) pending.current = false;
    }
    if (generation.current !== id) return undefined;
    setState(next);
    return next;
  }, []);

  const reset = useCallback(() => {
    generation.current += 1;
    pending.current = false;
    setState({ status: 'idle' });
  }, []);

  return { state, isPending: state.status === 'pending', run, reset };
};
