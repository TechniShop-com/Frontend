/**
 * Polska odmiana liczebnika: 1 produkt, 2–4 produkty, 5+ produktów (12–14 → produktów).
 */
export const pluralPl = (n: number, one: string, few: string, many: string): string => {
  if (n === 1) return one;
  const lastDigit = n % 10;
  const lastTwo = n % 100;
  if (lastDigit >= 2 && lastDigit <= 4 && (lastTwo < 12 || lastTwo > 14)) return few;
  return many;
};

export const formatProductCount = (n: number): string =>
  `${n} ${pluralPl(n, 'produkt', 'produkty', 'produktów')}`;
