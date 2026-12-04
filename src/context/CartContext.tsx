import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { CartItem, Product, DiscountCoupon } from '../types';
import {
  getCart,
  addToCartApi,
  updateCartItemApi,
  removeCartItemApi,
  clearCartApi,
  validateCouponApi,
  computeCouponDiscount,
  cartSubtotal,
} from '../services/api';
import { useAuth } from './AuthContext';
import { cartLineKey, cartReducer, lineQuantity, type CartAction } from '../lib/cartLines';
import { createKeyedQueue, type KeyedQueue } from '../lib/keyedQueue';
import {
  couponDiscountApplies,
  couponOf,
  couponReducer,
  isCouponConfirmed,
  shouldRevalidate,
  type CouponEvent,
  type CouponState,
} from '../lib/couponState';
import { supabase } from '../lib/supabase';

interface ApplyCouponResponse {
  success: boolean;
  message: string;
  discount?: number;
}

interface CartContextType {
  cart: CartItem[];
  addToCart: (product: Product, color: string, size: string, quantity?: number) => Promise<void>;
  /** Pozycje adresowane kluczem `cartLineKey(item)`, nie indeksem. */
  removeFromCart: (lineKey: string) => Promise<void>;
  updateQuantity: (lineKey: string, delta: number) => Promise<void>;
  clearCart: () => Promise<void>;
  refreshCart: () => Promise<{ items: CartItem[]; unavailableIds: number[] }>;
  removeUnavailableItems: () => Promise<void>;
  unavailableCount: number;
  subtotalPrice: number;
  discountAmount: number;
  totalPrice: number;
  coupon: DiscountCoupon | null;
  // Kod potwierdzony przez serwer w tej sesji; niezweryfikowany kod nie daje rabatu.
  isCouponVerified: boolean;
  isCouponApplicable: boolean;
  applyCoupon: (code: string) => Promise<ApplyCouponResponse>;
  removeCoupon: () => void;
  isFreeShippingPromo: boolean;
  isCartDrawerOpen: boolean;
  setIsCartDrawerOpen: (open: boolean) => void;
  openCartDrawer: () => void;
  closeCartDrawer: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('technishop_cart');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  // Kupon z localStorage nie jest zaufany (stan `unverified`), dopóki serwer go nie
  // potwierdzi po zalogowaniu — przejścia opisuje `couponReducer`.
  const [couponState, setCouponState] = useState<CouponState>(() => {
    try {
      const saved = localStorage.getItem('technishop_coupon');
      const parsed = saved ? (JSON.parse(saved) as DiscountCoupon) : null;
      return parsed && typeof parsed.code === 'string' && parsed.code
        ? { status: 'unverified', coupon: parsed }
        : { status: 'none' };
    } catch {
      return { status: 'none' };
    }
  });
  const dispatchCoupon = useCallback((event: CouponEvent) => setCouponState((s) => couponReducer(s, event)), []);
  const coupon = couponOf(couponState);
  const [unavailableIds, setUnavailableIds] = useState<number[]>([]);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);

  // Aktualny koszyk do odczytu w stabilnych callbackach
  const cartRef = useRef(cart);
  cartRef.current = cart;
  const couponCodeRef = useRef(coupon?.code);
  couponCodeRef.current = coupon?.code;
  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;
  const wasAuthenticated = useRef(false);
  // Każda zmiana koszyka przechodzi przez czysty reducer; ref jest aktualizowany od razu,
  // więc kolejne kliknięcia w tym samym ticku widzą już poprzednią zmianę.
  const applyCart = useCallback((action: CartAction) => {
    const next = cartReducer(cartRef.current, action);
    cartRef.current = next;
    setCart(next);
    return next;
  }, []);

  // Operacje serwerowe są szeregowane per pozycja (dodaj / zmień ilość / usuń), dzięki
  // czemu np. usunięcie pozycji, która jeszcze się zapisuje, wykona się po jej zapisie,
  // a nie obok niego. `lineIds` pamięta id z bazy także po lokalnym usunięciu pozycji.
  const lineIdsRef = useRef(new Map<string, number>());
  const needsResyncRef = useRef(false);
  const refreshCartRef = useRef<() => Promise<unknown>>(async () => undefined);
  const lineQueueRef = useRef<KeyedQueue | null>(null);
  if (!lineQueueRef.current) {
    lineQueueRef.current = createKeyedQueue({
      onError: (err) => {
        console.warn('Nie udało się zapisać zmiany w koszyku:', err);
        needsResyncRef.current = true;
      },
      // Po błędzie wracamy do stanu z serwera, gdy wszystkie kolejki są puste.
      onIdle: () => {
        if (!needsResyncRef.current || !isAuthenticatedRef.current) return;
        refreshCartRef.current().catch((err) => console.warn('Nie udało się odświeżyć koszyka:', err));
      },
    });
  }
  const lineQueue = lineQueueRef.current;

  const openCartDrawer = useCallback(() => setIsCartDrawerOpen(true), []);
  const closeCartDrawer = useCallback(() => setIsCartDrawerOpen(false), []);

  const refreshCart = useCallback(async () => {
    // Najpierw dokończ oczekujące zapisy — inaczej odpowiedź serwera sprzed zapisu
    // nadpisałaby świeże zmiany użytkownika.
    await lineQueue.flush();
    const data = await getCart();
    lineIdsRef.current.clear();
    for (const item of data.items) if (item.id != null) lineIdsRef.current.set(cartLineKey(item), item.id);
    needsResyncRef.current = false;
    applyCart({ type: 'replaceAll', items: data.items });
    setUnavailableIds(data.unavailableIds);
    return { items: data.items, unavailableIds: data.unavailableIds };
  }, [applyCart, lineQueue]);

  refreshCartRef.current = refreshCart;
  const enqueueLineOp = lineQueue.enqueue;

  const removeUnavailableItems = useCallback(async () => {
    try {
      for (const id of unavailableIds) await removeCartItemApi(id);
    } finally {
      // Reflect any partial removal even if one request failed.
      await refreshCart();
    }
  }, [unavailableIds, refreshCart]);

  // Synchronizacja z Supabase po zalogowaniu / czyszczenie po wylogowaniu.
  useEffect(() => {
    let cancelled = false;
    const syncCart = async () => {
      if (!isAuthenticated) {
        if (wasAuthenticated.current) {
          applyCart({ type: 'clear' });
          lineIdsRef.current.clear();
          dispatchCoupon({ type: 'removed' });
        }
        setUnavailableIds([]);
        return;
      }
      try {
        // Przeniesienie koszyka gościa do konta użytkownika. Każda przeniesiona pozycja
        // od razu dostaje id z bazy, więc nieudane odświeżenie poniżej nie spowoduje
        // ponownego przeniesienia (i podwojenia ilości) przy następnym logowaniu.
        const guestItems = cartRef.current.filter((item) => item.id == null);
        for (const item of guestItems) {
          if (cancelled) return;
          const key = cartLineKey(item);
          try {
            await enqueueLineOp(key, async (isLast) => {
              const saved = await addToCartApi(item.product.id, item.selectedColor, item.selectedSize, item.quantity);
              if (saved.id != null) lineIdsRef.current.set(key, saved.id);
              applyCart({ type: 'lineSaved', key, saved, settled: isLast() });
            });
          } catch {
            // Zalogowane w enqueueLineOp; pozycja zostaje w koszyku lokalnym.
          }
        }
        if (cancelled) return;
        await refreshCart();
      } catch (err) {
        console.warn('Backend cart not reachable, using local storage cart.', err);
      }
    };
    syncCart();
    wasAuthenticated.current = isAuthenticated;
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, refreshCart, enqueueLineOp, applyCart]);

  // Zapis koszyka do localStorage przy każdej zmianie
  useEffect(() => {
    try {
      localStorage.setItem('technishop_cart', JSON.stringify(cart));
    } catch {}
  }, [cart]);

  // Zapis kuponu do localStorage
  useEffect(() => {
    try {
      if (coupon) {
        localStorage.setItem('technishop_coupon', JSON.stringify(coupon));
      } else {
        localStorage.removeItem('technishop_coupon');
      }
    } catch {}
  }, [coupon]);

  const handleValidation = useCallback(
    (code: string, result: Awaited<ReturnType<typeof validateCouponApi>>) => {
      // Odpowiedź dotycząca kodu, który w międzyczasie został zmieniony lub usunięty, jest ignorowana.
      if (couponCodeRef.current?.toUpperCase() !== code.toUpperCase()) return;
      if (result.valid && result.coupon) dispatchCoupon({ type: 'accepted', coupon: result.coupon });
      else if (result.reason === 'COUPON_MIN_ORDER_NOT_MET')
        dispatchCoupon({ type: 'belowMinimum', code, minOrderValue: result.minOrderValue ?? 0 });
      else if (result.reason === 'COUPON_NOT_AVAILABLE' || result.reason === 'EMPTY_CODE')
        dispatchCoupon({ type: 'rejected', code });
      // Błędy przejściowe (sieć, limit prób, brak dostępu) zostawiają stan bez zmian.
    },
    [dispatchCoupon]
  );

  // Weryfikacja zapisanego kuponu na serwerze (RPC validate_coupon) po zalogowaniu
  // oraz ponownie, gdy koszyk osiągnie minimum kodu czekającego na kwotę.
  const subtotalForCoupon = useMemo(() => cartSubtotal(cart), [cart]);
  const revalidateKey =
    couponState.status === 'unverified'
      ? `unverified:${couponState.coupon.code}`
      : shouldRevalidate(couponState, subtotalForCoupon)
      ? `minimum-reached:${coupon?.code}`
      : null;
  useEffect(() => {
    if (!isAuthenticated || !revalidateKey) return;
    const code = couponCodeRef.current;
    if (!code) return;
    let cancelled = false;
    validateCouponApi(code, cartSubtotal(cartRef.current))
      .then((result) => {
        if (!cancelled) handleValidation(code, result);
      })
      .catch((err) => console.warn('Nie udało się zweryfikować kodu rabatowego:', err));
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, revalidateKey, handleValidation]);

  const addToCart = useCallback(
    async (product: Product, color: string, size: string, quantity: number = 1) => {
      if (!Number.isInteger(quantity) || quantity <= 0) return;
      const key = cartLineKey({ product, selectedColor: color, selectedSize: size });
      applyCart({ type: 'add', product, color, size, quantity });
      setIsCartDrawerOpen(true);
      if (!isAuthenticatedRef.current) return;

      try {
        await enqueueLineOp(key, async (isLast) => {
          const saved = await addToCartApi(product.id, color, size, quantity);
          if (saved.id != null) lineIdsRef.current.set(key, saved.id);
          applyCart({ type: 'lineSaved', key, saved, settled: isLast() });
        });
      } catch {
        // Obsłużone w enqueueLineOp (ponowna synchronizacja z serwerem).
      }
    },
    [applyCart, enqueueLineOp]
  );

  const updateQuantity = useCallback(
    async (key: string, delta: number) => {
      if (lineQuantity(cartRef.current, key) === 0) return;
      const next = applyCart({ type: 'changeQuantity', key, delta });
      if (!isAuthenticatedRef.current) return;
      // Docelowa ilość ustalona w chwili kliknięcia; operacje są szeregowane, więc
      // ostatnie kliknięcie wygrywa niezależnie od kolejności odpowiedzi sieci.
      const target = lineQuantity(next, key);
      try {
        await enqueueLineOp(key, async (isLast) => {
          const id = lineIdsRef.current.get(key);
          if (id == null) return;
          if (target <= 0) {
            await removeCartItemApi(id);
            lineIdsRef.current.delete(key);
            return;
          }
          const saved = await updateCartItemApi(id, target);
          if (saved) applyCart({ type: 'lineSaved', key, saved, settled: isLast() });
        });
      } catch {
        // Obsłużone w enqueueLineOp.
      }
    },
    [applyCart, enqueueLineOp]
  );

  const removeFromCart = useCallback(
    async (key: string) => {
      if (lineQuantity(cartRef.current, key) === 0) return;
      applyCart({ type: 'remove', key });
      if (!isAuthenticatedRef.current) return;
      try {
        await enqueueLineOp(key, async () => {
          const id = lineIdsRef.current.get(key);
          if (id == null) return;
          await removeCartItemApi(id);
          lineIdsRef.current.delete(key);
        });
      } catch {
        // Obsłużone w enqueueLineOp.
      }
    },
    [applyCart, enqueueLineOp]
  );

  const clearCart = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (data.session) await clearCartApi();
    applyCart({ type: 'clear' });
    lineIdsRef.current.clear();
    setUnavailableIds([]);
    dispatchCoupon({ type: 'removed' });
  }, [applyCart, dispatchCoupon]);

  // Obliczenia finansowe i rabatowe
  const subtotalPrice = subtotalForCoupon;
  const isCouponVerified = isCouponConfirmed(couponState);
  const isCouponApplicable = couponDiscountApplies(couponState, subtotalPrice);
  const discountAmount = useMemo(
    () => (isCouponApplicable ? computeCouponDiscount(coupon, subtotalPrice) : 0),
    [coupon, isCouponApplicable, subtotalPrice]
  );
  const totalPrice = Math.max(0, subtotalPrice - discountAmount);
  const isFreeShippingPromo = isCouponApplicable && coupon?.type === 'FREE_SHIPPING';

  const applyCoupon = useCallback(
    async (code: string): Promise<ApplyCouponResponse> => {
      const result = await validateCouponApi(code, subtotalPrice);
      if (result.valid && result.coupon) {
        dispatchCoupon({ type: 'accepted', coupon: result.coupon });
        return {
          success: true,
          message: result.message,
          discount: result.discountAmount,
        };
      } else {
        return {
          success: false,
          message: result.message,
        };
      }
    },
    [subtotalPrice, dispatchCoupon]
  );

  const removeCoupon = useCallback(() => dispatchCoupon({ type: 'removed' }), [dispatchCoupon]);

  const value = useMemo<CartContextType>(
    () => ({
      cart,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      refreshCart,
      removeUnavailableItems,
      unavailableCount: unavailableIds.length,
      subtotalPrice,
      discountAmount,
      totalPrice,
      coupon,
      isCouponVerified,
      isCouponApplicable,
      applyCoupon,
      removeCoupon,
      isFreeShippingPromo,
      isCartDrawerOpen,
      setIsCartDrawerOpen,
      openCartDrawer,
      closeCartDrawer,
    }),
    [
      cart,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      refreshCart,
      removeUnavailableItems,
      unavailableIds.length,
      subtotalPrice,
      discountAmount,
      totalPrice,
      coupon,
      isCouponVerified,
      isCouponApplicable,
      applyCoupon,
      removeCoupon,
      isFreeShippingPromo,
      isCartDrawerOpen,
      openCartDrawer,
      closeCartDrawer,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within CartProvider');
  return context;
};
