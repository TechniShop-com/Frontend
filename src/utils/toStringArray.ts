// Bezpieczna konwersja wartości z bazy (tablica lub JSON-string) na string[].
export const toStringArray = (value: unknown): string[] => {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((item): item is string => typeof item === 'string');
};
