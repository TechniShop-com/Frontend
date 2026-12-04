import { describe, expect, it } from 'vitest';
import type { CartItem, Product } from '../types';
import { cartLineKey, cartReducer, lineQuantity } from './cartLines';

const product = (id: string, price = 10): Product => ({
  id,
  title: id,
  description: '',
  price,
  brand: 'TECHNI_SCHOOLS',
  gender: 'UNISEX',
  colors: ['Czarny'],
  sizes: ['M', 'L'],
  imageUrl: '',
});

const hoodie = product('hoodie');
const keyM = cartLineKey({ product: hoodie, selectedColor: 'Czarny', selectedSize: 'M' });
const add = (cart: CartItem[], size = 'M', quantity = 1) =>
  cartReducer(cart, { type: 'add', product: hoodie, color: 'Czarny', size, quantity });

describe('cartReducer', () => {
  it('merges adds of the same line and keeps variants separate', () => {
    let cart = add([], 'M');
    cart = add(cart, 'M', 2);
    cart = add(cart, 'L');
    expect(cart).toHaveLength(2);
    expect(lineQuantity(cart, keyM)).toBe(3);
  });

  it('ignores non-positive and non-integer quantities', () => {
    expect(add([], 'M', 0)).toEqual([]);
    expect(add([], 'M', -2)).toEqual([]);
    expect(add([], 'M', Number.NaN)).toEqual([]);
  });

  it('removes a line when its quantity drops to zero', () => {
    const cart = cartReducer(add([]), { type: 'changeQuantity', key: keyM, delta: -1 });
    expect(cart).toEqual([]);
  });

  it('returns the same array for no-op actions (no needless re-render)', () => {
    const cart = add([]);
    expect(cartReducer(cart, { type: 'changeQuantity', key: 'missing', delta: 1 })).toBe(cart);
    expect(cartReducer(cart, { type: 'remove', key: 'missing' })).toBe(cart);
    expect(cartReducer(cart, { type: 'changeQuantity', key: keyM, delta: 0 })).toBe(cart);
  });

  it('does not resurrect a line removed while its save was in flight', () => {
    const optimistic = add([]);
    const removed = cartReducer(optimistic, { type: 'remove', key: keyM });
    const saved: CartItem = { ...optimistic[0], id: 42 };
    expect(cartReducer(removed, { type: 'lineSaved', key: keyM, saved, settled: true })).toEqual([]);
  });

  it('keeps later local clicks when an earlier save resolves (unsettled)', () => {
    let cart = add([]);
    cart = cartReducer(cart, { type: 'changeQuantity', key: keyM, delta: 2 }); // local: 3
    const saved: CartItem = { ...cart[0], id: 7, quantity: 1 }; // server answer for the first add
    cart = cartReducer(cart, { type: 'lineSaved', key: keyM, saved, settled: false });
    expect(cart[0]).toMatchObject({ id: 7, quantity: 3 });
  });

  it('takes the server quantity once the last pending operation settles', () => {
    const cart = add([]);
    const saved: CartItem = { ...cart[0], id: 7, quantity: 5 };
    expect(cartReducer(cart, { type: 'lineSaved', key: keyM, saved, settled: true })[0]).toMatchObject({ id: 7, quantity: 5 });
  });

  it('addresses lines by key, so order changes after a refresh do not matter', () => {
    const tee = product('tee');
    const refreshed: CartItem[] = [
      { id: 2, product: tee, selectedColor: 'Czarny', selectedSize: 'M', quantity: 1 },
      { id: 1, product: hoodie, selectedColor: 'Czarny', selectedSize: 'M', quantity: 1 },
    ];
    const cart = cartReducer(refreshed, { type: 'remove', key: keyM });
    expect(cart.map((item) => item.product.id)).toEqual(['tee']);
  });
});
