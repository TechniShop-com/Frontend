import type { DiscountCoupon } from '../types';

/**
 * Stan kodu rabatowego w koszyku.
 *
 *   none         --restored-->      unverified   (kupon z localStorage)
 *   *            --accepted-->      verified     (serwer zwrócił dane kuponu)
 *   unverified   --belowMinimum-->  belowMinimum
 *   verified     --belowMinimum-->  belowMinimum
 *   belowMinimum --accepted-->      verified     (po osiągnięciu minimum kod jest walidowany ponownie)
 *   *            --rejected-->      none         (tylko gdy dotyczy bieżącego kodu)
 *   *            --removed-->       none
 *
 * - `unverified`: kupon odczytany z przeglądarki — nie daje rabatu, dopóki serwer go nie potwierdzi.
 * - `verified`: dane kuponu pochodzą z serwera (validate_coupon).
 * - `belowMinimum`: serwer potwierdził, że kod istnieje, ale koszyk nie spełnia minimum.
 *   Nie przechowujemy wtedy wartości rabatu z przeglądarki — po osiągnięciu minimum
 *   kod jest walidowany ponownie.
 */
export type CouponState =
  | { status: 'none' }
  | { status: 'unverified'; coupon: DiscountCoupon }
  | { status: 'verified'; coupon: DiscountCoupon }
  | { status: 'belowMinimum'; coupon: DiscountCoupon };

export type CouponEvent =
  | { type: 'restored'; coupon: DiscountCoupon }
  | { type: 'accepted'; coupon: DiscountCoupon }
  | { type: 'belowMinimum'; code: string; minOrderValue: number }
  | { type: 'rejected'; code: string }
  | { type: 'removed' };

const sameCode = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

export const couponReducer = (state: CouponState, event: CouponEvent): CouponState => {
  switch (event.type) {
    case 'restored':
      return state.status === 'none' ? { status: 'unverified', coupon: event.coupon } : state;
    case 'accepted':
      // Zaakceptowanie nowego kodu zawsze wygrywa (użytkownik wpisał go właśnie teraz),
      // ale odpowiedź dla starego kodu, który został już zastąpiony innym, jest ignorowana
      // w miejscu wywołania przez porównanie kodów.
      return { status: 'verified', coupon: { ...event.coupon, active: true } };
    case 'belowMinimum':
      if (state.status === 'none' || !sameCode(state.coupon.code, event.code)) return state;
      return {
        status: 'belowMinimum',
        coupon: {
          code: state.coupon.code,
          // Rodzaj i opis służą tylko do wyświetlenia; rabat liczy się dopiero po ponownej walidacji.
          type: state.coupon.type,
          value: 0,
          description: state.coupon.description,
          minOrderValue: event.minOrderValue,
          active: true,
        },
      };
    case 'rejected':
      if (state.status === 'none' || !sameCode(state.coupon.code, event.code)) return state;
      return { status: 'none' };
    case 'removed':
      return state.status === 'none' ? state : { status: 'none' };
  }
};

export const couponOf = (state: CouponState): DiscountCoupon | null =>
  state.status === 'none' ? null : state.coupon;

/** Kod potwierdzony przez serwer (także gdy brakuje do minimum). */
export const isCouponConfirmed = (state: CouponState) =>
  state.status === 'verified' || state.status === 'belowMinimum';

/** Czy rabat z kuponu może zostać naliczony dla danej kwoty koszyka. */
export const couponDiscountApplies = (state: CouponState, subtotal: number): boolean =>
  state.status === 'verified' && (!state.coupon.minOrderValue || subtotal >= state.coupon.minOrderValue);

/** Czy warto ponownie zapytać serwer (kod czeka na minimum, które właśnie zostało osiągnięte). */
export const shouldRevalidate = (state: CouponState, subtotal: number): boolean =>
  state.status === 'belowMinimum' && subtotal >= (state.coupon.minOrderValue ?? 0);
