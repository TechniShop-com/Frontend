export type DeliveryMethod = 'paczkomat' | 'kurier' | 'szkola';

// Próg darmowej dostawy (zł)
export const FREE_SHIPPING_THRESHOLD = 200;

// Ceny dostawy (zł) dla poszczególnych metod
export const DELIVERY_PRICES: Record<DeliveryMethod, number> = {
  paczkomat: 14.99,
  kurier: 16.99,
  szkola: 0,
};

export const computeDeliveryCost = (
  subtotal: number,
  method: DeliveryMethod,
  freeShippingPromo = false
): number => {
  if (subtotal >= FREE_SHIPPING_THRESHOLD || freeShippingPromo) return 0;
  return DELIVERY_PRICES[method];
};
