import { describe, expect, it } from 'vitest';
import type { DiscountCoupon } from '../types';
import {
  couponDiscountApplies,
  couponReducer,
  isCouponConfirmed,
  shouldRevalidate,
  type CouponState,
} from './couponState';

const local: DiscountCoupon = { code: 'SZKOLA20', type: 'PERCENTAGE', value: 90, description: 'z przeglądarki' };
const server: DiscountCoupon = { code: 'SZKOLA20', type: 'PERCENTAGE', value: 20, description: '-20%', minOrderValue: 100 };
const none: CouponState = { status: 'none' };

describe('couponReducer', () => {
  it('a coupon restored from the browser never gives a discount until confirmed', () => {
    const state = couponReducer(none, { type: 'restored', coupon: local });
    expect(state.status).toBe('unverified');
    expect(isCouponConfirmed(state)).toBe(false);
    expect(couponDiscountApplies(state, 10_000)).toBe(false);
  });

  it('server acceptance replaces local values with server values', () => {
    const state = couponReducer({ status: 'unverified', coupon: local }, { type: 'accepted', coupon: server });
    expect(state).toEqual({ status: 'verified', coupon: { ...server, active: true } });
    expect(couponDiscountApplies(state, 99)).toBe(false);
    expect(couponDiscountApplies(state, 100)).toBe(true);
  });

  it('below-minimum keeps no discount value from the browser and asks to revalidate once reached', () => {
    const state = couponReducer({ status: 'unverified', coupon: local }, { type: 'belowMinimum', code: 'szkola20', minOrderValue: 150 });
    expect(state.status).toBe('belowMinimum');
    expect(state.status !== 'none' && state.coupon.value).toBe(0);
    expect(couponDiscountApplies(state, 500)).toBe(false);
    expect(shouldRevalidate(state, 149.99)).toBe(false);
    expect(shouldRevalidate(state, 150)).toBe(true);
  });

  it('ignores a rejection or minimum answer for a different (stale) code', () => {
    const current: CouponState = { status: 'verified', coupon: server };
    expect(couponReducer(current, { type: 'rejected', code: 'INNYKOD' })).toBe(current);
    expect(couponReducer(current, { type: 'belowMinimum', code: 'INNYKOD', minOrderValue: 1 })).toBe(current);
  });

  it('rejects and removes back to none; restoring does not override a confirmed coupon', () => {
    const verified: CouponState = { status: 'verified', coupon: server };
    expect(couponReducer(verified, { type: 'rejected', code: 'SZKOLA20' })).toEqual(none);
    expect(couponReducer(verified, { type: 'removed' })).toEqual(none);
    expect(couponReducer(verified, { type: 'restored', coupon: local })).toBe(verified);
    expect(couponReducer(none, { type: 'removed' })).toBe(none);
  });
});
