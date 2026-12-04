import type { CartItem, Product } from '../types';

/**
 * Pozycja koszyka jest identyfikowana przez produkt + kolor + rozmiar, a nie przez
 * indeks w tablicy (indeks zmienia się po każdym odświeżeniu z serwera) ani przez
 * `id` z bazy (którego pozycja dodana optymistycznie jeszcze nie ma).
 */
export const cartLineKey = (item: Pick<CartItem, 'selectedColor' | 'selectedSize'> & { product: Pick<Product, 'id'> }) =>
  `${item.product.id}|${item.selectedColor}|${item.selectedSize}`;

export type CartAction =
  | { type: 'add'; product: Product; color: string; size: string; quantity: number }
  | { type: 'changeQuantity'; key: string; delta: number }
  | { type: 'remove'; key: string }
  /**
   * Serwer potwierdził zapis pozycji. `settled` = to była ostatnia oczekująca operacja
   * dla tej pozycji, więc ilość z serwera jest prawdą; w przeciwnym razie przyjmujemy
   * tylko `id`, bo lokalna ilość zawiera już późniejsze kliknięcia użytkownika.
   * Pozycja usunięta lokalnie w międzyczasie nie wraca.
   */
  | { type: 'lineSaved'; key: string; saved: CartItem; settled: boolean }
  | { type: 'replaceAll'; items: CartItem[] }
  | { type: 'clear' };

const sanitizeQuantity = (quantity: number) => (Number.isFinite(quantity) ? Math.trunc(quantity) : 0);

export const cartReducer = (cart: CartItem[], action: CartAction): CartItem[] => {
  switch (action.type) {
    case 'add': {
      const quantity = sanitizeQuantity(action.quantity);
      if (quantity <= 0) return cart;
      const key = cartLineKey({ product: action.product, selectedColor: action.color, selectedSize: action.size });
      const existing = cart.find((item) => cartLineKey(item) === key);
      if (existing) {
        return cart.map((item) => (item === existing ? { ...item, quantity: item.quantity + quantity } : item));
      }
      return [...cart, { product: action.product, selectedColor: action.color, selectedSize: action.size, quantity }];
    }
    case 'changeQuantity': {
      const delta = sanitizeQuantity(action.delta);
      if (delta === 0) return cart;
      let changed = false;
      const next = cart.flatMap((item) => {
        if (cartLineKey(item) !== action.key) return [item];
        changed = true;
        const quantity = item.quantity + delta;
        return quantity > 0 ? [{ ...item, quantity }] : [];
      });
      return changed ? next : cart;
    }
    case 'remove': {
      const next = cart.filter((item) => cartLineKey(item) !== action.key);
      return next.length === cart.length ? cart : next;
    }
    case 'lineSaved': {
      let changed = false;
      const next = cart.map((item) => {
        if (cartLineKey(item) !== action.key) return item;
        changed = true;
        return action.settled
          ? { ...action.saved }
          : { ...item, id: action.saved.id, product: action.saved.product };
      });
      return changed ? next : cart;
    }
    case 'replaceAll':
      return action.items;
    case 'clear':
      return cart.length === 0 ? cart : [];
  }
};

/** Docelowa ilość pozycji po zastosowaniu akcji (0 = pozycja zniknie). */
export const lineQuantity = (cart: CartItem[], key: string): number =>
  cart.find((item) => cartLineKey(item) === key)?.quantity ?? 0;
