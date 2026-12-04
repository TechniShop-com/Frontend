import { useCallback, useEffect, useRef, useState } from 'react';

/** Krótkotrwały komunikat (toast), który znika samoczynnie po `durationMs`. */
export const useNotice = (durationMs = 2500): [string | null, (message: string) => void] => {
  const [notice, setNotice] = useState<string | null>(null);
  const timerRef = useRef<number | undefined>(undefined);

  const show = useCallback(
    (message: string) => {
      window.clearTimeout(timerRef.current);
      setNotice(message);
      timerRef.current = window.setTimeout(() => setNotice(null), durationMs);
    },
    [durationMs]
  );

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  return [notice, show];
};
