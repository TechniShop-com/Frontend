import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES, ORDER_STATUS_TRANSITIONS, canTransitionOrder, selectableOrderStatuses } from './orderStatus';

describe('order status machine', () => {
  it('covers every status', () => {
    expect(Object.keys(ORDER_STATUS_TRANSITIONS).sort()).toEqual([...ORDER_STATUSES].sort());
  });

  it('never targets the legacy PAID status (only a payment integration may set it)', () => {
    for (const targets of Object.values(ORDER_STATUS_TRANSITIONS)) expect(targets).not.toContain('PAID');
  });

  it('allows the normal fulfilment path and restoring a cancelled order', () => {
    expect(canTransitionOrder('PENDING', 'PACKED')).toBe(true);
    expect(canTransitionOrder('PACKED', 'SHIPPED')).toBe(true);
    expect(canTransitionOrder('SHIPPED', 'COMPLETED')).toBe(true);
    expect(canTransitionOrder('CANCELLED', 'PENDING')).toBe(true);
  });

  it('forbids jumps that would corrupt stock or history', () => {
    expect(canTransitionOrder('SHIPPED', 'CANCELLED')).toBe(false); // would put shipped goods back on stock
    expect(canTransitionOrder('COMPLETED', 'PENDING')).toBe(false);
    expect(canTransitionOrder('CANCELLED', 'SHIPPED')).toBe(false);
    expect(canTransitionOrder('PENDING', 'COMPLETED')).toBe(false);
    expect(canTransitionOrder('PENDING', 'NOPE')).toBe(false);
  });

  it('a status can always stay the same (e.g. only the tracking number changes)', () => {
    for (const s of ORDER_STATUSES) expect(canTransitionOrder(s, s)).toBe(true);
    expect(selectableOrderStatuses('COMPLETED')).toEqual(['COMPLETED']);
    expect(selectableOrderStatuses('PENDING')).toEqual(['PENDING', 'PACKED', 'CANCELLED']);
  });
});
