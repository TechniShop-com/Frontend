import type { OrderStatus } from '../types';
import transitions from './orderTransitions.json';

/**
 * Dozwolone zmiany statusu zamówienia. Ta sama tabela jest wymuszana w bazie
 * (private.order_status_transitions, migracja 20261204120000_order_status_machine.sql),
 * a test supabase/tests/order-status.mjs sprawdza, że obie są identyczne.
 *
 *   PENDING ─▶ PACKED ─▶ SHIPPED ─▶ COMPLETED
 *      │  ◀──────┘ (cofnięcie pomyłki)
 *      ├──────────┴──▶ CANCELLED ──▶ PENDING (przywrócenie: ponowna rezerwacja stanu i kodu)
 *   PAID (historyczny, tylko do odczytu jako cel) ─▶ PACKED | SHIPPED | CANCELLED
 *
 * Wysłanego zamówienia nie da się anulować (towar już wyszedł, więc nie wraca na stan),
 * a zrealizowane jest stanem końcowym.
 */
export const ORDER_STATUSES = ['PENDING', 'PACKED', 'PAID', 'SHIPPED', 'COMPLETED', 'CANCELLED'] as const satisfies readonly OrderStatus[];

export const ORDER_STATUS_TRANSITIONS = transitions as Record<OrderStatus, readonly OrderStatus[]>;

export const isOrderStatus = (value: string): value is OrderStatus =>
  (ORDER_STATUSES as readonly string[]).includes(value);

export const canTransitionOrder = (from: string, to: string): boolean =>
  from === to || (isOrderStatus(from) && isOrderStatus(to) && ORDER_STATUS_TRANSITIONS[from].includes(to));

/** Statusy do wyboru w panelu: obecny + dozwolone następne. */
export const selectableOrderStatuses = (current: string): string[] =>
  isOrderStatus(current) ? [current, ...ORDER_STATUS_TRANSITIONS[current]] : [current];
