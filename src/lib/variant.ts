import type { Product } from '../types';

/** Etykiety dla produktów bez listy kolorów / rozmiarów (np. akcesoria). */
export const DEFAULT_COLOR = 'Domyślny';
export const ONE_SIZE = 'Uniwersalny';

export interface Variant {
  color: string;
  size: string;
}

const pick = (options: string[], wanted: string | null | undefined, fallback: string) =>
  options.length === 0 ? fallback : wanted != null && options.includes(wanted) ? wanted : options[0];

/**
 * Jedyny poprawny wariant dla danego produktu: kolor i rozmiar muszą pochodzić z list
 * produktu (te same reguły sprawdza `create_order` po stronie serwera). Wartość spoza
 * listy — np. kolor z domyślnej palety podglądu 3D albo rozmiar „M” dla produktu bez
 * rozmiarów — jest zastępowana pierwszą dozwoloną.
 */
export const normalizeVariant = (product: Pick<Product, 'colors' | 'sizes'>, wanted: Partial<Variant> = {}): Variant => ({
  color: pick(product.colors, wanted.color, DEFAULT_COLOR),
  size: pick(product.sizes, wanted.size, ONE_SIZE),
});

export const hasSizeChoice = (product: Pick<Product, 'sizes'>) => product.sizes.length > 0;
export const hasColorChoice = (product: Pick<Product, 'colors'>) => product.colors.length > 0;
